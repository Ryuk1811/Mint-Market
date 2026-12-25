/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Self-Hosted Deterministic IPFS CIDv1 + Compressed Cloudflare R2 Archive Engine.
 * Zero third-party pinning dependencies (no Pinata):
 *   - Computes authentic Base32 UnixFS IPFS CIDv1 hashes (`bafkrei...` / `bafybei...`)
 *     over stripped canonical bytes via `ipfs-unixfs-importer`.
 *   - Compresses media & compact Metaplex Core JSON via `compressPayloadForStorage`
 *     to minimize Cloudflare R2 `mintmarket` storage budget usage.
 *   - Stores permanent archive objects ONLY at `ipfs/{cid}`, served immutably via
 *     `https://mintmarket.org/ipfs/<cid>` for successfully sold items and Self Mints.
 *   - Cancelled listings purge staging and unminted archive keys completely (0 retained bytes).
 */

import { importBytes } from 'ipfs-unixfs-importer';
import {
  compressPayloadForStorage,
  sha256Hex,
  stripNonEssentialMetadata,
  type CompressionCodec,
} from './compression';
import type { LazyMintMetadata } from './lazyMintVoucher';
import {
  buildIpfsObjectKey,
  buildIpfsPublicUri,
  detectNetworkFromIpfsUri,
  type SolanaNetworkId,
} from './networkNamespace';
import {
  deleteAndVerifyPurgeR2,
  getR2Object,
  headR2Object,
  putCompressedR2Object,
  type R2RuntimeEnv,
} from './r2Storage';

export const CANONICAL_SITE_ORIGIN = 'https://mintmarket.org';
export const IPFS_CID_REGEX = /^(baf[a-z2-7]{20,120}|Qm[1-9A-HJ-NP-Za-km-z]{44})$/;

export function isValidIpfsCid(cid: string): boolean {
  return IPFS_CID_REGEX.test(cid.trim());
}

export function normalizeCanonicalSiteOrigin(rawOrigin?: string): string {
  const clean = rawOrigin?.trim().replace(/\/+$/, '');
  if (!clean) return CANONICAL_SITE_ORIGIN;
  try {
    const parsed = new URL(clean);
    if (
      parsed.protocol !== 'https:' ||
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname.endsWith('.pages.dev') ||
      parsed.hostname.endsWith('.run.app')
    ) {
      return CANONICAL_SITE_ORIGIN;
    }
    return parsed.origin;
  } catch {
    return CANONICAL_SITE_ORIGIN;
  }
}

export function extractCidFromIpfsUri(uri?: string): string | null {
  if (!uri) return null;
  try {
    const parsed = uri.startsWith('http')
      ? new URL(uri)
      : new URL(uri, CANONICAL_SITE_ORIGIN);
    const match = parsed.pathname.match(/\/ipfs\/(?:devnet\/)?([a-zA-Z0-9]+)/);
    const cid = match?.[1]?.trim();
    return cid && isValidIpfsCid(cid) ? cid : null;
  } catch {
    return null;
  }
}

export function isMintMarketIpfsUri(
  uri: string,
  allowedOrigin?: string,
  expectedNetwork?: SolanaNetworkId
): boolean {
  try {
    const parsed = new URL(uri);
    if (parsed.protocol !== 'https:') return false;
    const match = parsed.pathname.match(/^\/ipfs\/(devnet\/)?([a-zA-Z0-9]+)$/);
    const isDevnetPath = Boolean(match?.[1]);
    const cid = match?.[2];
    if (!cid || !isValidIpfsCid(cid)) return false;
    if (expectedNetwork === 'devnet' && !isDevnetPath) return false;
    if (expectedNetwork === 'mainnet-beta' && isDevnetPath) return false;

    const allowedHosts = new Set(['mintmarket.org', 'www.mintmarket.org']);
    if (allowedOrigin) {
      try {
        const extra = new URL(allowedOrigin);
        if (extra.protocol === 'https:') {
          allowedHosts.add(extra.hostname);
        }
      } catch {
        // ignore invalid override
      }
    }
    return allowedHosts.has(parsed.hostname);
  } catch {
    return false;
  }
}

/**
 * Computes a deterministic IPFS CIDv1 (`raw` leaf <=256 KiB -> `bafkrei...`,
 * UnixFS DAG-PB >256 KiB -> `bafybei...`) using Web Standards only.
 */
