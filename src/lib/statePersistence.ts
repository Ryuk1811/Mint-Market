/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Resilient State Persistence, IndexedDB Browser Vault & Non-Destructive Schema Migration Engine
 * Ensures updates, refreshes, and code changes never reset user drafts, view filters,
 * or assume arbitrary numbers/states, while keeping staged Mint Machine media strictly in-browser
 * until explicit Publish or Self Mint.
 */

import type {
  AllowedMediaMime,
  AspectHint,
  AtomicEventEntry,
  CustomMetadataTrait,
  MarketplaceEdition,
  MintStudioConfig,
  NftType,
  UploadedMediaAsset,
} from '../types/marketplace';
import type {
  DateRangeFilter,
  PortfolioStatusFilter,
  SortOption,
  StatusFilter,
} from '../utils/marketplaceLogic';
import { NFT_TYPE_VALUES } from './lazyMintVoucher';
import { getMinListingPriceSol } from './solanaConfig';
import { PURE_MIN_LISTING_PRICE_SOL as MIN_LISTING_PRICE_SOL } from './pricingMath';
import { base64ToBytes, bytesToBase64 } from './e2eeCrypto';

export const STATE_SCHEMA_VERSION = 4;
const STORAGE_KEY = 'mm_persistent_state_v4';
const LEGACY_STORAGE_KEYS = [
  'mm_persistent_state_v3',
  'mm_persistent_state_v2',
  'mm_persistent_state_v1',
  'mm_persistent_state',
] as const;

const IDB_DB_NAME = 'mm_browser_vault';
const IDB_DB_VERSION = 1;
const IDB_STORE_NAME = 'draft_media';
const INLINE_BASE64_STORAGE_LIMIT_CHARS = 300_000;

export interface PersistedMarketFilters {
  selectedTypes: NftType[];
  query: string;
  sortBy: SortOption;
  dateRange: DateRangeFilter;
  statusFilter: StatusFilter;
  verifiedOnly: boolean;
  minPriceSol: number;
  maxPriceCapSol: number;
  unboundedMaxPrice: boolean;
}

export interface PersistedPortfolioState {
  statusFilter: PortfolioStatusFilter;
  searchQuery: string;
}

export const DEFAULT_STUDIO_CONFIG: MintStudioConfig = {
  name: '',
  craftedBy: '',
  nftType: 'Art',
  sidenote: '',
  protocol: 'solana',
  beneficiaryAddress: '',
  priceSol: getMinListingPriceSol(),
  publishMode: 'mintmarket-listing',
  symbol: 'MM1',
  externalUrl: '',
  customTraits: [],
  uploadedMedia: null,
};

export interface PersistedUiPrefs {
  studioOptionalOpen: boolean;
  marketFiltersExpanded: boolean;
  customRpcUrl: string | null;
  highestSequenceSeen: number;
}

export interface PersistedStatePayload {
  version: number;
  studioConfig?: Partial<MintStudioConfig>;
  marketFilters?: PersistedMarketFilters;
  portfolioState?: PersistedPortfolioState;
  uiPrefs?: PersistedUiPrefs;
  cachedAtomicEvents?: AtomicEventEntry[];
  cachedEditions?: MarketplaceEdition[];
  cachedSelfMints?: MarketplaceEdition[];
  pendingBuyEditionId?: string | null;
  savedAtIso?: string;
}

export interface DraftMediaVaultRecord {
  draftMediaId: string;
  bytes: Uint8Array;
  mimeType: AllowedMediaMime;
  fileName: string;
  sha256?: string;
  width: number;
  height: number;
  updatedAtMs: number;
}

export interface LoadedAppState {
  version: number;
  migratedFromVersion: number | null;
  studioConfig: Partial<MintStudioConfig>;
  marketFilters: PersistedMarketFilters;
  portfolioState: PersistedPortfolioState;
  uiPrefs: PersistedUiPrefs;
  cachedAtomicEvents: AtomicEventEntry[];
  cachedEditions: MarketplaceEdition[];
  cachedSelfMints: MarketplaceEdition[];
  pendingBuyEditionId: string | null;
}

const VALID_NFT_TYPE_SET = new Set<string>(NFT_TYPE_VALUES);
const VALID_SORT_SET = new Set<SortOption>(['finest', 'newest', 'price-asc', 'price-desc']);
const VALID_DATE_RANGE_SET = new Set<DateRangeFilter>(['all', '24h', '7d', '30d']);
const VALID_STATUS_SET = new Set<StatusFilter>(['all', 'listed', 'minted']);
const VALID_PORTFOLIO_STATUS_SET = new Set<PortfolioStatusFilter>([
  'all',
  'listed',
  'sold',
  'cancelled',
]);
const VALID_MIME_SET = new Set<AllowedMediaMime>([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/svg+xml',
  'model/gltf-binary',
]);
const VALID_ASPECT_SET = new Set<AspectHint>(['4:3', '3:4', '1:1']);

// In-memory fallback for environments where IndexedDB is unavailable (private windows / SSR / tests)
const memoryDraftVault = new Map<string, DraftMediaVaultRecord>();

