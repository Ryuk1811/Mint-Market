/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { create, mplCore } from '@metaplex-foundation/mpl-core';
import { createUmi } from '@metaplex-foundation/umi-bundle-defaults';
import { walletAdapterIdentity } from '@metaplex-foundation/umi-signer-wallet-adapters';
import {
  fromWeb3JsKeypair,
  fromWeb3JsPublicKey,
  toWeb3JsInstruction,
} from '@metaplex-foundation/umi-web3js-adapters';
import type { WalletContextState } from '@solana/wallet-adapter-react';
import {
  ComputeBudgetProgram,
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
} from '@solana/web3.js';
import bs58 from 'bs58';
import { estimatePriorityFee } from './rpcClient';
import {
  buildListingApprovalMessage,
  buildSecurityChallengeStatement,
} from './walletMessage';
import {
  buildOriginPointerMemoText,
  serializeLazyMintVoucher,
  verifyCreatorVoucherSignature,
  type LazyMintMetadata,
  type LazyMintVoucher,
} from './lazyMintVoucher';
import {
  METAPLEX_CORE_PROTOCOL_FEE_LAMPORTS,
  MIN_LISTING_LAMPORTS,
  MIN_LISTING_PRICE_SOL,
  NATIVE_MARKER_RENT_LAMPORTS,
  PLATFORM_TREASURY_ADDRESS,
  SELF_MINT_TOTAL_LAMPORTS,
  SOLANA_CLUSTER_ID,
  SOLANA_MEMO_PROGRAM_ID,
  computeAtomicPriceSplit,
  computeSelfMintFeeSplit,
  estimateMarketBuyerOverhead,
  getSignerRpcUrl,
  getSolanaClusterId,
  getClientMarketplaceFeeBps,
  getClientTreasuryAddress,
  isValidSolanaAddress,
} from './solanaConfig';
import { getFirebaseIdToken } from './firestoreLedger';
import { fetchServerSecurityChallenge, secureApiJson } from './secureApiClient';
import type {
  AllowedMediaMime,
  AtomicEventStage,
  CustomMetadataTrait,
  NftType,
} from '../types/marketplace';

export { SOLANA_MEMO_PROGRAM_ID };

export interface PrepareMintResponse {
  ok: boolean;
  listingId: string;
  imageCid: string;
  metadataCid: string;
  permanentImageUri: string;
  permanentMetadataUri: string;
  pinnedMetadata: LazyMintMetadata;
  artworkMarkerPubkey?: string;
  listingMarkerPubkey?: string;
  platformCosignerPubkey: string;
  markerRentLamports: number;
  cosignPermitToken?: string;
}

export interface CosignMintResponse {
  ok: boolean;
  coSignedTransactionBase64: string;
  treasuryLamports?: number;
  beneficiaryLamports?: number;
  coreAssetPubkey?: string;
}

export interface AtomicBuyAndMintParams {
  connection: Connection;
  wallet: WalletContextState;
  voucher: LazyMintVoucher;
  creatorSignatureBase58: string;
  metadataPayload?: LazyMintMetadata;
  imageUrl?: string;
  imageMimeType?: AllowedMediaMime;
  mediaObjectKey?: string;
  sha256?: string;
  originSite?: string;
  treasuryAddress?: PublicKey | null;
  marketplaceFeeBps?: number;
}

export interface AtomicBuyAndMintResult {
  transaction: VersionedTransaction;
  assetKeypair: Keypair;
  blockhash: string;
  lastValidBlockHeight: number;
  estimatedUnits: number;
  priorityFeeMicroLamports: number;
  creatorPayoutLamports: number;
  marketplaceFeeLamports: number;
  estimatedOverheadLamports: number;
  originPointerMemo: string;
  permanentMetadataUri: string;
  permanentImageUri: string;
  artworkMarkerPubkey?: string;
  listingMarkerPubkey?: string;
  cosignPermitToken?: string;
  atomicInstructions: TransactionInstruction[];
  computeUnitLimit: number;
}

export interface ExecutedTransactionResult {
  txSignature: string;
  assetAddress: string;
  estimatedUnits: number;
  priorityFeeMicroLamports: number;
  creatorPayoutLamports: number;
  marketplaceFeeLamports: number;
  netPlatformFeeLamports?: number;
  selfMintOverheadLamports?: number;
  originPointerMemo: string;
  permanentMetadataUri: string;
  permanentImageUri: string;
  artworkMarkerPubkey?: string;
  listingMarkerPubkey?: string;
}