export async function computeDeterministicCidV1(bytes: Uint8Array): Promise<string> {
  const noopBlockstore = {
    async put(key: Parameters<Parameters<typeof importBytes>[1]['put']>[0]) {
      return key;
    },
  };
  const result = await importBytes(bytes, noopBlockstore, {
    cidVersion: 1,
    rawLeaves: true,
  });
  return result.cid.toV1().toString();
}

export interface ArchivedIpfsBundleResult {
  imageCid: string;
  metadataCid: string;
  permanentImageUri: string;
  permanentMetadataUri: string;
  pinnedMetadata: LazyMintMetadata;
  imageRawBytes: number;
  imageStoredBytes: number;
  imageCodec: CompressionCodec;
  metadataRawBytes: number;
  metadataStoredBytes: number;
  metadataCodec: CompressionCodec;
  totalRawBytes: number;
  totalStoredBytes: number;
  savingsPercent: number;
  storedInR2: boolean;
  /** Payload bytes persisted (gzipped when codec === 'gzip') for local-dev mirror fallback */
  compressedImagePayload: Uint8Array;
  compressedMetadataPayload: Uint8Array;
}

/**
 * Strips non-essential ancillary bytes, computes deterministic CIDv1 hashes,
 * compresses media + compact Metaplex JSON, and writes `ipfs/{cid}` objects
 * to Cloudflare R2 (`mintmarket`) ready for immutable `https://mintmarket.org/ipfs/<cid>` indexing.
 */
