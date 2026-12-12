/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db } from './firebaseClient';
import { encryptVaultJson } from './e2eeCrypto';
import { fetchServerSecurityChallenge, secureApiJson } from './secureApiClient';
import {
  extractListingIdPrefixFromSlug,
  getListingSlug,
  matchesListingSlug,
  validateCreatorSlug,
} from './slugs';
import type {
  AtomicEventEntry,
  CreatorProfile,
  MarketplaceEdition,
} from '../types/marketplace';

const LISTINGS_COLLECTION = 'lazy_listings';
const SELF_MINTS_COLLECTION = 'self_mints';
const CREATOR_PROFILES_COLLECTION = 'creator_profiles';
const CREATOR_SLUGS_COLLECTION = 'creator_slugs';
const EVENTS_COLLECTION = 'atomic_events';
const USERS_COLLECTION = 'users';

export interface ListingParityItemCheck {
  listingId: string;
  r2MediaExists: boolean;
  r2MetaExists: boolean;
  r2MediaBytes: number;
  r2MetaBytes: number;
  parityStatus: 'synced' | 'drift' | 'purged';
}

export interface R2BucketUsageReport {
  mode: 'binding' | 's3' | 'unconfigured';
  bucket: string;
  objectCount: number;
  usedBytes: number;
  capacityBytes: number;
}

export async function getFirebaseIdToken(): Promise<string | undefined> {
  const user = auth.currentUser;
  if (!user) return undefined;
  try {
    return await user.getIdToken();
  } catch {
    return undefined;
  }
}

export async function linkVerifiedWalletToUser(
  walletAddress: string,
  siwsSignature: string
): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  try {
    let encryptedWalletProof = null;
    try {
      encryptedWalletProof = await encryptVaultJson({
        secretMaterial: `USER_WALLET:${user.uid}`,
        contextId: user.uid,
        data: {
          walletAddress,
          siwsSignature,
          verifiedAtIso: new Date().toISOString(),
        },
      });
    } catch {
      encryptedWalletProof = null;
    }

    await setDoc(
      doc(db, USERS_COLLECTION, user.uid),
      {
        verifiedWalletAddress: walletAddress,
        ...(encryptedWalletProof ? { encryptedWalletProof } : { siwsSignature }),
        siwsVerifiedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (err) {
    console.warn('Could not persist linked wallet to Firestore user profile:', err);
  }
}

function stripUndefinedFields<T extends Record<string, unknown>>(obj: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      out[k] = v;
    }
  }
  return out as T;
}

export async function checkSha256DuplicateInFirestore(
  sha256?: string
): Promise<{ duplicate: boolean; status?: string; listingId?: string }> {
  const clean = sha256?.trim().toLowerCase();
  if (!clean) return { duplicate: false };
  try {
    const snap = await getDocs(
      query(collection(db, LISTINGS_COLLECTION), where('sha256', '==', clean), limit(5))
    );
    for (const docSnap of snap.docs) {
      const data = docSnap.data() as Record<string, unknown>;
      const status = String(data.status ?? 'listed');
      if (status !== 'cancelled') {
        return { duplicate: true, status, listingId: docSnap.id };
      }
    }
  } catch {
    // Non-fatal fallback; server /api/upload, /api/listings & /api/mint/prepare enforce full dedup
  }
  return { duplicate: false };
}

export interface PublishAuthOnlyListingResult {
  edition: MarketplaceEdition;
}

/**
 * Mint Market Listing:
 * Account sign-in only (no Solana wallet required, 0 SOL creator fee).
 * Saves verified listing record, checks duplicate artwork hashes, and stores metadata.
 */
