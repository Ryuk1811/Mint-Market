/**
 * Edge- and Node-compatible resilient public catalog reader for dynamic SSR,
 * live XML sitemaps, Image Sitemap, RSS Feed, and Markdown twin endpoints.
 *
 * Uses a multi-tier read fallback so server/edge SEO endpoints stay populated
 * even if Firestore public REST endpoints reject unauthenticated queries:
 *   1. Cloudflare D1 `MINT_MARKET_DB` (if bound)
 *   2. Cloudflare R2 compressed snapshot `seo-cache/catalog.json` (if bound)
 *   3. Google Firestore REST API (with short timeout)
 */

import type {
  CreatorProfile,
  MarketplaceEdition,
  NftType,
} from '../types/marketplace';
import {
  NFT_TYPE_VALUES,
  type LazyMintMetadata,
  type LazyMintVoucher,
} from './lazyMintVoucher';
import { extractR2KeyFromUrl } from './optionBHandoff';
import {
  getFirestoreCollections,
  getR2Namespace,
  type SolanaNetworkId,
} from './networkNamespace';
import { getR2Object, putCompressedR2Object, type R2RuntimeEnv } from './r2Storage';
import { compressPayloadForStorage, gzipDecompressBytes } from './compression';
import {
  extractListingIdPrefixFromSlug,
  getListingSlug,
  matchesListingSlug,
} from './slugs';

const DEFAULT_FIREBASE_PROJECT_ID = 'mintmarket1';
const EDGE_FETCH_TIMEOUT_MS = 3500;
const VALID_NFT_TYPES = new Set<string>(NFT_TYPE_VALUES);
const R2_CATALOG_CACHE_KEY = 'seo-cache/catalog.json';
const R2_CANCELLED_IDS_KEY = 'seo-cache/cancelled-ids.json';
const R2_CREATORS_CACHE_KEY = 'seo-cache/creators.json';

export interface EdgeCatalogEnv extends R2RuntimeEnv {
  FIREBASE_PROJECT_ID?: string;
  FIREBASE_WEB_API_KEY?: string;
  MINT_MARKET_DB?: {
    prepare: (sql: string) => {
      all: <T = unknown>() => Promise<{ results?: T[] }>;
    };
  };
}

type FirestoreValue =
  | { stringValue: string }
  | { integerValue: string }
  | { doubleValue: number }
  | { booleanValue: boolean }
  | { timestampValue: string }
  | { nullValue: null }
  | { arrayValue: { values?: FirestoreValue[] } }
  | { mapValue: { fields?: Record<string, FirestoreValue> } };

interface FirestoreDocument {
  name?: string;
  createTime?: string;
  updateTime?: string;
  fields?: Record<string, FirestoreValue>;
}

function decodeFirestoreValue(val?: FirestoreValue): unknown {
  if (!val || typeof val !== 'object') return undefined;
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('booleanValue' in val) return val.booleanValue;
  if ('timestampValue' in val) return val.timestampValue;
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) {
    return (val.arrayValue.values ?? []).map((item) => decodeFirestoreValue(item));
  }
  if ('mapValue' in val) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val.mapValue.fields ?? {})) {
      out[k] = decodeFirestoreValue(v);
    }
    return out;
  }
  return undefined;
}

function decodeFirestoreFields(
  fields?: Record<string, FirestoreValue>
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!fields) return out;
  for (const [k, v] of Object.entries(fields)) {
    out[k] = decodeFirestoreValue(v);
  }
  return out;
}

function asString(v: unknown, fallback: string = ''): string {
  return typeof v === 'string' ? v : fallback;
}

function asOptString(v: unknown): string | undefined {
  return typeof v === 'string' && v.trim() ? v.trim() : undefined;
}

function asNumber(v: unknown, fallback: number = 0): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function asNftType(v: unknown): NftType {
  if (typeof v === 'string' && VALID_NFT_TYPES.has(v)) {
    return v as NftType;
  }
  return 'Art';
}

function asAllowedMime(v: unknown): MarketplaceEdition['imageMimeType'] {
  if (v === 'image/png' || v === 'image/jpeg' || v === 'image/svg+xml') {
    return v;
  }
  return undefined;
}

function asAspectHint(v: unknown): MarketplaceEdition['aspect'] {
  if (v === '4:3' || v === '3:4' || v === '1:1') return v;
  return '1:1';
}

