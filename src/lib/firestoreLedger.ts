/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { auth, db } from './firebaseClient';
import { encryptVaultJson } from './e2eeCrypto';
import { fetchServerSecurityChallenge, secureApiJson } from './secureApiClient';
import type { AtomicEventEntry, MarketplaceEdition } from '../types/marketplace';

const LISTINGS_COLLECTION = 'lazy_listings';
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
 * Mint Machine Mode 1 ("MintMarket Listing"):
 * Strictly Firebase-Auth-only (ZERO Solana wallet connection required, 0 SOL creator gas).
 * Calls POST /api/listings (`mode: 'auth-listing'`) so the server seals the canonical
 * Ed25519 Voucher via `MARKETPLACE_COSIGNER_SECRET`, runs SHA-256 & on-chain Marker checks,
 * stores compressed metadata in Cloudflare R2, and mirrors ownership to Firestore.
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

  const sealedEdition: MarketplaceEdition = {
    ...edition,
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

  // 1. Sync to Express / Cloudflare Pages /api/listings (stores compressed metadata to R2)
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

  try {
    await setDoc(
      doc(db, LISTINGS_COLLECTION, edition.id),
      stripUndefinedFields({
        ...nextEdition,
        creatorUid: user.uid,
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
 * Atomically transitions a Firestore lazy-mint listing from `listed` -> `settling`
 * inside a Firestore transaction to prevent concurrent double-settlement of a 1/1 voucher.
 */
export async function acquireListingSettlementLock(
  listingId: string,
  buyerPubkey: string
): Promise<{ locked: boolean; remoteTracked: boolean }> {
  if (!auth.currentUser) {
    return { locked: true, remoteTracked: false };
  }

  const ref = doc(db, LISTINGS_COLLECTION, listingId);
  try {
    const result = await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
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
      if (status === 'settling') {
        const settlingAtMs =
          typeof data.settlingAtMs === 'number' ? data.settlingAtMs : Date.now();
        if (Date.now() - settlingAtMs < 90_000 && data.settlingBy !== buyerPubkey) {
          throw new Error('Another collector is currently checking out this piece. Try again shortly.');
        }
      }

      tx.update(ref, {
        status: 'settling',
        settlingBy: buyerPubkey,
        settlingAtMs: Date.now(),
        updatedAt: serverTimestamp(),
      });
      return { locked: true, remoteTracked: true };
    });
    return result;
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('already been minted') ||
        err.message.includes('cancelled') ||
        err.message.includes('Another collector'))
    ) {
      throw err;
    }
    return { locked: true, remoteTracked: false };
  }
}

export async function rollbackListingSettlementLock(listingId: string): Promise<void> {
  if (!auth.currentUser) return;
  const ref = doc(db, LISTINGS_COLLECTION, listingId);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) return;
      const data = snap.data() as Record<string, unknown>;
      if (data.status === 'settling') {
        tx.update(ref, {
          status: 'listed',
          settlingBy: null,
          settlingAtMs: null,
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch {
    // Non-fatal rollback cleanup
  }
}

export async function commitListingSettlement(
  listingId: string,
  payload: {
    buyerPubkey: string;
    mintedAssetAddress: string;
    mintTxSignature: string;
    originSite?: string;
    mediaObjectKey?: string;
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

  // 1. Verify Mainnet finality + execute complete R2 object purge via /api/listings PATCH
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
      query(collection(db, LISTINGS_COLLECTION), orderBy('createdAt', 'desc'), limit(40))
    );
    listingsSnap.forEach((docSnap) => {
      const d = docSnap.data() as MarketplaceEdition;
      if (d?.id && d?.title && typeof d.priceSol === 'number') {
        listings.push(d);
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