export async function publishAuthOnlyListingToBackend(
  edition: MarketplaceEdition
): Promise<MarketplaceEdition> {
  const user = auth.currentUser;
  const idToken = await getFirebaseIdToken();
  if (!user || !idToken) {
    throw new Error('Sign in before publishing a listing.');
  }
  if (!edition.metadataPayload || !edition.metadataUri) {
    throw new Error('Artwork details are incomplete.');
  }

  const resp = await secureApiJson<{
    ok?: boolean;
    error?: string;
    voucher?: MarketplaceEdition['voucher'];
    creatorSignatureBase58?: string;
    creatorPubkey?: string;
    artworkMarkerPubkey?: string;
    listingMarkerPubkey?: string;
    storageBucket?: string;
    mediaObjectKey?: string;
    metadataObjectKey?: string;
    storageState?: 'active_r2';
  }>('/api/listings', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
    body: {
      mode: 'auth-listing',
      listingId: edition.id,
      name: edition.title,
      craftedBy: edition.craftedBy,
      nftType: edition.nftType,
      beneficiaryAddress: edition.beneficiaryAddress,
      priceSol: edition.priceSol,
      metadataUri: edition.metadataUri,
      metadata: edition.metadataPayload,
      mediaObjectKey: edition.mediaObjectKey,
      rawBytes: edition.rawBytes,
      storedBytes: edition.storedBytes,
      compressionCodec: edition.compressionCodec,
      savingsPercent: edition.savingsPercent,
      sha256: edition.sha256,
    },
  });

  const payload = resp.data;

  if (!resp.ok || !payload.ok || !payload.voucher || !payload.creatorSignatureBase58) {
    throw new Error(payload.error || 'Could not publish this listing.');
  }

  const listingSlug = getListingSlug(edition);
  let activeCreatorSlug = edition.creatorSlug;
  if (!activeCreatorSlug) {
    const profile = await fetchCreatorProfileByUid(user.uid).catch(() => null);
    if (profile?.slug) activeCreatorSlug = profile.slug;
  }

  const sealedEdition: MarketplaceEdition = {
    ...edition,
    slug: listingSlug,
    creatorSlug: activeCreatorSlug,
    creatorUid: user.uid,
    creatorPubkey: payload.creatorPubkey ?? payload.voucher.creator,
    voucher: payload.voucher,
    creatorSignatureBase58: payload.creatorSignatureBase58,
    artworkMarkerPubkey: payload.artworkMarkerPubkey,
    listingMarkerPubkey: payload.listingMarkerPubkey,
    storageBucket: payload.storageBucket ?? edition.storageBucket ?? 'mintmarket',
    mediaObjectKey: payload.mediaObjectKey ?? edition.mediaObjectKey,
    metadataObjectKey: payload.metadataObjectKey ?? `metadata/${edition.id}.json`,
    storageState: payload.storageState ?? 'active_r2',
  };

  try {
    await setDoc(
      doc(db, LISTINGS_COLLECTION, sealedEdition.id),
      stripUndefinedFields({
        ...sealedEdition,
        creatorUid: user.uid,
        status: 'listed',
        updatedAtIso: new Date().toISOString(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  } catch (err) {
    console.warn('Firestore Auth-only listing mirror skipped:', err);
  }

  return sealedEdition;
}

export async function persistLazyListing(
  edition: MarketplaceEdition
): Promise<MarketplaceEdition> {
  const idToken = await getFirebaseIdToken();
  let nextEdition = { ...edition };

  // 1. Sync listing record to backend storage
  if (edition.voucher && edition.metadataPayload && edition.creatorSignatureBase58) {
    const resp = await secureApiJson<{
      ok?: boolean;
      error?: string;
      storageBucket?: string;
      mediaObjectKey?: string;
      metadataObjectKey?: string;
      artworkMarkerPubkey?: string;
      listingMarkerPubkey?: string;
      storageState?: 'active_r2';
    }>('/api/listings', {
      method: 'POST',
      headers: idToken ? { Authorization: `Bearer ${idToken}` } : undefined,
      body: {
        mode: 'signed-voucher',
        voucher: edition.voucher,
        metadata: edition.metadataPayload,
        creatorSignatureBase58: edition.creatorSignatureBase58,
        mediaObjectKey: edition.mediaObjectKey,
        rawBytes: edition.rawBytes,
        storedBytes: edition.storedBytes,
        compressionCodec: edition.compressionCodec,
        savingsPercent: edition.savingsPercent,
        sha256: edition.sha256,
      },
    });
    const resJson = resp.data;
    if (!resp.ok) {
      throw new Error(resJson.error || 'Could not save listing.');
    }
    nextEdition = {
      ...nextEdition,
      storageBucket: resJson.storageBucket ?? nextEdition.storageBucket ?? 'mintmarket',
      mediaObjectKey: resJson.mediaObjectKey ?? nextEdition.mediaObjectKey,
      metadataObjectKey: resJson.metadataObjectKey ?? `metadata/${edition.id}.json`,
      artworkMarkerPubkey: resJson.artworkMarkerPubkey ?? nextEdition.artworkMarkerPubkey,
      listingMarkerPubkey: resJson.listingMarkerPubkey ?? nextEdition.listingMarkerPubkey,
      storageState: resJson.storageState ?? 'active_r2',
    };
  }

  // 2. Persist user ownership & parity metadata to Firestore `lazy_listings/{id}`
  const user = auth.currentUser;
  if (!user) return nextEdition;

  nextEdition.creatorUid = user.uid;
  nextEdition.slug = nextEdition.slug || getListingSlug(nextEdition);
  if (!nextEdition.creatorSlug) {
    const profile = await fetchCreatorProfileByUid(user.uid).catch(() => null);
    if (profile?.slug) nextEdition.creatorSlug = profile.slug;
  }

  try {
    await setDoc(
      doc(db, LISTINGS_COLLECTION, edition.id),
      stripUndefinedFields({
        ...nextEdition,
        creatorUid: user.uid,
        updatedAtIso: new Date().toISOString(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  } catch (err) {
    console.warn('Firestore listing persistence skipped:', err);
  }

  return nextEdition;
}

/**
 * Performs a non-mutating check against Firestore `lazy_listings` before signing,
 * so aborted, declined, or errored checkouts write zero state to remote storage.
 * On-chain Marker accounts + Solana consensus guarantee 1-of-1 exclusivity atomically.
 */
export async function acquireListingSettlementLock(
  listingId: string,
  _buyerPubkey: string
): Promise<{ locked: boolean; remoteTracked: boolean }> {
  if (!auth.currentUser) {
    return { locked: true, remoteTracked: false };
  }

  const ref = doc(db, LISTINGS_COLLECTION, listingId);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      return { locked: true, remoteTracked: false };
    }
    const data = snap.data() as Record<string, unknown>;
    const status = String(data.status ?? 'listed');
    if (status === 'minted') {
      throw new Error('This 1-of-1 artwork has already been sold.');
    }
    if (status === 'cancelled') {
      throw new Error('This listing was cancelled by its creator.');
    }
    return { locked: true, remoteTracked: true };
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('already been sold') ||
        err.message.includes('cancelled'))
    ) {
      throw err;
    }
    return { locked: true, remoteTracked: false };
  }
}

export async function rollbackListingSettlementLock(_listingId: string): Promise<void> {
  // Read-only pre-finality gate leaves zero pending locks on cancelled or dropped checkouts.
}

export async function commitListingSettlement(
  listingId: string,
  payload: {
    buyerPubkey: string;
    mintedAssetAddress: string;
    mintTxSignature: string;
    originSite?: string;
    mediaObjectKey?: string;
    imageDataBase64?: string;
    imageMimeType?: 'image/png' | 'image/jpeg' | 'image/svg+xml';
    metadata?: MarketplaceEdition['metadataPayload'];
    originPointerMemo?: string;
    permanentMetadataUri?: string;
    permanentImageUri?: string;
    sha256?: string;
  }
): Promise<{
  purgedAtIso?: string;
  permanentMetadataUri?: string;
  permanentImageUri?: string;
  verifiedGone?: boolean;
}> {
  const idToken = await getFirebaseIdToken();
  let purgedAtIso: string | undefined;
  let permanentMetadataUri: string | undefined = payload.permanentMetadataUri;
  let permanentImageUri: string | undefined = payload.permanentImageUri;
  let verifiedGone = false;

  // 1. Verify confirmed Solana settlement and archive permanent IPFS CID bundle + purge temp staging
  try {
    const resp = await secureApiJson<{
      purgedAtIso?: string;
      permanentMetadataUri?: string;
      permanentImageUri?: string;
      verifiedGone?: boolean;
    }>('/api/listings', {
      method: 'PATCH',
      headers: idToken ? { Authorization: `Bearer ${idToken}` } : undefined,
      body: {
        listingId,
        status: 'minted',
        buyerPubkey: payload.buyerPubkey,
        mintedAssetAddress: payload.mintedAssetAddress,
        mintTxSignature: payload.mintTxSignature,
        originSite: payload.originSite,
        mediaObjectKey: payload.mediaObjectKey,
        ...(payload.imageDataBase64 ? { imageDataBase64: payload.imageDataBase64 } : {}),
        ...(payload.imageMimeType ? { imageMimeType: payload.imageMimeType } : {}),
        ...(payload.metadata ? { metadata: payload.metadata } : {}),
        permanentMetadataUri: payload.permanentMetadataUri,
        permanentImageUri: payload.permanentImageUri,
        sha256: payload.sha256,
      },
    });
    if (resp.ok) {
      const data = resp.data;
      purgedAtIso = data.purgedAtIso;
      permanentMetadataUri = data.permanentMetadataUri ?? permanentMetadataUri;
      permanentImageUri = data.permanentImageUri ?? permanentImageUri;
      verifiedGone = Boolean(data.verifiedGone);
    }
  } catch {
    // Ignore when backend offline
  }

  // 2. Commit sold & purged state to Firestore parity ledger
  if (auth.currentUser) {
    const ref = doc(db, LISTINGS_COLLECTION, listingId);
    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) return;
        tx.update(ref, {
          status: 'minted',
          storageState: 'purged_sold',
          purgedAtIso: purgedAtIso ?? new Date().toISOString(),
          ...(permanentMetadataUri ? { permanentMetadataUri } : {}),
          ...(permanentImageUri ? { permanentImageUri } : {}),
          ...(payload.originPointerMemo ? { originPointerMemo: payload.originPointerMemo } : {}),
          buyerPubkey: payload.buyerPubkey,
          mintedAssetAddress: payload.mintedAssetAddress,
          mintTxSignature: payload.mintTxSignature,
          settlingBy: null,
          settlingAtMs: null,
          minted_at: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
    } catch (err) {
      console.warn('Firestore listing commit skipped:', err);
    }
  }

  return { purgedAtIso, permanentMetadataUri, permanentImageUri, verifiedGone };
}

export async function cancelAndPurgeListing(
  edition: MarketplaceEdition,
  walletProof?: { message: string; signatureBase58: string }
): Promise<{
  ok: boolean;
  purgedAtIso: string;
  purgedKeys: string[];
  verifiedGone: boolean;
}> {
  const idToken = await getFirebaseIdToken();
  if (!idToken && !walletProof) {
    throw new Error('Sign in to cancel this listing.');
  }

  let cancelChallengeToken: string | undefined;
  if (!idToken && walletProof) {
    const ch = await fetchServerSecurityChallenge('cancel');
    if (ch) {
      cancelChallengeToken = ch.challengeToken;
    }
  }

  const resp = await secureApiJson<{
    ok?: boolean;
    error?: string;
    purgedAtIso?: string;
    purgedKeys?: string[];
    verifiedGone?: boolean;
  }>('/api/listings', {
    method: 'PATCH',
    headers: idToken ? { Authorization: `Bearer ${idToken}` } : undefined,
    body: {
      listingId: edition.id,
      status: 'cancelled',
      mediaObjectKey: edition.mediaObjectKey,
      ...(walletProof
        ? {
            cancelMessage: walletProof.message,
            cancelSignatureBase58: walletProof.signatureBase58,
            ...(cancelChallengeToken ? { challengeToken: cancelChallengeToken } : {}),
          }
        : {}),
    },
  });

  const data = resp.data;

  if (!resp.ok || !data.ok) {
    throw new Error(data.error || 'Could not cancel this listing.');
  }

  const purgedAtIso = data.purgedAtIso ?? new Date().toISOString();

  if (auth.currentUser) {
    const ref = doc(db, LISTINGS_COLLECTION, edition.id);
    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) return;
        tx.update(ref, {
          status: 'cancelled',
          storageState: 'purged_cancelled',
          purgedAtIso,
          settlingBy: null,
          settlingAtMs: null,
          updatedAt: serverTimestamp(),
        });
      });
    } catch (err) {
      console.warn('Firestore cancel update skipped:', err);
    }
  }

  return {
    ok: true,
    purgedAtIso,
    purgedKeys: data.purgedKeys ?? [],
    verifiedGone: Boolean(data.verifiedGone),
  };
}