function asStorageState(v: unknown): MarketplaceEdition['storageState'] {
  if (
    v === 'active_r2' ||
    v === 'purged_sold' ||
    v === 'purged_cancelled' ||
    v === 'uncompressed_seed'
  ) {
    return v;
  }
  return undefined;
}

function asVoucher(v: unknown): LazyMintVoucher | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const rec = v as Record<string, unknown>;
  const listingId = asOptString(rec.listingId);
  const creator = asOptString(rec.creator);
  const beneficiary = asOptString(rec.beneficiary);
  const metadataUri = asOptString(rec.metadataUri);
  const name = asOptString(rec.name);
  const craftedBy = asOptString(rec.craftedBy);
  const nonce = asOptString(rec.nonce);
  const priceLamports = Number(rec.priceLamports ?? 0);
  const expiresAtUnix = Number(rec.expiresAtUnix ?? 0);
  if (
    !listingId ||
    !creator ||
    !beneficiary ||
    !metadataUri ||
    !name ||
    !craftedBy ||
    !nonce ||
    !Number.isFinite(priceLamports) ||
    priceLamports <= 0 ||
    !Number.isFinite(expiresAtUnix) ||
    expiresAtUnix <= 0
  ) {
    return undefined;
  }
  const issuerRole =
    rec.issuerRole === 'platform' || rec.issuerRole === 'creator'
      ? rec.issuerRole
      : undefined;
  return {
    version: 1,
    network: 'mainnet-beta',
    protocol: 'solana',
    listingId,
    creator,
    beneficiary,
    nftType: asNftType(rec.nftType),
    craftedBy,
    metadataUri,
    name,
    priceLamports: Math.round(priceLamports),
    royaltyBps: 0,
    supplyCap: 1,
    nonce,
    expiresAtUnix: Math.round(expiresAtUnix),
    ...(issuerRole ? { issuerRole } : {}),
    ...(asOptString(rec.sha256) ? { sha256: asOptString(rec.sha256) } : {}),
  };
}

