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
export const DEFAULT_MARKETPLACE_FEE_BPS = 250; // 2.5%
export const MAX_MARKETPLACE_FEE_BPS = 1000; // 10% hard cap

export const MPL_CORE_PROGRAM_ID = new PublicKey(
  'CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d'
);

export const ED25519_PROGRAM_ID = new PublicKey(
  'Ed25519SigVerify111111111111111111111111111'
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

export function getClientMainnetRpcUrl(): string {
  const envUrl =
    typeof import.meta !== 'undefined' && import.meta.env
      ? (import.meta.env.VITE_SOLANA_RPC_URL as string | undefined)
      : undefined;
  return resolveMainnetRpcUrl(envUrl);
}

export function getClientMarketplaceFeeBps(): number {
  const raw =
    typeof import.meta !== 'undefined' && import.meta.env
      ? (import.meta.env.VITE_MARKETPLACE_FEE_BPS as string | undefined)
      : undefined;
  const parsed = Number(raw ?? DEFAULT_MARKETPLACE_FEE_BPS);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > MAX_MARKETPLACE_FEE_BPS) {
    return DEFAULT_MARKETPLACE_FEE_BPS;
  }
  return Math.floor(parsed);
}

export function getClientTreasuryAddress(): PublicKey | null {
  const raw =
    typeof import.meta !== 'undefined' && import.meta.env
      ? (import.meta.env.VITE_MARKETPLACE_TREASURY_ADDRESS as string | undefined)
      : undefined;
  if (!raw || !raw.trim()) {
    return null;
  }
  try {
    return new PublicKey(raw.trim());
  } catch {
    return null;
  }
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
