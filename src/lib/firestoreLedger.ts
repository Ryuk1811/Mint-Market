/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit as firestoreLimit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db } from './firebaseClient';
import { getDevnetMode, getNetwork } from './devnetState';
import { getFirestoreCollections } from './networkNamespace';
import { encryptVaultJson } from './e2eeCrypto';
import { fetchServerSecurityChallenge, secureApiJson } from './secureApiClient';
import {
  extractListingIdPrefixFromSlug,
  getListingSlug,
  matchesListingSlug,
  validateCreatorSlug,
} from './slugs';
import type {
  AllowedMediaMime,
  AtomicEventEntry,
  CreatorProfile,
  MarketplaceEdition,
} from '../types/marketplace';

const activeListingsCollection = () => getFirestoreCollections(getNetwork()).listings;
const activeSelfMintsCollection = () => getFirestoreCollections(getNetwork()).selfMints;
const activeEventsCollection = () => getFirestoreCollections(getNetwork()).atomicEvents;
const CREATOR_PROFILES_COLLECTION = 'creator_profiles';
const CREATOR_SLUGS_COLLECTION = 'creator_slugs';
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

async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  fallbackValue: T
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((resolve) => {
        timer = setTimeout(() => resolve(fallbackValue), timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export async function getFirebaseIdToken(): Promise<string | undefined> {
  const user = auth.currentUser;
  if (!user) return undefined;
  try {
    return await withTimeout(user.getIdToken(), 2_500, undefined);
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
    const snap = await withTimeout(
      getDocs(
        query(collection(db, activeListingsCollection()), where('sha256', '==', clean), firestoreLimit(5))
      ),
      2_500,
      null
    );
    if (!snap) return { duplicate: false };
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

  let activeCreatorSlug = edition.creatorSlug?.trim() || undefined;
  if (!activeCreatorSlug) {
    const profile = await fetchCreatorProfileByUid(user.uid).catch(() => null);
    if (profile?.slug?.trim()) activeCreatorSlug = profile.slug.trim();
  }

  const resp = await secureApiJson<{
    ok?: boolean;
    error?: string;
    slug?: string;
    edition?: MarketplaceEdition;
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
      imageWidth: edition.imageWidth,
      imageHeight: edition.imageHeight,
      imageMimeType: edition.imageMimeType,
      aspect: edition.aspect,
      ...(activeCreatorSlug ? { creatorSlug: activeCreatorSlug } : {}),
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

  const listingSlug = payload.slug || getListingSlug(edition);
  const resolvedMediaKey = payload.mediaObjectKey ?? edition.mediaObjectKey;
  const resolvedImageUrl =
    edition.permanentImageUri ||
    (resolvedMediaKey ? `/api/storage?key=${encodeURIComponent(resolvedMediaKey)}` : edition.imageUrl);

  const sealedEdition: MarketplaceEdition = {
    ...edition,
    ...(payload.edition ?? {}),
    slug: listingSlug,
    sidenote: (payload.edition?.sidenote || edition.sidenote || edition.title).trim(),
    ...(activeCreatorSlug ? { creatorSlug: activeCreatorSlug } : {}),
    creatorUid: user.uid,
    creatorPubkey: payload.creatorPubkey ?? payload.voucher.creator,
    imageUrl: resolvedImageUrl,
    voucher: payload.voucher,
    creatorSignatureBase58: payload.creatorSignatureBase58,
    artworkMarkerPubkey: payload.artworkMarkerPubkey,
    listingMarkerPubkey: payload.listingMarkerPubkey,
    storageBucket: payload.storageBucket ?? edition.storageBucket ?? 'mintmarket',
    mediaObjectKey: resolvedMediaKey,
    metadataObjectKey: payload.metadataObjectKey ?? `metadata/${edition.id}.json`,
    storageState: payload.storageState ?? 'active_r2',
  };
  if (!activeCreatorSlug) {
    delete sealedEdition.creatorSlug;
  }

  await setDoc(
    doc(db, activeListingsCollection(), sealedEdition.id),
    stripUndefinedFields({
      ...sealedEdition,
      network: getNetwork(),
      creatorUid: user.uid,
      status: 'listed',
      createdAtIso: sealedEdition.publishedAtIso,
      updatedAtIso: new Date().toISOString(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  return sealedEdition;
}

export async function persistLazyListing(
  edition: MarketplaceEdition
): Promise<MarketplaceEdition> {
  const user = auth.currentUser;
  const idToken = user ? await user.getIdToken().catch(() => null) : null;
  let nextEdition: MarketplaceEdition = { ...edition };
  let activeCreatorSlug = nextEdition.creatorSlug?.trim() || undefined;
  if (!activeCreatorSlug && user) {
    const profile = await fetchCreatorProfileByUid(user.uid).catch(() => null);
    if (profile?.slug?.trim()) activeCreatorSlug = profile.slug.trim();
  }

  // 1. Sync listing record to backend storage
  if (edition.voucher && edition.metadataPayload && edition.creatorSignatureBase58) {
    const resp = await secureApiJson<{
      ok?: boolean;
      error?: string;
      slug?: string;
      edition?: MarketplaceEdition;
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
        imageWidth: edition.imageWidth,
        imageHeight: edition.imageHeight,
        imageMimeType: edition.imageMimeType,
        aspect: edition.aspect,
        ...(activeCreatorSlug ? { creatorSlug: activeCreatorSlug } : {}),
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
      ...(resJson.edition ?? {}),
      slug: resJson.slug || nextEdition.slug || getListingSlug(nextEdition),
      ...(activeCreatorSlug ? { creatorSlug: activeCreatorSlug } : {}),
      storageBucket: resJson.storageBucket ?? nextEdition.storageBucket ?? 'mintmarket',
      mediaObjectKey: resJson.mediaObjectKey ?? nextEdition.mediaObjectKey,
      metadataObjectKey: resJson.metadataObjectKey ?? `metadata/${edition.id}.json`,
      artworkMarkerPubkey: resJson.artworkMarkerPubkey ?? nextEdition.artworkMarkerPubkey,
      listingMarkerPubkey: resJson.listingMarkerPubkey ?? nextEdition.listingMarkerPubkey,
      storageState: resJson.storageState ?? 'active_r2',
    };
  }

  // 2. Persist user ownership & parity metadata to Firestore `lazy_listings/{id}`
  if (!user) return nextEdition;

  nextEdition.creatorUid = user.uid;
  nextEdition.slug = nextEdition.slug || getListingSlug(nextEdition);
  nextEdition.sidenote = (nextEdition.sidenote || nextEdition.title).trim();
  if (activeCreatorSlug) {
    nextEdition.creatorSlug = activeCreatorSlug;
  } else {
    delete nextEdition.creatorSlug;
  }

  await setDoc(
    doc(db, activeListingsCollection(), edition.id),
    stripUndefinedFields({
      ...nextEdition,
      network: getNetwork(),
      creatorUid: user.uid,
      createdAtIso: nextEdition.publishedAtIso,
      updatedAtIso: new Date().toISOString(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  return nextEdition;
}

const SETTLEMENT_LOCK_TTL_MS = 90_000;

/**
 * Verifies listing availability and acquires an atomic 90-second `settling` lock in Firestore
 * when signed in so concurrent checkouts do not race before Solana finality.
 */
export async function acquireListingSettlementLock(
  listingId: string,
  buyerPubkey: string
): Promise<{ locked: boolean; remoteTracked: boolean }> {
  const ref = doc(db, activeListingsCollection(), listingId);
  const nowMs = Date.now();

  if (!auth.currentUser) {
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
    const settlingBy = typeof data.settlingBy === 'string' ? data.settlingBy : '';
    const settlingAtMs = typeof data.settlingAtMs === 'number' ? data.settlingAtMs : 0;
    if (
      status === 'settling' &&
      settlingBy &&
      settlingBy !== buyerPubkey &&
      nowMs - settlingAtMs < SETTLEMENT_LOCK_TTL_MS
    ) {
      throw new Error('Another buyer is currently checking out this 1-of-1 artwork. Please try again shortly.');
    }
    return { locked: true, remoteTracked: true };
  }

  const remoteTracked = await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) {
      return false;
    }
    const data = snap.data() as Record<string, unknown>;
    const status = String(data.status ?? 'listed');
    if (status === 'minted') {
      throw new Error('This 1-of-1 artwork has already been sold.');
    }
    if (status === 'cancelled') {
      throw new Error('This listing was cancelled by its creator.');
    }
    const settlingBy = typeof data.settlingBy === 'string' ? data.settlingBy : '';
    const settlingAtMs = typeof data.settlingAtMs === 'number' ? data.settlingAtMs : 0;
    if (
      status === 'settling' &&
      settlingBy &&
      settlingBy !== buyerPubkey &&
      nowMs - settlingAtMs < SETTLEMENT_LOCK_TTL_MS
    ) {
      throw new Error('Another buyer is currently checking out this 1-of-1 artwork. Please try again shortly.');
    }
    tx.update(ref, {
      status: 'settling',
      settlingBy: buyerPubkey,
      settlingAtMs: nowMs,
      updatedAt: serverTimestamp(),
    });
    return true;
  });

  return { locked: true, remoteTracked };
}

export async function rollbackListingSettlementLock(listingId: string): Promise<void> {
  if (!auth.currentUser) return;
  const ref = doc(db, activeListingsCollection(), listingId);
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
  }).catch(() => undefined);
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
    imageMimeType?: AllowedMediaMime;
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
  const resp = await secureApiJson<{
    ok?: boolean;
    error?: string;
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
  if (!resp.ok) {
    throw new Error(resp.data?.error || 'Could not finalize listing settlement on the server.');
  }
  const data = resp.data;
  purgedAtIso = data.purgedAtIso;
  permanentMetadataUri = data.permanentMetadataUri ?? permanentMetadataUri;
  permanentImageUri = data.permanentImageUri ?? permanentImageUri;
  verifiedGone = Boolean(data.verifiedGone);

  // 2. Commit sold & purged state to Firestore parity ledger
  if (auth.currentUser) {
    const ref = doc(db, activeListingsCollection(), listingId);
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
  }

  return { purgedAtIso, permanentMetadataUri, permanentImageUri, verifiedGone };
}

/**
 * Records a completed on-chain mint in the Firestore ledger WITHOUT requiring
 * the storage-settlement round trip to succeed.
 *
 * Why this exists: the mint transaction is irreversible once it lands on
 * Solana. If the follow-up settlement request fails (network blip, rate
 * limit, storage outage), the asset exists on-chain but the ledger would still
 * say `listed`/`settling` — the buyer would own the artwork while the
 * marketplace still advertised it for sale. This function writes the
 * on-chain truth (asset address, tx signature, permanent URIs) directly so a
 * later retry can reconcile storage without re-minting.
 *
 * It is intentionally idempotent and never overwrites a `minted` record with
 * different values.
 */
export async function recordOnChainSettlementReceipt(
  listingId: string,
  payload: {
    buyerPubkey: string;
    mintedAssetAddress: string;
    mintTxSignature: string;
    originSite?: string;
    permanentMetadataUri?: string;
    permanentImageUri?: string;
    originPointerMemo?: string;
    sha256?: string;
    kind?: 'ATOMIC_BUY_MINT' | 'SELF_MINT';
  }
): Promise<boolean> {
  const ref = doc(db, activeListingsCollection(), listingId);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) return;
      const data = snap.data() as Record<string, unknown>;
      if (data.status === 'cancelled') {
        // The listing was cancelled while the mint was in flight. The asset
        // still exists on-chain, so record it rather than silently dropping it.
        tx.update(ref, {
          status: 'minted',
          storageState: 'purged_sold',
          settlementReceiptPending: true,
          buyerPubkey: payload.buyerPubkey,
          mintedAssetAddress: payload.mintedAssetAddress,
          mintTxSignature: payload.mintTxSignature,
          ...(payload.permanentMetadataUri ? { permanentMetadataUri: payload.permanentMetadataUri } : {}),
          ...(payload.permanentImageUri ? { permanentImageUri: payload.permanentImageUri } : {}),
          ...(payload.originPointerMemo ? { originPointerMemo: payload.originPointerMemo } : {}),
          minted_at: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return;
      }
      if (data.status === 'minted') return;
      tx.update(ref, {
        status: 'minted',
        storageState: data.storageState === 'purged_sold' ? 'purged_sold' : 'active_r2',
        settlementReceiptPending: true,
        ...(payload.permanentMetadataUri ? { permanentMetadataUri: payload.permanentMetadataUri } : {}),
        ...(payload.permanentImageUri ? { permanentImageUri: payload.permanentImageUri } : {}),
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
    return true;
  } catch {
    return false;
  }
}

/**
 * Retries the storage-side settlement (archive promotion + staging purge) for
 * a listing whose on-chain mint already succeeded but whose storage
 * settlement did not complete. Safe to call repeatedly.
 */
export async function reconcileSettlementStorage(
  listingId: string,
  payload: {
    buyerPubkey: string;
    mintedAssetAddress: string;
    mintTxSignature: string;
    originSite?: string;
    mediaObjectKey?: string;
    imageDataBase64?: string;
    imageMimeType?: AllowedMediaMime;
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
  const resp = await secureApiJson<{
    ok?: boolean;
    error?: string;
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
  if (!resp.ok) {
    throw new Error(resp.data?.error || 'Could not reconcile listing settlement.');
  }
  const data = resp.data;
  return {
    purgedAtIso: data.purgedAtIso,
    permanentMetadataUri: data.permanentMetadataUri ?? payload.permanentMetadataUri,
    permanentImageUri: data.permanentImageUri ?? payload.permanentImageUri,
    verifiedGone: Boolean(data.verifiedGone),
  };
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
            ...(cancelChallengeToken ? { cancelChallengeToken } : {}),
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
    const ref = doc(db, activeListingsCollection(), edition.id);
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

    // Purge the listing's atomic-event trail so a cancelled listing leaves no
    // orphaned in-flight purchase/mint events behind.
    try {
      const eventsSnap = await getDocs(
        query(
          collection(db, activeEventsCollection()),
          where('listingId', '==', edition.id)
        )
      );
      if (!eventsSnap.empty) {
        const batch = writeBatch(db);
        eventsSnap.forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
    } catch {
      // Non-fatal: the listing itself is already cancelled + purged.
    }
  }

  return {
    ok: true,
    purgedAtIso,
    purgedKeys: data.purgedKeys ?? [],
    verifiedGone: Boolean(data.verifiedGone),
  };
}

/**
 * Finds listings whose on-chain mint succeeded but whose storage settlement
 * never completed (settlementReceiptPending) and retries the storage side.
 *
 * This is the offline safety net for the window between "transaction landed
 * on Solana" and "permanent archive written + staging purged". It is safe to
 * call repeatedly and never re-mints.
 */
export async function reconcilePendingSettlements(
  limit = 25
): Promise<{ reconciled: number; failed: number }> {
  let reconciled = 0;
  let failed = 0;
  try {
    const snap = await getDocs(
      query(
        collection(db, activeListingsCollection()),
        where('settlementReceiptPending', '==', true),
        firestoreLimit(limit)
      )
    );
    for (const docSnap of snap.docs) {
      const data = docSnap.data() as Record<string, unknown>;
      const listingId = docSnap.id;
      const mintTxSignature =
        typeof data.mintTxSignature === 'string' ? data.mintTxSignature : '';
      const mintedAssetAddress =
        typeof data.mintedAssetAddress === 'string' ? data.mintedAssetAddress : '';
      if (!mintTxSignature || !mintedAssetAddress) continue;
      try {
        await reconcileSettlementStorage(listingId, {
          buyerPubkey:
            typeof data.buyerPubkey === 'string' ? data.buyerPubkey : '',
          mintedAssetAddress,
          mintTxSignature,
          permanentMetadataUri:
            typeof data.permanentMetadataUri === 'string'
              ? data.permanentMetadataUri
              : undefined,
          permanentImageUri:
            typeof data.permanentImageUri === 'string'
              ? data.permanentImageUri
              : undefined,
          sha256: typeof data.sha256 === 'string' ? data.sha256 : undefined,
        });
        await setDoc(
          doc(db, activeListingsCollection(), listingId),
          { settlementReceiptPending: false, updatedAt: serverTimestamp() },
          { merge: true }
        );
        reconciled += 1;
      } catch {
        failed += 1;
      }
    }
  } catch {
    // Non-fatal: reconciliation is best-effort.
  }
  return { reconciled, failed };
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
  const col = activeListingsCollection();
  try {
    const snap = await getDocs(
      query(
        collection(db, col),
        where('creatorUid', '==', uid),
        orderBy('createdAt', 'desc'),
        firestoreLimit(50)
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
        query(collection(db, col), where('creatorUid', '==', uid), firestoreLimit(50))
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
      doc(db, activeEventsCollection(), event.id),
      {
        ...event,
        network: getNetwork(),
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
  const listingsCol = activeListingsCollection();
  const eventsCol = activeEventsCollection();

  try {
    const listingsSnap = await getDocs(
      query(collection(db, listingsCol), orderBy('createdAt', 'desc'), firestoreLimit(60))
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
    try {
      const listingsSnap = await getDocs(
        query(collection(db, listingsCol), firestoreLimit(60))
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
  }

  try {
    const eventsSnap = await getDocs(
      query(collection(db, eventsCol), orderBy('timestampIso', 'desc'), firestoreLimit(40))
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

function normalizeBackendListingItem(
  rawItem: MarketplaceEdition & {
    voucher?: MarketplaceEdition['voucher'];
    metadata?: {
      description?: string;
      image?: string;
    };
    creatorSignatureBase58?: string;
    createdAtIso?: string;
  }
): MarketplaceEdition | null {
  if (rawItem?.id && rawItem?.title && typeof rawItem.priceSol === 'number' && rawItem.priceSol >= 0) {
    return {
      ...rawItem,
      slug: rawItem.slug || getListingSlug(rawItem),
    };
  }
  if (rawItem?.voucher?.listingId && rawItem?.voucher?.name) {
    const v = rawItem.voucher;
    const publishedAtIso = rawItem.createdAtIso || new Date().toISOString();
    const mediaKey = rawItem.mediaObjectKey;
    return {
      id: v.listingId,
      slug: rawItem.slug || getListingSlug({ id: v.listingId, title: v.name }),
      code: rawItem.code || `MM-${v.listingId.slice(0, 6).toUpperCase()}`,
      title: v.name,
      craftedBy: v.craftedBy || 'Independent Artist',
      nftType: v.nftType || 'Art',
      sidenote: rawItem.metadata?.description || rawItem.sidenote || '',
      priceSol: (v.priceLamports ?? 1_000_000_000) / 1_000_000_000,
      imageUrl:
        rawItem.permanentImageUri ||
        rawItem.imageUrl ||
        (mediaKey ? `/api/storage?key=${encodeURIComponent(mediaKey)}` : rawItem.metadata?.image || ''),
      permanentImageUri: rawItem.permanentImageUri,
      permanentMetadataUri: rawItem.permanentMetadataUri,
      imageWidth: rawItem.imageWidth,
      imageHeight: rawItem.imageHeight,
      imageMimeType: rawItem.imageMimeType,
      aspect: rawItem.aspect || '1:1',
      publishedAtIso,
      publishedAtLabel: publishedAtIso.slice(0, 10),
      protocol: 'solana',
      beneficiaryAddress: v.beneficiary || '',
      listingMode: 'lazy-voucher',
      status: rawItem.status || 'listed',
      royaltyBps: 0,
      supplyCap: 1,
      creatorPubkey: v.creator,
      creatorUid: rawItem.creatorUid,
      creatorSlug: rawItem.creatorSlug,
      metadataUri: v.metadataUri,
      voucher: v,
      creatorSignatureBase58: rawItem.creatorSignatureBase58,
      storageBucket: rawItem.storageBucket,
      mediaObjectKey: mediaKey,
      metadataObjectKey: rawItem.metadataObjectKey,
      storageState: rawItem.storageState,
      sha256: rawItem.sha256 || v.sha256,
      artworkMarkerPubkey: rawItem.artworkMarkerPubkey,
      listingMarkerPubkey: rawItem.listingMarkerPubkey,
    };
  }
  return null;
}

export async function fetchBackendCatalogState(): Promise<{
  listings: MarketplaceEdition[];
  cancelledIds: string[];
}> {
  try {
    const activeNetwork = getNetwork();
    const serverResp = await fetch('/api/listings', {
      cache: 'no-store',
      headers: { 'X-MM-Network': activeNetwork },
    });
    if (!serverResp.ok) return { listings: [], cancelledIds: [] };
    const json = (await serverResp.json()) as {
      listings?: Array<
        MarketplaceEdition & {
          metadata?: {
            description?: string;
            image?: string;
          };
          createdAtIso?: string;
        }
      >;
      cancelledIds?: string[];
    };
    const cancelledIds = Array.isArray(json?.cancelledIds)
      ? json.cancelledIds.filter((id): id is string => typeof id === 'string' && id.length > 0)
      : [];
    const cancelledSet = new Set(cancelledIds);
    const minSol = getDevnetMode() ? 0 : 1;
    const listings = Array.isArray(json?.listings)
      ? json.listings
          .map((item) => normalizeBackendListingItem(item))
          .filter(
            (item): item is MarketplaceEdition =>
              item !== null &&
              item.status !== 'cancelled' &&
              !cancelledSet.has(item.id) &&
              item.priceSol >= minSol
          )
      : [];
    return { listings, cancelledIds };
  } catch {
    return { listings: [], cancelledIds: [] };
  }
}

export async function fetchBackendListings(): Promise<MarketplaceEdition[]> {
  const state = await fetchBackendCatalogState();
  return state.listings;
}

export async function fetchListingBySlug(slug: string): Promise<MarketplaceEdition | null> {
  const clean = slug.trim().toLowerCase();
  if (!clean) return null;

  const listingsCol = activeListingsCollection();
  try {
    const slugSnap = await getDocs(
      query(collection(db, listingsCol), where('slug', '==', clean), firestoreLimit(1))
    );
    if (!slugSnap.empty) {
      const d = slugSnap.docs[0].data() as MarketplaceEdition;
      return { ...d, slug: d.slug || getListingSlug(d) };
    }

    const prefix = extractListingIdPrefixFromSlug(clean);
    if (prefix && prefix.length === 36) {
      const idSnap = await getDoc(doc(db, listingsCol, prefix));
      if (idSnap.exists()) {
        const d = idSnap.data() as MarketplaceEdition;
        return { ...d, slug: d.slug || getListingSlug(d) };
      }
    }

    const recentSnap = await getDocs(
      query(collection(db, listingsCol), orderBy('createdAt', 'desc'), firestoreLimit(60))
    );
    for (const docSnap of recentSnap.docs) {
      const d = docSnap.data() as MarketplaceEdition;
      if (d?.id && d?.title && matchesListingSlug(d, clean)) {
        return { ...d, slug: d.slug || getListingSlug(d) };
      }
    }
  } catch {
    // Fallback gracefully to backend listings endpoint below
  }

  const backendListings = await fetchBackendListings();
  const match = backendListings.find(
    (item) => matchesListingSlug(item, clean) || item.id.toLowerCase() === clean
  );
  return match ? { ...match, slug: match.slug || getListingSlug(match) } : null;
}

export async function persistCreatorSelfMint(
  edition: MarketplaceEdition
): Promise<MarketplaceEdition> {
  const user = auth.currentUser;
  if (!user) return edition;

  let creatorSlug = edition.creatorSlug?.trim() || undefined;
  if (!creatorSlug) {
    const profile = await fetchCreatorProfileByUid(user.uid).catch(() => null);
    if (profile?.slug?.trim()) creatorSlug = profile.slug.trim();
  }

  const record: MarketplaceEdition = {
    ...edition,
    creatorUid: user.uid,
    slug: edition.slug || getListingSlug(edition),
    ...(creatorSlug ? { creatorSlug } : {}),
    updatedAtIso: new Date().toISOString(),
  };
  if (!creatorSlug) {
    delete record.creatorSlug;
  }

  await setDoc(
    doc(db, activeSelfMintsCollection(), record.id),
    stripUndefinedFields({
      ...record,
      network: getNetwork(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  return record;
}

export async function fetchCreatorSelfMints(uid: string): Promise<MarketplaceEdition[]> {
  const results: MarketplaceEdition[] = [];
  try {
    const snap = await getDocs(
      query(collection(db, activeSelfMintsCollection()), where('creatorUid', '==', uid), firestoreLimit(50))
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
    const snap = await withTimeout(
      getDoc(doc(db, CREATOR_PROFILES_COLLECTION, uid)),
      3_500,
      null
    );
    if (!snap || !snap.exists()) return null;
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
        firestoreLimit(1)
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
      getDocs(query(collection(db, activeListingsCollection()), where('creatorUid', '==', user.uid), firestoreLimit(50))),
      getDocs(query(collection(db, activeSelfMintsCollection()), where('creatorUid', '==', user.uid), firestoreLimit(50))),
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
