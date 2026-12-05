import { z } from 'zod';
import type { Env } from '../health';
import { gzipDecompressBytes } from '../../../src/lib/compression';
import {
  CANONICAL_SITE_ORIGIN,
  archivePreMintIpfsBundleToR2,
} from '../../../src/lib/ipfsR2Archive';
import {
  LazyMintMetadataSchema,
  LazyMintVoucherSchema,
  verifyCreatorVoucherSignature,
} from '../../../src/lib/lazyMintVoucher';
import { extractR2KeyFromUrl } from '../../../src/lib/optionBHandoff';
import {
  checkFirestoreSha256Exists,
  checkMarkersAvailableOnChain,
  deriveDeterministicMarkerKeypair,
  derivePlatformCosignerKeypair,
  resolveServerRpcEndpoint,
} from '../../../src/lib/protocolSettlement';
import { getR2Object, putCompressedR2Object, resolveR2Target } from '../../../src/lib/r2Storage';
import { MIN_LISTING_LAMPORTS, NATIVE_MARKER_RENT_LAMPORTS } from '../../../src/lib/solanaConfig';

const PrepareMintSchema = z.object({
  mode: z.enum(['market-buy', 'self-mint']),
  listingId: z.string().uuid(),
  buyerOrCreatorPubkey: z.string().min(32).max(44),
  sha256: z.string().max(128).optional(),
  mediaObjectKey: z.string().max(200).optional(),
  originSite: z.string().url().optional(),
  metadata: LazyMintMetadataSchema,
  voucher: LazyMintVoucherSchema.optional(),
  creatorSignatureBase58: z.string().min(64).max(128).optional(),
});

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const cosignerSecret = env.MARKETPLACE_COSIGNER_SECRET?.trim();
  if (!cosignerSecret) {
    return Response.json(
      { ok: false, error: 'MARKETPLACE_COSIGNER_SECRET is not configured on the server.' },
      { status: 503 }
    );
  }

  const r2Target = resolveR2Target(env);
  if (r2Target.mode === 'unconfigured') {
    return Response.json(
      {
        ok: false,
        error: 'Cloudflare R2 storage (`mintmarket`) is required to archive permanent IPFS CID objects.',
      },
      { status: 503 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const parsed = PrepareMintSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { ok: false, error: 'Invalid prepare-mint payload.', issues: parsed.error.issues },
      { status: 400 }
    );
  }

  const data = parsed.data;
  const projectId = env.FIREBASE_PROJECT_ID || 'mintmarket1';
  const rpcUrl = resolveServerRpcEndpoint(env);
  const sha = data.sha256?.trim().toLowerCase() || data.voucher?.sha256?.trim().toLowerCase() || '';

  if (data.mode === 'market-buy') {
    if (!data.voucher || !data.creatorSignatureBase58) {
      return Response.json(
        { ok: false, error: 'Signed voucher and signature are required for Mint Market purchase.' },
        { status: 400 }
      );
    }
    const sigCheck = await verifyCreatorVoucherSignature(
      data.voucher,
      data.creatorSignatureBase58
    );
    if (!sigCheck.valid) {
      return Response.json(
        { ok: false, error: sigCheck.reason ?? 'Invalid listing voucher signature.' },
        { status: 401 }
      );
    }
    if (data.voucher.priceLamports < MIN_LISTING_LAMPORTS) {
      return Response.json(
        { ok: false, error: 'Listing violates minimum 1.00 SOL floor.' },
        { status: 400 }
      );
    }
  } else if (!sha) {
    return Response.json(
      { ok: false, error: 'Artwork SHA-256 digest is required for Self Mint anti-duplication.' },
      { status: 400 }
    );
  }

  // 1. Firestore deduplication guard
  if (sha) {
    const dupCheck = await checkFirestoreSha256Exists(
      projectId,
      sha,
      data.mode === 'market-buy' ? data.listingId : undefined
    );
    if (dupCheck.duplicate) {
      return Response.json(
        {
          ok: false,
          error:
            dupCheck.status === 'minted'
              ? 'This 1-of-1 artwork has already been minted and permanently locked.'
              : 'This artwork is already active in another Mint Market listing.',
        },
        { status: 409 }
      );
    }
  }

  // 2. Derive deterministic Native Co-Signed Marker & verify availability on Solana Mainnet-Beta
  const markerPubkeys: string[] = [];
  let artworkMarkerPubkey: string | undefined;
  let listingMarkerPubkey: string | undefined;

  if (sha) {
    const artKp = await deriveDeterministicMarkerKeypair(cosignerSecret, 'artwork', sha);
    artworkMarkerPubkey = artKp.publicKey.toBase58();
    markerPubkeys.push(artworkMarkerPubkey);
  } else {
    const listKp = await deriveDeterministicMarkerKeypair(
      cosignerSecret,
      'listing',
      data.listingId
    );
    listingMarkerPubkey = listKp.publicKey.toBase58();
    markerPubkeys.push(listingMarkerPubkey);
  }

  const markerCheck = await checkMarkersAvailableOnChain(rpcUrl, markerPubkeys);
  if (!markerCheck.available) {
    return Response.json(
      {
        ok: false,
        error: `Anti-duplication lock triggered: on-chain Marker (${markerCheck.alreadyClaimedPubkey}) already exists on Solana Mainnet-Beta.`,
      },
      { status: 409 }
    );
  }

  // 3. Read clean >=720p media from Cloudflare R2 & archive compressed deterministic CIDv1 bundle in R2 `ipfs/{cid}`
  const mediaKey =
    data.mediaObjectKey ||
    extractR2KeyFromUrl(data.metadata.image) ||
    extractR2KeyFromUrl(data.metadata.properties?.files?.[0]?.uri);

  if (!mediaKey) {
    return Response.json(
      { ok: false, error: 'Missing R2 mediaObjectKey for CIDv1 archive generation.' },
      { status: 400 }
    );
  }

  const r2Media = await getR2Object(env, mediaKey);
  if (!r2Media) {
    return Response.json(
      { ok: false, error: 'Staging media object was not found in Cloudflare R2.' },
      { status: 404 }
    );
  }

  const rawMediaBytes =
    r2Media.contentEncoding === 'gzip'
      ? await gzipDecompressBytes(r2Media.bytes)
      : r2Media.bytes;

  const originSite = data.originSite || env.SITE_ORIGIN || CANONICAL_SITE_ORIGIN;

  const archived = await archivePreMintIpfsBundleToR2({
    env,
    listingId: data.listingId,
    imageBytes: rawMediaBytes,
    imageMimeType: r2Media.contentType || 'image/png',
    metadata: data.metadata,
    originSite,
    lifecycleStatus: 'pending_finality',
  });

  // Record staged CID references on staging metadata object so aborted checkouts can be purged cleanly on cancel
  if (data.mode === 'market-buy') {
    const stagingMetaKey = `metadata/${data.listingId}.json`;
    const existingMetaObj = await getR2Object(env, stagingMetaKey).catch(() => null);
    if (existingMetaObj) {
      await putCompressedR2Object({
        env,
        key: stagingMetaKey,
        bytes: existingMetaObj.bytes,
        contentType: 'application/json',
        codec: existingMetaObj.contentEncoding === 'gzip' ? 'gzip' : 'none',
        customMetadata: {
          ...existingMetaObj.customMetadata,
          'listing-id': data.listingId,
          'staged-image-cid': archived.imageCid,
          'staged-metadata-cid': archived.metadataCid,
        },
      }).catch(() => undefined);
    }
  }

  const cosignerKp = await derivePlatformCosignerKeypair(cosignerSecret);

  return Response.json({
    ok: true,
    listingId: data.listingId,
    imageCid: archived.imageCid,
    metadataCid: archived.metadataCid,
    permanentImageUri: archived.permanentImageUri,
    permanentMetadataUri: archived.permanentMetadataUri,
    pinnedMetadata: archived.pinnedMetadata,
    compressionStats: {
      rawBytes: archived.totalRawBytes,
      storedBytes: archived.totalStoredBytes,
      savingsPercent: archived.savingsPercent,
      imageCodec: archived.imageCodec,
      metadataCodec: archived.metadataCodec,
    },
    artworkMarkerPubkey,
    listingMarkerPubkey,
    platformCosignerPubkey: cosignerKp.publicKey.toBase58(),
    markerRentLamports: NATIVE_MARKER_RENT_LAMPORTS,
  });
};