export async function verifyListingsParity(
  listings: readonly MarketplaceEdition[]
): Promise<{
  bucket: R2BucketUsageReport | null;
  checks: Map<string, ListingParityItemCheck>;
}> {
  const idToken = await getFirebaseIdToken();
  const checks = new Map<string, ListingParityItemCheck>();
  if (!idToken || listings.length === 0) {
    return { bucket: null, checks };
  }

  try {
    const resp = await secureApiJson<{
      bucket?: R2BucketUsageReport | null;
      checks?: ListingParityItemCheck[];
    }>('/api/listings/parity', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
      body: {
        listings: listings.slice(0, 60).map((item) => ({
          listingId: item.id,
          status: item.status,
          mediaObjectKey: item.mediaObjectKey,
          metadataObjectKey: item.metadataObjectKey,
          imageUrl: item.imageUrl,
        })),
      },
    });
    if (!resp.ok) {
      return { bucket: null, checks };
    }
    const json = resp.data;
    for (const c of json.checks ?? []) {
      checks.set(c.listingId, c);
    }
    return { bucket: json.bucket ?? null, checks };
  } catch {
    return { bucket: null, checks };
  }
}

export async function fetchCreatorListings(uid: string): Promise<MarketplaceEdition[]> {
  const results: MarketplaceEdition[] = [];
  try {
    const snap = await getDocs(
      query(
        collection(db, LISTINGS_COLLECTION),
        where('creatorUid', '==', uid),
        orderBy('createdAt', 'desc'),
        limit(50)
      )
    );
    snap.forEach((docSnap) => {
      const d = docSnap.data() as MarketplaceEdition;
      if (d?.id && d?.title) {
        results.push(d);
      }
    });
  } catch {
    // Fallback without orderBy index if composite index hasn't been created yet
    try {
      const snap = await getDocs(
        query(collection(db, LISTINGS_COLLECTION), where('creatorUid', '==', uid), limit(50))
      );
      snap.forEach((docSnap) => {
        const d = docSnap.data() as MarketplaceEdition;
        if (d?.id && d?.title) {
          results.push(d);
        }
      });
    } catch {
      // Ignore
    }
  }
  return results;
}