export async function archivePreMintIpfsBundleToR2(params: {
  env: R2RuntimeEnv;
  listingId: string;
  imageBytes: Uint8Array;
  imageMimeType: string;
  metadata: LazyMintMetadata;
  originSite?: string;
  lifecycleStatus?: 'pending_finality' | 'minted';
  dryRun?: boolean;
  network?: SolanaNetworkId;
}): Promise<ArchivedIpfsBundleResult> {
  const cleanSite = normalizeCanonicalSiteOrigin(params.originSite);
  const statusTag = params.lifecycleStatus ?? 'pending_finality';
  const dryRun = Boolean(params.dryRun);
  const network: SolanaNetworkId = params.network ?? 'mainnet-beta';

  // 1. Strip EXIF/XMP/PNG ancillary chunks/SVG comments before computing canonical CID
  const cleanImageBytes = stripNonEssentialMetadata(params.imageBytes, params.imageMimeType);
  const imageSha256 = await sha256Hex(cleanImageBytes);
  const imageCid = await computeDeterministicCidV1(cleanImageBytes);
  const baseImageUri = buildIpfsPublicUri(cleanSite, imageCid, network);

  const compressedImage = await compressPayloadForStorage(cleanImageBytes, params.imageMimeType);

  const lowerMime = params.imageMimeType.toLowerCase();
  const normalizedMime:
    | 'image/png'
    | 'image/jpeg'
    | 'image/webp'
    | 'image/gif'
    | 'image/svg+xml'
    | 'model/gltf-binary' = lowerMime.includes('png')
    ? 'image/png'
    : lowerMime.includes('svg')
      ? 'image/svg+xml'
      : lowerMime.includes('webp')
        ? 'image/webp'
        : lowerMime.includes('gif')
          ? 'image/gif'
          : lowerMime.includes('gltf') || lowerMime.includes('glb')
            ? 'model/gltf-binary'
            : 'image/jpeg';

  // Append ?ext=<ext> per Metaplex/Phantom/Solflare media-type detection guidance
  // (all 6 supported asset types). CID extraction ignores the query string.
  const extForMime: Record<typeof normalizedMime, string> = {
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'image/svg+xml': 'svg',
    'model/gltf-binary': 'glb',
  };
  const permanentImageUri = `${baseImageUri}?ext=${extForMime[normalizedMime]}`;
  const isGlb = normalizedMime === 'model/gltf-binary';
  const category = params.metadata.properties?.category ?? (isGlb ? 'vr' : 'image');
  const permanentAnimationUri = isGlb ? permanentImageUri : params.metadata.animation_url;

  // 2. Build compact canonical Metaplex Core JSON referencing permanent CIDv1 image URI
  const archivedMetadata: LazyMintMetadata = {
    ...params.metadata,
    image: permanentImageUri,
    ...(permanentAnimationUri ? { animation_url: permanentAnimationUri } : {}),
    external_url: params.metadata.external_url || cleanSite,
    origin_provenance: {
      platform: 'Mint Market',
      site: cleanSite,
      listing_id: params.listingId,
      protocol: 'solana',
      supply: '1 of 1',
      royalty: '0%',
      sha256: params.metadata.origin_provenance?.sha256 || imageSha256,
      storage_state: 'active_r2',
      permanent_image_uri: permanentImageUri,
    },
    properties: {
      category,
      files: [{ uri: permanentImageUri, type: normalizedMime, cdn: true }],
      ...(params.metadata.properties?.creators
        ? { creators: params.metadata.properties.creators }
        : {}),
    },
  };

  const compactJsonBytes = new TextEncoder().encode(JSON.stringify(archivedMetadata));
  const metadataSha256 = await sha256Hex(compactJsonBytes);
  const metadataCid = await computeDeterministicCidV1(compactJsonBytes);
  const permanentMetadataUri = buildIpfsPublicUri(cleanSite, metadataCid, network);

  if (permanentMetadataUri.length > 200) {
    throw new Error('Generated IPFS metadata URI exceeds Metaplex Core 200-byte ceiling.');
  }

  const compressedMeta = await compressPayloadForStorage(compactJsonBytes, 'application/json');

  // 3. Persist compressed CID objects in Cloudflare R2 (`ipfs/{cid}` for mainnet, `devnet/ipfs/{cid}` for devnet) ONLY if not dryRun
  let storedImage = false;
  let storedMeta = false;

  if (!dryRun) {
    const imageKey = buildIpfsObjectKey(imageCid, network);
    const metadataKey = buildIpfsObjectKey(metadataCid, network);

    const existingImageHead = await headR2Object(params.env, imageKey).catch(() => ({
      exists: false,
      size: 0,
      customMetadata: {} as Record<string, string>,
    }));

    storedImage = existingImageHead.exists;
    if (!existingImageHead.exists || existingImageHead.customMetadata['status'] !== 'minted') {
      const putImg = await putCompressedR2Object({
        env: params.env,
        key: imageKey,
        bytes: compressedImage.payload,
        contentType: normalizedMime,
        codec: compressedImage.codec,
        customMetadata: {
          cid: imageCid,
          kind: 'image',
          'listing-id': params.listingId,
          status: statusTag,
          sha256: imageSha256,
          'raw-bytes': String(params.imageBytes.byteLength),
          'stored-bytes': String(compressedImage.storedBytes),
          codec: compressedImage.codec,
        },
      });
      storedImage = putImg.stored;
    }

    const putMeta = await putCompressedR2Object({
      env: params.env,
      key: metadataKey,
      bytes: compressedMeta.payload,
      contentType: 'application/json',
      codec: compressedMeta.codec,
      customMetadata: {
        cid: metadataCid,
        kind: 'metadata',
        'image-cid': imageCid,
        'listing-id': params.listingId,
        status: statusTag,
        sha256: metadataSha256,
        'raw-bytes': String(compactJsonBytes.byteLength),
        'stored-bytes': String(compressedMeta.storedBytes),
        codec: compressedMeta.codec,
      },
    });
    storedMeta = putMeta.stored;
  }

  const totalRawBytes = params.imageBytes.byteLength + compactJsonBytes.byteLength;
  const totalStoredBytes = compressedImage.storedBytes + compressedMeta.storedBytes;
  const savingsPercent =
    totalRawBytes > 0
      ? Math.max(0, Math.round(((totalRawBytes - totalStoredBytes) / totalRawBytes) * 100))
      : 0;

  return {
    imageCid,
    metadataCid,
    permanentImageUri,
    permanentMetadataUri,
    pinnedMetadata: archivedMetadata,
    imageRawBytes: params.imageBytes.byteLength,
    imageStoredBytes: compressedImage.storedBytes,
    imageCodec: compressedImage.codec,
    metadataRawBytes: compactJsonBytes.byteLength,
    metadataStoredBytes: compressedMeta.storedBytes,
    metadataCodec: compressedMeta.codec,
    totalRawBytes,
    totalStoredBytes,
    savingsPercent,
    storedInR2: dryRun ? false : storedImage && storedMeta,
    compressedImagePayload: compressedImage.payload,
    compressedMetadataPayload: compressedMeta.payload,
  };
}