export function d1RowToMarketplaceEdition(
  row: Record<string, unknown>
): MarketplaceEdition | null {
  const id = asString(row.listing_id).trim();
  const rawPriceLamports = Number(row.price_lamports ?? 0);
  const priceSol =
    Number.isFinite(rawPriceLamports) && rawPriceLamports > 0
      ? rawPriceLamports / 1_000_000_000
      : 0;
  if (!id || priceSol <= 0) return null;

  let parsedMeta: Partial<LazyMintMetadata> | undefined;
  if (typeof row.metadata_json === 'string' && row.metadata_json.trim()) {
    try {
      parsedMeta = JSON.parse(row.metadata_json) as Partial<LazyMintMetadata>;
    } catch {
      parsedMeta = undefined;
    }
  }

  const title = asString(row.name, asString(parsedMeta?.name)).trim();
  if (!title) return null;

  const craftedByAttr = parsedMeta?.attributes?.find(
    (a) => a.trait_type === 'Crafted By'
  )?.value;
  const nftTypeAttr = parsedMeta?.attributes?.find(
    (a) => a.trait_type === 'Type'
  )?.value;
  const craftedBy =
    typeof craftedByAttr === 'string' && craftedByAttr.trim()
      ? craftedByAttr.trim()
      : 'Independent Artist';
  const nftType = asNftType(nftTypeAttr);

  const creatorPubkey = asOptString(row.creator_pubkey);
  const collectionAddress = asOptString(row.collection_address);
  const metaCreator = asOptString(parsedMeta?.properties?.creators?.[0]?.address);
  const beneficiaryAddress = collectionAddress || metaCreator || creatorPubkey || '';

  const metadataUri = asOptString(row.metadata_uri);
  const nonce = asOptString(row.nonce);
  const expiresAtUnix = Number(row.expires_at_unix ?? 0);
  const creatorSignatureBase58 = asOptString(row.creator_signature);
  const sha256 =
    asOptString(row.sha256) ?? asOptString(parsedMeta?.origin_provenance?.sha256);
  const creatorUid = asOptString(row.creator_uid);
  const creatorSlug = asOptString(row.creator_slug);
  const imageWidth =
    typeof row.image_width === 'number' && row.image_width > 0 ? row.image_width : undefined;
  const imageHeight =
    typeof row.image_height === 'number' && row.image_height > 0 ? row.image_height : undefined;
  const aspect = asAspectHint(row.aspect);
  const artworkMarkerPubkey = asOptString(row.artwork_marker_pubkey);
  const listingMarkerPubkey = asOptString(row.listing_marker_pubkey);

  const permanentImageUri = asOptString(parsedMeta?.origin_provenance?.permanent_image_uri);
  const rawMetaImage = asOptString(parsedMeta?.image) || '';
  const mediaObjectKey = extractR2KeyFromUrl(rawMetaImage) ?? undefined;
  const imageUrl =
    permanentImageUri ||
    (mediaObjectKey ? `/api/storage?key=${encodeURIComponent(mediaObjectKey)}` : rawMetaImage);

  const rawStatus = asString(row.status, 'listed');
  const status: MarketplaceEdition['status'] =
    rawStatus === 'minted' || rawStatus === 'cancelled' || rawStatus === 'settling'
      ? rawStatus
      : 'listed';

  const publishedAtIso = asString(row.created_at, new Date().toISOString());
  const voucher =
    creatorPubkey &&
    beneficiaryAddress &&
    metadataUri &&
    nonce &&
    Number.isFinite(expiresAtUnix) &&
    expiresAtUnix > 0
      ? ({
          version: 1,
          network: 'mainnet-beta',
          protocol: 'solana',
          listingId: id,
          creator: creatorPubkey,
          beneficiary: beneficiaryAddress,
          nftType,
          craftedBy,
          metadataUri,
          name: title,
          priceLamports: Math.round(rawPriceLamports),
          royaltyBps: 0,
          supplyCap: 1,
          nonce,
          expiresAtUnix: Math.round(expiresAtUnix),
          ...(creatorPubkey !== beneficiaryAddress ? { issuerRole: 'platform' as const } : {}),
          ...(sha256 ? { sha256 } : {}),
        } satisfies LazyMintVoucher)
      : undefined;

  return {
    id,
    slug: getListingSlug({ id, title }),
    code: `MM-${id.slice(0, 6).toUpperCase()}`,
    title,
    craftedBy,
    ...(creatorUid ? { creatorUid } : {}),
    ...(creatorSlug ? { creatorSlug } : {}),
    nftType,
    sidenote: asString(parsedMeta?.description),
    priceSol,
    imageUrl,
    permanentImageUri,
    ...(imageWidth ? { imageWidth } : {}),
    ...(imageHeight ? { imageHeight } : {}),
    imageMimeType: asAllowedMime(parsedMeta?.properties?.files?.[0]?.type),
    aspect,
    curatorScore: 80,
    publishedAtIso,
    publishedAtLabel: publishedAtIso.slice(0, 10),
    protocol: 'solana',
    beneficiaryAddress,
    listingMode: 'lazy-voucher',
    status,
    royaltyBps: 0,
    supplyCap: 1,
    creatorPubkey,
    metadataUri,
    voucher,
    creatorSignatureBase58,
    mediaObjectKey,
    metadataObjectKey: `metadata/${id}.json`,
    storageBucket: 'mintmarket',
    storageState:
      status === 'minted'
        ? 'purged_sold'
        : status === 'cancelled'
          ? 'purged_cancelled'
          : 'active_r2',
    sha256,
    ...(artworkMarkerPubkey ? { artworkMarkerPubkey } : {}),
    ...(listingMarkerPubkey ? { listingMarkerPubkey } : {}),
    mintedAssetAddress: asOptString(row.minted_asset_address),
    mintTxSignature: asOptString(row.mint_tx_signature),
    buyerPubkey: asOptString(row.buyer_pubkey),
    updatedAtIso: asOptString(row.minted_at) ?? publishedAtIso,
  };
}

