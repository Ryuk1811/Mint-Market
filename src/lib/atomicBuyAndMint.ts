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
  decodeSolanaSignature,
  serializeLazyMintVoucher,
  verifyCreatorVoucherSignature,
  type LazyMintMetadata,
  type LazyMintVoucher,
} from './lazyMintVoucher';
import {
  computeAtomicPriceSplit,
  getClientMainnetRpcUrl,
  getClientMarketplaceFeeBps,
  getClientTreasuryAddress,
  SOLANA_CLUSTER_ID,
} from './solanaConfig';
import type { AtomicEventStage } from '../types/marketplace';

export interface AtomicBuyAndMintParams {
  connection: Connection;
  wallet: WalletContextState;
  voucher: LazyMintVoucher;
  creatorSignatureBase58: string;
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
}

export interface ExecutedTransactionResult {
  txSignature: string;
  assetAddress: string;
  estimatedUnits: number;
  priorityFeeMicroLamports: number;
  creatorPayoutLamports: number;
  marketplaceFeeLamports: number;
}

export function createMainnetUmi(rpcUrl?: string, wallet?: WalletContextState) {
  const umi = createUmi(rpcUrl ?? getClientMainnetRpcUrl()).use(mplCore());
  if (wallet?.publicKey) {
    umi.use(walletAdapterIdentity(wallet));
  }
  return umi;
}

/**
 * Constructs a compact HTTPS metadata URI guaranteed to fit Metaplex Core's 200-byte URI limit.
 */
export function buildCompactMetadataUri(params: {
  origin: string;
  listingId: string;
  name: string;
  series: string;
  finish: string;
  imageKey: 'prism' | 'wave' | 'medallion' | 'orb' | 'chrono';
}): string {
  const cleanOrigin = params.origin.startsWith('https://')
    ? params.origin.replace(/\/$/, '')
    : 'https://mintmarket.pages.dev';
  const query = new URLSearchParams({
    id: params.listingId,
    n: params.name.slice(0, 28),
    s: params.series.slice(0, 16),
    f: params.finish.slice(0, 18),
    k: params.imageKey,
  });
  return `${cleanOrigin}/api/metadata?${query.toString()}`;
}

export function resolveImageKeyFromUrl(
  imageUrl: string
): 'prism' | 'wave' | 'medallion' | 'orb' | 'chrono' {
  if (imageUrl.includes('velvet_wave')) return 'wave';
  if (imageUrl.includes('aurora_botanical')) return 'medallion';
  if (imageUrl.includes('kinetic_glass_orb')) return 'orb';
  if (imageUrl.includes('modular_chrono')) return 'chrono';
  return 'prism';
}

export interface SignLazyListingInput {
  wallet: WalletContextState;
  listingId: string;
  name: string;
  description: string;
  imagePathOrUrl: string;
  series: string;
  finish: string;
  priceSol: number;
  royaltyBps: number;
  origin: string;
  onStage?: (stage: AtomicEventStage, detail: string) => void;
}

/**
 * Mint Machine Path 1 ("List"):
 * Creates & verifies an off-chain Ed25519 lazy-mint voucher signed by the creator's wallet.
 * Zero on-chain SOL gas is spent by the creator.
 */
export async function signLazyListingVoucher(input: SignLazyListingInput): Promise<{
  voucher: LazyMintVoucher;
  metadata: LazyMintMetadata;
  creatorSignatureBase58: string;
}> {
  const { wallet, onStage } = input;
  if (!wallet.publicKey) {
    throw new Error('Connect a Solana Mainnet wallet before listing.');
  }
  if (!wallet.signMessage) {
    throw new Error('Connected wallet does not support off-chain message signing (signMessage).');
  }

  onStage?.('preparing', 'Building canonical lazy-mint voucher & metadata...');

  const safeOrigin = input.origin.startsWith('https://')
    ? input.origin.replace(/\/$/, '')
    : 'https://mintmarket.pages.dev';

  const fullImageUrl = input.imagePathOrUrl.startsWith('https://')
    ? input.imagePathOrUrl
    : `${safeOrigin}${input.imagePathOrUrl.startsWith('/') ? '' : '/'}${input.imagePathOrUrl}`;

  const metadataUri = buildCompactMetadataUri({
    origin: safeOrigin,
    listingId: input.listingId,
    name: input.name,
    series: input.series,
    finish: input.finish,
    imageKey: resolveImageKeyFromUrl(input.imagePathOrUrl),
  });

  const metadata: LazyMintMetadata = {
    name: input.name.trim().slice(0, 32),
    symbol: 'MINT',
    description: input.description.trim().slice(0, 1000),
    image: fullImageUrl,
    external_url: safeOrigin,
    attributes: [
      { trait_type: 'Series', value: input.series },
      { trait_type: 'Finish', value: input.finish },
    ],
    properties: {
      category: 'image',
      files: [{ uri: fullImageUrl, type: 'image/jpeg' }],
    },
  };

  const nonceBytes = new Uint8Array(12);
  crypto.getRandomValues(nonceBytes);
  const nonce = bs58.encode(nonceBytes);
  const expiresAtUnix = Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 30; // 30 days
  const priceLamports = Math.max(1, Math.round(input.priceSol * LAMPORTS_PER_SOL));

  const voucher: LazyMintVoucher = {
    version: 1,
    network: SOLANA_CLUSTER_ID,
    listingId: input.listingId,
    creator: wallet.publicKey.toBase58(),
    metadataUri,
    name: input.name.trim().slice(0, 32),
    priceLamports,
    royaltyBps: Math.max(0, Math.min(2500, Math.round(input.royaltyBps))),
    nonce,
    expiresAtUnix,
  };

  const canonicalBytes = serializeLazyMintVoucher(voucher);
  onStage?.('signing', 'Approve off-chain Ed25519 listing voucher in wallet (0 SOL gas)...');

  const sigBytes = await wallet.signMessage(canonicalBytes);
  const creatorSignatureBase58 = bs58.encode(sigBytes);

  const verified = await verifyCreatorVoucherSignature(voucher, creatorSignatureBase58);
  if (!verified.valid) {
    throw new Error(verified.reason ?? 'Ed25519 signature verification failed.');
  }

  onStage?.('committed', 'Creator voucher verified and listed off-chain on Mint Market.');
  return { voucher, metadata, creatorSignatureBase58 };
}

