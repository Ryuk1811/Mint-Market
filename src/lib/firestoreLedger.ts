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
    await setDoc(
      doc(db, USERS_COLLECTION, user.uid),
      {
        verifiedWalletAddress: walletAddress,
        siwsSignature,
        siwsVerifiedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (err) {
    console.warn('Could not persist linked wallet to Firestore user profile:', err);
  }
}

export async function persistLazyListing(
  edition: MarketplaceEdition
): Promise<MarketplaceEdition> {
  const idToken = await getFirebaseIdToken();
  let nextEdition = { ...edition };

  // 1. Sync to Express / Cloudflare Pages /api/listings (stores compressed metadata to R2)
  if (edition.voucher && edition.metadataPayload && edition.creatorSignatureBase58) {
    try {
      const resp = await fetch('/api/listings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        body: JSON.stringify({
          voucher: edition.voucher,
          metadata: edition.metadataPayload,
          creatorSignatureBase58: edition.creatorSignatureBase58,
          mediaObjectKey: edition.mediaObjectKey,
          rawBytes: edition.rawBytes,
          storedBytes: edition.storedBytes,
          compressionCodec: edition.compressionCodec,
          savingsPercent: edition.savingsPercent,
          sha256: edition.sha256,
        }),
      });
      if (resp.ok) {
        const resJson = (await resp.json()) as {
          storageBucket?: string;
          mediaObjectKey?: string;
          metadataObjectKey?: string;
          storageState?: 'active_r2';
        };
        nextEdition = {
          ...nextEdition,
          storageBucket: resJson.storageBucket ?? nextEdition.storageBucket ?? 'mintmarket',
          mediaObjectKey: resJson.mediaObjectKey ?? nextEdition.mediaObjectKey,
          metadataObjectKey: resJson.metadataObjectKey ?? `metadata/${edition.id}.json`,
          storageState: resJson.storageState ?? 'active_r2',
        };
      }
    } catch {
      // Backend may be unreachable offline; Firestore retains client record
    }
  }

  // 2. Persist user ownership & parity metadata to Firestore `lazy_listings/{id}`
  const user = auth.currentUser;
  if (!user) return nextEdition;

  nextEdition.creatorUid = user.uid;

  try {
    await setDoc(doc(db, LISTINGS_COLLECTION, edition.id), {
      ...nextEdition,
      creatorUid: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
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
        throw new Error('This lazy-mint voucher has already been minted on-chain.');
      }
      if (status === 'cancelled') {
        throw new Error('This listing was cancelled by its creator.');
      }
      if (status === 'settling') {
        const settlingAtMs =
          typeof data.settlingAtMs === 'number' ? data.settlingAtMs : Date.now();
        if (Date.now() - settlingAtMs < 90_000 && data.settlingBy !== buyerPubkey) {
          throw new Error('Another collector is currently settling this voucher. Try again shortly.');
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
  }
): Promise<{
  purgedAtIso?: string;
  permanentMetadataUri?: string;
  verifiedGone?: boolean;
}> {
  const idToken = await getFirebaseIdToken();
  let purgedAtIso: string | undefined;
  let permanentMetadataUri: string | undefined;
  let verifiedGone = false;

  // 1. Trigger Option B handoff + complete R2 object purge via /api/listings PATCH
  try {
    const resp = await fetch('/api/listings', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
      },
      body: JSON.stringify({
        listingId,
        status: 'minted',
        buyerPubkey: payload.buyerPubkey,
        mintedAssetAddress: payload.mintedAssetAddress,
        mintTxSignature: payload.mintTxSignature,
        originSite: payload.originSite,
        mediaObjectKey: payload.mediaObjectKey,
      }),
    });
    if (resp.ok) {
      const data = (await resp.json()) as {
        purgedAtIso?: string;
        permanentMetadataUri?: string;
        verifiedGone?: boolean;
      };
      purgedAtIso = data.purgedAtIso;
      permanentMetadataUri = data.permanentMetadataUri;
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

  return { purgedAtIso, permanentMetadataUri, verifiedGone };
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
    throw new Error('Sign in with your account to cancel and purge this listing.');
  }

  const resp = await fetch('/api/listings', {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
    },
    body: JSON.stringify({
      listingId: edition.id,
      status: 'cancelled',
      mediaObjectKey: edition.mediaObjectKey,
      ...(walletProof
        ? {
            cancelMessage: walletProof.message,
            cancelSignatureBase58: walletProof.signatureBase58,
          }
        : {}),
    }),
  });

  const data = (await resp.json()) as {
    ok?: boolean;
    error?: string;
    purgedAtIso?: string;
    purgedKeys?: string[];
    verifiedGone?: boolean;
  };

  if (!resp.ok || !data.ok) {
    throw new Error(data.error || 'Failed to cancel and purge listing from Cloudflare R2.');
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
    const resp = await fetch('/api/listings/parity', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        listings: listings.slice(0, 60).map((item) => ({
          listingId: item.id,
          status: item.status,
          mediaObjectKey: item.mediaObjectKey,
          metadataObjectKey: item.metadataObjectKey,
          imageUrl: item.imageUrl,
        })),
      }),
    });
    if (!resp.ok) {
      return { bucket: null, checks };
    }
    const json = (await resp.json()) as {
      bucket?: R2BucketUsageReport | null;
      checks?: ListingParityItemCheck[];
    };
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