function docToMarketplaceEdition(doc: FirestoreDocument): MarketplaceEdition | null {
  if (!doc.fields) return null;
  const raw = decodeFirestoreFields(doc.fields);
  const docId = doc.name?.split('/').pop() ?? '';
  const id = asString(raw.id, docId);
  const title = asString(raw.title).trim();
  const priceSol = asNumber(raw.priceSol, 0);
  if (!id || !title || priceSol <= 0) return null;

  const slug = asOptString(raw.slug) ?? getListingSlug({ id, title });
  const rawStatus = asString(raw.status, 'listed');
  const status: MarketplaceEdition['status'] =
    rawStatus === 'minted' || rawStatus === 'cancelled' || rawStatus === 'settling'
      ? rawStatus
      : 'listed';

  const publishedAtIso = asString(
    raw.publishedAtIso,
    asString(raw.createdAtIso, doc.createTime ?? new Date().toISOString())
  );
  const voucher = asVoucher(raw.voucher);
  const creatorSignatureBase58 = asOptString(raw.creatorSignatureBase58);
  const mediaObjectKey =
    asOptString(raw.mediaObjectKey) ?? extractR2KeyFromUrl(asOptString(raw.imageUrl)) ?? undefined;
  const permanentImageUri = asOptString(raw.permanentImageUri);
  const rawImageUrl = asString(raw.imageUrl);
  const imageUrl =
    permanentImageUri ||
    rawImageUrl ||
    (mediaObjectKey ? `/api/storage?key=${encodeURIComponent(mediaObjectKey)}` : '');

  return {
    id,
    slug,
    code: asString(raw.code, `MM-${id.slice(0, 6).toUpperCase()}`),
    title,
    craftedBy: asString(raw.craftedBy, 'Independent Artist'),
    creatorUid: asOptString(raw.creatorUid),
    creatorSlug: asOptString(raw.creatorSlug),
    nftType: asNftType(raw.nftType),
    sidenote: asString(raw.sidenote),
    priceSol,
    imageUrl,
    permanentImageUri,
    permanentMetadataUri: asOptString(raw.permanentMetadataUri),
    imageWidth: typeof raw.imageWidth === 'number' ? raw.imageWidth : undefined,
    imageHeight: typeof raw.imageHeight === 'number' ? raw.imageHeight : undefined,
    imageMimeType: asAllowedMime(raw.imageMimeType),
    aspect: asAspectHint(raw.aspect),
    curatorScore: asNumber(raw.curatorScore, 80),
    publishedAtIso,
    publishedAtLabel: asString(raw.publishedAtLabel, publishedAtIso.slice(0, 10)),
    protocol: 'solana',
    beneficiaryAddress: asString(raw.beneficiaryAddress),
    listingMode: raw.listingMode === 'on-chain' ? 'on-chain' : 'lazy-voucher',
    status,
    royaltyBps: 0,
    supplyCap: 1,
    updatedAtIso: asOptString(raw.updatedAtIso) ?? doc.updateTime,
    purgedAtIso: asOptString(raw.purgedAtIso),
    sha256: asOptString(raw.sha256),
    mintedAssetAddress: asOptString(raw.mintedAssetAddress),
    mintTxSignature: asOptString(raw.mintTxSignature),
    buyerPubkey: asOptString(raw.buyerPubkey),
    creatorPubkey: asOptString(raw.creatorPubkey) ?? voucher?.creator,
    metadataUri: asOptString(raw.metadataUri) ?? voucher?.metadataUri,
    voucher,
    creatorSignatureBase58,
    storageBucket: asOptString(raw.storageBucket),
    mediaObjectKey,
    metadataObjectKey: asOptString(raw.metadataObjectKey),
    storageState: asStorageState(raw.storageState),
    artworkMarkerPubkey: asOptString(raw.artworkMarkerPubkey),
    listingMarkerPubkey: asOptString(raw.listingMarkerPubkey),
    selfMintOverheadLamports:
      typeof raw.selfMintOverheadLamports === 'number'
        ? raw.selfMintOverheadLamports
        : undefined,
  };
}

function docToCreatorProfile(doc: FirestoreDocument): CreatorProfile | null {
  if (!doc.fields) return null;
  const raw = decodeFirestoreFields(doc.fields);
  const docId = doc.name?.split('/').pop() ?? '';
  const uid = asString(raw.uid, docId);
  const slug = asString(raw.slug).trim().toLowerCase();
  if (!uid || !slug) return null;

  return {
    uid,
    slug,
    displayName: asString(raw.displayName, `@${slug}`),
    bio: asString(raw.bio),
    walletAddress: asOptString(raw.walletAddress),
    websiteUrl: asOptString(raw.websiteUrl),
    twitterHandle: asOptString(raw.twitterHandle),
    isPublic: typeof raw.isPublic === 'boolean' ? raw.isPublic : true,
    createdAtIso: asString(raw.createdAtIso, doc.createTime ?? new Date().toISOString()),
    updatedAtIso: asString(raw.updatedAtIso, doc.updateTime ?? new Date().toISOString()),
  };
}

