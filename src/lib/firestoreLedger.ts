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
} from 'firebase/firestore';
import { auth, db } from './firebaseClient';
import type { AtomicEventEntry, MarketplaceEdition } from '../types/marketplace';

const LISTINGS_COLLECTION = 'lazy_listings';
const EVENTS_COLLECTION = 'atomic_events';
const USERS_COLLECTION = 'users';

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

export async function persistLazyListing(edition: MarketplaceEdition): Promise<void> {
  // 1. Sync to Cloudflare Pages /api/listings (D1) if available
  if (edition.voucher && edition.metadataPayload && edition.creatorSignatureBase58) {
    try {
      await fetch('/api/listings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          voucher: edition.voucher,
          metadata: {
            name: edition.metadataPayload.name,
            symbol: edition.metadataPayload.symbol,
            description: edition.metadataPayload.description,
            image: edition.metadataPayload.image,
          },
          creatorSignatureBase58: edition.creatorSignatureBase58,
        }),
      });
    } catch {
      // D1 may be unbound in Vite local dev
    }
  }

  // 2. Persist to Firestore `lazy_listings/{id}` when authenticated
  const user = auth.currentUser;
  if (!user) return;

  try {
    await setDoc(doc(db, LISTINGS_COLLECTION, edition.id), {
      ...edition,
      creatorUid: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Firestore listing persistence skipped:', err);
  }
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
    if (err instanceof Error && (err.message.includes('already been minted') || err.message.includes('cancelled') || err.message.includes('Another collector'))) {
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
  }
): Promise<void> {
  // 1. Update D1 if listing UUID matches
  try {
    await fetch('/api/listings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        listingId,
        status: 'minted',
        buyerPubkey: payload.buyerPubkey,
        mintedAssetAddress: payload.mintedAssetAddress,
        mintTxSignature: payload.mintTxSignature,
      }),
    });
  } catch {
    // Ignore when D1 unbound
  }

  // 2. Commit in Firestore
  if (!auth.currentUser) return;
  const ref = doc(db, LISTINGS_COLLECTION, listingId);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) return;
      tx.update(ref, {
        status: 'minted',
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
