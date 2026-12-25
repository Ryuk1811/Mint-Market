/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { create, createCollection, mplCore } from '@metaplex-foundation/mpl-core';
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
  NATIVE_MARKER_RENT_LAMPORTS,
  PLATFORM_TREASURY_ADDRESS,
  SOLANA_MEMO_PROGRAM_ID,
  computeAtomicPriceSplit,
  computeSelfMintFeeSplit,
  estimateMarketBuyerOverhead,
  getMinListingLamports,
  getMinListingPriceSol,
  getSignerRpcUrl,
  getSolanaClusterId,
  getClientMarketplaceFeeBps,
  getClientTreasuryAddress,
  getConfiguredCollectionAddress,
  MINT_MARKET_COLLECTION_FAMILY,
  MINT_MARKET_COLLECTION_NAME,
  isValidSolanaAddress,
} from './solanaConfig';
import {
  getExpectedGenesisHash,
  getNetworkDisplayLabel,
  type SolanaNetworkId,
} from './networkNamespace';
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
  /** Optional verified collection pubkey to mint the asset into (Mainnet preferred). */
  collectionPubkey?: PublicKey | null;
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

export const SOLANA_MAX_TX_BYTES = 1232;
export const SOLANA_MAX_TX_BASE64_BYTES = 1644;

function isUserRejectionError(err: unknown): boolean {
  if (!err) return false;
  if (typeof err === 'object' && 'code' in err) {
    const code = (err as { code?: unknown }).code;
    if (code === 4001 || code === 'ACTION_REJECTED') return true;
  }
  const msg = err instanceof Error ? err.message : String(err);
  return /user rejected|rejected the request|declined|cancelled by user|canceled by user|approval denied/i.test(
    msg
  );
}

