/** @license SPDX-License-Identifier: Apache-2.0 */

import { WalletAdapterNetwork } from '@solana/wallet-adapter-base';
import { LAMPORTS_PER_SOL, PublicKey } from '@solana/web3.js';
import {
  computeAllInclusiveBuyerPrice,
  formatAllInclusiveSol,
  type AllInclusiveBuyerPrice,
} from './pricingMath';
import { resolveRpcUrl, SOLANA_NETWORK, DEFAULT_SOLANA_RPC_URL } from './credentials.client';
import { getDevnetMode } from './devnetState';

export {
  computeAllInclusiveBuyerPrice,
  formatAllInclusiveSol,
  type AllInclusiveBuyerPrice,
};

/**
 * Mint Market operates on Solana. Network is devnet-toggleable for atomic
 * event testing; defaults to mainnet-beta unless the global devnet toggle is on.
 *
 * These are functions (not frozen constants) because the devnet toggle can flip
 * at runtime — a frozen mainnet cluster ID would sign mainnet transactions
 * while the UI claims devnet, silently failing every mint/purchase.
 */
export function getSolanaClusterId(): 'devnet' | 'mainnet-beta' {
  return getDevnetMode() ? 'devnet' : 'mainnet-beta';
}

/** Static alias retained for build-time/SSR consumers that resolve at import. */
export const SOLANA_CLUSTER_ID: 'devnet' | 'mainnet-beta' =
  SOLANA_NETWORK === 'devnet' ? 'devnet' : 'mainnet-beta';

export function getSolanaCaip2Chain(): string {
  return getDevnetMode()
    ? 'solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1'
    : 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp';
}

export const SOLANA_CAIP2_CHAIN =
  SOLANA_NETWORK === 'devnet'
    ? 'solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1'
    : 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp';

export { SOLANA_NETWORK };

/** Resolved RPC URL from the unified credentials (4-tier failover, tier 1 default) */
export const DEFAULT_MAINNET_RPC_URL = DEFAULT_SOLANA_RPC_URL;
export const DEFAULT_DEVNET_RPC_URL = resolveRpcUrl(1, 'devnet');

/**
 * Resolves the RPC URL for the currently active network, so every signer and
 * balance check targets the same cluster the UI reports.
 */
export function getActiveClusterRpcUrl(): string {
  return resolveRpcUrl(1, getDevnetMode() ? 'devnet' : 'mainnet-beta');
}

/**
 * Resolves the active RPC URL based on global devnet toggle state.
 * When devnet mode is on, all RPC calls use devnet endpoints across all tiers.
 */
export function getActiveRpcUrl(): string {
  const devnet = getDevnetMode();
  return resolveRpcUrl(1, devnet ? 'devnet' : 'mainnet-beta');
}

/**
 * Canonical Platform Treasury SOL address — all Mint Market (8.1%) and
 * Self Mint (0.025 SOL) platform fees route directly here.
 */
export const PLATFORM_TREASURY_ADDRESS =
  '98iB5m7uiZgjnSaLSovHS4qyNpzrZdzgCdFLegTNZqWa' as const;

/**
 * Optional verified Metaplex Core Collection per network.
 * When configured (via VITE_COLLECTION_MAINNET / VITE_COLLECTION_DEVNET), every
 * 1-of-1 minted on that network joins the collection so wallets render a clean
 * collection badge and avoid "Unverified" grouping. Empty -> standalone asset.
 */
export function getConfiguredCollectionAddress(
  network?: 'mainnet-beta' | 'devnet'
): PublicKey | null {
  const activeNetwork = network ?? (getDevnetMode() ? 'devnet' : 'mainnet-beta');
  const raw =
    activeNetwork === 'devnet'
      ? getViteEnvValue('VITE_COLLECTION_DEVNET')
      : getViteEnvValue('VITE_COLLECTION_MAINNET');
  const clean = raw?.trim();
  if (!clean) return null;
  try {
    return new PublicKey(clean);
  } catch {
    return null;
  }
}

/** Display name + family for the Mint Market Core collection metadata. */
export const MINT_MARKET_COLLECTION_NAME = 'Mint Market 1-of-1';
export const MINT_MARKET_COLLECTION_FAMILY = 'Mint Market 1-of-1s';

export const DEFAULT_MARKETPLACE_FEE_BPS = 810; // Flat 8.1%
export const MARKETPLACE_FEE_BPS = 810;
export const MAX_MARKETPLACE_FEE_BPS = 1000; // 10% protocol ceiling

/**
 * Minimum listing price in SOL.
 *
 * The floor check is enforced consistently across client, server, and rules.
 * It stays at 1.00 SOL on mainnet (production), and drops to 0 on devnet so
 * atomic events can be tested without a wallet balance gate.
 */
function getViteEnvValue(key: string): string | undefined {
  const meta = import.meta as unknown as { env?: Record<string, string | undefined> };
  return meta?.env?.[key];
}