function createDefaultMarketFilters(): PersistedMarketFilters {
  return {
    selectedTypes: [],
    query: '',
    sortBy: 'finest',
    dateRange: 'all',
    statusFilter: 'all',
    verifiedOnly: false,
    minPriceSol: getMinListingPriceSol(),
    maxPriceCapSol: 20,
    unboundedMaxPrice: true,
  };
}

function createDefaultPortfolioState(): PersistedPortfolioState {
  return {
    statusFilter: 'all',
    searchQuery: '',
  };
}

function createDefaultUiPrefs(): PersistedUiPrefs {
  return {
    studioOptionalOpen: false,
    marketFiltersExpanded: false,
    customRpcUrl: null,
    highestSequenceSeen: 0,
  };
}

function openDraftVaultDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || typeof window.indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    let settled = false;
    const finish = (db: IDBDatabase | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(db);
    };
    const timer = setTimeout(() => finish(null), 2_500);
    try {
      const req = window.indexedDB.open(IDB_DB_NAME, IDB_DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE_NAME)) {
          db.createObjectStore(IDB_STORE_NAME, { keyPath: 'draftMediaId' });
        }
      };
      req.onsuccess = () => finish(req.result);
      req.onerror = () => finish(null);
      req.onblocked = () => finish(null);
    } catch {
      finish(null);
    }
  });
}

export async function saveDraftMediaToIdb(record: DraftMediaVaultRecord): Promise<void> {
  const safeBytes = new Uint8Array(record.bytes.byteLength);
  safeBytes.set(record.bytes);
  const safeRecord: DraftMediaVaultRecord = {
    ...record,
    bytes: safeBytes,
  };
  memoryDraftVault.set(record.draftMediaId, safeRecord);

  const db = await openDraftVaultDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        db.close();
      } catch {
        // Ignore
      }
      resolve();
    };
    const timer = setTimeout(finish, 2_500);
    try {
      const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
      const store = tx.objectStore(IDB_STORE_NAME);
      store.put(safeRecord);
      tx.oncomplete = finish;
      tx.onerror = finish;
      tx.onabort = finish;
    } catch {
      finish();
    }
  });
}

export async function loadDraftMediaFromIdb(
  draftMediaId: string
): Promise<DraftMediaVaultRecord | null> {
  if (!draftMediaId) return null;
  const memHit = memoryDraftVault.get(draftMediaId);
  if (memHit) return memHit;

  const db = await openDraftVaultDb();
  if (!db) return null;

  return await new Promise<DraftMediaVaultRecord | null>((resolve) => {
    let settled = false;
    const finish = (val: DraftMediaVaultRecord | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        db.close();
      } catch {
        // Ignore
      }
      resolve(val);
    };
    const timer = setTimeout(() => finish(null), 2_500);
    try {
      const tx = db.transaction(IDB_STORE_NAME, 'readonly');
      const store = tx.objectStore(IDB_STORE_NAME);
      const req = store.get(draftMediaId);
      req.onsuccess = () => {
        const result = req.result as DraftMediaVaultRecord | undefined;
        if (!result || !(result.bytes instanceof Uint8Array || ArrayBuffer.isView(result.bytes))) {
          finish(null);
          return;
        }
        const bytes =
          result.bytes instanceof Uint8Array
            ? result.bytes
            : new Uint8Array((result.bytes as ArrayBufferView).buffer);
        const restored: DraftMediaVaultRecord = {
          ...result,
          bytes,
        };
        memoryDraftVault.set(draftMediaId, restored);
        finish(restored);
      };
      req.onerror = () => finish(null);
    } catch {
      finish(null);
    }
  });
}

export async function deleteDraftMediaFromIdb(draftMediaId?: string): Promise<void> {
  if (draftMediaId) {
    memoryDraftVault.delete(draftMediaId);
  } else {
    memoryDraftVault.clear();
  }

  const db = await openDraftVaultDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        db.close();
      } catch {
        // Ignore
      }
      resolve();
    };
    const timer = setTimeout(finish, 2_500);
    try {
      const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
      const store = tx.objectStore(IDB_STORE_NAME);
      if (draftMediaId) {
        store.delete(draftMediaId);
      } else {
        store.clear();
      }
      tx.oncomplete = finish;
      tx.onerror = finish;
      tx.onabort = finish;
    } catch {
      finish();
    }
  });
}

/**
 * Reconstructs a live browser object URL (and dataBase64 fallback) from either
 * in-memory bytes or persisted base64. Eliminates expired blob: URLs across reloads.
 */