function bytesEqualExact(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function isNonZeroSignature(sig: Uint8Array | undefined): boolean {
  if (!sig || sig.length !== 64) return false;
  return sig.some((byte) => byte !== 0);
}

function assertTxWithinSolanaMtu(bytes: Uint8Array, label: string): void {
  if (bytes.byteLength > SOLANA_MAX_TX_BYTES) {
    const b64Len = Math.ceil(bytes.byteLength / 3) * 4;
    throw new Error(
      `${label} exceeded Solana's 1,232-byte transaction size limit (${bytes.byteLength} raw / ${b64Len} base64 bytes).`
    );
  }
}

function verifyCoSignedSignaturesPresent(
  tx: VersionedTransaction,
  expectedNonPayerPubkeys: readonly string[],
  label = 'Server co-signature'
): void {
  const staticKeys = tx.message.staticAccountKeys;
  const numRequired = tx.message.header.numRequiredSignatures;
  for (const pubkey of expectedNonPayerPubkeys) {
    const idx = staticKeys.findIndex((k) => k.toBase58() === pubkey);
    if (idx < 0 || idx >= numRequired) {
      throw new Error(
        `Missing required server signature slot for ${pubkey.slice(0, 6)}... in ${label}.`
      );
    }
    if (!isNonZeroSignature(tx.signatures[idx])) {
      throw new Error(
        `Missing required server signature for ${pubkey.slice(0, 6)}... in ${label}.`
      );
    }
  }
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

  if (err instanceof Error && err.message.trim()) {
    return `Transaction simulation failed: ${err.message.trim()}`;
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
  coSignedTx: VersionedTransaction,
  requiredNonPayerPubkeys: readonly string[],
  onStage?: (stage: AtomicEventStage, detail: string) => void
): Promise<string> {
  // Snapshot pre-attached non-payer signatures (assetKeypair + server markers)
  // and compiled message bytes BEFORE handing the transaction to the wallet.
  // Never rebuild or strip server co-signatures, and never double-prompt if the
  // user rejects approval.
  verifyCoSignedSignaturesPresent(coSignedTx, requiredNonPayerPubkeys, 'pre-wallet transaction');
  const preMsgBytes = coSignedTx.message.serialize();
  const preSignatures = coSignedTx.signatures.map((s) => new Uint8Array(s));
  const staticKeys = coSignedTx.message.staticAccountKeys;

  // Primary cross-wallet path (Phantom, Solflare, Backpack, Coinbase, Trust, Ledger):
  // `signTransaction` returns the wallet-signed VersionedTransaction without
  // dropping pre-attached signatures, letting us verify integrity before send.
  if (typeof wallet.signTransaction === 'function') {
    let walletSignedTx: VersionedTransaction;
    try {
      walletSignedTx = await withWalletTimeout(
        wallet.signTransaction(coSignedTx),
        'Wallet transaction approval'
      );
    } catch (err) {
      if (isUserRejectionError(err)) {
        throw new Error('Wallet approval was declined.');
      }
      throw err;
    }

    const postMsgBytes = walletSignedTx.message.serialize();
    if (!bytesEqualExact(preMsgBytes, postMsgBytes)) {
      throw new Error(
        'Your wallet modified a co-signed transaction before signing. Please try again with a standard Solana wallet approval.'
      );
    }

    // If a quirky wallet adapter left the message untouched but zeroed a
    // pre-attached non-payer signature slot, restore the verified bytes.
    for (const pubkey of requiredNonPayerPubkeys) {
      const idx = staticKeys.findIndex((k) => k.toBase58() === pubkey);
      if (idx > 0 && idx < walletSignedTx.signatures.length) {
        if (!isNonZeroSignature(walletSignedTx.signatures[idx]) && isNonZeroSignature(preSignatures[idx])) {
          walletSignedTx.signatures[idx] = new Uint8Array(preSignatures[idx]);
        }
      }
    }

    verifyCoSignedSignaturesPresent(walletSignedTx, requiredNonPayerPubkeys, 'wallet-signed transaction');
    const serialized = walletSignedTx.serialize();
    assertTxWithinSolanaMtu(serialized, 'Signed transaction');

    const feePayerSig =
      walletSignedTx.signatures[0] && isNonZeroSignature(walletSignedTx.signatures[0])
        ? bs58.encode(walletSignedTx.signatures[0])
        : '';

    onStage?.('broadcasting', 'Broadcasting transaction to Solana...');
    try {
      return await connection.sendRawTransaction(serialized, {
        skipPreflight: false,
        preflightCommitment: 'confirmed',
        maxRetries: 3,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (feePayerSig && /already been processed/i.test(msg)) {
        const statusRes = await connection
          .getSignatureStatuses([feePayerSig], { searchTransactionHistory: true })
          .catch(() => null);
        const entry = statusRes?.value?.[0];
        if (entry && !entry.err) {
          return feePayerSig;
        }
      }
      throw err;
    }
  }

  // Fallback for wallets that only expose `sendTransaction` (without `signTransaction`).
  // Intentionally omit `signers` so the adapter does NOT strip or re-sign
  // the already-attached asset and server marker signatures.
  if (typeof wallet.sendTransaction === 'function') {
    onStage?.('broadcasting', 'Submitting transaction via your wallet...');
    try {
      return await withWalletTimeout(
        wallet.sendTransaction(coSignedTx, connection, {
          skipPreflight: false,
          preflightCommitment: 'confirmed',
          maxRetries: 3,
        }),
        'Wallet transaction approval'
      );
    } catch (err) {
      if (isUserRejectionError(err)) {
        throw new Error('Wallet approval was declined.');
      }
      throw err;
    }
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

/**
 * Creates a verified Metaplex Core Collection asset.
 * Returns the collection public key. Call once per network (mainnet/devnet).
 * The collection asset must be created before any asset can be minted into it.
 * Since creating a collection is a separate on-chain transaction, this returns
 * the unsigned VersionedTransaction that the caller submits.
 */
export async function buildCreateCollectionTransaction(
  connection: Connection,
  wallet: WalletContextState,
  params: {
    name: string;
    uri: string;
    updateAuthority?: PublicKey | null;
    plugins?: Array<{ type: 'ImmutableMetadata' | 'UpdateDelegate' | string }>;
  }
): Promise<{ transaction: VersionedTransaction; collectionKeypair: Keypair }> {
  const umi = createMainnetUmi(connection.rpcEndpoint, wallet);
  const collectionKeypair = Keypair.generate();
  const payer = wallet.publicKey;

  if (!payer) {
    throw new Error('Connect a wallet before creating a collection.');
  }

  const collectionSigner = {
    publicKey: fromWeb3JsPublicKey(collectionKeypair.publicKey),
    signMessage: async (msg: Uint8Array) => {
      const { sign } = await import('@noble/ed25519');
      return sign(msg, collectionKeypair.secretKey);
    },
    signTransaction: async <T>(tx: T) => tx,
    signAllTransactions: async <T>(txs: T[]) => txs,
  };

  const builder = createCollection(umi, {
    collection: collectionSigner,
    name: params.name.trim().slice(0, 32),
    uri: params.uri,
    ...(params.updateAuthority ? { updateAuthority: fromWeb3JsPublicKey(params.updateAuthority) } : {}),
    plugins: [{ type: 'ImmutableMetadata' }] as Array<{
      type: 'ImmutableMetadata';
    }>,
  });

  const ix = builder.getInstructions().map(toWeb3JsInstruction);
  const msg = new TransactionMessage({
    payerKey: payer,
    recentBlockhash: await connection.getLatestBlockhash().then((b) => b.blockhash),
    instructions: ix,
  }).compileToV0Message();

  const tx = new VersionedTransaction(msg);
  tx.sign([collectionKeypair]);

  return { transaction: tx, collectionKeypair };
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
  /** Optional animation URL for animated/GLB/WEBP artwork — wallets render this as preview media. */
  animationUrl?: string;
  /** Optional verified collection grouping metadata ({ name, family }). */
  collection?: { name: string; family: string };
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
  const isGlb = params.imageMimeType === 'model/gltf-binary';
  const category: 'image' | 'vr' = isGlb ? 'vr' : 'image';
  const resolvedAnimationUrl = params.animationUrl || (isGlb ? fullImageUrl : undefined);

  return {
    name: params.name.trim().slice(0, 32),
    symbol: (params.symbol?.trim() || 'MM1').slice(0, 10),
    description: params.sidenote.trim().slice(0, 1000),
    image: fullImageUrl,
    ...(resolvedAnimationUrl ? { animation_url: resolvedAnimationUrl } : {}),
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
    seller_fee_basis_points: 0,
    properties: {
      category,
      files: [{ uri: fullImageUrl, type: params.imageMimeType, cdn: true }],
      creators: [
        {
          address: params.beneficiaryAddress.trim(),
          share: 100,
          ...(params.collection ? { verified: true } : {}),
        },
      ],
    },
    ...(params.collection
      ? { collection: { name: params.collection.name, family: params.collection.family } }
      : {}),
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
  collectionPubkey?: string;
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
        ...(input.collectionPubkey ? { collectionPubkey: input.collectionPubkey } : {}),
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
  if (!Number.isFinite(input.priceSol) || input.priceSol < getMinListingPriceSol()) {
    throw new Error(`Minimum listing price is ${getMinListingPriceSol().toFixed(2)} SOL.`);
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
    getMinListingLamports(),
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
async function verifyConnectionGenesisHash(
  connection: Connection,
  expectedNetwork: SolanaNetworkId
): Promise<void> {
  const expectedHash = getExpectedGenesisHash(expectedNetwork);
  let actualHash: string;
  try {
    actualHash = await connection.getGenesisHash();
  } catch {
    throw new Error(
      `Unable to verify active Solana cluster (${getNetworkDisplayLabel(expectedNetwork)}). Check your RPC connection and try again.`
    );
  }
  if (actualHash !== expectedHash) {
    throw new Error(
      `Network mismatch: your active RPC connection does not match ${getNetworkDisplayLabel(expectedNetwork)}. Switch your wallet and network toggle to match.`
    );
  }
}

export async function buildAtomicBuyAndMintTransaction(
  params: AtomicBuyAndMintParams & {
    onStage?: (stage: AtomicEventStage, detail: string) => void;
  }
): Promise<AtomicBuyAndMintResult> {
  const { connection, wallet, voucher, creatorSignatureBase58, onStage } = params;

  if (!wallet.publicKey) {
    throw new Error('Connect a Solana wallet before purchasing.');
  }

  const activeClusterForGenesis = getSolanaClusterId();
  await verifyConnectionGenesisHash(connection, activeClusterForGenesis);

  const verification = await verifyCreatorVoucherSignature(voucher, creatorSignatureBase58);
  if (!verification.valid) {
    throw new Error('Listing verification failed. Refresh and try again.');
  }

  const activeCluster = getSolanaClusterId();
  if (voucher.network !== activeCluster) {
    const voucherLabel = voucher.network === 'devnet' ? 'Solana Devnet' : 'Solana Mainnet';
    const activeLabel = activeCluster === 'devnet' ? 'Solana Devnet' : 'Solana Mainnet';
    throw new Error(
      `Network mismatch: this listing operates on ${voucherLabel}, while your toggle is on ${activeLabel}. Switch your network toggle and wallet to match.`
    );
  }

  // Resolve the verified collection for this network (explicit override or env config).
  const resolvedCollectionPubkey =
    params.collectionPubkey ?? getConfiguredCollectionAddress(activeCluster);

  const requiredMinLamports = activeCluster === 'devnet' ? 0 : 1_000_000_000;
  if (voucher.priceLamports < requiredMinLamports) {
    throw new Error('Minimum listing price is 1.00 SOL.');
  }

  const buyerPubkey = wallet.publicKey;
  const beneficiaryPubkey = new PublicKey(voucher.beneficiary);
  const treasuryPubkey =
    params.treasuryAddress !== undefined ? params.treasuryAddress : getClientTreasuryAddress();
  if (!treasuryPubkey || treasuryPubkey.toBase58() !== PLATFORM_TREASURY_ADDRESS) {
    throw new Error('Unable to verify settlement destination.');
  }

  const feeBps = params.marketplaceFeeBps ?? getClientMarketplaceFeeBps();
  const split =
    voucher.priceLamports > 0
      ? computeAtomicPriceSplit(voucher.priceLamports / LAMPORTS_PER_SOL, feeBps, true)
      : { totalLamports: 0, marketplaceFeeLamports: 0, creatorPayoutLamports: 0 };

  const originSite =
    params.originSite ||
    (() => {
      try {
        return new URL(voucher.metadataUri).origin;
      } catch {
        return 'https://mintmarket.org';
      }
    })();

  const metadataForPin = (() => {
    const collectionMeta = resolvedCollectionPubkey
      ? {
          collection: {
            name: MINT_MARKET_COLLECTION_NAME,
            family: MINT_MARKET_COLLECTION_FAMILY,
          },
        }
      : {};
    if (params.metadataPayload) {
      return { ...params.metadataPayload, ...collectionMeta };
    }
    return buildStandardMetadataPayload({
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
      ...collectionMeta,
    });
  })();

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
  if (split.creatorPayoutLamports > 0 && !buyerPubkey.equals(beneficiaryPubkey)) {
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

  // Unfrozen 1-of-1 Metaplex Core asset (`ImmutableMetadata` only).
  // All provenance attributes, origin site, SHA-256, and custom traits live in
  // the immutable IPFS JSON referenced by `uri`, keeping every V0 transaction
  // ~400+ bytes below Solana's 1,232-byte packet MTU.
  // When `collectionPubkey` is provided, the asset is minted into that
  // verified collection so wallets can render it as a verified collection item.
  const coreMintBuilder = create(umi, {
    asset: umiAssetSigner,
    name: voucher.name,
    uri: prepared.permanentMetadataUri,
    owner: fromWeb3JsPublicKey(buyerPubkey),
    ...(resolvedCollectionPubkey
      ? { collection: { publicKey: fromWeb3JsPublicKey(resolvedCollectionPubkey) } }
      : {}),
    plugins: [{ type: 'ImmutableMetadata' }],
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
      ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 25_000 }),
      ...atomicInstructions,
    ],
  }).compileToV0Message();

  const simTx = new VersionedTransaction(simMessage);
  assertTxWithinSolanaMtu(simTx.serialize(), 'Purchase transaction');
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

  let assetDataBytes = 420;
  const simAccountDataB64 = simulation.value.accounts?.[0]?.data?.[0];
  if (typeof simAccountDataB64 === 'string' && simAccountDataB64.length > 0) {
    assetDataBytes = Math.max(256, atob(simAccountDataB64).length);
  }
  const coreRentLamports = await connection
    .getMinimumBalanceForRentExemption(assetDataBytes)
    .catch(() => 2_900_000);
  const coreMintAndRentLamports = coreRentLamports + METAPLEX_CORE_PROTOCOL_FEE_LAMPORTS;

  const feeEstimateMsg = new TransactionMessage({
    payerKey: buyerPubkey,
    recentBlockhash: '11111111111111111111111111111111',
    instructions: [
      ComputeBudgetProgram.setComputeUnitLimit({ units: computeUnitLimit }),
      ComputeBudgetProgram.setComputeUnitPrice({ microLamports: priorityFeeMicroLamports }),
      ...atomicInstructions,
    ],
  }).compileToV0Message();

  const signerCount = 2 + markerPubkeys.length;
  let baseSignatureFeeLamports = signerCount * 5_000;
  try {
    const feeProbe = await connection.getFeeForMessage(feeEstimateMsg, 'confirmed');
    if (typeof feeProbe.value === 'number' && feeProbe.value > 0) {
      baseSignatureFeeLamports = feeProbe.value;
    }
  } catch {
    // Keep signerCount * 5_000 fallback
  }

  const overheadEstimate = estimateMarketBuyerOverhead(voucher.priceLamports, {
    signerCount: Math.max(1, Math.round(baseSignatureFeeLamports / 5_000)),
    computeUnitLimit,
    priorityMicroLamports: priorityFeeMicroLamports,
    coreMintAndRentLamports,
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

  // Final fresh blockhash + VersionedTransaction are built ONCE right before server
  // cosigning inside `executeAtomicBuyAndMint`, preserving server marker co-signatures.
  return {
    transaction: simTx,
    assetKeypair,
    blockhash: '',
    lastValidBlockHeight: 0,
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
    atomicInstructions,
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

async function confirmWithRetry(
  connection: Connection,
  signature: string,
  blockhash: string,
  lastValidBlockHeight: number,
  _onStage?: (stage: AtomicEventStage, detail: string) => void
): Promise<void> {
  // Check status first — handles fast confirmations and "already been processed"
  const checkLanded = async (): Promise<'confirmed' | 'failed' | 'pending'> => {
    try {
      const res = await connection.getSignatureStatuses([signature], {
        searchTransactionHistory: true,
      });
      const entry = res?.value?.[0];
      if (!entry) return 'pending';
      if (entry.err) {
        throw new Error(`Transaction failed on Solana: ${JSON.stringify(entry.err)}`);
      }
      if (
        entry.confirmationStatus === 'confirmed' ||
        entry.confirmationStatus === 'finalized'
      ) {
        return 'confirmed';
      }
      return 'pending';
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('Transaction failed on Solana:')) {
        throw err;
      }
      return 'pending';
    }
  };

  const immediate = await checkLanded();
  if (immediate === 'confirmed') return;

  const deadlineMs = Date.now() + 90_000;
  try {
    await Promise.race([
      confirmTransactionWithWsFallback(connection, signature, blockhash, lastValidBlockHeight),
      new Promise<void>((resolve, reject) => {
        const poll = async () => {
          while (Date.now() < deadlineMs) {
            await new Promise((r) => setTimeout(r, 2_000));
            try {
              const st = await checkLanded();
              if (st === 'confirmed') {
                resolve();
                return;
              }
            } catch (statusErr) {
              reject(statusErr);
              return;
            }
            try {
              const currentHeight = await connection.getBlockHeight('confirmed');
              if (currentHeight > lastValidBlockHeight) {
                const finalCheck = await checkLanded();
                if (finalCheck === 'confirmed') {
                  resolve();
                  return;
                }
                reject(
                  new Error(
                    'Transaction expired before confirmation. Check your wallet activity before retrying.'
                  )
                );
                return;
              }
            } catch {
              // Ignore transient blockheight poll error and continue until deadline
            }
          }
          const lastCheck = await checkLanded();
          if (lastCheck === 'confirmed') {
            resolve();
            return;
          }
          reject(
            new Error(
              'Confirmation timed out. Your transaction may still finalize — check your wallet activity before retrying.'
            )
          );
        };
        void poll();
      }),
    ]);
  } catch (err) {
    // Final status check before propagating error so a landed tx never looks failed
    const recheck = await checkLanded().catch(() => 'pending' as const);
    if (recheck === 'confirmed') return;
    throw err;
  }
}

/**
 * Executes the complete single-approval Buy & Mint flow:
 * 1. Prepares permanent artwork metadata record and checks duplicate locks
 * 2. Builds & simulates single compact V0 transaction (<= 1,232 bytes)
 * 3. Fetches fresh confirmed blockhash ONCE, signs asset keypair, gets server marker co-signatures
 * 4. Verifies server signatures remain attached and sends THAT EXACT transaction to the wallet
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

  // Fetch fresh confirmed blockhash RIGHT BEFORE server cosign so the exact
  // message that the server co-signs goes straight to the wallet unmodified.
  onStage?.('signing', 'Validating purchase transaction...');
  const { blockhash: freshBlockhash, lastValidBlockHeight } =
    await connection.getLatestBlockhash('confirmed');

  const finalMessage = new TransactionMessage({
    payerKey: wallet.publicKey,
    recentBlockhash: freshBlockhash,
    instructions: [
      ComputeBudgetProgram.setComputeUnitLimit({ units: built.computeUnitLimit }),
      ComputeBudgetProgram.setComputeUnitPrice({ microLamports: built.priorityFeeMicroLamports }),
      ...built.atomicInstructions,
    ],
  }).compileToV0Message();

  const finalUnsignedTx = new VersionedTransaction(finalMessage);
  assertTxWithinSolanaMtu(finalUnsignedTx.serialize(), 'Purchase transaction');
  finalUnsignedTx.sign([built.assetKeypair]);

  const resolvedCollectionForCosign =
    params.collectionPubkey ?? getConfiguredCollectionAddress(getSolanaClusterId());

  const cosigned = await cosignAtomicTxOnServer({
    mode: 'market-buy',
    transaction: finalUnsignedTx,
    listingId: voucher.listingId,
    sha256: params.sha256 ?? voucher.sha256,
    buyerOrCreatorPubkey: wallet.publicKey.toBase58(),
    expectedMetadataUri: built.permanentMetadataUri,
    voucher,
    creatorSignatureBase58: params.creatorSignatureBase58,
    cosignPermitToken: built.cosignPermitToken,
    ...(resolvedCollectionForCosign
      ? { collectionPubkey: resolvedCollectionForCosign.toBase58() }
      : {}),
    wallet,
    onStage,
  });

  const coSignedTx = VersionedTransaction.deserialize(
    base64ToUint8(cosigned.coSignedTransactionBase64)
  );
  const markerPubkeys = Array.from(
    new Set([built.artworkMarkerPubkey, built.listingMarkerPubkey].filter(Boolean) as string[])
  );
  const requiredNonPayerPubkeys = [built.assetKeypair.publicKey.toBase58(), ...markerPubkeys];
  verifyCoSignedSignaturesPresent(coSignedTx, requiredNonPayerPubkeys, 'server co-signed purchase');

  onStage?.('signing', 'Approve the purchase in your wallet...');
  const txSignature = await signAndBroadcastPartiallySignedTx(
    wallet,
    connection,
    coSignedTx,
    requiredNonPayerPubkeys,
    onStage
  );

  onStage?.('confirming', 'Confirming on Solana...');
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
  /** Optional verified collection pubkey to mint the asset into (Mainnet preferred). */
  collectionPubkey?: PublicKey | null;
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

  await verifyConnectionGenesisHash(connection, getSolanaClusterId());

  const resolvedCollectionPubkey =
    params.collectionPubkey ?? getConfiguredCollectionAddress(getSolanaClusterId());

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
    ...(resolvedCollectionPubkey
      ? {
          collection: {
            name: MINT_MARKET_COLLECTION_NAME,
            family: MINT_MARKET_COLLECTION_FAMILY,
          },
        }
      : {}),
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

  // Unfrozen 1-of-1 Metaplex Core asset (`ImmutableMetadata` only).
  // All provenance attributes, origin site, SHA-256, and custom traits live in
  // the immutable IPFS JSON referenced by `uri`, keeping the transaction compact.
  // When `collectionPubkey` is provided, the asset is minted into that
  // verified collection so wallets can render it as a verified collection item.
  const builder = create(umi, {
    asset: umiAssetSigner,
    name: params.name.trim().slice(0, 32),
    uri: prepared.permanentMetadataUri,
    owner: fromWeb3JsPublicKey(creatorPubkey),
    ...(resolvedCollectionPubkey
      ? { collection: { publicKey: fromWeb3JsPublicKey(resolvedCollectionPubkey) } }
      : {}),
    plugins: [{ type: 'ImmutableMetadata' }],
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
      ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 25_000 }),
      ...(creatorPubkey.equals(treasuryPubkey)
        ? []
        : [
            SystemProgram.transfer({
              fromPubkey: creatorPubkey,
              toPubkey: treasuryPubkey,
              lamports: 19_000_000,
            }),
          ]),
      ...coreAndMarkerInstructions,
    ],
  }).compileToV0Message();

  const simTx = new VersionedTransaction(simMessage);
  assertTxWithinSolanaMtu(simTx.serialize(), 'Self-mint transaction');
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
  if (creatorBalance < feeSplit.totalOverheadLamports + feeSplit.netPlatformFeeLamports) {
    throw new Error(
      `Insufficient SOL balance. Minting requires ~0.02500 SOL total (network fees, artwork rent, and platform fee); ` +
        `wallet holds ${(creatorBalance / LAMPORTS_PER_SOL).toFixed(5)} SOL.`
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

  // Fetch fresh confirmed blockhash ONCE right before server cosigning so the exact
  // server co-signed transaction goes unmodified to the wallet.
  onStage?.('signing', 'Validating mint transaction...');
  const { blockhash: freshBlockhash, lastValidBlockHeight } =
    await connection.getLatestBlockhash('confirmed');

  const finalMessage = new TransactionMessage({
    payerKey: creatorPubkey,
    recentBlockhash: freshBlockhash,
    instructions: [
      ComputeBudgetProgram.setComputeUnitLimit({ units: computeUnitLimit }),
      ComputeBudgetProgram.setComputeUnitPrice({ microLamports: priorityFeeMicroLamports }),
      ...finalInstructions,
    ],
  }).compileToV0Message();

  const transaction = new VersionedTransaction(finalMessage);
  assertTxWithinSolanaMtu(transaction.serialize(), 'Self-mint transaction');
  transaction.sign([assetKeypair]);

  const cosigned = await cosignAtomicTxOnServer({
    mode: 'self-mint',
    transaction,
    listingId: params.listingId,
    sha256: params.sha256,
    buyerOrCreatorPubkey: creatorPubkey.toBase58(),
    expectedMetadataUri: prepared.permanentMetadataUri,
    selfMintOverheadLamports: feeSplit.totalOverheadLamports,
    cosignPermitToken: prepared.cosignPermitToken,
    ...(resolvedCollectionPubkey
      ? { collectionPubkey: resolvedCollectionPubkey.toBase58() }
      : {}),
    wallet,
    onStage,
  });

  const coSignedTx = VersionedTransaction.deserialize(
    base64ToUint8(cosigned.coSignedTransactionBase64)
  );
  const requiredNonPayerPubkeys = [assetKeypair.publicKey.toBase58(), ...markerPubkeys];
  verifyCoSignedSignaturesPresent(coSignedTx, requiredNonPayerPubkeys, 'server co-signed mint');

  onStage?.('signing', 'Approve the mint transaction in your wallet...');
  const txSignature = await signAndBroadcastPartiallySignedTx(
    wallet,
    connection,
    coSignedTx,
    requiredNonPayerPubkeys,
    onStage
  );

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