async function fetchJsonWithTimeout<T>(url: string, init?: RequestInit): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), EDGE_FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        ...(init?.headers ?? {}),
      },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function getFirestoreBaseUrl(projectId?: string): string {
  const pid = (projectId || DEFAULT_FIREBASE_PROJECT_ID).trim();
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(pid)}/databases/(default)/documents`;
}

async function runCollectionQuery(
  projectId: string | undefined,
  structuredQuery: Record<string, unknown>,
  apiKey?: string
): Promise<FirestoreDocument[]> {
  const baseUrl = getFirestoreBaseUrl(projectId);
  const keySuffix = apiKey?.trim() ? `?key=${encodeURIComponent(apiKey.trim())}` : '';
  const rows = await fetchJsonWithTimeout<Array<{ document?: FirestoreDocument }>>(
    `${baseUrl}:runQuery${keySuffix}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ structuredQuery }),
    }
  );
  if (!Array.isArray(rows)) return [];
  return rows
    .map((r) => r.document)
    .filter((doc): doc is FirestoreDocument => Boolean(doc && doc.fields));
}

async function readR2JsonCache<T>(env: EdgeCatalogEnv, key: string): Promise<T | null> {
  try {
    const obj = await getR2Object(env, key);
    if (!obj) return null;
    const rawBytes =
      obj.contentEncoding === 'gzip' ? await gzipDecompressBytes(obj.bytes) : obj.bytes;
    return JSON.parse(new TextDecoder().decode(rawBytes)) as T;
  } catch {
    return null;
  }
}

export async function upsertEdgeListingSnapshotToR2(
  env: EdgeCatalogEnv,
  listing: MarketplaceEdition,
  explicitNetwork?: SolanaNetworkId
): Promise<void> {
  const network: SolanaNetworkId =
    explicitNetwork ??
    (listing.voucher?.network === 'devnet' ? 'devnet' : 'mainnet-beta');
  const ns = getR2Namespace(network);
  try {
    const current = (await readR2JsonCache<MarketplaceEdition[]>(env, ns.catalogCacheKey)) ?? [];
    const next = current.filter((item) => item.id !== listing.id);
    if (listing.status !== 'cancelled') {
      next.unshift(listing);
    }
    const trimmed = next.slice(0, 250);
    const compressed = await compressPayloadForStorage(
      new TextEncoder().encode(JSON.stringify(trimmed)),
      'application/json'
    );
    await putCompressedR2Object({
      env,
      key: ns.catalogCacheKey,
      bytes: compressed.payload,
      contentType: 'application/json',
      codec: compressed.codec,
      customMetadata: {
        kind: network === 'devnet' ? 'devnet-catalog-cache' : 'seo-catalog-cache',
        network,
        count: String(trimmed.length),
      },
    });

    if (listing.status === 'cancelled') {
      const existingCancelled =
        (await readR2JsonCache<string[]>(env, ns.cancelledIdsCacheKey)) ?? [];
      const mergedCancelled = [
        listing.id,
        ...existingCancelled.filter((id) => typeof id === 'string' && id !== listing.id),
      ].slice(0, 500);
      const compressedCancelled = await compressPayloadForStorage(
        new TextEncoder().encode(JSON.stringify(mergedCancelled)),
        'application/json'
      );
      await putCompressedR2Object({
        env,
        key: ns.cancelledIdsCacheKey,
        bytes: compressedCancelled.payload,
        contentType: 'application/json',
        codec: compressedCancelled.codec,
        customMetadata: {
          kind: network === 'devnet' ? 'devnet-cancelled-tombstones' : 'seo-cancelled-tombstones',
          network,
          count: String(mergedCancelled.length),
        },
      });
    }
    console.log(`[Catalog Cache:${network}] Updated: ${listing.id} (status: ${listing.status}), ${trimmed.length} items`);
  } catch (err) {
    console.error(`[Catalog Cache:${network}] Failed to update ${listing.id}:`, err);
    // Don't throw - cache is eventually consistent
  }
}

/**
 * Returns cancelled listing ID tombstones across R2 and Firestore for the
 * requested network (`mainnet-beta` by default so Mainnet stays isolated).
 */