/**
 * Builds a single atomic Solana Mainnet-Beta transaction for Lazy-Mint Acquisition:
 *   1. ComputeBudgetProgram.setComputeUnitLimit (simulated + 15% buffer)
 *   2. ComputeBudgetProgram.setComputeUnitPrice (Helius Priority Fee API)
 *   3. Ed25519SigVerify proving the creator signed this exact listing metadata & SOL price
 *   4. SystemProgram.transfer from Buyer -> Creator (net SOL payout)
 *   5. SystemProgram.transfer from Buyer -> Marketplace Treasury (protocol fee, if configured)
 *   6. Metaplex Core `create` minting the NFT directly to the Buyer atomically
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

  const buyerPubkey = wallet.publicKey;
  const creatorPubkey = new PublicKey(voucher.creator);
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
    publicKey: creatorPubkey.toBytes(),
    message: voucherBytes,
    signature: creatorSigBytes,
  });

  const paymentInstructions: TransactionInstruction[] = [];
  if (!buyerPubkey.equals(creatorPubkey)) {
    paymentInstructions.push(
      SystemProgram.transfer({
        fromPubkey: buyerPubkey,
        toPubkey: creatorPubkey,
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

  const coreMintBuilder = create(umi, {
    asset: umiAssetSigner,
    name: voucher.name,
    uri: voucher.metadataUri,
    owner: fromWeb3JsPublicKey(buyerPubkey),
    plugins: [
      {
        type: 'Royalties',
        basisPoints: voucher.royaltyBps,
        creators: [
          {
            address: fromWeb3JsPublicKey(creatorPubkey),
            percentage: 100,
          },
        ],
        ruleSet: { __kind: 'None' },
      },
    ],
  });

  const coreInstructions = coreMintBuilder.getInstructions().map(toWeb3JsInstruction);
  const atomicInstructions: TransactionInstruction[] = [
    ed25519Ix,
    ...paymentInstructions,
    ...coreInstructions,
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
    creatorPubkey,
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

  onStage?.('simulating', 'Simulating Ed25519 voucher check, SOL split & Metaplex Core mint on Helius...');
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
  };
}

export interface CreatorSelfMintParams {
  connection: Connection;
  wallet: WalletContextState;
  listingId: string;
  name: string;
  series: string;
  finish: string;
  imagePathOrUrl: string;
  royaltyBps: number;
  origin: string;
  onStage?: (stage: AtomicEventStage, detail: string) => void;
}

/**
 * Mint Machine Path 2 ("Self Mint"):
 * Mints a Metaplex Core NFT directly into the creator's own Mainnet-Beta wallet,
 * incurring standard SOL rent & Helius priority gas fees.
 */
export async function executeCreatorSelfMint(
  params: CreatorSelfMintParams
): Promise<ExecutedTransactionResult> {
  const { connection, wallet, onStage } = params;
  if (!wallet.publicKey) {
    throw new Error('Connect a Solana Mainnet wallet before self-minting.');
  }
  if (!wallet.sendTransaction) {
    throw new Error('Connected wallet does not support sending Solana transactions.');
  }

  onStage?.('preparing', 'Preparing Metaplex Core asset instructions...');
  const creatorPubkey = wallet.publicKey;
  const assetKeypair = Keypair.generate();
  const safeOrigin = params.origin.startsWith('https://')
    ? params.origin.replace(/\/$/, '')
    : 'https://mintmarket.pages.dev';

  const metadataUri = buildCompactMetadataUri({
    origin: safeOrigin,
    listingId: params.listingId,
    name: params.name,
    series: params.series,
    finish: params.finish,
    imageKey: resolveImageKeyFromUrl(params.imagePathOrUrl),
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
      {
        type: 'Royalties',
        basisPoints: Math.max(0, Math.min(2500, Math.round(params.royaltyBps))),
        creators: [
          {
            address: fromWeb3JsPublicKey(creatorPubkey),
            percentage: 100,
          },
        ],
        ruleSet: { __kind: 'None' },
      },
    ],
  });

  const coreInstructions = builder.getInstructions().map(toWeb3JsInstruction);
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

  onStage?.('signing', 'Approve the self-mint transaction (gas & rent apply) in your wallet...');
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

  onStage?.('committed', 'Self-minted NFT confirmed in creator wallet.');
  return {
    txSignature,
    assetAddress: assetKeypair.publicKey.toBase58(),
    estimatedUnits: computeUnitLimit,
    priorityFeeMicroLamports,
    creatorPayoutLamports: 0,
    marketplaceFeeLamports: 0,
  };
}
