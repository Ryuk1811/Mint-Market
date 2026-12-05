/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { WalletAdapterNetwork } from '@solana/wallet-adapter-base';
import { LAMPORTS_PER_SOL, PublicKey } from '@solana/web3.js';

/**
 * Mint Market operates strictly on Solana Mainnet-Beta.
 */
export const SOLANA_NETWORK = WalletAdapterNetwork.Mainnet;
export const SOLANA_CLUSTER_ID = 'mainnet-beta' as const;
export const SOLANA_CAIP2_CHAIN = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp' as const;

export const DEFAULT_MAINNET_RPC_URL = 'https://api.mainnet-beta.solana.com';

/**
 * Canonical Platform Treasury SOL address — all Mint Market (8.1%) and
 * Self Mint (0.025 SOL residual) platform fees route directly here.
 */
export const PLATFORM_TREASURY_ADDRESS =
  '98iB5m7uiZgjnSaLSovHS4qyNpzrZdzgCdFLegTNZqWa' as const;

export const DEFAULT_MARKETPLACE_FEE_BPS = 810; // Flat 8.1%
export const MARKETPLACE_FEE_BPS = 810;
export const MAX_MARKETPLACE_FEE_BPS = 1000; // 10% protocol ceiling
export const MIN_LISTING_PRICE_SOL = 1.0;
export const MIN_LISTING_LAMPORTS = LAMPORTS_PER_SOL;

/**
 * Self Mint atomic transaction budget: strictly 0.025 SOL total.
 * Network, Helius priority, Marker rent, and Metaplex Core minting/rent
 * are deducted first; remaining lamports route directly to Treasury.
 */
export const SELF_MINT_TOTAL_SOL = 0.025;
export const SELF_MINT_TOTAL_LAMPORTS = 25_000_000;
export const METAPLEX_CORE_PROTOCOL_FEE_LAMPORTS = 1_500_000; // 0.0015 SOL Core protocol creation fee
export const NATIVE_MARKER_RENT_LAMPORTS = 890_880; // 0-byte rent-exempt Solana account floor

export const MPL_CORE_PROGRAM_ID = new PublicKey(
  'CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d'
);

export const ED25519_PROGRAM_ID = new PublicKey(
  'Ed25519SigVerify111111111111111111111111111'
);

export const SOLANA_MEMO_PROGRAM_ID = new PublicKey(
  'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr'
);

export function resolveMainnetRpcUrl(configuredUrl?: string): string {
  const candidate = (configuredUrl ?? '').trim();
  if (!candidate) {
    return DEFAULT_MAINNET_RPC_URL;
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return DEFAULT_MAINNET_RPC_URL;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return DEFAULT_MAINNET_RPC_URL;
  }

  const lower = candidate.toLowerCase();
  if (lower.includes('devnet') || lower.includes('testnet')) {
    throw new Error(
      'Non-mainnet RPC URL rejected: Mint Market operates exclusively on Solana mainnet-beta.'
    );
  }

  return parsed.toString();
}

function getViteEnvValue(key: string): string | undefined {
  const meta = import.meta as unknown as { env?: Record<string, string | undefined> };
  return meta?.env?.[key];
}

export function getClientMainnetRpcUrl(): string {
  return resolveMainnetRpcUrl(getViteEnvValue('VITE_SOLANA_RPC_URL'));
}

export function getClientMarketplaceFeeBps(): number {
  const raw = getViteEnvValue('VITE_MARKETPLACE_FEE_BPS');
  const parsed = Number(raw ?? DEFAULT_MARKETPLACE_FEE_BPS);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > MAX_MARKETPLACE_FEE_BPS) {
    return DEFAULT_MARKETPLACE_FEE_BPS;
  }
  return parsed === 250 ? DEFAULT_MARKETPLACE_FEE_BPS : Math.floor(parsed);
}

export function getClientTreasuryAddress(): PublicKey {
  const raw = getViteEnvValue('VITE_MARKETPLACE_TREASURY_ADDRESS')?.trim();
  if (raw && raw === PLATFORM_TREASURY_ADDRESS) {
    return new PublicKey(PLATFORM_TREASURY_ADDRESS);
  }
  return new PublicKey(PLATFORM_TREASURY_ADDRESS);
}

export function isValidSolanaAddress(value: string): boolean {
  try {
    const key = new PublicKey(value.trim());
    return PublicKey.isOnCurve(key.toBytes());
  } catch {
    return false;
  }
}

export interface AtomicPriceSplit {
  totalLamports: number;
  marketplaceFeeLamports: number;
  creatorPayoutLamports: number;
}