export function reconstructMediaBlobUrl(
  media?: UploadedMediaAsset | null,
  overrideBytes?: Uint8Array
): UploadedMediaAsset | null {
  if (!media) return null;

  if (overrideBytes && overrideBytes.byteLength > 0) {
    const copy = new Uint8Array(overrideBytes.byteLength);
    copy.set(overrideBytes);
    const dataBase64 = bytesToBase64(copy);
    if (typeof window !== 'undefined' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      try {
        const blob = new Blob([copy], { type: media.mimeType });
        const liveBlobUrl = URL.createObjectURL(blob);
        return {
          ...media,
          dataBase64,
          localBlobUrl: liveBlobUrl,
          url: liveBlobUrl,
        };
      } catch {
        // Fallback to data URI below
      }
    }
    const dataUri = `data:${media.mimeType};base64,${dataBase64}`;
    return {
      ...media,
      dataBase64,
      localBlobUrl: dataUri,
      url: dataUri,
    };
  }

  if (media.dataBase64) {
    if (typeof window !== 'undefined' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      try {
        const rawBytes = base64ToBytes(media.dataBase64);
        const bytes = new Uint8Array(rawBytes.byteLength);
        bytes.set(rawBytes);
        const blob = new Blob([bytes], { type: media.mimeType });
        const liveBlobUrl = URL.createObjectURL(blob);
        return {
          ...media,
          localBlobUrl: liveBlobUrl,
          url: liveBlobUrl,
        };
      } catch {
        // Fallback to data URI below
      }
    }
    const dataUri = `data:${media.mimeType};base64,${media.dataBase64}`;
    return {
      ...media,
      localBlobUrl: dataUri,
      url: dataUri,
    };
  }

  // Always strip expired blob: URLs when raw bytes aren't available so <img> never renders broken icon
  if (media.url.startsWith('blob:') || media.localBlobUrl?.startsWith('blob:')) {
    return {
      ...media,
      url: media.url.startsWith('blob:') ? '' : media.url,
      localBlobUrl: undefined,
    };
  }

  return media;
}

/**
 * Asynchronously hydrates a draft's live media bytes & object URL from IndexedDB
 * when the browser draft survived an update or reload.
 */
export async function hydrateUploadedMediaFromVault(
  media?: UploadedMediaAsset | null
): Promise<UploadedMediaAsset | null> {
  if (!media) return null;
  if (media.dataBase64 && media.localBlobUrl && !media.localBlobUrl.startsWith('blob:')) {
    return reconstructMediaBlobUrl(media);
  }
  if (media.dataBase64) {
    return reconstructMediaBlobUrl(media);
  }
  if (media.draftMediaId) {
    const idbRecord = await loadDraftMediaFromIdb(media.draftMediaId);
    if (idbRecord && idbRecord.bytes.byteLength > 0) {
      return reconstructMediaBlobUrl(media, idbRecord.bytes);
    }
  }
  return reconstructMediaBlobUrl(media);
}

/**
 * Extracts the highest integer sequence from MM-### codes across editions & selfMints.
 */
export function scanHighestEditionSequence(
  editions: readonly MarketplaceEdition[],
  selfMints: readonly MarketplaceEdition[] = []
): number {
  let highest = 0;
  for (const list of [editions, selfMints]) {
    for (const ed of list) {
      const rawCode = typeof ed?.code === 'string' ? ed.code : '';
      const match = rawCode.match(/MM-(\d+)/i);
      if (match) {
        const parsed = Number.parseInt(match[1], 10);
        if (Number.isFinite(parsed) && parsed > highest) {
          highest = parsed;
        }
      }
    }
  }
  return highest;
}

/**
 * Monotonically derives the next edition sequence number using both all known
 * catalog/self-mint items AND the persisted monotonic sequence watermark.
 * Never resets or regresses across updates, reloads, or empty network responses.
 */
export function computeNextEditionSequence(
  editions: readonly MarketplaceEdition[],
  selfMints: readonly MarketplaceEdition[] = [],
  persistedHighest: number = 0
): number {
  const scanned = scanHighestEditionSequence(editions, selfMints);
  const safePersisted =
    Number.isFinite(persistedHighest) && persistedHighest > 0
      ? Math.floor(persistedHighest)
      : 0;
  const highest = Math.max(scanned, safePersisted, editions.length);
  return highest + 1;
}

/**
 * Applies authoritative cancelled listing ID tombstones across cached editions
 * so deleted listings never resurrect in another browser session — even when
 * the remote active catalog is completely empty (`[]`) — without wiping drafts,
 * filters, preferences, or portfolio history.
 */
export function applyCancelledTombstones(
  existing: readonly MarketplaceEdition[],
  cancelledIds: readonly string[]
): MarketplaceEdition[] {
  if (cancelledIds.length === 0 || existing.length === 0) return [...existing];
  const cancelledSet = new Set(cancelledIds.filter((id) => typeof id === 'string' && id.length > 0));
  if (cancelledSet.size === 0) return [...existing];

  let changed = false;
  const next = existing.map((item) => {
    if (!cancelledSet.has(item.id) || item.status === 'cancelled') {
      return item;
    }
    changed = true;
    return {
      ...item,
      status: 'cancelled' as const,
      storageState: 'purged_cancelled' as const,
    };
  });
  return changed ? next : [...existing];
}

/**
 * Merges incoming server/Firestore editions into existing client state non-destructively,
 * updating known IDs with fresh status while preserving non-stale items.
 */
