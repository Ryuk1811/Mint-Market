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
  Ed25519Program,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
} from '@solana/web3.js';
import bs58 from 'bs58';
import { estimateHeliusPriorityFee } from './heliusClient';
import {
  buildOriginPointerMemoText,
  decodeSolanaSignature,
  serializeLazyMintVoucher,
  verifyCreatorVoucherSignature,
  type LazyMintMetadata,
  type LazyMintVoucher,
} from './lazyMintVoucher';
import {
  MIN_LISTING_LAMPORTS,
  MIN_LISTING_PRICE_SOL,
  SOLANA_CLUSTER_ID,
  computeAtomicPriceSplit,
  getClientMainnetRpcUrl,
  getClientMarketplaceFeeBps,
  getClientTreasuryAddress,
  isValidSolanaAddress,
} from './solanaConfig';
import type {
  AllowedMediaMime,
  AtomicEventStage,
  CustomMetadataTrait,
  NftType,
} from '../types/marketplace';

export const SOLANA_MEMO_PROGRAM_ID = new PublicKey(
  'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr'
);

export interface AtomicBuyAndMintParams {
  connection: Connection;
  wallet: WalletContextState;
  voucher: LazyMintVoucher;
  creatorSignatureBase58: string;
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
  originPointerMemo: string;
}

export interface ExecutedTransactionResult {
  txSignature: string;
  assetAddress: string;
  estimatedUnits: number;
  priorityFeeMicroLamports: number;
  creatorPayoutLamports: number;
  marketplaceFeeLamports: number;
  originPointerMemo: string;
}

export function createMainnetUmi(rpcUrl?: string, wallet?: WalletContextState) {
  const umi = createUmi(rpcUrl ?? getClientMainnetRpcUrl()).use(mplCore());
  if (wallet?.publicKey) {
    umi.use(walletAdapterIdentity(wallet));
  }
  return umi;
}

/**
 * Constructs a deterministic HTTPS metadata URI under Metaplex Core's 200-byte limit
 * referencing the persisted listing/metadata record ID.
 */