export function computeAtomicPriceSplit(
  priceSol: number,
  feeBps: number = DEFAULT_MARKETPLACE_FEE_BPS,
  hasTreasury: boolean = true
): AtomicPriceSplit {
  if (!Number.isFinite(priceSol) || priceSol <= 0) {
    throw new Error('Listing price must be greater than 0 SOL.');
  }
  const safeFeeBps = hasTreasury
    ? Math.max(0, Math.min(MAX_MARKETPLACE_FEE_BPS, Math.floor(feeBps)))
    : 0;
  const totalLamports = Math.round(priceSol * LAMPORTS_PER_SOL);
  const marketplaceFeeLamports = Math.floor((totalLamports * safeFeeBps) / 10_000);
  const creatorPayoutLamports = totalLamports - marketplaceFeeLamports;

  return {
    totalLamports,
    marketplaceFeeLamports,
    creatorPayoutLamports,
  };
}

export interface MarketBuyerOverheadEstimate {
  baseSignatureFeeLamports: number;
  priorityFeeLamports: number;
  coreMintAndRentLamports: number;
  markerRentLamports: number;
  totalOverheadLamports: number;
  estimatedTotalBuyerLamports: number;
}

export function estimateMarketBuyerOverhead(
  priceLamports: number,
  options?: {
    signerCount?: number;
    computeUnitLimit?: number;
    priorityMicroLamports?: number;
    coreMintAndRentLamports?: number;
    markerCount?: number;
    markerRentLamports?: number;
  }
): MarketBuyerOverheadEstimate {
  const signerCount = Math.max(1, options?.signerCount ?? 4);
  const baseSignatureFeeLamports = signerCount * 5_000;
  const cuLimit = Math.max(1, options?.computeUnitLimit ?? 220_000);
  const microLamports = Math.max(0, options?.priorityMicroLamports ?? 25_000);
  const priorityFeeLamports = Math.ceil((cuLimit * microLamports) / 1_000_000);
  const coreMintAndRentLamports = Math.max(0, options?.coreMintAndRentLamports ?? 4_400_000);
  const markerCount = Math.max(1, options?.markerCount ?? 2);
  const singleMarkerRent = Math.max(0, options?.markerRentLamports ?? NATIVE_MARKER_RENT_LAMPORTS);
  const markerRentLamports = singleMarkerRent * markerCount;
  const totalOverheadLamports =
    baseSignatureFeeLamports +
    priorityFeeLamports +
    coreMintAndRentLamports +
    markerRentLamports;

  return {
    baseSignatureFeeLamports,
    priorityFeeLamports,
    coreMintAndRentLamports,
    markerRentLamports,
    totalOverheadLamports,
    estimatedTotalBuyerLamports: priceLamports + totalOverheadLamports,
  };
}

export interface SelfMintFeeBreakdown {
  totalSelfMintLamports: number;
  solanaBaseFeeLamports: number;
  heliusPriorityFeeLamports: number;
  coreMintAndRentLamports: number;
  markerRentLamports: number;
  totalOverheadLamports: number;
  netPlatformFeeLamports: number;
}

/**
 * Exact 0.025 SOL Self Mint atomic deduction formula:
 * Net Platform Fee = 25,000,000 - (Solana Base Fee + Helius Priority Fee + Core Mint/Rent + Marker Rent)
 */
export function computeSelfMintFeeSplit(params?: {
  solanaBaseFeeLamports?: number;
  heliusPriorityFeeLamports?: number;
  coreMintAndRentLamports?: number;
  markerRentLamports?: number;
}): SelfMintFeeBreakdown {
  const solanaBaseFeeLamports = Math.max(5_000, Math.round(params?.solanaBaseFeeLamports ?? 15_000));
  const heliusPriorityFeeLamports = Math.max(
    0,
    Math.round(params?.heliusPriorityFeeLamports ?? 10_000)
  );
  const coreMintAndRentLamports = Math.max(
    METAPLEX_CORE_PROTOCOL_FEE_LAMPORTS,
    Math.round(params?.coreMintAndRentLamports ?? 4_350_000)
  );
  const markerRentLamports = Math.max(
    0,
    Math.round(params?.markerRentLamports ?? NATIVE_MARKER_RENT_LAMPORTS)
  );

  const totalOverheadLamports =
    solanaBaseFeeLamports +
    heliusPriorityFeeLamports +
    coreMintAndRentLamports +
    markerRentLamports;

  if (totalOverheadLamports >= SELF_MINT_TOTAL_LAMPORTS) {
    throw new Error(
      `Network and minting overhead (${(totalOverheadLamports / LAMPORTS_PER_SOL).toFixed(6)} SOL) exceeds the 0.025 SOL Self Mint budget.`
    );
  }

  const netPlatformFeeLamports = SELF_MINT_TOTAL_LAMPORTS - totalOverheadLamports;

  return {
    totalSelfMintLamports: SELF_MINT_TOTAL_LAMPORTS,
    solanaBaseFeeLamports,
    heliusPriorityFeeLamports,
    coreMintAndRentLamports,
    markerRentLamports,
    totalOverheadLamports,
    netPlatformFeeLamports,
  };
}