export function mergeEditionsNonDestructive(
  existing: readonly MarketplaceEdition[],
  incoming: readonly MarketplaceEdition[]
): MarketplaceEdition[] {
  if (incoming.length === 0) return [...existing];
  const mergedMap = new Map<string, MarketplaceEdition>();
  for (const item of existing) {
    if (item && typeof item.id === 'string' && item.id) {
      mergedMap.set(item.id, item);
    }
  }
  for (const item of incoming) {
    if (item && typeof item.id === 'string' && item.id) {
      const prev = mergedMap.get(item.id);
      if (prev) {
        // Never let remote data resurrect a locally-cancelled listing.
        if (prev.status === 'cancelled') {
          continue;
        }
        const cleanIncoming: Partial<MarketplaceEdition> = {};
        for (const [k, v] of Object.entries(item)) {
          if (v !== undefined) {
            (cleanIncoming as Record<string, unknown>)[k] = v;
          }
        }
        mergedMap.set(item.id, { ...prev, ...cleanIncoming } as MarketplaceEdition);
      } else {
        mergedMap.set(item.id, item);
      }
    }
  }
  return Array.from(mergedMap.values()).sort((a, b) => {
    const tsA = Date.parse(a.publishedAtIso || '') || 0;
    const tsB = Date.parse(b.publishedAtIso || '') || 0;
    return tsB - tsA;
  });
}

function sanitizeUploadedMedia(raw: unknown): UploadedMediaAsset | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const mimeType =
    typeof obj.mimeType === 'string' && VALID_MIME_SET.has(obj.mimeType as AllowedMediaMime)
      ? (obj.mimeType as AllowedMediaMime)
      : null;
  if (!mimeType) return null;

  const fileName = typeof obj.fileName === 'string' && obj.fileName.trim() ? obj.fileName.slice(0, 160) : 'artwork';
  const byteSize = typeof obj.byteSize === 'number' && Number.isFinite(obj.byteSize) && obj.byteSize > 0 ? obj.byteSize : 0;
  const width = typeof obj.width === 'number' && Number.isFinite(obj.width) && obj.width >= 0 ? Math.round(obj.width) : 0;
  const height = typeof obj.height === 'number' && Number.isFinite(obj.height) && obj.height >= 0 ? Math.round(obj.height) : 0;
  const aspectRatioLabel =
    typeof obj.aspectRatioLabel === 'string' && obj.aspectRatioLabel.trim()
      ? obj.aspectRatioLabel.slice(0, 24)
      : '1:1';
  const aspectHint =
    typeof obj.aspectHint === 'string' && VALID_ASPECT_SET.has(obj.aspectHint as AspectHint)
      ? (obj.aspectHint as AspectHint)
      : '1:1';

  const rawUrl = typeof obj.url === 'string' ? obj.url : '';
  const dataBase64 =
    typeof obj.dataBase64 === 'string' && obj.dataBase64.length > 0 ? obj.dataBase64 : undefined;
  const draftMediaId =
    typeof obj.draftMediaId === 'string' && obj.draftMediaId.trim() ? obj.draftMediaId : undefined;

  // Drop stale blob: URLs unless we can rebuild them immediately from dataBase64
  const safeRemoteUrl = rawUrl.startsWith('blob:') ? '' : rawUrl;

  const sanitized: UploadedMediaAsset = {
    url: safeRemoteUrl,
    mimeType,
    byteSize,
    width,
    height,
    aspectRatioLabel,
    aspectHint,
    fileName,
    ...(typeof obj.objectKey === 'string' && obj.objectKey ? { objectKey: obj.objectKey } : {}),
    ...(typeof obj.storageBucket === 'string' && obj.storageBucket ? { storageBucket: obj.storageBucket } : {}),
    ...(typeof obj.rawBytes === 'number' && Number.isFinite(obj.rawBytes) ? { rawBytes: obj.rawBytes } : {}),
    ...(typeof obj.storedBytes === 'number' && Number.isFinite(obj.storedBytes) ? { storedBytes: obj.storedBytes } : {}),
    ...(obj.compressionCodec === 'gzip' || obj.compressionCodec === 'none'
      ? { compressionCodec: obj.compressionCodec }
      : {}),
    ...(typeof obj.savingsPercent === 'number' && Number.isFinite(obj.savingsPercent)
      ? { savingsPercent: obj.savingsPercent }
      : {}),
    ...(typeof obj.sha256 === 'string' && obj.sha256 ? { sha256: obj.sha256 } : {}),
    ...(dataBase64 ? { dataBase64 } : {}),
    ...(draftMediaId ? { draftMediaId } : {}),
  };

  // Require either live dataBase64, IndexedDB draft ID, or valid remote URL
  if (!sanitized.dataBase64 && !sanitized.draftMediaId && !sanitized.url) {
    return null;
  }

  return reconstructMediaBlobUrl(sanitized);
}