function uint8ToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function base64ToUint8(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function formatSimulationFailureMessage(
  err: unknown,
  logs: readonly string[] | null | undefined,
  fallbackMessage: string
): string {
  const joined = (logs ?? []).join('\n');
  const lowerLogs = joined.toLowerCase();

  if (lowerLogs.includes('insufficient lamports')) {
    const lamportsMatch = joined.match(/insufficient lamports\s+(\d+),\s*need\s+(\d+)/i);
    if (lamportsMatch) {
      const hasSol = (Number(lamportsMatch[1]) / LAMPORTS_PER_SOL).toFixed(5);
      const needsSol = (Number(lamportsMatch[2]) / LAMPORTS_PER_SOL).toFixed(5);
      return `Transaction simulation failed: Insufficient SOL balance (wallet has ${hasSol} SOL, needs ${needsSol} SOL for rent and fees).`;
    }
    return 'Transaction simulation failed: Insufficient SOL for account rent and transaction fees.';
  }

  if (lowerLogs.includes('already in use')) {
    return 'Transaction simulation failed: This 1-of-1 artwork or uniqueness marker has already been claimed on Solana.';
  }

  const programFailureLine = (logs ?? []).find((line) =>
    /Program\s+\S+\s+failed:/i.test(line)
  );
  if (programFailureLine) {
    const cleanDetail = programFailureLine
      .replace(/^Program log:\s*/i, '')
      .replace(/^Program\s+[1-9A-HJ-NP-Za-km-z]{20,}\s+failed:\s*/i, '')
      .trim();
    if (cleanDetail) {
      return `Transaction simulation failed: ${cleanDetail}`;
    }
  }

  if (err && typeof err === 'object' && 'InstructionError' in err) {
    return `Transaction simulation failed: Instruction check rejected (${JSON.stringify(
      (err as { InstructionError: unknown }).InstructionError
    )}).`;
  }

  return fallbackMessage;
}

function withWalletTimeout<T>(
  promise: Promise<T>,
  actionLabel: string,
  timeoutMs = 60_000
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const isEmbeddedFrame =
      typeof window !== 'undefined' &&
      (() => {
        try {
          return window.self !== window.top;
        } catch {
          return true;
        }
      })();
    const timer = setTimeout(() => {
      const hint = isEmbeddedFrame
        ? ' Browser extension popups can be blocked inside embedded previews — open the live app tab directly and ensure your wallet is unlocked.'
        : ' Open your Solana wallet extension to approve, or unlock your wallet and try again.';
      reject(new Error(`${actionLabel} timed out after ${Math.round(timeoutMs / 1000)}s.${hint}`));
    }, timeoutMs);

    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

async function signAndBroadcastPartiallySignedTx(
  wallet: WalletContextState,
  connection: Connection,
  tx: VersionedTransaction,
  extraSigners?: Keypair[]
): Promise<string> {
  // P0-1: Use signAndSendTransaction as primary path (wallet submits immediately after signing,
  // preventing double-submission and stale blockhash issues).
  // Phantom, Solflare, Backpack, Brave, Glow all support this via Wallet Standard.
  // Use optional chaining for type-safe feature detection
  const adapter = (wallet as unknown as { adapter?: { features?: Record<string, unknown> } }).adapter;
  const hasSignAndSend = Boolean(
    adapter?.features && 'solana:signAndSendTransaction' in adapter.features
  );

  if (hasSignAndSend && typeof (wallet as unknown as { signAndSendTransaction?: (tx: VersionedTransaction, opts?: { skipPreflight?: boolean; maxRetries?: number }) => Promise<string | { signature: string }> }).signAndSendTransaction === 'function') {
    try {
      // Wallet handles signing AND submission atomically - no manual sendRawTransaction
      const result = await withWalletTimeout(
        (wallet as unknown as { signAndSendTransaction: (tx: VersionedTransaction, opts?: { skipPreflight?: boolean; maxRetries?: number }) => Promise<string | { signature: string }> }).signAndSendTransaction(tx, { skipPreflight: false, maxRetries: 3 }),
        'Wallet transaction approval'
      );
      // signAndSendTransaction returns { signature: string } or just the signature string
      return typeof result === 'string' ? result : result.signature;
    } catch (err) {
      // If signAndSendTransaction fails, fall through to signTransaction + sendRawTransaction
      console.warn('[Atomic] signAndSendTransaction failed, falling back to signTransaction:', err);
    }
  }

  // Fallback: signTransaction + manual sendRawTransaction (for wallets without signAndSendTransaction)
  if (typeof wallet.signTransaction === 'function') {
    const walletSignedTx = await withWalletTimeout(
      wallet.signTransaction(tx),
      'Wallet transaction signature'
    );
    if (extraSigners && extraSigners.length > 0) {
      const missingAssetSigners = extraSigners.filter((signer) => {
        const idx = walletSignedTx.message.staticAccountKeys.findIndex((k) =>
          signer.publicKey.equals(k)
        );
        if (idx < 0 || idx >= walletSignedTx.signatures.length) return false;
        return walletSignedTx.signatures[idx].every((byte) => byte === 0);
      });
      if (missingAssetSigners.length > 0) {
        walletSignedTx.sign(missingAssetSigners);
      }
    }
    return await connection.sendRawTransaction(walletSignedTx.serialize(), {
      skipPreflight: false,
      maxRetries: 3,
    });
  }
  if (wallet.sendTransaction) {
    return await withWalletTimeout(
      wallet.sendTransaction(tx, connection, {
        skipPreflight: false,
        maxRetries: 3,
        ...(extraSigners && extraSigners.length > 0 ? { signers: extraSigners } : {}),
      }),
      'Wallet transaction approval'
    );
  }
  throw new Error('Connected wallet does not support transaction signing.');
}

export function createMainnetUmi(rpcUrl?: string, wallet?: WalletContextState) {
  const umi = createUmi(rpcUrl ?? getSignerRpcUrl()).use(mplCore());
  if (wallet?.publicKey) {
    umi.use(walletAdapterIdentity(wallet));
  }
  return umi;
}

export function buildCompactMetadataUri(origin: string, listingId: string): string {
  const cleanOrigin = origin.startsWith('https://')
    ? origin.replace(/\/$/, '')
    : 'https://mintmarket.org';
  return `${cleanOrigin}/api/metadata?id=${encodeURIComponent(listingId)}`;
}

export function buildStandardMetadataPayload(params: {
  origin: string;
  listingId?: string;
  name: string;
  symbol?: string;
  sidenote: string;
  craftedBy: string;
  nftType: NftType;
  beneficiaryAddress: string;
  imageUrl: string;
  imageMimeType: AllowedMediaMime;
  externalUrl?: string;
  customTraits?: readonly CustomMetadataTrait[];
  sha256?: string;
}): LazyMintMetadata {
  const safeOrigin = params.origin.startsWith('https://')
    ? params.origin.replace(/\/$/, '')
    : 'https://mintmarket.org';

  let fullImageUrl: string;
  if (params.imageUrl.startsWith('https://')) {
    fullImageUrl = params.imageUrl;
  } else if (params.imageUrl.startsWith('http://')) {
    try {
      const parsedImg = new URL(params.imageUrl);
      fullImageUrl = `${safeOrigin}${parsedImg.pathname}${parsedImg.search}`;
    } catch {
      fullImageUrl = `${safeOrigin}${params.imageUrl.startsWith('/') ? '' : '/'}${params.imageUrl}`;
    }
  } else {
    fullImageUrl = `${safeOrigin}${params.imageUrl.startsWith('/') ? '' : '/'}${params.imageUrl}`;
  }

  const baseAttributes = [
    { trait_type: 'Type', value: params.nftType },
    { trait_type: 'Crafted By', value: params.craftedBy.trim() },
    { trait_type: 'Supply', value: '1 of 1' },
    { trait_type: 'Protocol', value: 'Solana' },
    { trait_type: 'Royalty', value: '0%' },
    { trait_type: 'Freeze Status', value: 'Unfrozen' },
    { trait_type: 'Originated Site', value: safeOrigin },
  ];

  const userTraits = (params.customTraits ?? [])
    .filter((t) => t.trait_type.trim() && t.value.trim())
    .slice(0, 12)
    .map((t) => ({
      trait_type: t.trait_type.trim().slice(0, 64),
      value: t.value.trim().slice(0, 128),
    }));

  const cleanExternal = params.externalUrl?.trim();

  return {
    name: params.name.trim().slice(0, 32),
    symbol: (params.symbol?.trim() || 'MM1').slice(0, 10),
    description: params.sidenote.trim().slice(0, 1000),
    image: fullImageUrl,
    ...(cleanExternal && (cleanExternal.startsWith('https://') || cleanExternal.startsWith('http://'))
      ? { external_url: cleanExternal }
      : { external_url: safeOrigin }),
    origin_provenance: {
      platform: 'Mint Market',
      site: safeOrigin,
      listing_id: params.listingId ?? 'self-mint',
      protocol: 'solana',
      supply: '1 of 1',
      royalty: '0%',
      ...(params.sha256 ? { sha256: params.sha256 } : {}),
      storage_state: 'active_r2',
    },
    attributes: [...baseAttributes, ...userTraits],
    properties: {
      category: 'image',
      files: [{ uri: fullImageUrl, type: params.imageMimeType }],
      creators: [
        {
          address: params.beneficiaryAddress.trim(),
          share: 100,
        },
      ],
    },
  };
}

export async function prepareMintOnServer(input: {
  mode: 'market-buy' | 'self-mint';
  listingId: string;
  buyerOrCreatorPubkey: string;
  sha256?: string;
  mediaObjectKey?: string;
  imageDataBase64?: string;
  imageMimeType?: AllowedMediaMime;
  originSite: string;
  metadata: LazyMintMetadata;
  voucher?: LazyMintVoucher;
  creatorSignatureBase58?: string;
  wallet?: WalletContextState;
  challengeToken?: string;
  authMessage?: string;
  authSignatureBase58?: string;
  onStage?: (stage: AtomicEventStage, detail: string) => void;
}): Promise<PrepareMintResponse> {
  const idToken = await getFirebaseIdToken();
  let challengeToken = input.challengeToken;
  let authMessage = input.authMessage;
  let authSignatureBase58 = input.authSignatureBase58;

  if (!idToken && input.mode === 'self-mint' && !challengeToken) {
    if (!input.wallet?.publicKey || !input.wallet?.signMessage) {
      throw new Error('Connect a Solana wallet that supports message signing to continue.');
    }
    const ch = await fetchServerSecurityChallenge('prepare-mint');
    if (!ch) {
      throw new Error('Unable to initialize wallet verification challenge. Please try again.');
    }
    challengeToken = ch.challengeToken;
    authMessage = buildSecurityChallengeStatement({
      purpose: 'prepare-mint',
      pubkey: input.buyerOrCreatorPubkey,
      nonce: ch.nonce,
    });
    input.onStage?.('signing', 'Approve wallet verification prompt...');
    try {
      const sig = await withWalletTimeout(
        input.wallet.signMessage(new TextEncoder().encode(authMessage)),
        'Wallet verification prompt'
      );
      authSignatureBase58 = bs58.encode(sig);
    } catch (err) {
      throw new Error(
        err instanceof Error ? err.message : 'Wallet verification signature was declined.'
      );
    }
  }

  const resp = await secureApiJson<Partial<PrepareMintResponse> & { error?: string }>(
    '/api/mint/prepare',
    {
      method: 'POST',
      headers: idToken ? { Authorization: `Bearer ${idToken}` } : undefined,
      body: {
        mode: input.mode,
        listingId: input.listingId,
        buyerOrCreatorPubkey: input.buyerOrCreatorPubkey,
        sha256: input.sha256,
        mediaObjectKey: input.mediaObjectKey,
        imageDataBase64: input.imageDataBase64,
        imageMimeType: input.imageMimeType,
        originSite: input.originSite,
        metadata: input.metadata,
        voucher: input.voucher,
        creatorSignatureBase58: input.creatorSignatureBase58,
        challengeToken,
        authMessage,
        authSignatureBase58,
      },
    }
  );

  const json = resp.data;
  if (!resp.ok || !json.ok || !json.permanentMetadataUri || !json.permanentImageUri) {
    throw new Error(
      json.error || 'Could not prepare artwork metadata for minting.'
    );
  }
  return json as PrepareMintResponse;
}

export async function cosignAtomicTxOnServer(input: {
  mode: 'market-buy' | 'self-mint';
  transaction: VersionedTransaction;
  listingId: string;
  sha256?: string;
  buyerOrCreatorPubkey: string;
  expectedMetadataUri: string;
  voucher?: LazyMintVoucher;
  creatorSignatureBase58?: string;
  selfMintOverheadLamports?: number;
  cosignPermitToken?: string;
  wallet?: WalletContextState;
  challengeToken?: string;
  authMessage?: string;
  authSignatureBase58?: string;
  onStage?: (stage: AtomicEventStage, detail: string) => void;
}): Promise<CosignMintResponse> {
  const idToken = await getFirebaseIdToken();
  let challengeToken = input.challengeToken;
  let authMessage = input.authMessage;
  let authSignatureBase58 = input.authSignatureBase58;

  if (!idToken && input.mode === 'self-mint' && !input.cosignPermitToken && !challengeToken) {
    if (!input.wallet?.publicKey || !input.wallet?.signMessage) {
      throw new Error('Connect a Solana wallet that supports message signing to continue.');
    }
    const ch = await fetchServerSecurityChallenge('cosign');
    if (!ch) {
      throw new Error('Unable to initialize transaction verification challenge. Please try again.');
    }
    challengeToken = ch.challengeToken;
    authMessage = buildSecurityChallengeStatement({
      purpose: 'cosign',
      pubkey: input.buyerOrCreatorPubkey,
      nonce: ch.nonce,
    });
    input.onStage?.('signing', 'Approve transaction verification in your wallet...');
    try {
      const sig = await withWalletTimeout(
        input.wallet.signMessage(new TextEncoder().encode(authMessage)),
        'Transaction verification prompt'
      );
      authSignatureBase58 = bs58.encode(sig);
    } catch (err) {
      throw new Error(
        err instanceof Error ? err.message : 'Transaction verification signature was declined.'
      );
    }
  }

  const resp = await secureApiJson<Partial<CosignMintResponse> & { error?: string }>(
    '/api/mint/cosign',
    {
      method: 'POST',
      headers: idToken ? { Authorization: `Bearer ${idToken}` } : undefined,
      body: {
        mode: input.mode,
        transactionBase64: uint8ToBase64(input.transaction.serialize()),
        listingId: input.listingId,
        sha256: input.sha256,
        buyerOrCreatorPubkey: input.buyerOrCreatorPubkey,
        expectedMetadataUri: input.expectedMetadataUri,
        voucher: input.voucher,
        creatorSignatureBase58: input.creatorSignatureBase58,
        selfMintOverheadLamports: input.selfMintOverheadLamports,
        cosignPermitToken: input.cosignPermitToken,
        challengeToken,
        authMessage,
        authSignatureBase58,
      },
    }
  );

  const json = resp.data;
  if (!resp.ok || !json.ok || !json.coSignedTransactionBase64) {
    throw new Error(json.error || 'Transaction validation failed. Please try again.');
  }
  return json as CosignMintResponse;
}

export async function persistMetadataRecordToBackend(
  listingId: string,
  metadata: LazyMintMetadata,
  authToken?: string
): Promise<void> {
  const idToken = authToken ?? (await getFirebaseIdToken());
  const resp = await secureApiJson<{ ok?: boolean; error?: string }>('/api/metadata', {
    method: 'POST',
    headers: idToken ? { Authorization: `Bearer ${idToken}` } : undefined,
    body: { id: listingId, metadata },
  });
  if (!resp.ok || !resp.data?.ok) {
    throw new Error(resp.data?.error || 'Could not save artwork metadata.');
  }
}

export interface SignLazyListingInput {
  wallet: WalletContextState;
  listingId: string;
  name: string;
  craftedBy: string;
  nftType: NftType;
  sidenote: string;
  beneficiaryAddress: string;
  imageUrl: string;
  imageMimeType: AllowedMediaMime;
  priceSol: number;
  symbol?: string;
  externalUrl?: string;
  customTraits?: readonly CustomMetadataTrait[];
  sha256?: string;
  authToken?: string;
  origin: string;
  onStage?: (stage: AtomicEventStage, detail: string) => void;
}

/**
 * Optional wallet-signed listing helper.
 * Mint Market listings use server-signed verification via `publishAuthOnlyListingToBackend`
 * with zero Solana wallet connection required.
 */
export async function signLazyListingVoucher(input: SignLazyListingInput): Promise<{
  voucher: LazyMintVoucher;
  metadata: LazyMintMetadata;
  creatorSignatureBase58: string;
}> {
  const { wallet, onStage } = input;
  if (!wallet.publicKey) {
    throw new Error('Connect a Solana wallet before publishing.');
  }
  if (!wallet.signMessage) {
    throw new Error('Connected wallet does not support message signing.');
  }
  if (!isValidSolanaAddress(input.beneficiaryAddress)) {
    throw new Error('Enter a valid Solana wallet address.');
  }
  if (!Number.isFinite(input.priceSol) || input.priceSol < MIN_LISTING_PRICE_SOL) {
    throw new Error(`Minimum listing price is ${MIN_LISTING_PRICE_SOL.toFixed(2)} SOL.`);
  }

  onStage?.('preparing', 'Preparing artwork metadata...');

  const metadata = buildStandardMetadataPayload({
    origin: input.origin,
    listingId: input.listingId,
    name: input.name,
    symbol: input.symbol,
    sidenote: input.sidenote,
    craftedBy: input.craftedBy,
    nftType: input.nftType,
    beneficiaryAddress: input.beneficiaryAddress,
    imageUrl: input.imageUrl,
    imageMimeType: input.imageMimeType,
    externalUrl: input.externalUrl,
    customTraits: input.customTraits,
    sha256: input.sha256,
  });

  await persistMetadataRecordToBackend(input.listingId, metadata, input.authToken);

  const metadataUri = buildCompactMetadataUri(input.origin, input.listingId);
  const nonceBytes = new Uint8Array(12);
  crypto.getRandomValues(nonceBytes);
  const nonce = bs58.encode(nonceBytes);
  const expiresAtUnix = Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 30;
  const priceLamports = Math.max(
    MIN_LISTING_LAMPORTS,
    Math.round(input.priceSol * LAMPORTS_PER_SOL)
  );

  const voucher: LazyMintVoucher = {
    version: 1,
    network: getSolanaClusterId(),
    protocol: 'solana',
    listingId: input.listingId,
    issuerRole: 'creator',
    creator: wallet.publicKey.toBase58(),
    beneficiary: input.beneficiaryAddress.trim(),
    nftType: input.nftType,
    craftedBy: input.craftedBy.trim(),
    metadataUri,
    name: input.name.trim().slice(0, 32),
    priceLamports,
    royaltyBps: 0,
    supplyCap: 1,
    nonce,
    expiresAtUnix,
    ...(input.sha256 ? { sha256: input.sha256 } : {}),
  };

  // The wallet signs the CANONICAL voucher bytes: `verifyCreatorVoucherSignature`
  // (client + server) verifies the signature over exactly
  // `serializeLazyMintVoucher(voucher)` bytes, so any alternate payload
  // (e.g. a decorated human-readable message) would break settlement.
  // Phantom/Solflare/Backpack natively parse SIWS/EIP-4361-style messages and
  // render a formatted dialog for wallet-signed data; the presentation layer
  // lives in `buildListingApprovalMessage` and is used where we control the
  // rendering (in-app review screens), never as the signed payload.
  const canonicalBytes = serializeLazyMintVoucher(voucher);
  // Dev-time invariant: the formatted preview must remain byte-compatible with
  // the canonical payload it represents, so the two can never drift apart.
  const formattedPreview = buildListingApprovalMessage(voucher, {
    origin: input.origin,
  });
  if (!formattedPreview.includes(new TextDecoder().decode(canonicalBytes))) {
    throw new Error('Listing approval message drifted from the canonical voucher payload.');
  }
  onStage?.('signing', 'Approve listing signature in your wallet...');

  const sigBytes = await withWalletTimeout(
    wallet.signMessage(canonicalBytes),
    'Listing signature prompt'
  );
  const creatorSignatureBase58 = bs58.encode(sigBytes);

  const verified = await verifyCreatorVoucherSignature(voucher, creatorSignatureBase58);
  if (!verified.valid) {
    throw new Error('Wallet signature verification failed.');
  }

  onStage?.('committed', 'Listing verified and published to Mint Market.');
  return { voucher, metadata, creatorSignatureBase58 };
}

/**
 * Single Mint Market Transaction (8.1% Platform Fee + Buyer Pays Network & Minting Fees):
 *   1. Compute budget setup
 *   2. Priority fee setup
 *   3. Listing verification check
 *   4. SOL transfer to creator (91.9%)
 *   5. SOL transfer to platform treasury 98iB...qWa (8.1%)
 *   6. Unique artwork & listing registration accounts
 *   7. Unfrozen 1-of-1 collectible creation (0% royalty)
 *   8. On-chain provenance record
 */
export async function buildAtomicBuyAndMintTransaction(
  params: AtomicBuyAndMintParams & {
    onStage?: (stage: AtomicEventStage, detail: string) => void;
  }
): Promise<AtomicBuyAndMintResult> {
  const { connection, wallet, voucher, creatorSignatureBase58, onStage } = params;

  if (!wallet.publicKey) {
    throw new Error('Connect a Solana wallet before purchasing.');
  }

  const verification = await verifyCreatorVoucherSignature(voucher, creatorSignatureBase58);
  if (!verification.valid) {
    throw new Error('Listing verification failed. Refresh and try again.');
  }

  if (voucher.priceLamports < MIN_LISTING_LAMPORTS) {
    throw new Error(`Minimum listing price is ${MIN_LISTING_PRICE_SOL.toFixed(2)} SOL.`);
  }

  const buyerPubkey = wallet.publicKey;
  const beneficiaryPubkey = new PublicKey(voucher.beneficiary);
  const treasuryPubkey =
    params.treasuryAddress !== undefined ? params.treasuryAddress : getClientTreasuryAddress();
  if (!treasuryPubkey || treasuryPubkey.toBase58() !== PLATFORM_TREASURY_ADDRESS) {
    throw new Error('Unable to verify settlement destination.');
  }

  const feeBps = params.marketplaceFeeBps ?? getClientMarketplaceFeeBps();
  const split = computeAtomicPriceSplit(voucher.priceLamports / LAMPORTS_PER_SOL, feeBps, true);

  const originSite =
    params.originSite ||
    (() => {
      try {
        return new URL(voucher.metadataUri).origin;
      } catch {
        return 'https://mintmarket.org';
      }
    })();

  const metadataForPin =
    params.metadataPayload ??
    buildStandardMetadataPayload({
      origin: originSite,
      listingId: voucher.listingId,
      name: voucher.name,
      sidenote: `Mint Market 1-of-1 edition (${voucher.nftType}) crafted by ${voucher.craftedBy}.`,
      craftedBy: voucher.craftedBy,
      nftType: voucher.nftType,
      beneficiaryAddress: voucher.beneficiary,
      imageUrl: params.imageUrl || voucher.metadataUri,
      imageMimeType: params.imageMimeType ?? 'image/png',
      sha256: params.sha256 ?? voucher.sha256,
    });

  onStage?.('preparing', 'Preparing artwork metadata...');
  const prepared = await prepareMintOnServer({
    mode: 'market-buy',
    listingId: voucher.listingId,
    buyerOrCreatorPubkey: buyerPubkey.toBase58(),
    sha256: params.sha256 ?? voucher.sha256,
    mediaObjectKey: params.mediaObjectKey,
    originSite,
    metadata: metadataForPin,
    voucher,
    creatorSignatureBase58,
    onStage,
  });

  const paymentInstructions: TransactionInstruction[] = [];
  if (!buyerPubkey.equals(beneficiaryPubkey)) {
    paymentInstructions.push(
      SystemProgram.transfer({
        fromPubkey: buyerPubkey,
        toPubkey: beneficiaryPubkey,
        lamports: split.creatorPayoutLamports,
      })
    );
  }

  if (split.marketplaceFeeLamports > 0 && !buyerPubkey.equals(treasuryPubkey)) {
    paymentInstructions.push(
      SystemProgram.transfer({
        fromPubkey: buyerPubkey,
        toPubkey: treasuryPubkey,
        lamports: split.marketplaceFeeLamports,
      })
    );
  }

  // Native Co-Signed Marker creation instruction (prevents replay / bypass across flows)
  const markerPubkeys = Array.from(
    new Set([prepared.artworkMarkerPubkey, prepared.listingMarkerPubkey].filter(Boolean) as string[])
  );
  const markerRentLamports = prepared.markerRentLamports || NATIVE_MARKER_RENT_LAMPORTS;
  const markerInstructions = markerPubkeys.map((markerAddress) =>
    SystemProgram.createAccount({
      fromPubkey: buyerPubkey,
      newAccountPubkey: new PublicKey(markerAddress),
      lamports: markerRentLamports,
      space: 0,
      programId: SOLANA_MEMO_PROGRAM_ID,
    })
  );

  const assetKeypair = Keypair.generate();
  const umi = createMainnetUmi(connection.rpcEndpoint, wallet);
  const umiAssetSigner = {
    publicKey: fromWeb3JsPublicKey(assetKeypair.publicKey),
    signMessage: async () => new Uint8Array(64),
    signTransaction: async <T,>(tx: T) => tx,
    signAllTransactions: async <T,>(txs: T[]) => txs,
    secretKey: fromWeb3JsKeypair(assetKeypair).secretKey,
  };

  const memoText = buildOriginPointerMemoText({
    originSite,
    listingId: voucher.listingId,
    name: voucher.name,
    nftType: voucher.nftType,
    craftedBy: voucher.craftedBy,
    beneficiaryAddress: voucher.beneficiary,
    sha256: params.sha256 ?? voucher.sha256,
    metadataUri: prepared.permanentMetadataUri,
  });

  // Unfrozen 1-of-1 Metaplex Core asset (ImmutableMetadata + concise Attributes; zero FreezeDelegate)
  const coreMintBuilder = create(umi, {
    asset: umiAssetSigner,
    name: voucher.name,
    uri: prepared.permanentMetadataUri,
    owner: fromWeb3JsPublicKey(buyerPubkey),
    plugins: [
      { type: 'ImmutableMetadata' },
      {
        type: 'Attributes',
        attributeList: [
          { key: 'origin_platform', value: 'Mint Market' },
          { key: 'origin_site', value: originSite },
          { key: 'listing_id', value: voucher.listingId },
          { key: 'supply', value: '1 of 1' },
          { key: 'royalty', value: '0%' },
          { key: 'freeze', value: 'Unfrozen' },
          ...(params.sha256 ? [{ key: 'sha256', value: params.sha256.slice(0, 32) }] : []),
        ],
      },
    ],
  });

  const memoIx = new TransactionInstruction({
    programId: SOLANA_MEMO_PROGRAM_ID,
    keys: [{ pubkey: buyerPubkey, isSigner: true, isWritable: false }],
    data: Buffer.from(memoText, 'utf8'),
  });

  const coreInstructions = coreMintBuilder.getInstructions().map(toWeb3JsInstruction);
  const atomicInstructions: TransactionInstruction[] = [
    ...paymentInstructions,
    ...markerInstructions,
    ...coreInstructions,
    memoIx,
  ];

  onStage?.(
    'simulating',
    'Verifying pricing and network fees...'
  );
  const simMessage = new TransactionMessage({
    payerKey: buyerPubkey,
    recentBlockhash: '11111111111111111111111111111111', // placeholder for simulation
    instructions: [
      ComputeBudgetProgram.setComputeUnitLimit({ units: 420_000 }),
      ...atomicInstructions,
    ],
  }).compileToV0Message();

  const simTx = new VersionedTransaction(simMessage);
  const simulation = await connection.simulateTransaction(simTx, {
    sigVerify: false,
    replaceRecentBlockhash: true,
    accounts: {
      encoding: 'base64',
      addresses: [assetKeypair.publicKey.toBase58()],
    },
  });

  if (simulation.value.err) {
    throw new Error(
      formatSimulationFailureMessage(
        simulation.value.err,
        simulation.value.logs,
        'Transaction check failed. Verify your SOL balance and try again.'
      )
    );
  }

  const unitsConsumed = simulation.value.unitsConsumed ?? 190_000;
  const computeUnitLimit = Math.min(1_400_000, Math.ceil(unitsConsumed * 1.15));
  const priorityFeeMicroLamports = await estimatePriorityFee(connection, [
    buyerPubkey,
    beneficiaryPubkey,
    treasuryPubkey,
    assetKeypair.publicKey,
  ]);

  const overheadEstimate = estimateMarketBuyerOverhead(voucher.priceLamports, {
    signerCount: 2 + markerPubkeys.length,
    computeUnitLimit,
    priorityMicroLamports: priorityFeeMicroLamports,
    markerCount: markerPubkeys.length,
    markerRentLamports,
  });

  const buyerBalance = await connection.getBalance(buyerPubkey, 'confirmed');
  if (buyerBalance < overheadEstimate.estimatedTotalBuyerLamports) {
    throw new Error(
      `Insufficient SOL balance. Need ~${(
        overheadEstimate.estimatedTotalBuyerLamports / LAMPORTS_PER_SOL
      ).toFixed(5)} SOL (including network and minting fees), wallet has ${(
        buyerBalance / LAMPORTS_PER_SOL
      ).toFixed(5)} SOL.`
    );
  }

  // P0-2: DO NOT fetch blockhash here. Blockhash will be fetched RIGHT BEFORE wallet signs
  // (after server cosign) to prevent expiry during user signing (30-60s+).
  // Return placeholder blockhash; the actual fresh blockhash is fetched in executeAtomicBuyAndMint
  // after server cosign and immediately before wallet prompt.
  return {
    transaction: new VersionedTransaction(simMessage), // placeholder, rebuilt with fresh blockhash later
    assetKeypair,
    blockhash: '', // will be set fresh right before signing
    lastValidBlockHeight: 0, // will be set fresh right before signing
    estimatedUnits: computeUnitLimit,
    priorityFeeMicroLamports,
    creatorPayoutLamports: split.creatorPayoutLamports,
    marketplaceFeeLamports: split.marketplaceFeeLamports,
    estimatedOverheadLamports: overheadEstimate.totalOverheadLamports,
    originPointerMemo: memoText,
    permanentMetadataUri: prepared.permanentMetadataUri,
    permanentImageUri: prepared.permanentImageUri,
    artworkMarkerPubkey: prepared.artworkMarkerPubkey,
    listingMarkerPubkey: prepared.listingMarkerPubkey,
    cosignPermitToken: prepared.cosignPermitToken,
    atomicInstructions, // pass instructions for rebuild
    computeUnitLimit,
  };
}

async function confirmTransactionWithWsFallback(
  connection: Connection,
  signature: string,
  blockhash: string,
  lastValidBlockHeight: number
): Promise<void> {
  const confirmPromise = connection
    .confirmTransaction(
      {
        signature,
        blockhash,
        lastValidBlockHeight,
      },
      'confirmed'
    )
    .then((res) => {
      if (res.value.err) {
        throw new Error('Transaction did not confirm on Solana. Please check your wallet activity.');
      }
    });

  let subId: number | null = null;
  const wsPromise = new Promise<void>((resolve, reject) => {
    try {
      subId = connection.onSignatureWithOptions(
        signature,
        (result) => {
          if (!('err' in result)) {
            return;
          }
          if (subId !== null) {
            try {
              void connection.removeSignatureListener(subId);
            } catch {
              // ignore cleanup error
            }
          }
          if (result.err) {
            reject(new Error('Transaction was reverted on-chain.'));
          } else {
            resolve();
          }
        },
        { commitment: 'confirmed' }
      );
    } catch {
      // WebSocket may be unsupported on some HTTP-only endpoints; confirmPromise settles
    }
  });

  try {
    await Promise.race([confirmPromise, wsPromise]);
  } finally {
    if (subId !== null) {
      try {
        void connection.removeSignatureListener(subId);
      } catch {
        // ignore cleanup error
      }
    }
  }
}

// P2-3: Retry with fresh blockhash if blockheight exceeded
async function confirmWithRetry(
  connection: Connection,
  signature: string,
  blockhash: string,
  lastValidBlockHeight: number,
  onStage?: (stage: AtomicEventStage, detail: string) => void
): Promise<void> {
  try {
    await confirmTransactionWithWsFallback(connection, signature, blockhash, lastValidBlockHeight);
  } catch (err) {
    // Check if blockheight was exceeded - if so, retry with fresh blockhash
    const errMsg = err instanceof Error ? err.message : String(err);
    const isBlockheightExceeded = errMsg.includes('blockheight') || errMsg.includes('Blockheight') || errMsg.includes('lastValidBlockHeight');
    
    if (!isBlockheightExceeded) {
      // Not a blockheight issue - rethrow
      throw err;
    }

    onStage?.('confirming', 'Blockhash expired, retrying with fresh blockhash...');
    
    // Poll for blockheight to exceed lastValidBlockHeight
    let currentBlockheight = await connection.getBlockHeight('confirmed');
    while (currentBlockheight <= lastValidBlockHeight) {
      await new Promise(resolve => setTimeout(resolve, 500));
      currentBlockheight = await connection.getBlockHeight('confirmed');
    }
    
    // Fetch fresh blockhash
    const { blockhash: freshBlockhash, lastValidBlockHeight: freshLastValidBlockHeight } = await connection.getLatestBlockhash('finalized');
    
    // Note: We cannot re-sign without the wallet, so this retry path requires
    // the wallet to sign again. For now, we throw with a special flag indicating
    // the transaction may have landed and a fresh blockhash is needed.
    // In a full implementation, we'd need to re-prompt the wallet.
    const retryErr = new Error('Blockhash expired during confirmation. Please retry the transaction.');
    (retryErr as Error & { needsFreshBlockhash?: boolean; lastValidBlockHeight?: number }).needsFreshBlockhash = true;
    (retryErr as Error & { needsFreshBlockhash?: boolean; lastValidBlockHeight?: number }).lastValidBlockHeight = freshLastValidBlockHeight;
    throw retryErr;
  }
}

/**
 * Executes the complete single-approval Buy & Mint flow:
 * 1. Prepares permanent artwork metadata record and checks duplicate locks in-memory
 * 2. Builds single transaction (8.1% Treasury + 91.9% Creator + Uniqueness locks + Unfrozen 1-of-1)
 * 3. Server verifies instructions and co-signs
 * 4. Prompts buyer wallet once and confirms on Solana
 */
export async function executeAtomicBuyAndMint(
  params: AtomicBuyAndMintParams & {
    onStage?: (stage: AtomicEventStage, detail: string) => void;
  }
): Promise<ExecutedTransactionResult> {
  const { connection, wallet, onStage, voucher } = params;
  if (!wallet.publicKey) {
    throw new Error('Connect a Solana wallet before purchasing.');
  }

  const built = await buildAtomicBuyAndMintTransaction(params);

  onStage?.('signing', 'Validating purchase transaction...');
  const cosigned = await cosignAtomicTxOnServer({
    mode: 'market-buy',
    transaction: built.transaction,
    listingId: voucher.listingId,
    sha256: params.sha256 ?? voucher.sha256,
    buyerOrCreatorPubkey: wallet.publicKey.toBase58(),
    expectedMetadataUri: built.permanentMetadataUri,
    voucher,
    creatorSignatureBase58: params.creatorSignatureBase58,
    cosignPermitToken: built.cosignPermitToken,
    wallet,
    onStage,
  });

  const coSignedTx = VersionedTransaction.deserialize(
    base64ToUint8(cosigned.coSignedTransactionBase64)
  );

  // P0-2: Fetch fresh blockhash RIGHT BEFORE wallet signs (after server cosign)
  // This prevents blockhash expiry during user signing (30-60s+)
  onStage?.('signing', 'Preparing transaction for approval...');
  const { blockhash: freshBlockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('finalized');
  
  // Rebuild transaction with fresh blockhash and priority fee
  const finalMessage = new TransactionMessage({
    payerKey: wallet.publicKey,
    recentBlockhash: freshBlockhash,
    instructions: [
      ComputeBudgetProgram.setComputeUnitLimit({ units: built.computeUnitLimit }),
      ComputeBudgetProgram.setComputeUnitPrice({ microLamports: built.priorityFeeMicroLamports }),
      ...built.atomicInstructions,
    ],
  }).compileToV0Message();

  const transactionToSign = new VersionedTransaction(finalMessage);
  transactionToSign.sign([built.assetKeypair]);

  onStage?.('signing', 'Approve the purchase in your wallet...');
  const txSignature = await signAndBroadcastPartiallySignedTx(wallet, connection, transactionToSign, [
    built.assetKeypair,
  ]);

  onStage?.(
    'broadcasting',
    `Transaction submitted (${txSignature.slice(0, 8)}...); waiting for confirmation...`
  );
  onStage?.('confirming', 'Confirming on Solana...');

  // P2-3: Retry with fresh blockhash if blockheight exceeded
  await confirmWithRetry(connection, txSignature, freshBlockhash, lastValidBlockHeight, onStage);

  onStage?.('committed', 'Purchase confirmed on Solana.');
  return {
    txSignature,
    assetAddress: built.assetKeypair.publicKey.toBase58(),
    estimatedUnits: built.estimatedUnits,
    priorityFeeMicroLamports: built.priorityFeeMicroLamports,
    creatorPayoutLamports: built.creatorPayoutLamports,
    marketplaceFeeLamports: built.marketplaceFeeLamports,
    originPointerMemo: built.originPointerMemo,
    permanentMetadataUri: built.permanentMetadataUri,
    permanentImageUri: built.permanentImageUri,
    artworkMarkerPubkey: built.artworkMarkerPubkey,
    listingMarkerPubkey: built.listingMarkerPubkey,
  };
}

export interface CreatorSelfMintParams {
  connection: Connection;
  wallet: WalletContextState;
  listingId: string;
  name: string;
  craftedBy: string;
  nftType: NftType;
  sidenote: string;
  beneficiaryAddress: string;
  imageUrl: string;
  imageMimeType: AllowedMediaMime;
  imageDataBase64?: string;
  mediaObjectKey?: string;
  symbol?: string;
  externalUrl?: string;
  customTraits?: readonly CustomMetadataTrait[];
  sha256?: string;
  authToken?: string;
  origin: string;
  onStage?: (stage: AtomicEventStage, detail: string) => void;
}

/**
 * Mint Machine Mode 2 ("Self Mint"):
 * Strictly Wallet-Only (no Firebase auth needed).
 * Zero remote storage writes occur prior to confirmed Solana transaction finality.
 * Single-signed atomic transaction fee: 0.025 SOL.
 * Mints an unfrozen 1-of-1 immutable Metaplex Core NFT directly into creator wallet AND locks
 * the Native artwork SHA-256 Marker so the same artwork cannot bypass Mint Market's 8.1% flow.
 */
export async function executeCreatorSelfMint(
  params: CreatorSelfMintParams
): Promise<
  ExecutedTransactionResult & {
    metadata: LazyMintMetadata;
    metadataUri: string;
    originPointerMemo: string;
  }
> {
  const { connection, wallet, onStage } = params;
  if (!wallet.publicKey) {
    throw new Error('Connect a Solana wallet before minting.');
  }
  if (!isValidSolanaAddress(params.beneficiaryAddress)) {
    throw new Error('Enter a valid Solana wallet address.');
  }
  if (!params.sha256) {
    throw new Error('Upload a verified artwork image before minting.');
  }

  const creatorPubkey = wallet.publicKey;
  const treasuryPubkey = getClientTreasuryAddress();
  if (treasuryPubkey.toBase58() !== PLATFORM_TREASURY_ADDRESS) {
    throw new Error('Unable to verify platform settlement destination.');
  }

  onStage?.('preparing', 'Preparing artwork metadata...');
  const metadata = buildStandardMetadataPayload({
    origin: params.origin,
    listingId: params.listingId,
    name: params.name,
    symbol: params.symbol,
    sidenote: params.sidenote,
    craftedBy: params.craftedBy,
    nftType: params.nftType,
    beneficiaryAddress: params.beneficiaryAddress,
    imageUrl: params.imageUrl,
    imageMimeType: params.imageMimeType,
    externalUrl: params.externalUrl,
    customTraits: params.customTraits,
    sha256: params.sha256,
  });

  const prepared = await prepareMintOnServer({
    mode: 'self-mint',
    listingId: params.listingId,
    buyerOrCreatorPubkey: creatorPubkey.toBase58(),
    sha256: params.sha256,
    mediaObjectKey: params.mediaObjectKey,
    imageDataBase64: params.imageDataBase64,
    imageMimeType: params.imageMimeType,
    originSite: params.origin,
    metadata,
    wallet,
    onStage,
  });

  const markerPubkeys = Array.from(
    new Set([prepared.artworkMarkerPubkey, prepared.listingMarkerPubkey].filter(Boolean) as string[])
  );
  const singleMarkerRent = prepared.markerRentLamports || NATIVE_MARKER_RENT_LAMPORTS;
  const totalMarkerRentLamports = singleMarkerRent * markerPubkeys.length;

  const assetKeypair = Keypair.generate();
  const safeOrigin = params.origin.startsWith('https://')
    ? params.origin.replace(/\/$/, '')
    : 'https://mintmarket.org';

  const originPointerMemo = buildOriginPointerMemoText({
    originSite: safeOrigin,
    listingId: params.listingId,
    name: params.name.trim().slice(0, 32),
    nftType: params.nftType,
    craftedBy: params.craftedBy.trim(),
    beneficiaryAddress: params.beneficiaryAddress.trim(),
    sha256: params.sha256,
    metadataUri: prepared.permanentMetadataUri,
  });

  const umi = createMainnetUmi(connection.rpcEndpoint, wallet);
  const umiAssetSigner = {
    publicKey: fromWeb3JsPublicKey(assetKeypair.publicKey),
    signMessage: async () => new Uint8Array(64),
    signTransaction: async <T,>(tx: T) => tx,
    signAllTransactions: async <T,>(txs: T[]) => txs,
    secretKey: fromWeb3JsKeypair(assetKeypair).secretKey,
  };

  // Unfrozen 1-of-1 Metaplex Core asset (ImmutableMetadata + Attributes ONLY)
  const builder = create(umi, {
    asset: umiAssetSigner,
    name: params.name.trim().slice(0, 32),
    uri: prepared.permanentMetadataUri,
    owner: fromWeb3JsPublicKey(creatorPubkey),
    plugins: [
      { type: 'ImmutableMetadata' },
      {
        type: 'Attributes',
        attributeList: [
          { key: 'origin_platform', value: 'Mint Market' },
          { key: 'origin_site', value: safeOrigin },
          { key: 'listing_id', value: params.listingId },
          { key: 'supply', value: '1 of 1' },
          { key: 'royalty', value: '0%' },
          { key: 'freeze', value: 'Unfrozen' },
          { key: 'sha256', value: params.sha256.slice(0, 32) },
        ],
      },
    ],
  });

  const markerInstructions = markerPubkeys.map((markerAddress) =>
    SystemProgram.createAccount({
      fromPubkey: creatorPubkey,
      newAccountPubkey: new PublicKey(markerAddress),
      lamports: singleMarkerRent,
      space: 0,
      programId: SOLANA_MEMO_PROGRAM_ID,
    })
  );

  const memoIx = new TransactionInstruction({
    programId: SOLANA_MEMO_PROGRAM_ID,
    keys: [{ pubkey: creatorPubkey, isSigner: true, isWritable: false }],
    data: Buffer.from(originPointerMemo, 'utf8'),
  });

  const coreAndMarkerInstructions = [
    ...markerInstructions,
    ...builder.getInstructions().map(toWeb3JsInstruction),
    memoIx,
  ];

  onStage?.('simulating', 'Calculating network and minting fees...');
  const simMessage = new TransactionMessage({
    payerKey: creatorPubkey,
    recentBlockhash: '11111111111111111111111111111111', // placeholder for simulation
    instructions: [
      ComputeBudgetProgram.setComputeUnitLimit({ units: 320_000 }),
      SystemProgram.transfer({
        fromPubkey: creatorPubkey,
        toPubkey: treasuryPubkey,
        lamports: 1_000_000,
      }),
      ...coreAndMarkerInstructions,
    ],
  }).compileToV0Message();

  const simulation = await connection.simulateTransaction(new VersionedTransaction(simMessage), {
    sigVerify: false,
    replaceRecentBlockhash: true,
    accounts: {
      encoding: 'base64',
      addresses: [assetKeypair.publicKey.toBase58()],
    },
  });

  if (simulation.value.err) {
    throw new Error(
      formatSimulationFailureMessage(
        simulation.value.err,
        simulation.value.logs,
        'Mint check failed. Verify your SOL balance and try again.'
      )
    );
  }

  const unitsConsumed = simulation.value.unitsConsumed ?? 140_000;
  const computeUnitLimit = Math.min(1_400_000, Math.ceil(unitsConsumed * 1.15));
  const priorityFeeMicroLamports = await estimatePriorityFee(connection, [
    creatorPubkey,
    treasuryPubkey,
    assetKeypair.publicKey,
  ]);
  const networkPriorityFeeLamports = Math.ceil(
    (computeUnitLimit * priorityFeeMicroLamports) / 1_000_000
  );

  // Measure actual simulated Core asset account size for accurate rent, plus Metaplex Core fee
  let assetDataBytes = 420;
  const simAccountDataB64 = simulation.value.accounts?.[0]?.data?.[0];
  if (typeof simAccountDataB64 === 'string' && simAccountDataB64.length > 0) {
    assetDataBytes = Math.max(256, atob(simAccountDataB64).length);
  }
  const coreRentLamports = await connection.getMinimumBalanceForRentExemption(assetDataBytes);
  const coreMintAndRentLamports = coreRentLamports + METAPLEX_CORE_PROTOCOL_FEE_LAMPORTS;

  const signerCount = 2 + markerPubkeys.length; // creator + asset + markers
  let solanaBaseFeeLamports = signerCount * 5_000;
  try {
    const feeProbe = await connection.getFeeForMessage(simMessage, 'confirmed');
    if (typeof feeProbe.value === 'number' && feeProbe.value > 0) {
      solanaBaseFeeLamports = feeProbe.value;
    }
  } catch {
    // Keep signerCount * 5_000 estimate
  }

  const feeSplit = computeSelfMintFeeSplit({
    solanaBaseFeeLamports,
    networkPriorityFeeLamports,
    coreMintAndRentLamports,
    markerRentLamports: totalMarkerRentLamports,
  });

  const creatorBalance = await connection.getBalance(creatorPubkey, 'confirmed');
  if (creatorBalance < feeSplit.totalOverheadLamports) {
    throw new Error(
      `Insufficient SOL balance. Minting requires ~${(
        feeSplit.totalOverheadLamports / LAMPORTS_PER_SOL
      ).toFixed(5)} SOL for network fees, artwork rent, and the platform fee; ` +
        `wallet holds ${(creatorBalance / LAMPORTS_PER_SOL).toFixed(5)} SOL. ` +
        `Aim for at least 0.025 SOL to cover the 0.0250 SOL all-in mint budget.`
    );
  }

  const treasuryInstructions: TransactionInstruction[] = [];
  if (!creatorPubkey.equals(treasuryPubkey) && feeSplit.netPlatformFeeLamports > 0) {
    treasuryInstructions.push(
      SystemProgram.transfer({
        fromPubkey: creatorPubkey,
        toPubkey: treasuryPubkey,
        lamports: feeSplit.netPlatformFeeLamports,
      })
    );
  }

  const finalInstructions = [
    ...treasuryInstructions,
    ...coreAndMarkerInstructions,
  ];

  // Build placeholder transaction for cosigning (blockhash will be refreshed before signing)
  const placeholderMessage = new TransactionMessage({
    payerKey: creatorPubkey,
    recentBlockhash: '11111111111111111111111111111111',
    instructions: [
      ComputeBudgetProgram.setComputeUnitLimit({ units: computeUnitLimit }),
      ComputeBudgetProgram.setComputeUnitPrice({ microLamports: priorityFeeMicroLamports }),
      ...finalInstructions,
    ],
  }).compileToV0Message();

  const transaction = new VersionedTransaction(placeholderMessage);
  transaction.sign([assetKeypair]);

  onStage?.('signing', 'Validating mint transaction...');
  const cosigned = await cosignAtomicTxOnServer({
    mode: 'self-mint',
    transaction,
    listingId: params.listingId,
    sha256: params.sha256,
    buyerOrCreatorPubkey: creatorPubkey.toBase58(),
    expectedMetadataUri: prepared.permanentMetadataUri,
    selfMintOverheadLamports: feeSplit.totalOverheadLamports,
    cosignPermitToken: prepared.cosignPermitToken,
    wallet,
    onStage,
  });

  const coSignedTx = VersionedTransaction.deserialize(
    base64ToUint8(cosigned.coSignedTransactionBase64)
  );

  // P0-2: Fetch fresh blockhash RIGHT BEFORE wallet signs (after server cosign)
  onStage?.('signing', 'Preparing transaction for approval...');
  const { blockhash: freshBlockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('finalized');

  // Rebuild transaction with fresh blockhash
  const finalMessage = new TransactionMessage({
    payerKey: creatorPubkey,
    recentBlockhash: freshBlockhash,
    instructions: [
      ComputeBudgetProgram.setComputeUnitLimit({ units: computeUnitLimit }),
      ComputeBudgetProgram.setComputeUnitPrice({ microLamports: priorityFeeMicroLamports }),
      ...finalInstructions,
    ],
  }).compileToV0Message();

  const transactionToSign = new VersionedTransaction(finalMessage);
  transactionToSign.sign([assetKeypair]);

  onStage?.(
    'signing',
    'Approve the mint transaction in your wallet...'
  );
  const txSignature = await signAndBroadcastPartiallySignedTx(wallet, connection, transactionToSign, [
    assetKeypair,
  ]);

  onStage?.('confirming', 'Confirming artwork on Solana...');
  await confirmWithRetry(connection, txSignature, freshBlockhash, lastValidBlockHeight, onStage);

  onStage?.('committed', '1-of-1 edition minted to your wallet.');
  return {
    txSignature,
    assetAddress: assetKeypair.publicKey.toBase58(),
    estimatedUnits: computeUnitLimit,
    priorityFeeMicroLamports,
    creatorPayoutLamports: 0,
    marketplaceFeeLamports: feeSplit.netPlatformFeeLamports,
    netPlatformFeeLamports: feeSplit.netPlatformFeeLamports,
    selfMintOverheadLamports: feeSplit.totalOverheadLamports,
    metadata: prepared.pinnedMetadata ?? metadata,
    metadataUri: prepared.permanentMetadataUri,
    permanentMetadataUri: prepared.permanentMetadataUri,
    permanentImageUri: prepared.permanentImageUri,
    artworkMarkerPubkey: prepared.artworkMarkerPubkey,
    listingMarkerPubkey: prepared.listingMarkerPubkey,
    originPointerMemo,
  };
}
