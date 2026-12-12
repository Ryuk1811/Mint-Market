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
import { NFT_TYPE_VALUES } from './lazyMintVoucher';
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
    imageUrl: asString(raw.imageUrl),
    permanentImageUri: asOptString(raw.permanentImageUri),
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
    creatorPubkey: asOptString(raw.creatorPubkey),
    metadataUri: asOptString(raw.metadataUri),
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
  listing: MarketplaceEdition
): Promise<void> {
  try {
    const current = (await readR2JsonCache<MarketplaceEdition[]>(env, R2_CATALOG_CACHE_KEY)) ?? [];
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
      key: R2_CATALOG_CACHE_KEY,
      bytes: compressed.payload,
      contentType: 'application/json',
      codec: compressed.codec,
      customMetadata: {
        kind: 'seo-catalog-cache',
        count: String(trimmed.length),
      },
    });
  } catch {
    // Non-fatal SEO cache update
  }
}

export async function fetchEdgeListings(
  projectIdOrEnv?: string | EdgeCatalogEnv,
  limit: number = 120,
  optionalEnv?: EdgeCatalogEnv
): Promise<MarketplaceEdition[]> {
  const env: EdgeCatalogEnv | undefined =
    typeof projectIdOrEnv === 'object' && projectIdOrEnv !== null
      ? projectIdOrEnv
      : optionalEnv;
  const projectId =
    typeof projectIdOrEnv === 'string' ? projectIdOrEnv : env?.FIREBASE_PROJECT_ID;

  // Tier 1: D1 lazy_listings (when bound to functions/schema.sql)
  if (env?.MINT_MARKET_DB) {
    try {
      const rows = await env.MINT_MARKET_DB.prepare(
        `SELECT listing_id, creator_pubkey, name, metadata_uri, metadata_json,
                price_lamports, royalty_bps, status, mint_tx_signature,
                minted_asset_address, created_at
         FROM lazy_listings
         WHERE status != 'cancelled'
         ORDER BY created_at DESC
         LIMIT 200`
      ).all<Record<string, unknown>>();
      const mapped = (rows.results ?? [])
        .map((row): MarketplaceEdition | null => {
          const id = asString(row.listing_id);
          const title = asString(row.name).trim();
          const priceLamports = Number(row.price_lamports ?? 0);
          const priceSol = priceLamports > 0 ? priceLamports / 1e9 : 0;
          if (!id || !title || priceSol <= 0) return null;

          let parsedMeta: Record<string, unknown> = {};
          const rawJson = asString(row.metadata_json);
          if (rawJson) {
            try {
              const p = JSON.parse(rawJson);
              if (p && typeof p === 'object') parsedMeta = p as Record<string, unknown>;
            } catch {
              parsedMeta = {};
            }
          }

          const metaProps =
            parsedMeta.properties && typeof parsedMeta.properties === 'object'
              ? (parsedMeta.properties as Record<string, unknown>)
              : {};
          const attrMedium = Array.isArray(parsedMeta.attributes)
            ? parsedMeta.attributes.find((attr) => {
                if (!attr || typeof attr !== 'object') return false;
                const t = String((attr as Record<string, unknown>).trait_type ?? '').toLowerCase();
                return t === 'medium' || t === 'category';
              })
            : undefined;
          const attrMediumValue =
            attrMedium && typeof attrMedium === 'object'
              ? (attrMedium as Record<string, unknown>).value
              : undefined;

          const createdUnix = Number(row.created_at ?? 0);
          const publishedAtIso =
            Number.isFinite(createdUnix) && createdUnix > 0
              ? new Date(createdUnix * 1000).toISOString()
              : asString(metaProps.publishedAtIso, new Date().toISOString());

          const imageUrl = asString(parsedMeta.image);
          const metadataUri = asOptString(row.metadata_uri);

          return {
            id,
            slug: getListingSlug({ id, title }),
            code: asString(metaProps.code, `MM-${id.slice(0, 6).toUpperCase()}`),
            title,
            craftedBy: asString(metaProps.craftedBy, 'Independent Artist'),
            creatorUid: asOptString(metaProps.creatorUid),
            creatorSlug: asOptString(metaProps.creatorSlug),
            nftType: asNftType(metaProps.nftType ?? attrMediumValue),
            sidenote: asString(parsedMeta.description),
            priceSol,
            imageUrl,
            permanentImageUri: imageUrl || undefined,
            permanentMetadataUri: metadataUri,
            aspect: '1:1',
            curatorScore: 80,
            publishedAtIso,
            publishedAtLabel: publishedAtIso.slice(0, 10),
            protocol: 'solana',
            beneficiaryAddress: asString(row.creator_pubkey),
            listingMode: 'lazy-voucher',
            status: row.status === 'minted' ? 'minted' : 'listed',
            royaltyBps: Number(row.royalty_bps ?? 0),
            supplyCap: 1,
            mintedAssetAddress: asOptString(row.minted_asset_address),
            mintTxSignature: asOptString(row.mint_tx_signature),
          };
        })
        .filter((x): x is MarketplaceEdition => x !== null)
        .slice(0, limit);
      if (mapped.length > 0) return mapped;
    } catch {
      // Fall through to R2 / Firestore
    }
  }

  // Tier 2: Compressed R2 SEO catalog cache (when bound)
  if (env && (env.MINT_MARKET_R2 || env.R2_S3_ENDPOINT)) {
    const cached = await readR2JsonCache<MarketplaceEdition[]>(env, R2_CATALOG_CACHE_KEY);
    if (Array.isArray(cached) && cached.length > 0) {
      return cached
        .filter((item) => item && item.status !== 'cancelled')
        .slice(0, limit);
    }
  }

  // Tier 3: Firestore REST API
  const docs = await runCollectionQuery(
    projectId,
    {
      from: [{ collectionId: 'lazy_listings' }],
      orderBy: [{ field: { fieldPath: 'createdAtIso' }, direction: 'DESCENDING' }],
      limit,
    },
    env?.FIREBASE_WEB_API_KEY
  );

  return docs
    .map(docToMarketplaceEdition)
    .filter(
      (item): item is MarketplaceEdition =>
        item !== null && item.status !== 'cancelled'
    );
}

export async function fetchEdgeListingBySlug(
  projectIdOrEnv: string | EdgeCatalogEnv | undefined,
  rawSlug: string,
  optionalEnv?: EdgeCatalogEnv
): Promise<MarketplaceEdition | null> {
  const env: EdgeCatalogEnv | undefined =
    typeof projectIdOrEnv === 'object' && projectIdOrEnv !== null
      ? projectIdOrEnv
      : optionalEnv;
  const projectId =
    typeof projectIdOrEnv === 'string' ? projectIdOrEnv : env?.FIREBASE_PROJECT_ID;
  const targetSlug = rawSlug.trim().toLowerCase();
  if (!targetSlug) return null;

  // Check D1 / R2 fallback first for fast O(1) lookup without Firestore roundtrip failures
  const cachedListings = await fetchEdgeListings(projectId, 200, env);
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
      `${baseUrl}/lazy_listings/${encodeURIComponent(targetSlug)}${keySuffix}`
    );
    const parsed = direct ? docToMarketplaceEdition(direct) : null;
    if (parsed && parsed.status !== 'cancelled') return parsed;
  }

  const bySlugDocs = await runCollectionQuery(
    projectId,
    {
      from: [{ collectionId: 'lazy_listings' }],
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
