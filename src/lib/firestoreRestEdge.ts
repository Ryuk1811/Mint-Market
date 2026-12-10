/**
 * Edge- and Node-compatible Firestore REST API reader for dynamic SSR and live XML sitemaps.
 * Uses pure `fetch` with short timeouts so Cloudflare Pages Functions stay well under CPU/latency budgets.
 */

import type {
  CreatorProfile,
  MarketplaceEdition,
  NftType,
} from '../types/marketplace';
import { NFT_TYPE_VALUES } from './lazyMintVoucher';
import {
  extractListingIdPrefixFromSlug,
  getListingSlug,
  matchesListingSlug,
} from './slugs';

const DEFAULT_FIREBASE_PROJECT_ID = 'mintmarket1';
const EDGE_FETCH_TIMEOUT_MS = 3500;
const VALID_NFT_TYPES = new Set<string>(NFT_TYPE_VALUES);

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

  const edition: MarketplaceEdition = {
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
  return edition;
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
  structuredQuery: Record<string, unknown>
): Promise<FirestoreDocument[]> {
  const baseUrl = getFirestoreBaseUrl(projectId);
  const rows = await fetchJsonWithTimeout<Array<{ document?: FirestoreDocument }>>(
    `${baseUrl}:runQuery`,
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

export async function fetchEdgeListings(
  projectId?: string,
  limit: number = 120
): Promise<MarketplaceEdition[]> {
  const docs = await runCollectionQuery(projectId, {
    from: [{ collectionId: 'lazy_listings' }],
    orderBy: [{ field: { fieldPath: 'createdAtIso' }, direction: 'DESCENDING' }],
    limit,
  });

  return docs
    .map(docToMarketplaceEdition)
    .filter(
      (item): item is MarketplaceEdition =>
        item !== null && item.status !== 'cancelled'
    );
}

export async function fetchEdgeListingBySlug(
  projectId: string | undefined,
  rawSlug: string
): Promise<MarketplaceEdition | null> {
  const targetSlug = rawSlug.trim().toLowerCase();
  if (!targetSlug) return null;
  const baseUrl = getFirestoreBaseUrl(projectId);

  // 1. Direct lookup when URL segment is full listing UUID
  if (
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      targetSlug
    )
  ) {
    const direct = await fetchJsonWithTimeout<FirestoreDocument>(
      `${baseUrl}/lazy_listings/${encodeURIComponent(targetSlug)}`
    );
    const parsed = direct ? docToMarketplaceEdition(direct) : null;
    if (parsed && parsed.status !== 'cancelled') return parsed;
  }

  // 2. Indexed query on exact stored `slug` field
  const bySlugDocs = await runCollectionQuery(projectId, {
    from: [{ collectionId: 'lazy_listings' }],
    where: {
      fieldFilter: {
        field: { fieldPath: 'slug' },
        op: 'EQUAL',
        value: { stringValue: targetSlug },
      },
    },
    limit: 2,
  });

  for (const doc of bySlugDocs) {
    const parsed = docToMarketplaceEdition(doc);
    if (parsed && parsed.status !== 'cancelled') return parsed;
  }

  // 3. Fallback scan by ID prefix / derived slug matching
  const prefix = extractListingIdPrefixFromSlug(targetSlug);
  const listings = await fetchEdgeListings(projectId, 160);
  return (
    listings.find(
      (item) =>
        matchesListingSlug(item, targetSlug) ||
        (prefix ? item.id.toLowerCase().startsWith(prefix) : false)
    ) ?? null
  );
}

export async function fetchEdgePublicCreators(
  projectId?: string,
  limit: number = 120
): Promise<CreatorProfile[]> {
  const docs = await runCollectionQuery(projectId, {
    from: [{ collectionId: 'creator_profiles' }],
    where: {
      fieldFilter: {
        field: { fieldPath: 'isPublic' },
        op: 'EQUAL',
        value: { booleanValue: true },
      },
    },
    limit,
  });

  return docs
    .map(docToCreatorProfile)
    .filter((p): p is CreatorProfile => p !== null);
}

export async function fetchEdgeCreatorBySlug(
  projectId: string | undefined,
  rawSlug: string
): Promise<CreatorProfile | null> {
  const normalized = rawSlug.trim().toLowerCase();
  if (!normalized) return null;
  const baseUrl = getFirestoreBaseUrl(projectId);

  // Check creator_slugs lookup doc first for O(1) resolution
  const claimDoc = await fetchJsonWithTimeout<FirestoreDocument>(
    `${baseUrl}/creator_slugs/${encodeURIComponent(normalized)}`
  );
  if (claimDoc?.fields) {
    const claim = decodeFirestoreFields(claimDoc.fields);
    const uid = asString(claim.uid);
    if (uid) {
      const profileDoc = await fetchJsonWithTimeout<FirestoreDocument>(
        `${baseUrl}/creator_profiles/${encodeURIComponent(uid)}`
      );
      const profile = profileDoc ? docToCreatorProfile(profileDoc) : null;
      if (profile && profile.isPublic) return profile;
    }
  }

  // Fallback query directly on creator_profiles.slug
  const docs = await runCollectionQuery(projectId, {
    from: [{ collectionId: 'creator_profiles' }],
    where: {
      fieldFilter: {
        field: { fieldPath: 'slug' },
        op: 'EQUAL',
        value: { stringValue: normalized },
      },
    },
    limit: 2,
  });

  for (const doc of docs) {
    const parsed = docToCreatorProfile(doc);
    if (parsed && parsed.isPublic) return parsed;
  }
  return null;
}

export async function fetchEdgeCreatorPortfolio(
  projectId: string | undefined,
  rawSlug: string
): Promise<{
  profile: CreatorProfile | null;
  listings: MarketplaceEdition[];
  selfMints: MarketplaceEdition[];
}> {
  const profile = await fetchEdgeCreatorBySlug(projectId, rawSlug);
  if (!profile) {
    return { profile: null, listings: [], selfMints: [] };
  }

  const [listingDocs, selfMintDocs] = await Promise.all([
    runCollectionQuery(projectId, {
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
    }),
    runCollectionQuery(projectId, {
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
    }),
  ]);

  const listings = listingDocs
    .map(docToMarketplaceEdition)
    .filter((item): item is MarketplaceEdition => item !== null && item.status !== 'cancelled');
  const selfMints = selfMintDocs
    .map(docToMarketplaceEdition)
    .filter((item): item is MarketplaceEdition => item !== null && item.status !== 'cancelled');

  return { profile, listings, selfMints };
}