export async function fetchEdgeCancelledListingIds(
  projectId?: string,
  env?: EdgeCatalogEnv,
  network: SolanaNetworkId = 'mainnet-beta'
): Promise<string[]> {
  const ids = new Set<string>();
  const ns = getR2Namespace(network);
  const collectionId = getFirestoreCollections(network).listings;

  if (env && (env.MINT_MARKET_R2 || env.R2_S3_ENDPOINT)) {
    try {
      const cached = await readR2JsonCache<string[]>(env, ns.cancelledIdsCacheKey);
      if (Array.isArray(cached)) {
        for (const id of cached) {
          if (typeof id === 'string' && id) ids.add(id);
        }
      }
    } catch (err) {
      console.warn(`[Tombstones:${network}] R2 read failed:`, err);
    }
  }

  try {
    const docs = await runCollectionQuery(
      projectId || env?.FIREBASE_PROJECT_ID,
      {
        from: [{ collectionId }],
        where: {
          fieldFilter: {
            field: { fieldPath: 'status' },
            op: 'EQUAL',
            value: { stringValue: 'cancelled' },
          },
        },
        limit: 200,
      },
      env?.FIREBASE_WEB_API_KEY
    );
    for (const doc of docs) {
      const docId =
        typeof doc.fields?.id === 'object' && 'stringValue' in doc.fields.id
          ? doc.fields.id.stringValue
          : doc.name?.split('/').pop();
      if (typeof docId === 'string' && docId) ids.add(docId);
    }
  } catch (err) {
    console.warn(`[Tombstones:${network}] Firestore read failed:`, err);
  }

  return Array.from(ids).slice(0, 500);
}

export async function fetchEdgeListings(
  projectIdOrEnv?: string | EdgeCatalogEnv,
  limit: number = 120,
  optionalEnv?: EdgeCatalogEnv,
  network: SolanaNetworkId = 'mainnet-beta'
): Promise<MarketplaceEdition[]> {
  const env: EdgeCatalogEnv | undefined =
    typeof projectIdOrEnv === 'object' && projectIdOrEnv !== null
      ? projectIdOrEnv
      : optionalEnv;
  const projectId =
    typeof projectIdOrEnv === 'string' ? projectIdOrEnv : env?.FIREBASE_PROJECT_ID;
  const ns = getR2Namespace(network);
  const collectionId = getFirestoreCollections(network).listings;

  // Tier 1: Network-scoped compressed R2 catalog cache (no D1 used)
  if (env && (env.MINT_MARKET_R2 || env.R2_S3_ENDPOINT)) {
    const cached = await readR2JsonCache<MarketplaceEdition[]>(env, ns.catalogCacheKey);
    if (Array.isArray(cached) && cached.length > 0) {
      return cached
        .filter((item) => item && item.status !== 'cancelled')
        .slice(0, limit);
    }
  }

  // Tier 2: Network-scoped Firestore REST API collection
  let docs = await runCollectionQuery(
    projectId,
    {
      from: [{ collectionId }],
      orderBy: [{ field: { fieldPath: 'createdAtIso' }, direction: 'DESCENDING' }],
      limit,
    },
    env?.FIREBASE_WEB_API_KEY
  );

  if (docs.length === 0) {
    docs = await runCollectionQuery(
      projectId,
      {
        from: [{ collectionId }],
        limit,
      },
      env?.FIREBASE_WEB_API_KEY
    );
  }

  return docs
    .map(docToMarketplaceEdition)
    .filter(
      (item): item is MarketplaceEdition =>
        item !== null && item.status !== 'cancelled'
    )
    .sort((a, b) => (Date.parse(b.publishedAtIso || '') || 0) - (Date.parse(a.publishedAtIso || '') || 0));
}