export function sanitizeStudioConfig(raw: unknown): Partial<MintStudioConfig> {
  if (!raw || typeof raw !== 'object') return {};
  const obj = raw as Record<string, unknown>;
  const out: Partial<MintStudioConfig> = {};

  if (typeof obj.name === 'string') out.name = obj.name.slice(0, 32);
  if (typeof obj.craftedBy === 'string') out.craftedBy = obj.craftedBy.slice(0, 64);
  if (typeof obj.nftType === 'string' && VALID_NFT_TYPE_SET.has(obj.nftType)) {
    out.nftType = obj.nftType as NftType;
  }
  if (typeof obj.sidenote === 'string') out.sidenote = obj.sidenote.slice(0, 1000);
  if (obj.protocol === 'solana') out.protocol = 'solana';
  if (typeof obj.beneficiaryAddress === 'string') {
    out.beneficiaryAddress = obj.beneficiaryAddress.slice(0, 64);
  }
  if (
    typeof obj.priceSol === 'number' &&
    Number.isFinite(obj.priceSol) &&
    obj.priceSol >= getMinListingPriceSol()
  ) {
    out.priceSol = obj.priceSol;
  }
  if (obj.publishMode === 'mintmarket-listing' || obj.publishMode === 'self-mint') {
    out.publishMode = obj.publishMode;
  }
  if (typeof obj.symbol === 'string') out.symbol = obj.symbol.slice(0, 10);
  if (typeof obj.externalUrl === 'string') out.externalUrl = obj.externalUrl.slice(0, 300);

  if (Array.isArray(obj.customTraits)) {
    const cleanTraits: CustomMetadataTrait[] = [];
    for (const item of obj.customTraits.slice(0, 8)) {
      if (item && typeof item === 'object') {
        const rec = item as Record<string, unknown>;
        cleanTraits.push({
          trait_type: typeof rec.trait_type === 'string' ? rec.trait_type.slice(0, 48) : '',
          value: typeof rec.value === 'string' ? rec.value.slice(0, 96) : '',
        });
      }
    }
    out.customTraits = cleanTraits;
  }

  if (obj.uploadedMedia === null) {
    out.uploadedMedia = null;
  } else if (obj.uploadedMedia && typeof obj.uploadedMedia === 'object') {
    out.uploadedMedia = sanitizeUploadedMedia(obj.uploadedMedia);
  }

  return out;
}

export function sanitizeMarketFilters(raw: unknown): PersistedMarketFilters {
  const defaults = createDefaultMarketFilters();
  if (!raw || typeof raw !== 'object') return defaults;
  const obj = raw as Record<string, unknown>;

  const selectedTypes = Array.isArray(obj.selectedTypes)
    ? (obj.selectedTypes.filter(
        (t): t is NftType => typeof t === 'string' && VALID_NFT_TYPE_SET.has(t)
      ) as NftType[])
    : defaults.selectedTypes;

  const query = typeof obj.query === 'string' ? obj.query.slice(0, 120) : defaults.query;
  const sortBy =
    typeof obj.sortBy === 'string' && VALID_SORT_SET.has(obj.sortBy as SortOption)
      ? (obj.sortBy as SortOption)
      : defaults.sortBy;
  const dateRange =
    typeof obj.dateRange === 'string' && VALID_DATE_RANGE_SET.has(obj.dateRange as DateRangeFilter)
      ? (obj.dateRange as DateRangeFilter)
      : defaults.dateRange;
  const statusFilter =
    typeof obj.statusFilter === 'string' && VALID_STATUS_SET.has(obj.statusFilter as StatusFilter)
      ? (obj.statusFilter as StatusFilter)
      : defaults.statusFilter;
  const verifiedOnly =
    typeof obj.verifiedOnly === 'boolean' ? obj.verifiedOnly : defaults.verifiedOnly;
  const minPriceSol =
    typeof obj.minPriceSol === 'number' &&
    Number.isFinite(obj.minPriceSol) &&
    obj.minPriceSol >= getMinListingPriceSol()
      ? obj.minPriceSol
      : defaults.minPriceSol;
  const maxPriceCapSol =
    typeof obj.maxPriceCapSol === 'number' &&
    Number.isFinite(obj.maxPriceCapSol) &&
    obj.maxPriceCapSol >= minPriceSol
      ? obj.maxPriceCapSol
      : Math.max(minPriceSol, defaults.maxPriceCapSol);
  const unboundedMaxPrice =
    typeof obj.unboundedMaxPrice === 'boolean'
      ? obj.unboundedMaxPrice
      : defaults.unboundedMaxPrice;

  return {
    selectedTypes,
    query,
    sortBy,
    dateRange,
    statusFilter,
    verifiedOnly,
    minPriceSol,
    maxPriceCapSol,
    unboundedMaxPrice,
  };
}

export function sanitizePortfolioState(raw: unknown): PersistedPortfolioState {
  const defaults = createDefaultPortfolioState();
  if (!raw || typeof raw !== 'object') return defaults;
  const obj = raw as Record<string, unknown>;

  return {
    statusFilter:
      typeof obj.statusFilter === 'string' &&
      VALID_PORTFOLIO_STATUS_SET.has(obj.statusFilter as PortfolioStatusFilter)
        ? (obj.statusFilter as PortfolioStatusFilter)
        : defaults.statusFilter,
    searchQuery:
      typeof obj.searchQuery === 'string' ? obj.searchQuery.slice(0, 120) : defaults.searchQuery,
  };
}