export async function persistAtomicEvent(event: AtomicEventEntry): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  try {
    await setDoc(
      doc(db, EVENTS_COLLECTION, event.id),
      {
        ...event,
        uid: user.uid,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch {
    // Graceful fallback when Firestore permissions or network offline
  }
}

export async function fetchPersistedListingsAndEvents(): Promise<{
  listings: MarketplaceEdition[];
  events: AtomicEventEntry[];
}> {
  const listings: MarketplaceEdition[] = [];
  const events: AtomicEventEntry[] = [];

  try {
    const listingsSnap = await getDocs(
      query(collection(db, LISTINGS_COLLECTION), orderBy('createdAt', 'desc'), limit(60))
    );
    listingsSnap.forEach((docSnap) => {
      const d = docSnap.data() as MarketplaceEdition;
      if (d?.id && d?.title && typeof d.priceSol === 'number') {
        listings.push({
          ...d,
          slug: d.slug || getListingSlug(d),
        });
      }
    });
  } catch {
    // Ignore read errors if rules restrict or offline
  }

  try {
    const eventsSnap = await getDocs(
      query(collection(db, EVENTS_COLLECTION), orderBy('timestampIso', 'desc'), limit(40))
    );
    eventsSnap.forEach((docSnap) => {
      const d = docSnap.data() as AtomicEventEntry;
      if (d?.id && d?.kind && d?.stage) {
        events.push(d);
      }
    });
  } catch {
    // Ignore
  }

  return { listings, events };
}

export async function fetchListingBySlug(slug: string): Promise<MarketplaceEdition | null> {
  const clean = slug.trim().toLowerCase();
  if (!clean) return null;

  try {
    const slugSnap = await getDocs(
      query(collection(db, LISTINGS_COLLECTION), where('slug', '==', clean), limit(1))
    );
    if (!slugSnap.empty) {
      const d = slugSnap.docs[0].data() as MarketplaceEdition;
      return { ...d, slug: d.slug || getListingSlug(d) };
    }

    const prefix = extractListingIdPrefixFromSlug(clean);
    if (prefix && prefix.length === 36) {
      const idSnap = await getDoc(doc(db, LISTINGS_COLLECTION, prefix));
      if (idSnap.exists()) {
        const d = idSnap.data() as MarketplaceEdition;
        return { ...d, slug: d.slug || getListingSlug(d) };
      }
    }

    const recentSnap = await getDocs(
      query(collection(db, LISTINGS_COLLECTION), orderBy('createdAt', 'desc'), limit(60))
    );
    for (const docSnap of recentSnap.docs) {
      const d = docSnap.data() as MarketplaceEdition;
      if (d?.id && d?.title && matchesListingSlug(d, clean)) {
        return { ...d, slug: d.slug || getListingSlug(d) };
      }
    }
  } catch {
    // Fallback gracefully
  }

  // Fallback to active backend listings endpoint
  try {
    const serverResp = await fetch('/api/listings', { cache: 'no-store' });
    if (serverResp.ok) {
      const json = (await serverResp.json()) as {
        listings?: Array<
          MarketplaceEdition & {
            voucher?: {
              listingId?: string;
              name?: string;
              craftedBy?: string;
              nftType?: MarketplaceEdition['nftType'];
              beneficiary?: string;
              creator?: string;
              metadataUri?: string;
              priceLamports?: number;
            };
            metadata?: {
              description?: string;
              image?: string;
            };
            createdAtIso?: string;
          }
        >;
      };
      if (Array.isArray(json?.listings)) {
        for (const rawItem of json.listings) {
          const item: MarketplaceEdition | null =
            rawItem?.id && rawItem?.title
              ? rawItem
              : rawItem?.voucher?.listingId && rawItem?.voucher?.name
                ? {
                    id: rawItem.voucher.listingId,
                    slug: getListingSlug({
                      id: rawItem.voucher.listingId,
                      title: rawItem.voucher.name,
                    }),
                    code: `MM-${rawItem.voucher.listingId.slice(0, 6).toUpperCase()}`,
                    title: rawItem.voucher.name,
                    craftedBy: rawItem.voucher.craftedBy || 'Independent Artist',
                    nftType: rawItem.voucher.nftType || 'Art',
                    sidenote: rawItem.metadata?.description || '',
                    priceSol: (rawItem.voucher.priceLamports ?? 1_000_000_000) / 1_000_000_000,
                    imageUrl: rawItem.metadata?.image || '',
                    aspect: '1:1',
                    publishedAtIso: rawItem.createdAtIso || new Date().toISOString(),
                    publishedAtLabel: (rawItem.createdAtIso || new Date().toISOString()).slice(0, 10),
                    protocol: 'solana',
                    beneficiaryAddress: rawItem.voucher.beneficiary || '',
                    listingMode: 'lazy-voucher',
                    status: rawItem.status || 'listed',
                    royaltyBps: 0,
                    supplyCap: 1,
                    creatorPubkey: rawItem.voucher.creator,
                    metadataUri: rawItem.voucher.metadataUri,
                  }
                : null;

          if (item && matchesListingSlug(item, clean)) {
            return { ...item, slug: item.slug || getListingSlug(item) };
          }
        }
      }
    }
  } catch {
    // Non-fatal
  }

  return null;
}

export async function persistCreatorSelfMint(
  edition: MarketplaceEdition
): Promise<MarketplaceEdition> {
  const user = auth.currentUser;
  if (!user) return edition;

  let creatorSlug = edition.creatorSlug;
  if (!creatorSlug) {
    const profile = await fetchCreatorProfileByUid(user.uid).catch(() => null);
    if (profile?.slug) creatorSlug = profile.slug;
  }

  const record: MarketplaceEdition = {
    ...edition,
    creatorUid: user.uid,
    slug: edition.slug || getListingSlug(edition),
    creatorSlug,
    updatedAtIso: new Date().toISOString(),
  };

  try {
    await setDoc(
      doc(db, SELF_MINTS_COLLECTION, record.id),
      stripUndefinedFields({
        ...record,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  } catch (err) {
    console.warn('Firestore self-mint showcase mirror skipped:', err);
  }

  return record;
}

export async function fetchCreatorSelfMints(uid: string): Promise<MarketplaceEdition[]> {
  const results: MarketplaceEdition[] = [];
  try {
    const snap = await getDocs(
      query(collection(db, SELF_MINTS_COLLECTION), where('creatorUid', '==', uid), limit(50))
    );
    snap.forEach((docSnap) => {
      const d = docSnap.data() as MarketplaceEdition;
      if (d?.id && d?.title) {
        results.push({ ...d, slug: d.slug || getListingSlug(d) });
      }
    });
    results.sort((a, b) => Date.parse(b.publishedAtIso) - Date.parse(a.publishedAtIso));
  } catch {
    // Ignore when unconfigured
  }
  return results;
}

export async function fetchCreatorProfileByUid(uid: string): Promise<CreatorProfile | null> {
  try {
    const snap = await getDoc(doc(db, CREATOR_PROFILES_COLLECTION, uid));
    if (!snap.exists()) return null;
    return snap.data() as CreatorProfile;
  } catch {
    return null;
  }
}

export async function fetchCreatorProfileBySlug(slug: string): Promise<CreatorProfile | null> {
  const check = validateCreatorSlug(slug);
  if (!check.valid) return null;
  try {
    const snap = await getDocs(
      query(
        collection(db, CREATOR_PROFILES_COLLECTION),
        where('slug', '==', check.normalized),
        where('isPublic', '==', true),
        limit(1)
      )
    );
    if (snap.empty) return null;
    return snap.docs[0].data() as CreatorProfile;
  } catch {
    return null;
  }
}

export async function checkCreatorSlugAvailability(
  slug: string,
  currentUid?: string
): Promise<{ available: boolean; normalized: string; reason?: string }> {
  const validation = validateCreatorSlug(slug);
  if (!validation.valid) {
    return { available: false, normalized: validation.normalized, reason: validation.reason };
  }
  try {
    const slugDoc = await getDoc(doc(db, CREATOR_SLUGS_COLLECTION, validation.normalized));
    if (!slugDoc.exists()) {
      return { available: true, normalized: validation.normalized };
    }
    const ownerUid = String((slugDoc.data() as Record<string, unknown>)?.uid ?? '');
    if (currentUid && ownerUid === currentUid) {
      return { available: true, normalized: validation.normalized };
    }
    return {
      available: false,
      normalized: validation.normalized,
      reason: `"/creator/${validation.normalized}" is already claimed by another creator.`,
    };
  } catch {
    return {
      available: false,
      normalized: validation.normalized,
      reason: 'Unable to check handle availability right now.',
    };
  }
}

export async function saveCreatorProfileWithSlug(input: {
  slug: string;
  displayName: string;
  bio: string;
  walletAddress?: string;
  websiteUrl?: string;
  twitterHandle?: string;
  isPublic: boolean;
}): Promise<CreatorProfile> {
  const user = auth.currentUser;
  const idToken = await getFirebaseIdToken();
  if (!user || !idToken) {
    throw new Error('Sign in before configuring your public portfolio link.');
  }

  const slugCheck = validateCreatorSlug(input.slug);
  if (!slugCheck.valid) {
    throw new Error(slugCheck.reason ?? 'Invalid public portfolio handle.');
  }

  const cleanName = input.displayName.trim().slice(0, 64);
  if (!cleanName) {
    throw new Error('Enter a display name for your public portfolio.');
  }

  const cleanBio = input.bio.trim().slice(0, 320);
  const cleanWebsite = input.websiteUrl?.trim().slice(0, 200) ?? '';
  if (cleanWebsite && !/^https?:\/\//i.test(cleanWebsite)) {
    throw new Error('Website URL must start with https:// or http://');
  }
  const cleanTwitter = input.twitterHandle?.trim().replace(/^@+/, '').slice(0, 32) ?? '';
  const cleanWallet = input.walletAddress?.trim().slice(0, 44) ?? '';
  const nowIso = new Date().toISOString();

  const savedProfile = await runTransaction(db, async (tx) => {
    const profileRef = doc(db, CREATOR_PROFILES_COLLECTION, user.uid);
    const profileSnap = await tx.get(profileRef);
    const existing = profileSnap.exists() ? (profileSnap.data() as CreatorProfile) : null;
    const oldSlug = existing?.slug?.toLowerCase();
    const newSlug = slugCheck.normalized;

    const newSlugRef = doc(db, CREATOR_SLUGS_COLLECTION, newSlug);
    const newSlugSnap = await tx.get(newSlugRef);
    if (newSlugSnap.exists()) {
      const claimedUid = String((newSlugSnap.data() as Record<string, unknown>)?.uid ?? '');
      if (claimedUid !== user.uid) {
        throw new Error(`"/creator/${newSlug}" is already taken. Choose another handle.`);
      }
    }

    if (oldSlug && oldSlug !== newSlug) {
      const oldSlugRef = doc(db, CREATOR_SLUGS_COLLECTION, oldSlug);
      tx.delete(oldSlugRef);
    }

    if (!newSlugSnap.exists()) {
      tx.set(newSlugRef, {
        slug: newSlug,
        uid: user.uid,
        updatedAt: serverTimestamp(),
      });
    }

    const nextProfile: CreatorProfile = {
      uid: user.uid,
      slug: newSlug,
      displayName: cleanName,
      bio: cleanBio,
      ...(cleanWallet ? { walletAddress: cleanWallet } : {}),
      ...(cleanWebsite ? { websiteUrl: cleanWebsite } : {}),
      ...(cleanTwitter ? { twitterHandle: cleanTwitter } : {}),
      isPublic: input.isPublic,
      createdAtIso: existing?.createdAtIso ?? nowIso,
      updatedAtIso: nowIso,
    };

    tx.set(profileRef, {
      ...stripUndefinedFields(nextProfile as unknown as Record<string, unknown>),
      updatedAt: serverTimestamp(),
    });

    return nextProfile;
  });

  // Propagate updated creatorSlug to the creator's live/past listings and self-mints
  try {
    const [mineListings, mineSelfMints] = await Promise.all([
      getDocs(query(collection(db, LISTINGS_COLLECTION), where('creatorUid', '==', user.uid), limit(50))),
      getDocs(query(collection(db, SELF_MINTS_COLLECTION), where('creatorUid', '==', user.uid), limit(50))),
    ]);
    const batch = writeBatch(db);
    let writeCount = 0;
    mineListings.forEach((docSnap) => {
      const data = docSnap.data() as Record<string, unknown>;
      if (data.status !== 'minted' && data.status !== 'cancelled' && data.creatorSlug !== savedProfile.slug) {
        batch.update(docSnap.ref, { creatorSlug: savedProfile.slug });
        writeCount += 1;
      }
    });
    mineSelfMints.forEach((docSnap) => {
      const data = docSnap.data() as Record<string, unknown>;
      if (data.creatorSlug !== savedProfile.slug) {
        batch.update(docSnap.ref, { creatorSlug: savedProfile.slug });
        writeCount += 1;
      }
    });
    if (writeCount > 0) {
      await batch.commit();
    }
  } catch {
    // Non-fatal propagation
  }

  // Trigger IndexNow notification via backend webhook when profile is public
  if (savedProfile.isPublic) {
    void secureApiJson('/api/indexnow', {
      method: 'POST',
      headers: { Authorization: `Bearer ${idToken}` },
      body: {
        urls: [`/creator/${savedProfile.slug}`, '/sitemap-creators.xml'],
      },
    }).catch(() => undefined);
  }

  return savedProfile;
}

export async function fetchPublicCreatorPortfolioData(slug: string): Promise<{
  profile: CreatorProfile | null;
  listings: MarketplaceEdition[];
  selfMints: MarketplaceEdition[];
}> {
  const profile = await fetchCreatorProfileBySlug(slug);
  if (!profile) {
    return { profile: null, listings: [], selfMints: [] };
  }
  const [listings, selfMints] = await Promise.all([
    fetchCreatorListings(profile.uid),
    fetchCreatorSelfMints(profile.uid),
  ]);
  return {
    profile,
    listings: listings.filter((item) => item.status !== 'cancelled'),
    selfMints,
  };
}