export function buildCompactMetadataUri(origin: string, listingId: string): string {
  const cleanOrigin = origin.startsWith('https://')
    ? origin.replace(/\/$/, '')
    : 'https://mintmarket.pages.dev';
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
    : 'https://mintmarket.pages.dev';

  const fullImageUrl = params.imageUrl.startsWith('https://')
    ? params.imageUrl
    : `${safeOrigin}${params.imageUrl.startsWith('/') ? '' : '/'}${params.imageUrl}`;

  const baseAttributes = [
    { trait_type: 'Type', value: params.nftType },
    { trait_type: 'Crafted By', value: params.craftedBy.trim() },
    { trait_type: 'Supply', value: '1 of 1' },
    { trait_type: 'Protocol', value: 'Solana' },
    { trait_type: 'Royalty', value: '0%' },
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

export async function persistMetadataRecordToBackend(
  listingId: string,
  metadata: LazyMintMetadata,
  authToken?: string
): Promise<void> {
  try {
    await fetch('/api/metadata', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      },
      body: JSON.stringify({ id: listingId, metadata }),
    });
  } catch {
    // Non-fatal fallback if offline; query endpoint reconstructs pointer cleanly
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
 * Mint Machine Mode 1 ("MintMarket Listing"):
 * Signs an off-chain Ed25519 1-of-1 lazy-mint voucher with zero creator gas
 * and zero creator royalties, binding beneficiary payout address and >= 1 SOL price.
 */
export async function signLazyListingVoucher(input: SignLazyListingInput): Promise<{
  voucher: LazyMintVoucher;
  metadata: LazyMintMetadata;
  creatorSignatureBase58: string;
}> {
  const { wallet, onStage } = input;
  if (!wallet.publicKey) {
    throw new Error('Connect a Solana Mainnet wallet before publishing.');
  }
  if (!wallet.signMessage) {
    throw new Error('Connected wallet does not support off-chain message signing (signMessage).');
  }
  if (!isValidSolanaAddress(input.beneficiaryAddress)) {
    throw new Error('Enter a valid on-curve Solana Beneficiary Address.');
  }
  if (!Number.isFinite(input.priceSol) || input.priceSol < MIN_LISTING_PRICE_SOL) {
    throw new Error(`Minimum listing price is strictly ${MIN_LISTING_PRICE_SOL.toFixed(2)} SOL.`);
  }

  onStage?.('preparing', 'Building canonical 1-of-1 metadata & Ed25519 listing voucher...');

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
    network: SOLANA_CLUSTER_ID,
    protocol: 'solana',
    listingId: input.listingId,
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
  };

  const canonicalBytes = serializeLazyMintVoucher(voucher);
  onStage?.('signing', 'Approve off-chain Ed25519 MintMarket Listing voucher (0 SOL gas)...');

  const sigBytes = await wallet.signMessage(canonicalBytes);
  const creatorSignatureBase58 = bs58.encode(sigBytes);

  const verified = await verifyCreatorVoucherSignature(voucher, creatorSignatureBase58);
  if (!verified.valid) {
    throw new Error(verified.reason ?? 'Ed25519 signature verification failed.');
  }

  onStage?.('committed', 'Creator voucher verified and published to Mint Market.');
  return { voucher, metadata, creatorSignatureBase58 };
}

/**
 * Single Atomic Solana Mainnet-Beta Transaction:
 *   1. ComputeBudgetProgram.setComputeUnitLimit (simulated + 15% buffer)
 *   2. ComputeBudgetProgram.setComputeUnitPrice (Helius priority fee)
 *   3. Ed25519SigVerify verifying creator's signed voucher (beneficiary, >= 1 SOL, 1-of-1, 0% royalty)
 *   4. SystemProgram.transfer from Buyer -> Creator Beneficiary Address (creator payout)
 *   5. SystemProgram.transfer from Buyer -> Platform Treasury (protocol fee, if configured)
 *   6. Metaplex Core `create` minting the immutable 1-of-1 NFT directly to Buyer
 */
export async function buildAtomicBuyAndMintTransaction(
  params: AtomicBuyAndMintParams
): Promise<AtomicBuyAndMintResult> {
  const { connection, wallet, voucher, creatorSignatureBase58 } = params;

  if (!wallet.publicKey) {
    throw new Error('Connect a Solana Mainnet wallet before purchasing.');
  }

  const verification = await verifyCreatorVoucherSignature(voucher, creatorSignatureBase58);
  if (!verification.valid) {
    throw new Error(verification.reason ?? 'Invalid listing voucher signature.');
  }

  if (voucher.priceLamports < MIN_LISTING_LAMPORTS) {
    throw new Error('Listing violates the 1.00 SOL minimum floor.');
  }

  const buyerPubkey = wallet.publicKey;
  const creatorSignerPubkey = new PublicKey(voucher.creator);
  const beneficiaryPubkey = new PublicKey(voucher.beneficiary);
  const treasuryPubkey =
    params.treasuryAddress !== undefined ? params.treasuryAddress : getClientTreasuryAddress();
  const feeBps = params.marketplaceFeeBps ?? getClientMarketplaceFeeBps();

  const split = computeAtomicPriceSplit(
    voucher.priceLamports / LAMPORTS_PER_SOL,
    feeBps,
    Boolean(treasuryPubkey)
  );

  const voucherBytes = serializeLazyMintVoucher(voucher);
  const creatorSigBytes = decodeSolanaSignature(creatorSignatureBase58);
  const ed25519Ix = Ed25519Program.createInstructionWithPublicKey({
    publicKey: creatorSignerPubkey.toBytes(),
    message: voucherBytes,
    signature: creatorSigBytes,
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

  if (treasuryPubkey && split.marketplaceFeeLamports > 0 && !buyerPubkey.equals(treasuryPubkey)) {
    paymentInstructions.push(
      SystemProgram.transfer({
        fromPubkey: buyerPubkey,
        toPubkey: treasuryPubkey,
        lamports: split.marketplaceFeeLamports,
      })
    );
  }

  const assetKeypair = Keypair.generate();
  const umi = createMainnetUmi(connection.rpcEndpoint, wallet);
  const umiAssetSigner = {
    publicKey: fromWeb3JsPublicKey(assetKeypair.publicKey),
    signMessage: async () => new Uint8Array(64),
    signTransaction: async <T,>(tx: T) => tx,
    signAllTransactions: async <T,>(txs: T[]) => txs,
    secretKey: fromWeb3JsKeypair(assetKeypair).secretKey,
  };

  // Strict 1-of-1 immutable metadata + permanent on-chain origin provenance Attributes
  const originSite =
    params.originSite ||
    (() => {
      try {
        return new URL(voucher.metadataUri).origin;
      } catch {
        return 'https://mintmarket.pages.dev';
      }
    })();

  const memoText = buildOriginPointerMemoText({
    originSite,
    listingId: voucher.listingId,
    name: voucher.name,
    nftType: voucher.nftType,
    craftedBy: voucher.craftedBy,
    beneficiaryAddress: voucher.beneficiary,
    sha256: params.sha256,
    metadataUri: voucher.metadataUri,
  });

  const coreMintBuilder = create(umi, {
    asset: umiAssetSigner,
    name: voucher.name,
    uri: voucher.metadataUri,
    owner: fromWeb3JsPublicKey(buyerPubkey),
    plugins: [
      { type: 'ImmutableMetadata' },
      {
        type: 'Attributes',
        attributeList: [
          { key: 'origin_platform', value: 'Mint Market' },
          { key: 'origin_site', value: originSite },
          { key: 'listing_id', value: voucher.listingId },
          { key: 'crafted_by', value: voucher.craftedBy.slice(0, 64) },
          { key: 'nft_type', value: voucher.nftType },
          { key: 'beneficiary', value: voucher.beneficiary },
          { key: 'supply', value: '1 of 1' },
          { key: 'royalty', value: '0%' },
          ...(params.sha256 ? [{ key: 'sha256', value: params.sha256.slice(0, 64) }] : []),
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
    ed25519Ix,
    ...paymentInstructions,
    ...coreInstructions,
    memoIx,
  ];

  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('confirmed');
  const simMessage = new TransactionMessage({
    payerKey: buyerPubkey,
    recentBlockhash: blockhash,
    instructions: [
      ComputeBudgetProgram.setComputeUnitLimit({ units: 400_000 }),
      ...atomicInstructions,
    ],
  }).compileToV0Message();

  const simTx = new VersionedTransaction(simMessage);
  const simulation = await connection.simulateTransaction(simTx, {
    sigVerify: false,
    replaceRecentBlockhash: true,
  });

  if (simulation.value.err) {
    throw new Error(
      `Pre-flight Mainnet simulation failed: ${JSON.stringify(simulation.value.err)}`
    );
  }

  const unitsConsumed = simulation.value.unitsConsumed ?? 180_000;
  const computeUnitLimit = Math.min(1_400_000, Math.ceil(unitsConsumed * 1.15));
  const priorityFeeMicroLamports = await estimateHeliusPriorityFee(connection, [
    buyerPubkey,
    beneficiaryPubkey,
    assetKeypair.publicKey,
  ]);

  const finalMessage = new TransactionMessage({
    payerKey: buyerPubkey,
    recentBlockhash: blockhash,
    instructions: [
      ComputeBudgetProgram.setComputeUnitLimit({ units: computeUnitLimit }),
      ComputeBudgetProgram.setComputeUnitPrice({ microLamports: priorityFeeMicroLamports }),
      ...atomicInstructions,
    ],
  }).compileToV0Message();

  const transaction = new VersionedTransaction(finalMessage);
  transaction.sign([assetKeypair]);

  return {
    transaction,
    assetKeypair,
    blockhash,
    lastValidBlockHeight,
    estimatedUnits: computeUnitLimit,
    priorityFeeMicroLamports,
    creatorPayoutLamports: split.creatorPayoutLamports,
    marketplaceFeeLamports: split.marketplaceFeeLamports,
    originPointerMemo: memoText,
  };
}

/**
 * Executes the complete Atomic Buy & Mint transaction lifecycle with blockheight tracking.
 */
export async function executeAtomicBuyAndMint(
  params: AtomicBuyAndMintParams & {
    onStage?: (stage: AtomicEventStage, detail: string) => void;
  }
): Promise<ExecutedTransactionResult> {
  const { connection, wallet, onStage } = params;
  if (!wallet.sendTransaction) {
    throw new Error('Connected wallet does not support sending Solana transactions.');
  }

  onStage?.('simulating', 'Simulating Ed25519 voucher check, Beneficiary SOL split & 1-of-1 Core mint...');
  const built = await buildAtomicBuyAndMintTransaction(params);

  onStage?.('signing', 'Approve the single atomic Buy & Mint transaction in your wallet...');
  const txSignature = await wallet.sendTransaction(built.transaction, connection, {
    skipPreflight: false,
    maxRetries: 3,
  });

  onStage?.('broadcasting', `Transaction broadcast (${txSignature.slice(0, 8)}...); awaiting confirmation...`);
  onStage?.('confirming', 'Tracking Mainnet-Beta blockheight finality...');

  const confirmation = await connection.confirmTransaction(
    {
      signature: txSignature,
      blockhash: built.blockhash,
      lastValidBlockHeight: built.lastValidBlockHeight,
    },
    'confirmed'
  );

  if (confirmation.value.err) {
    throw new Error(`On-chain atomic transaction reverted: ${JSON.stringify(confirmation.value.err)}`);
  }

  onStage?.('committed', 'Atomic Buy & Mint confirmed on Solana Mainnet-Beta.');
  return {
    txSignature,
    assetAddress: built.assetKeypair.publicKey.toBase58(),
    estimatedUnits: built.estimatedUnits,
    priorityFeeMicroLamports: built.priorityFeeMicroLamports,
    creatorPayoutLamports: built.creatorPayoutLamports,
    marketplaceFeeLamports: built.marketplaceFeeLamports,
    originPointerMemo: built.originPointerMemo,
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
 * Mints a 1-of-1 immutable Metaplex Core NFT (0% royalties) directly into the creator's wallet
 * with on-chain origin Attributes & SPL Memo provenance pointer.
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
    throw new Error('Connect a Solana Mainnet wallet before self-minting.');
  }
  if (!wallet.sendTransaction) {
    throw new Error('Connected wallet does not support sending Solana transactions.');
  }
  if (!isValidSolanaAddress(params.beneficiaryAddress)) {
    throw new Error('Enter a valid on-curve Solana Beneficiary Address.');
  }

  onStage?.('preparing', 'Preparing 1-of-1 immutable Metaplex Core metadata & on-chain origin pointer...');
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

  await persistMetadataRecordToBackend(params.listingId, metadata, params.authToken);

  const creatorPubkey = wallet.publicKey;
  const assetKeypair = Keypair.generate();
  const metadataUri = buildCompactMetadataUri(params.origin, params.listingId);
  const safeOrigin = params.origin.startsWith('https://')
    ? params.origin.replace(/\/$/, '')
    : 'https://mintmarket.pages.dev';

  const originPointerMemo = buildOriginPointerMemoText({
    originSite: safeOrigin,
    listingId: params.listingId,
    name: params.name.trim().slice(0, 32),
    nftType: params.nftType,
    craftedBy: params.craftedBy.trim(),
    beneficiaryAddress: params.beneficiaryAddress.trim(),
    sha256: params.sha256,
    metadataUri,
  });

  const umi = createMainnetUmi(connection.rpcEndpoint, wallet);
  const umiAssetSigner = {
    publicKey: fromWeb3JsPublicKey(assetKeypair.publicKey),
    signMessage: async () => new Uint8Array(64),
    signTransaction: async <T,>(tx: T) => tx,
    signAllTransactions: async <T,>(txs: T[]) => txs,
    secretKey: fromWeb3JsKeypair(assetKeypair).secretKey,
  };

  const builder = create(umi, {
    asset: umiAssetSigner,
    name: params.name.trim().slice(0, 32),
    uri: metadataUri,
    owner: fromWeb3JsPublicKey(creatorPubkey),
    plugins: [
      { type: 'ImmutableMetadata' },
      {
        type: 'Attributes',
        attributeList: [
          { key: 'origin_platform', value: 'Mint Market' },
          { key: 'origin_site', value: safeOrigin },
          { key: 'listing_id', value: params.listingId },
          { key: 'crafted_by', value: params.craftedBy.trim().slice(0, 64) },
          { key: 'nft_type', value: params.nftType },
          { key: 'beneficiary', value: params.beneficiaryAddress.trim() },
          { key: 'supply', value: '1 of 1' },
          { key: 'royalty', value: '0%' },
          ...(params.sha256 ? [{ key: 'sha256', value: params.sha256.slice(0, 64) }] : []),
        ],
      },
    ],
  });

  const memoIx = new TransactionInstruction({
    programId: SOLANA_MEMO_PROGRAM_ID,
    keys: [{ pubkey: creatorPubkey, isSigner: true, isWritable: false }],
    data: Buffer.from(originPointerMemo, 'utf8'),
  });

  const coreInstructions = [...builder.getInstructions().map(toWeb3JsInstruction), memoIx];
  onStage?.('simulating', 'Simulating self-mint compute & rent requirements on Helius...');

  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('confirmed');
  const simMessage = new TransactionMessage({
    payerKey: creatorPubkey,
    recentBlockhash: blockhash,
    instructions: [
      ComputeBudgetProgram.setComputeUnitLimit({ units: 300_000 }),
      ...coreInstructions,
    ],
  }).compileToV0Message();

  const simulation = await connection.simulateTransaction(new VersionedTransaction(simMessage), {
    sigVerify: false,
    replaceRecentBlockhash: true,
  });

  if (simulation.value.err) {
    throw new Error(
      `Self-mint pre-flight simulation failed: ${JSON.stringify(simulation.value.err)}`
    );
  }

  const unitsConsumed = simulation.value.unitsConsumed ?? 120_000;
  const computeUnitLimit = Math.min(1_400_000, Math.ceil(unitsConsumed * 1.15));
  const priorityFeeMicroLamports = await estimateHeliusPriorityFee(connection, [
    creatorPubkey,
    assetKeypair.publicKey,
  ]);

  const finalMessage = new TransactionMessage({
    payerKey: creatorPubkey,
    recentBlockhash: blockhash,
    instructions: [
      ComputeBudgetProgram.setComputeUnitLimit({ units: computeUnitLimit }),
      ComputeBudgetProgram.setComputeUnitPrice({ microLamports: priorityFeeMicroLamports }),
      ...coreInstructions,
    ],
  }).compileToV0Message();

  const transaction = new VersionedTransaction(finalMessage);
  transaction.sign([assetKeypair]);

  onStage?.('signing', 'Approve the 1-of-1 Self Mint transaction (gas & rent apply) in your wallet...');
  const txSignature = await wallet.sendTransaction(transaction, connection, {
    skipPreflight: false,
    maxRetries: 3,
  });

  onStage?.('confirming', 'Confirming self-minted Metaplex Core asset on Mainnet-Beta...');
  const confirmation = await connection.confirmTransaction(
    {
      signature: txSignature,
      blockhash,
      lastValidBlockHeight,
    },
    'confirmed'
  );

  if (confirmation.value.err) {
    throw new Error(`Self-mint transaction failed: ${JSON.stringify(confirmation.value.err)}`);
  }

  onStage?.('committed', 'Self-minted 1-of-1 NFT confirmed in creator wallet.');
  return {
    txSignature,
    assetAddress: assetKeypair.publicKey.toBase58(),
    estimatedUnits: computeUnitLimit,
    priorityFeeMicroLamports,
    creatorPayoutLamports: 0,
    marketplaceFeeLamports: 0,
    metadata,
    metadataUri,
    originPointerMemo,
  };
}