export function sanitizeUiPrefs(raw: unknown): PersistedUiPrefs {
  const defaults = createDefaultUiPrefs();
  if (!raw || typeof raw !== 'object') return defaults;
  const obj = raw as Record<string, unknown>;

  let customRpcUrl: string | null = null;
  if (typeof obj.customRpcUrl === 'string' && obj.customRpcUrl.trim()) {
    try {
      const parsed = new URL(obj.customRpcUrl.trim());
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        customRpcUrl = parsed.toString();
      }
    } catch {
      customRpcUrl = null;
    }
  }

  return {
    studioOptionalOpen:
      typeof obj.studioOptionalOpen === 'boolean'
        ? obj.studioOptionalOpen
        : defaults.studioOptionalOpen,
    marketFiltersExpanded:
      typeof obj.marketFiltersExpanded === 'boolean'
        ? obj.marketFiltersExpanded
        : defaults.marketFiltersExpanded,
    customRpcUrl,
    highestSequenceSeen:
      typeof obj.highestSequenceSeen === 'number' &&
      Number.isFinite(obj.highestSequenceSeen) &&
      obj.highestSequenceSeen >= 0
        ? Math.floor(obj.highestSequenceSeen)
        : defaults.highestSequenceSeen,
  };
}

function sanitizeCachedEditions(raw: unknown): MarketplaceEdition[] {
  if (!Array.isArray(raw)) return [];
  const valid: MarketplaceEdition[] = [];
  for (const item of raw.slice(0, 80)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Partial<MarketplaceEdition>;
    if (
      typeof rec.id === 'string' &&
      rec.id &&
      typeof rec.title === 'string' &&
      typeof rec.priceSol === 'number' &&
      Number.isFinite(rec.priceSol) &&
      rec.priceSol >= 0 &&
      typeof rec.beneficiaryAddress === 'string' &&
      typeof rec.imageUrl === 'string'
    ) {
      // Never cache broken ephemeral blob URLs across sessions
      if (rec.imageUrl.startsWith('blob:')) continue;
      valid.push(rec as MarketplaceEdition);
    }
  }
  return valid;
}

function sanitizeCachedAtomicEvents(raw: unknown): AtomicEventEntry[] {
  if (!Array.isArray(raw)) return [];
  const valid: AtomicEventEntry[] = [];
  for (const item of raw.slice(0, 60)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Partial<AtomicEventEntry>;
    if (
      typeof rec.id === 'string' &&
      typeof rec.kind === 'string' &&
      typeof rec.stage === 'string' &&
      typeof rec.editionTitle === 'string' &&
      typeof rec.timestampIso === 'string'
    ) {
      valid.push(rec as AtomicEventEntry);
    }
  }
  return valid;
}

/**
 * Migrates any raw state payload (v1, v2, v3, v4, or partial shapes) into the current
 * normalized v4 structure without dropping valid data or assuming arbitrary values.
 */
export function migratePersistedPayload(rawParsed: unknown): LoadedAppState {
  const defaultState: LoadedAppState = {
    version: STATE_SCHEMA_VERSION,
    migratedFromVersion: null,
    studioConfig: {},
    marketFilters: createDefaultMarketFilters(),
    portfolioState: createDefaultPortfolioState(),
    uiPrefs: createDefaultUiPrefs(),
    cachedAtomicEvents: [],
    cachedEditions: [],
    cachedSelfMints: [],
    pendingBuyEditionId: null,
  };

  if (!rawParsed || typeof rawParsed !== 'object') {
    return defaultState;
  }

  const obj = rawParsed as Record<string, unknown>;
  const sourceVersion =
    typeof obj.version === 'number' && Number.isFinite(obj.version) ? obj.version : 1;

  // Migrate legacy flat or v1/v2/v3 keys gracefully
  const rawStudio = obj.studioConfig ?? obj.studio ?? obj.mintStudioConfig;
  const rawFilters = obj.marketFilters ?? obj.filters;
  const rawPortfolio = obj.portfolioState ?? obj.portfolio;
  const rawUiPrefs = obj.uiPrefs ?? obj.prefs;

  const studioConfig = sanitizeStudioConfig(rawStudio);
  const marketFilters = sanitizeMarketFilters(rawFilters);
  const portfolioState = sanitizePortfolioState(rawPortfolio);
  const uiPrefs = sanitizeUiPrefs(rawUiPrefs);
  const cachedEditions = sanitizeCachedEditions(obj.cachedEditions ?? obj.editions);
  const cachedSelfMints = sanitizeCachedEditions(obj.cachedSelfMints ?? obj.selfMints);
  const cachedAtomicEvents = sanitizeCachedAtomicEvents(
    obj.cachedAtomicEvents ?? obj.atomicEvents
  );

  // Preserve monotonic sequence watermark across migrations
  const scannedHighest = scanHighestEditionSequence(cachedEditions, cachedSelfMints);
  uiPrefs.highestSequenceSeen = Math.max(uiPrefs.highestSequenceSeen, scannedHighest);

  const pendingBuyEditionId =
    typeof obj.pendingBuyEditionId === 'string' && obj.pendingBuyEditionId.trim()
      ? obj.pendingBuyEditionId.trim()
      : null;

  return {
    version: STATE_SCHEMA_VERSION,
    migratedFromVersion: sourceVersion !== STATE_SCHEMA_VERSION ? sourceVersion : null,
    studioConfig,
    marketFilters,
    portfolioState,
    uiPrefs,
    cachedAtomicEvents,
    cachedEditions,
    cachedSelfMints,
    pendingBuyEditionId,
  };
}

