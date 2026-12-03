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
import {
  decodeSolanaSignature,
  serializeLazyMintVoucher,
  verifyCreatorVoucherSignature,
  type LazyMintVoucher,
} from './lazyMintVoucher';
import {
  computeAtomicPriceSplit,
  getClientMainnetRpcUrl,
  getClientMarketplaceFeeBps,
  getClientTreasuryAddress,
} from './solanaConfig';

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

async function estimatePriorityFeeMicroLamports(
  connection: Connection,
  lockedAccounts: PublicKey[]
): Promise<number> {
  try {
    const recentFees = await connection.getRecentPrioritizationFees({
      lockedWritableAccounts: lockedAccounts,
    });
    if (!recentFees.length) {
      return 5_000;
    }
    const sorted = recentFees
      .map((entry) => entry.prioritizationFee)
      .filter((fee) => Number.isFinite(fee) && fee >= 0)
      .sort((a, b) => a - b);
    if (!sorted.length) {
      return 5_000;
    }
    // Target 75th percentile with safe mainnet floor & ceiling
    const p75 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.75))];
    return Math.max(2_500, Math.min(250_000, p75));
  } catch {
    return 5_000;
  }
}

/**
 * Builds a single atomic Solana Mainnet-Beta transaction:
 *   1. ComputeBudgetProgram.setComputeUnitLimit (simulated + 15% buffer)
 *   2. ComputeBudgetProgram.setComputeUnitPrice (local 75th percentile)
 *   3. Ed25519SigVerify proving the creator signed this exact listing metadata & price
 *   4. SystemProgram.transfer from Buyer -> Creator (net SOL payout)
 *   5. SystemProgram.transfer from Buyer -> Marketplace Treasury (protocol fee, if configured)
 *   6. Metaplex Core `createV2` minting the NFT directly to the Buyer atomically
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

  // 1. Pre-instruction: On-chain Ed25519 verification of creator's lazy-mint voucher
  const voucherBytes = serializeLazyMintVoucher(voucher);
  const creatorSigBytes = decodeSolanaSignature(creatorSignatureBase58);
  const ed25519Ix = Ed25519Program.createInstructionWithPublicKey({
    publicKey: creatorPubkey.toBytes(),
    message: voucherBytes,
    signature: creatorSigBytes,
  });

  // 2. Payment transfer instructions (Buyer -> Creator & Buyer -> Treasury)
  const paymentInstructions: TransactionInstruction[] = [
    SystemProgram.transfer({
      fromPubkey: buyerPubkey,
      toPubkey: creatorPubkey,
      lamports: split.creatorPayoutLamports,
    }),
  ];

  if (treasuryPubkey && split.marketplaceFeeLamports > 0) {
    paymentInstructions.push(
      SystemProgram.transfer({
        fromPubkey: buyerPubkey,
        toPubkey: treasuryPubkey,
        lamports: split.marketplaceFeeLamports,
      })
    );
  }

  // 3. Atomic Metaplex Core NFT mint directly to Buyer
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
  const coreCoreInstructions: TransactionInstruction[] = [
    ed25519Ix,
    ...paymentInstructions,
    ...coreInstructions,
  ];

  // 4. Simulate first to size Compute Units accurately before buyer signs
  const { blockhash } = await connection.getLatestBlockhash('confirmed');
  const simMessage = new TransactionMessage({
    payerKey: buyerPubkey,
    recentBlockhash: blockhash,
    instructions: [
      ComputeBudgetProgram.setComputeUnitLimit({ units: 400_000 }),
      ...coreCoreInstructions,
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
  const priorityFeeMicroLamports = await estimatePriorityFeeMicroLamports(connection, [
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
      ...coreCoreInstructions,
    ],
  }).compileToV0Message();

  const transaction = new VersionedTransaction(finalMessage);
  transaction.sign([assetKeypair]);

  return {
    transaction,
    assetKeypair,
    estimatedUnits: computeUnitLimit,
    priorityFeeMicroLamports,
    creatorPayoutLamports: split.creatorPayoutLamports,
    marketplaceFeeLamports: split.marketplaceFeeLamports,
  };
}