export async function fetchEdgeListingBySlug(
  projectIdOrEnv: string | EdgeCatalogEnv | undefined,
  rawSlug: string,
  optionalEnv?: EdgeCatalogEnv,
  network: SolanaNetworkId = 'mainnet-beta'
): Promise<MarketplaceEdition | null> {
  const env: EdgeCatalogEnv | undefined =
    typeof projectIdOrEnv === 'object' && projectIdOrEnv !== null
      ? projectIdOrEnv
      : optionalEnv;
  const projectId =
    typeof projectIdOrEnv === 'string' ? projectIdOrEnv : env?.FIREBASE_PROJECT_ID;
  const targetSlug = rawSlug.trim().toLowerCase();
  if (!targetSlug) return null;
  const collectionId = getFirestoreCollections(network).listings;

  // Check network-scoped R2 fallback first for fast O(1) lookup
  const cachedListings = await fetchEdgeListings(projectId, 200, env, network);
  const cachedMatch = cachedListings.find(
    (item) =>
      matchesListingSlug(item, targetSlug) ||
      item.id.toLowerCase() === targetSlug
  );
  if (cachedMatch) return cachedMatch;

  const baseUrl = getFirestoreBaseUrl(projectId);
  const keySuffix = env?.FIREBASE_WEB_API_KEY?.trim()
    ? `?key=${encodeURIComponent(env.FIREBASE_WEB_API_KEY.trim())}`
    : '';

  if (
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      targetSlug
    )
  ) {
    const direct = await fetchJsonWithTimeout<FirestoreDocument>(
      `${baseUrl}/${collectionId}/${encodeURIComponent(targetSlug)}${keySuffix}`
    );
    const parsed = direct ? docToMarketplaceEdition(direct) : null;
    if (parsed && parsed.status !== 'cancelled') return parsed;
  }

  const bySlugDocs = await runCollectionQuery(
    projectId,
    {
      from: [{ collectionId }],
      where: {
        fieldFilter: {
          field: { fieldPath: 'slug' },
          op: 'EQUAL',
          value: { stringValue: targetSlug },
        },
      },
      limit: 2,
    },
    env?.FIREBASE_WEB_API_KEY
  );

  for (const doc of bySlugDocs) {
    const parsed = docToMarketplaceEdition(doc);
    if (parsed && parsed.status !== 'cancelled') return parsed;
  }

  const prefix = extractListingIdPrefixFromSlug(targetSlug);
  return (
    cachedListings.find(
      (item) =>
        matchesListingSlug(item, targetSlug) ||
        (prefix ? item.id.toLowerCase().startsWith(prefix) : false)
    ) ?? null
  );
}

export async function fetchEdgePublicCreators(
  projectIdOrEnv?: string | EdgeCatalogEnv,
  limit: number = 120,
  optionalEnv?: EdgeCatalogEnv
): Promise<CreatorProfile[]> {
  const env: EdgeCatalogEnv | undefined =
    typeof projectIdOrEnv === 'object' && projectIdOrEnv !== null
      ? projectIdOrEnv
      : optionalEnv;
  const projectId =
    typeof projectIdOrEnv === 'string' ? projectIdOrEnv : env?.FIREBASE_PROJECT_ID;

  if (env && (env.MINT_MARKET_R2 || env.R2_S3_ENDPOINT)) {
    const cached = await readR2JsonCache<CreatorProfile[]>(env, R2_CREATORS_CACHE_KEY);
    if (Array.isArray(cached) && cached.length > 0) {
      return cached.filter((p) => Boolean(p && p.slug)).slice(0, limit);
    }
  }

  const docs = await runCollectionQuery(
    projectId,
    {
      from: [{ collectionId: 'creator_profiles' }],
      where: {
        fieldFilter: {
          field: { fieldPath: 'isPublic' },
          op: 'EQUAL',
          value: { booleanValue: true },
        },
      },
      limit,
    },
    env?.FIREBASE_WEB_API_KEY
  );

  return docs
    .map(docToCreatorProfile)
    .filter((p): p is CreatorProfile => p !== null);
}