/**
 * Verifies that both permanent IPFS CID objects (image + metadata) for a
 * settled listing are actually present and retrievable from storage.
 *
 * A sale must never be recorded as complete while its permanent archive is
 * missing — the artwork would be sold, marked “Sold”, and have neither a
 * readable image nor readable metadata. The on-chain transaction is
 * irreversible, so we verify the off-chain half before purging staging.
 */
export async function verifyPermanentIpfsArchive(
  env: R2RuntimeEnv,
  params: {
    permanentImageUri?: string;
    permanentMetadataUri?: string;
    network?: SolanaNetworkId;
  }
): Promise<{
  ok: boolean;
  imageOk: boolean;
  metadataOk: boolean;
  imageCid?: string;
  metadataCid?: string;
  reason?: string;
}> {
  const imageCid = extractCidFromIpfsUri(params.permanentImageUri);
  const metaCid = extractCidFromIpfsUri(params.permanentMetadataUri);
  const network: SolanaNetworkId =
    params.network ??
    (detectNetworkFromIpfsUri(params.permanentMetadataUri) === 'devnet' ||
    detectNetworkFromIpfsUri(params.permanentImageUri) === 'devnet'
      ? 'devnet'
      : 'mainnet-beta');

  if (!imageCid || !metaCid) {
    return {
      ok: false,
      imageOk: false,
      metadataOk: false,
      reason:
        'Permanent IPFS addresses could not be resolved. The on-chain mint is confirmed but the archive is still being written.',
    };
  }

  const [imageHead, metaHead] = await Promise.all([
    headR2Object(env, buildIpfsObjectKey(imageCid, network)).catch(() => ({
      exists: false,
      size: 0,
      customMetadata: {} as Record<string, string>,
    })),
    headR2Object(env, buildIpfsObjectKey(metaCid, network)).catch(() => ({
      exists: false,
      size: 0,
      customMetadata: {} as Record<string, string>,
    })),
  ]);

  const imageOk = imageHead.exists;
  const metadataOk = metaHead.exists;

  return {
    ok: imageOk && metadataOk,
    imageOk,
    metadataOk,
    imageCid,
    metadataCid: metaCid,
    ...(imageOk && metadataOk
      ? {}
      : {
          reason: `Permanent archive is incomplete (image ${imageOk ? 'ok' : 'missing'}, metadata ${
            metadataOk ? 'ok' : 'missing'
          }). The on-chain mint is confirmed but storage is still reconciling.`,
        }),
  };
}

/**
 * Promotes `ipfs/{imageCid}` & `ipfs/{metadataCid}` to permanent `status: 'minted'`
 * when settlement completes (and creates them from staging if only staging existed),
 * so temporary `media/...` and `metadata/{listingId}.json` keys can be safely purged.
 */