export const getMinListingPriceSol = (): number => {
  if (getDevnetMode() || SOLANA_NETWORK === 'devnet') return 0;
  const raw = getViteEnvValue('VITE_MIN_LISTING_PRICE_SOL');
  const parsed = raw !== undefined ? Number(raw) : 1.0;
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 1.0;
};

export const getMinListingLamports = (): number =>
  Math.round(getMinListingPriceSol() * LAMPORTS_PER_SOL);

export const MIN_LISTING_PRICE_SOL =
  getDevnetMode() || SOLANA_NETWORK === 'devnet'
    ? Number(getViteEnvValue('VITE_MIN_LISTING_PRICE_SOL') ?? 0)
    : Number(getViteEnvValue('VITE_MIN_LISTING_PRICE_SOL') ?? 1.0);

export const MIN_LISTING_LAMPORTS = Math.round(MIN_LISTING_PRICE_SOL * LAMPORTS_PER_SOL);

/**
 * Self Mint atomic transaction fee: strictly 0.025 SOL total.
 */
export const SELF_MINT_TOTAL_SOL = 0.025;
export const SELF_MINT_TOTAL_LAMPORTS = 25_000_000;
export const METAPLEX_CORE_PROTOCOL_FEE_LAMPORTS = 1_500_000; // 0.0015 SOL Core protocol creation fee
export const NATIVE_MARKER_RENT_LAMPORTS = 890_880; // 0-byte rent-exempt Solana account floor

/**
 * Fetches the rent-exempt minimum balance for a 0-byte account at runtime via
 * getMinimumBalanceForRentExemption(0). Returns NATIVE_MARKER_RENT_LAMPORTS if the RPC call fails.
 */
export async function getNativeMarkerRentLamports(
  connection: { getMinimumBalanceForRentExemption: (space: number) => Promise<number> }
): Promise<number> {
  try {
    const rent = await connection.getMinimumBalanceForRentExemption(0);
    return Math.max(0, rent);
  } catch {
    return NATIVE_MARKER_RENT_LAMPORTS;
  }
}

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

  return parsed.toString();
}

export function getClientMainnetRpcUrl(): string {
  return resolveMainnetRpcUrl(getViteEnvValue('VITE_SOLANA_RPC_URL'));
}

/**
 * Resolves the RPC URL a signer/connection should use for the ACTIVE network.
 * An explicit VITE_SOLANA_RPC_URL override is only honoured when it matches the
 * active cluster, preventing a mainnet URL from silently signing while in devnet.
 */
export function getSignerRpcUrl(): string {
  if (getDevnetMode()) {
    return getActiveClusterRpcUrl();
  }
  const configured = getViteEnvValue('VITE_SOLANA_RPC_URL');
  if (configured && configured.trim()) {
    return resolveMainnetRpcUrl(configured);
  }
  return getActiveClusterRpcUrl();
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
  const signerCount = Math.max(1, options?.signerCount ?? 3);
  const baseSignatureFeeLamports = signerCount * 5_000;
  const cuLimit = Math.max(1, options?.computeUnitLimit ?? 220_000);
  const microLamports = Math.max(0, options?.priorityMicroLamports ?? 25_000);
  const priorityFeeLamports = Math.ceil((cuLimit * microLamports) / 1_000_000);
  const coreMintAndRentLamports = Math.max(0, options?.coreMintAndRentLamports ?? 4_400_000);
  const markerCount = Math.max(1, options?.markerCount ?? 1);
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
  networkPriorityFeeLamports: number;
  coreMintAndRentLamports: number;
  markerRentLamports: number;
  totalOverheadLamports: number;
  netPlatformFeeLamports: number;
}

/**
 * Programmatic 0.025 SOL Self Mint atomic transaction allocation.
 */
export function computeSelfMintFeeSplit(params?: {
  solanaBaseFeeLamports?: number;
  networkPriorityFeeLamports?: number;
  coreMintAndRentLamports?: number;
  markerRentLamports?: number;
}): SelfMintFeeBreakdown {
  const solanaBaseFeeLamports = Math.max(5_000, Math.round(params?.solanaBaseFeeLamports ?? 15_000));
  const networkPriorityFeeLamports = Math.max(
    0,
    Math.round(params?.networkPriorityFeeLamports ?? 10_000)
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
    networkPriorityFeeLamports +
    coreMintAndRentLamports +
    markerRentLamports;

  if (totalOverheadLamports >= SELF_MINT_TOTAL_LAMPORTS) {
    throw new Error(
      `Estimated network fee (${(totalOverheadLamports / LAMPORTS_PER_SOL).toFixed(6)} SOL) exceeds the 0.025 SOL limit.`
    );
  }

  const netPlatformFeeLamports = SELF_MINT_TOTAL_LAMPORTS - totalOverheadLamports;

  return {
    totalSelfMintLamports: SELF_MINT_TOTAL_LAMPORTS,
    solanaBaseFeeLamports,
    networkPriorityFeeLamports,
    coreMintAndRentLamports,
    markerRentLamports,
    totalOverheadLamports,
    netPlatformFeeLamports,
  };
}