const IN_FLIGHT_ATOMIC_STAGES = new Set<string>([
  'preparing',
  'locking',
  'simulating',
  'signing',
  'broadcasting',
  'confirming',
]);

/**
 * Reconciles orphaned in-flight atomic events restored from a prior closed/reloaded tab
 * so they never appear perpetually spinning or preparing after a browser refresh.
 */
export function reconcileStaleAtomicEvents(
  events: readonly AtomicEventEntry[]
): AtomicEventEntry[] {
  return events.map((ev) => {
    if (!ev || !IN_FLIGHT_ATOMIC_STAGES.has(ev.stage)) {
      return ev;
    }
    return {
      ...ev,
      stage: 'rolled_back',
      detail: 'Previous attempt did not complete. Ready to try again.',
    };
  });
}

export function loadPersistedAppState(options?: {
  reconcileInFlight?: boolean;
}): LoadedAppState {
  const empty = migratePersistedPayload(null);
  if (typeof window === 'undefined') {
    return empty;
  }

  try {
    let raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      for (const legacyKey of LEGACY_STORAGE_KEYS) {
        const candidate = window.localStorage.getItem(legacyKey);
        if (candidate) {
          raw = candidate;
          break;
        }
      }
    }
    if (!raw) {
      return empty;
    }

    const parsed = JSON.parse(raw) as unknown;
    const migrated = migratePersistedPayload(parsed);
    let needsWrite = migrated.migratedFromVersion !== null;

    if (options?.reconcileInFlight && migrated.cachedAtomicEvents.length > 0) {
      const reconciled = reconcileStaleAtomicEvents(migrated.cachedAtomicEvents);
      const changed = reconciled.some((ev, idx) => ev !== migrated.cachedAtomicEvents[idx]);
      if (changed) {
        migrated.cachedAtomicEvents = reconciled;
        needsWrite = true;
      }
    }

    // Persist upgraded schema or reconciled orphaned events once silently
    if (needsWrite) {
      writeSerializedState(migrated);
    }

    return migrated;
  } catch {
    return empty;
  }
}

function stripTransientFieldsForLocalStorage(
  studioConfig: Partial<MintStudioConfig>
): Partial<MintStudioConfig> {
  const clone: Partial<MintStudioConfig> = { ...studioConfig };
  if (clone.uploadedMedia) {
    const m = { ...clone.uploadedMedia };
    // Never write ephemeral blob: URLs into localStorage
    if (m.localBlobUrl?.startsWith('blob:')) {
      delete m.localBlobUrl;
    }
    if (m.url.startsWith('blob:')) {
      m.url = '';
    }
    // Keep large multi-hundred-KB binary payloads strictly in IndexedDB to prevent quota overflow & typing lag
    if (m.draftMediaId && m.dataBase64 && m.dataBase64.length > INLINE_BASE64_STORAGE_LIMIT_CHARS) {
      delete m.dataBase64;
    }
    clone.uploadedMedia = m;
  }
  return clone;
}

function writeSerializedState(state: {
  studioConfig: Partial<MintStudioConfig>;
  marketFilters: PersistedMarketFilters;
  portfolioState: PersistedPortfolioState;
  uiPrefs: PersistedUiPrefs;
  cachedAtomicEvents: AtomicEventEntry[];
  cachedEditions: MarketplaceEdition[];
  cachedSelfMints: MarketplaceEdition[];
  pendingBuyEditionId: string | null;
}): void {
  if (typeof window === 'undefined') return;
  const payload: PersistedStatePayload = {
    version: STATE_SCHEMA_VERSION,
    studioConfig: stripTransientFieldsForLocalStorage(state.studioConfig),
    marketFilters: state.marketFilters,
    portfolioState: state.portfolioState,
    uiPrefs: state.uiPrefs,
    cachedAtomicEvents: state.cachedAtomicEvents.slice(0, 40),
    cachedEditions: state.cachedEditions.slice(0, 60),
    cachedSelfMints: state.cachedSelfMints.slice(0, 40),
    pendingBuyEditionId: state.pendingBuyEditionId,
    savedAtIso: new Date().toISOString(),
  };

  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // If storage is tight, retry without cached feed arrays so user drafts & prefs NEVER get dropped
    try {
      const compactPayload: PersistedStatePayload = {
        version: STATE_SCHEMA_VERSION,
        studioConfig: stripTransientFieldsForLocalStorage({
          ...state.studioConfig,
          uploadedMedia: state.studioConfig.uploadedMedia
            ? {
                ...state.studioConfig.uploadedMedia,
                dataBase64: undefined,
                localBlobUrl: undefined,
                url: state.studioConfig.uploadedMedia.url.startsWith('blob:')
                  ? ''
                  : state.studioConfig.uploadedMedia.url,
              }
            : null,
        }),
        marketFilters: state.marketFilters,
        portfolioState: state.portfolioState,
        uiPrefs: state.uiPrefs,
        pendingBuyEditionId: state.pendingBuyEditionId,
        savedAtIso: new Date().toISOString(),
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(compactPayload));
    } catch {
      // Storage unavailable (e.g., restricted iframe/incognito)
    }
  }
}