export async function finalizePermanentIpfsArchiveInR2(params: {
  env: R2RuntimeEnv;
  listingId: string;
  permanentImageUri?: string;
  permanentMetadataUri?: string;
  mediaKey?: string | null;
  inlineImageBytes?: Uint8Array;
  inlineImageMimeType?: string;
  fallbackMetadata?: LazyMintMetadata;
  originSite?: string;
  network?: SolanaNetworkId;
}): Promise<{ permanentImageUri?: string; permanentMetadataUri?: string }> {
  const imageCid = extractCidFromIpfsUri(params.permanentImageUri);
  const metaCid = extractCidFromIpfsUri(params.permanentMetadataUri);
  const network: SolanaNetworkId =
    params.network ??
    (detectNetworkFromIpfsUri(params.permanentMetadataUri) === 'devnet' ||
    detectNetworkFromIpfsUri(params.permanentImageUri) === 'devnet'
      ? 'devnet'
      : 'mainnet-beta');

  // If pre-mint already archived both CID objects in R2, promote metadata tag cleanly
  if (imageCid && metaCid) {
    const imgKey = buildIpfsObjectKey(imageCid, network);
    const metaKey = buildIpfsObjectKey(metaCid, network);
    const [imgObj, metaObj] = await Promise.all([
      getR2Object(params.env, imgKey).catch(() => null),
      getR2Object(params.env, metaKey).catch(() => null),
    ]);
    if (imgObj && metaObj) {
      await Promise.all([
        putCompressedR2Object({
          env: params.env,
          key: imgKey,
          bytes: imgObj.bytes,
          contentType: imgObj.contentType,
          codec: imgObj.contentEncoding === 'gzip' ? 'gzip' : 'none',
          customMetadata: {
            ...imgObj.customMetadata,
            cid: imageCid,
            'listing-id': params.listingId,
            status: 'minted',
            network,
          },
        }),
        putCompressedR2Object({
          env: params.env,
          key: metaKey,
          bytes: metaObj.bytes,
          contentType: 'application/json',
          codec: metaObj.contentEncoding === 'gzip' ? 'gzip' : 'none',
          customMetadata: {
            ...metaObj.customMetadata,
            cid: metaCid,
            'listing-id': params.listingId,
            status: 'minted',
            network,
          },
        }),
      ]).catch(() => undefined);

      const resolvedSite = normalizeCanonicalSiteOrigin(params.originSite || CANONICAL_SITE_ORIGIN);
      return {
        permanentImageUri: buildIpfsPublicUri(resolvedSite, imageCid, network),
        permanentMetadataUri: buildIpfsPublicUri(resolvedSite, metaCid, network),
      };
    }
  }

  // Archive directly from verified inline post-finality bytes (Self-Mint zero pre-storage path)
  if (params.inlineImageBytes && params.inlineImageBytes.byteLength > 0 && params.fallbackMetadata) {
    const res = await archivePreMintIpfsBundleToR2({
      env: params.env,
      listingId: params.listingId,
      imageBytes: params.inlineImageBytes,
      imageMimeType: params.inlineImageMimeType || 'image/png',
      metadata: params.fallbackMetadata,
      originSite: params.originSite,
      lifecycleStatus: 'minted',
      dryRun: false,
      network,
    });
    return {
      permanentImageUri: res.permanentImageUri,
      permanentMetadataUri: res.permanentMetadataUri,
    };
  }

  // Fallback reconstruction from staging media + metadata (Market-Buy finality path)
  if (params.mediaKey && params.fallbackMetadata) {
    const mediaObj = await getR2Object(params.env, params.mediaKey).catch(() => null);
    if (mediaObj) {
      const { gzipDecompressBytes } = await import('./compression');
      const rawBytes =
        mediaObj.contentEncoding === 'gzip'
          ? await gzipDecompressBytes(mediaObj.bytes)
          : mediaObj.bytes;
      const res = await archivePreMintIpfsBundleToR2({
        env: params.env,
        listingId: params.listingId,
        imageBytes: rawBytes,
        imageMimeType: mediaObj.contentType || 'image/png',
        metadata: params.fallbackMetadata,
        originSite: params.originSite,
        lifecycleStatus: 'minted',
        dryRun: false,
        network,
      });
      return {
        permanentImageUri: res.permanentImageUri,
        permanentMetadataUri: res.permanentMetadataUri,
      };
    }
  }

  return {
    permanentImageUri: params.permanentImageUri,
    permanentMetadataUri: params.permanentMetadataUri,
  };
}

/**
 * Purges unminted pending IPFS CID objects on listing cancellation so cancelled
 * listings retain zero bytes inside Cloudflare R2 (`mintmarket`).
 * Never deletes objects marked `status: 'minted'`.
 */
export async function purgeUnmintedIpfsObjectsForListing(params: {
  env: R2RuntimeEnv;
  listingId: string;
  candidateUris?: Array<string | undefined>;
  network?: SolanaNetworkId;
}): Promise<string[]> {
  const keysToDelete: string[] = [];
  for (const uri of params.candidateUris ?? []) {
    const cid = extractCidFromIpfsUri(uri);
    if (!cid) continue;
    const uriNetwork = params.network ?? detectNetworkFromIpfsUri(uri);
    const key = buildIpfsObjectKey(cid, uriNetwork);
    const head = await headR2Object(params.env, key).catch(() => ({
      exists: false,
      size: 0,
      customMetadata: {} as Record<string, string>,
    }));
    if (
      head.exists &&
      head.customMetadata['status'] !== 'minted' &&
      (!head.customMetadata['listing-id'] ||
        head.customMetadata['listing-id'] === params.listingId)
    ) {
      keysToDelete.push(key);
    }
  }

  if (keysToDelete.length === 0) return [];
  const res = await deleteAndVerifyPurgeR2(params.env, keysToDelete);
  return res.purgedKeys;
}