export async function fetchEdgeCreatorBySlug(
  projectIdOrEnv: string | EdgeCatalogEnv | undefined,
  rawSlug: string,
  optionalEnv?: EdgeCatalogEnv
): Promise<CreatorProfile | null> {
  const env: EdgeCatalogEnv | undefined =
    typeof projectIdOrEnv === 'object' && projectIdOrEnv !== null
      ? projectIdOrEnv
      : optionalEnv;
  const projectId =
    typeof projectIdOrEnv === 'string' ? projectIdOrEnv : env?.FIREBASE_PROJECT_ID;
  const normalized = rawSlug.trim().toLowerCase();
  if (!normalized) return null;

  if (env && (env.MINT_MARKET_R2 || env.R2_S3_ENDPOINT)) {
    const cached = await readR2JsonCache<CreatorProfile[]>(env, R2_CREATORS_CACHE_KEY);
    const match = cached?.find((c) => c.slug?.toLowerCase() === normalized);
    if (match && match.isPublic) return match;
  }

  const baseUrl = getFirestoreBaseUrl(projectId);
  const keySuffix = env?.FIREBASE_WEB_API_KEY?.trim()
    ? `?key=${encodeURIComponent(env.FIREBASE_WEB_API_KEY.trim())}`
    : '';

  const claimDoc = await fetchJsonWithTimeout<FirestoreDocument>(
    `${baseUrl}/creator_slugs/${encodeURIComponent(normalized)}${keySuffix}`
  );
  if (claimDoc?.fields) {
    const claim = decodeFirestoreFields(claimDoc.fields);
    const uid = asString(claim.uid);
    if (uid) {
      const profileDoc = await fetchJsonWithTimeout<FirestoreDocument>(
        `${baseUrl}/creator_profiles/${encodeURIComponent(uid)}${keySuffix}`
      );
      const profile = profileDoc ? docToCreatorProfile(profileDoc) : null;
      if (profile && profile.isPublic) return profile;
    }
  }

  const docs = await runCollectionQuery(
    projectId,
    {
      from: [{ collectionId: 'creator_profiles' }],
      where: {
        fieldFilter: {
          field: { fieldPath: 'slug' },
          op: 'EQUAL',
          value: { stringValue: normalized },
        },
      },
      limit: 2,
    },
    env?.FIREBASE_WEB_API_KEY
  );

  for (const doc of docs) {
    const parsed = docToCreatorProfile(doc);
    if (parsed && parsed.isPublic) return parsed;
  }
  return null;
}

export async function fetchEdgeCreatorPortfolio(
  projectIdOrEnv: string | EdgeCatalogEnv | undefined,
  rawSlug: string,
  optionalEnv?: EdgeCatalogEnv
): Promise<{
  profile: CreatorProfile | null;
  listings: MarketplaceEdition[];
  selfMints: MarketplaceEdition[];
}> {
  const env: EdgeCatalogEnv | undefined =
    typeof projectIdOrEnv === 'object' && projectIdOrEnv !== null
      ? projectIdOrEnv
      : optionalEnv;
  const projectId =
    typeof projectIdOrEnv === 'string' ? projectIdOrEnv : env?.FIREBASE_PROJECT_ID;

  const profile = await fetchEdgeCreatorBySlug(projectId, rawSlug, env);
  if (!profile) {
    return { profile: null, listings: [], selfMints: [] };
  }

  const [listingDocs, selfMintDocs] = await Promise.all([
    runCollectionQuery(
      projectId,
      {
        from: [{ collectionId: 'lazy_listings' }],
        where: {
          fieldFilter: {
            field: { fieldPath: 'creatorUid' },
            op: 'EQUAL',
            value: { stringValue: profile.uid },
          },
        },
        orderBy: [{ field: { fieldPath: 'createdAtIso' }, direction: 'DESCENDING' }],
        limit: 80,
      },
      env?.FIREBASE_WEB_API_KEY
    ),
    runCollectionQuery(
      projectId,
      {
        from: [{ collectionId: 'self_mints' }],
        where: {
          fieldFilter: {
            field: { fieldPath: 'creatorUid' },
            op: 'EQUAL',
            value: { stringValue: profile.uid },
          },
        },
        orderBy: [{ field: { fieldPath: 'createdAtIso' }, direction: 'DESCENDING' }],
        limit: 60,
      },
      env?.FIREBASE_WEB_API_KEY
    ),
  ]);

  let listings = listingDocs
    .map(docToMarketplaceEdition)
    .filter((item): item is MarketplaceEdition => item !== null && item.status !== 'cancelled');
  const selfMints = selfMintDocs
    .map(docToMarketplaceEdition)
    .filter((item): item is MarketplaceEdition => item !== null && item.status !== 'cancelled');

  if (listings.length === 0) {
    const cached = await fetchEdgeListings(projectId, 200, env);
    listings = cached.filter(
      (item) =>
        item.creatorUid === profile.uid ||
        item.creatorSlug?.toLowerCase() === profile.slug.toLowerCase()
    );
  }

  return { profile, listings, selfMints };
}