export function savePersistedAppState(params: {
  studioConfig?: Partial<MintStudioConfig>;
  marketFilters?: Partial<PersistedMarketFilters>;
  portfolioState?: Partial<PersistedPortfolioState>;
  uiPrefs?: Partial<PersistedUiPrefs>;
  cachedAtomicEvents?: AtomicEventEntry[];
  cachedEditions?: MarketplaceEdition[];
  cachedSelfMints?: MarketplaceEdition[];
  pendingBuyEditionId?: string | null;
}): void {
  if (typeof window === 'undefined') return;
  const current = loadPersistedAppState();

  const nextEditions = params.cachedEditions ?? current.cachedEditions;
  const nextSelfMints = params.cachedSelfMints ?? current.cachedSelfMints;
  const scannedHighest = scanHighestEditionSequence(nextEditions, nextSelfMints);

  const nextUiPrefs: PersistedUiPrefs = {
    ...current.uiPrefs,
    ...(params.uiPrefs ?? {}),
    highestSequenceSeen: Math.max(
      current.uiPrefs.highestSequenceSeen,
      params.uiPrefs?.highestSequenceSeen ?? 0,
      scannedHighest
    ),
  };

  writeSerializedState({
    studioConfig: params.studioConfig
      ? { ...current.studioConfig, ...params.studioConfig }
      : current.studioConfig,
    marketFilters: params.marketFilters
      ? { ...current.marketFilters, ...params.marketFilters }
      : current.marketFilters,
    portfolioState: params.portfolioState
      ? { ...current.portfolioState, ...params.portfolioState }
      : current.portfolioState,
    uiPrefs: nextUiPrefs,
    cachedAtomicEvents: params.cachedAtomicEvents ?? current.cachedAtomicEvents,
    cachedEditions: nextEditions,
    cachedSelfMints: nextSelfMints,
    pendingBuyEditionId:
      params.pendingBuyEditionId !== undefined
        ? params.pendingBuyEditionId
        : current.pendingBuyEditionId,
  });
}

/**
 * Network-isolated browser cache for editions, self-mints, and atomic events
 * so toggling Mainnet <-> Devnet never flashes or bleeds listings across networks.
 * User studio drafts, filters, preferences, and sequence watermarks remain untouched.
 */
export function loadNetworkScopedCache(network: 'mainnet-beta' | 'devnet'): {
  editions: MarketplaceEdition[];
  selfMints: MarketplaceEdition[];
  atomicEvents: AtomicEventEntry[];
} {
  if (typeof window === 'undefined') {
    return { editions: [], selfMints: [], atomicEvents: [] };
  }
  const key = `mm_network_cache_v1_${network}`;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) {
      if (network === 'mainnet-beta') {
        const legacy = loadPersistedAppState({ reconcileInFlight: true });
        return {
          editions: legacy.cachedEditions,
          selfMints: legacy.cachedSelfMints,
          atomicEvents: legacy.cachedAtomicEvents,
        };
      }
      return { editions: [], selfMints: [], atomicEvents: [] };
    }
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return {
      editions: sanitizeCachedEditions(parsed.editions),
      selfMints: sanitizeCachedEditions(parsed.selfMints),
      atomicEvents: reconcileStaleAtomicEvents(sanitizeCachedAtomicEvents(parsed.atomicEvents)),
    };
  } catch {
    return { editions: [], selfMints: [], atomicEvents: [] };
  }
}

export function saveNetworkScopedCache(
  network: 'mainnet-beta' | 'devnet',
  data: {
    editions: MarketplaceEdition[];
    selfMints: MarketplaceEdition[];
    atomicEvents: AtomicEventEntry[];
  }
): void {
  if (typeof window === 'undefined') return;
  const key = `mm_network_cache_v1_${network}`;
  try {
    window.localStorage.setItem(
      key,
      JSON.stringify({
        editions: data.editions.slice(0, 60),
        selfMints: data.selfMints.slice(0, 40),
        atomicEvents: data.atomicEvents.slice(0, 40),
        savedAtIso: new Date().toISOString(),
      })
    );
  } catch {
    // Storage tight or restricted; never throw
  }
}

/**
 * Resets only the studio draft config & removes its IndexedDB staged artwork
 * upon explicit Reset or "Start New Artwork", leaving all filters, preferences,
 * sequence watermarks, and other state completely intact.
 */
export function clearPersistedStudioDraft(draftMediaId?: string): void {
  void deleteDraftMediaFromIdb(draftMediaId);
  if (typeof window === 'undefined') return;
  const current = loadPersistedAppState();
  writeSerializedState({
    studioConfig: {},
    marketFilters: current.marketFilters,
    portfolioState: current.portfolioState,
    uiPrefs: current.uiPrefs,
    cachedAtomicEvents: current.cachedAtomicEvents,
    cachedEditions: current.cachedEditions,
    cachedSelfMints: current.cachedSelfMints,
    pendingBuyEditionId: current.pendingBuyEditionId,
  });
}
