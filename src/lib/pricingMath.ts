/**
 * Pure Edge- and browser-safe pricing math for Mint Market.
 *
 * Pricing invariant:
 * - Creator sets a base listing price `creatorSetPriceSol` (>= 1.00 SOL).
 * - The 8.1% (810 bps) platform fee and 91.9% creator payout are calculated
 *   STRICTLY from `creatorSetPriceSol` ONLY — never from the buyer-inclusive total.
 * - Buyer UI displays ONLY the single all-inclusive final price:
 *     `finalBuyerPrice = creatorSetPrice + overhead`
 *   with zero fee or overhead breakdown shown in checkout or catalog cards.
 */

export const LAMPORTS_PER_SOL_NUM = 1_000_000_000;
export const PURE_DEFAULT_MARKETPLACE_FEE_BPS = 810; // 8.1%
export const PURE_MAX_MARKETPLACE_FEE_BPS = 1000; // 10% protocol ceiling
export const PURE_MIN_LISTING_PRICE_SOL = 1.0;
export const PURE_MIN_LISTING_LAMPORTS = LAMPORTS_PER_SOL_NUM;
export const PURE_SELF_MINT_TOTAL_SOL = 0.025;
export const PURE_SELF_MINT_TOTAL_LAMPORTS = 25_000_000;
export const PURE_NATIVE_MARKER_RENT_LAMPORTS = 890_880;
export const PURE_METAPLEX_CORE_RENT_AND_FEE_LAMPORTS = 4_400_000;

/**
 * Fetches the rent-exempt minimum balance for a 0-byte account at runtime via
 * getMinimumBalanceForRentExemption(0). Returns PURE_NATIVE_MARKER_RENT_LAMPORTS if the RPC call fails.
 */
export async function getPureNativeMarkerRentLamports(
  connection: { getMinimumBalanceForRentExemption: (space: number) => Promise<number> }
): Promise<number> {
  try {
    const rent = await connection.getMinimumBalanceForRentExemption(0);
    return Math.max(0, rent);
  } catch {
    return PURE_NATIVE_MARKER_RENT_LAMPORTS;
  }
}

export interface AllInclusiveBuyerPrice {
  creatorSetLamports: number;
  creatorSetSol: number;
  marketplaceFeeLamports: number;
  creatorPayoutLamports: number;
  overheadLamports: number;
  overheadSol: number;
  finalBuyerLamports: number;
  finalBuyerSol: number;
}

export function computePureAtomicPriceSplit(
  creatorSetPriceSol: number,
  feeBps: number = PURE_DEFAULT_MARKETPLACE_FEE_BPS,
  hasTreasury: boolean = true
): {
  totalLamports: number;
  marketplaceFeeLamports: number;
  creatorPayoutLamports: number;
} {
  if (!Number.isFinite(creatorSetPriceSol) || creatorSetPriceSol <= 0) {
    throw new Error('Listing price must be greater than 0 SOL.');
  }
  const safeFeeBps = hasTreasury
    ? Math.max(0, Math.min(PURE_MAX_MARKETPLACE_FEE_BPS, Math.floor(feeBps)))
    : 0;
  const totalLamports = Math.round(creatorSetPriceSol * LAMPORTS_PER_SOL_NUM);
  const marketplaceFeeLamports = Math.floor((totalLamports * safeFeeBps) / 10_000);
  const creatorPayoutLamports = totalLamports - marketplaceFeeLamports;

  return {
    totalLamports,
    marketplaceFeeLamports,
    creatorPayoutLamports,
  };
}

export function estimatePureMarketOverheadLamports(options?: {
  signerCount?: number;
  computeUnitLimit?: number;
  priorityMicroLamports?: number;
  coreMintAndRentLamports?: number;
  markerCount?: number;
  markerRentLamports?: number;
}): {
  baseSignatureFeeLamports: number;
  priorityFeeLamports: number;
  coreMintAndRentLamports: number;
  markerRentLamports: number;
  totalOverheadLamports: number;
} {
  const signerCount = Math.max(1, options?.signerCount ?? 3);
  const baseSignatureFeeLamports = signerCount * 5_000;
  const cuLimit = Math.max(1, options?.computeUnitLimit ?? 220_000);
  const microLamports = Math.max(0, options?.priorityMicroLamports ?? 25_000);
  const priorityFeeLamports = Math.ceil((cuLimit * microLamports) / 1_000_000);
  const coreMintAndRentLamports = Math.max(
    0,
    options?.coreMintAndRentLamports ?? PURE_METAPLEX_CORE_RENT_AND_FEE_LAMPORTS
  );
  const markerCount = Math.max(1, options?.markerCount ?? 1);
  const singleMarkerRent = Math.max(
    0,
    options?.markerRentLamports ?? PURE_NATIVE_MARKER_RENT_LAMPORTS
  );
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
  };
}

/**
 * Computes the single buyer-facing all-inclusive SOL total (`creatorSet + overhead`)
 * while preserving the rule that the 8.1% fee is taken strictly from `creatorSetPriceSol`.
 */
export function computeAllInclusiveBuyerPrice(
  creatorSetPriceSol: number,
  options?: {
    feeBps?: number;
    hasArtworkSha256?: boolean;
  }
): AllInclusiveBuyerPrice {
  const safeSetSol =
    Number.isFinite(creatorSetPriceSol) && creatorSetPriceSol > 0
      ? creatorSetPriceSol
      : PURE_MIN_LISTING_PRICE_SOL;
  const split = computePureAtomicPriceSplit(
    safeSetSol,
    options?.feeBps ?? PURE_DEFAULT_MARKETPLACE_FEE_BPS,
    true
  );
  const overhead = estimatePureMarketOverheadLamports({
    markerCount: 1,
    signerCount: 3,
  });

  const finalBuyerLamports = split.totalLamports + overhead.totalOverheadLamports;
  return {
    creatorSetLamports: split.totalLamports,
    creatorSetSol: split.totalLamports / LAMPORTS_PER_SOL_NUM,
    marketplaceFeeLamports: split.marketplaceFeeLamports,
    creatorPayoutLamports: split.creatorPayoutLamports,
    overheadLamports: overhead.totalOverheadLamports,
    overheadSol: overhead.totalOverheadLamports / LAMPORTS_PER_SOL_NUM,
    finalBuyerLamports,
    finalBuyerSol: finalBuyerLamports / LAMPORTS_PER_SOL_NUM,
  };
}

export function formatAllInclusiveSol(
  creatorSetPriceSol: number,
  decimals: number = 4,
  options?: {
    feeBps?: number;
    hasArtworkSha256?: boolean;
  }
): string {
  const pricing = computeAllInclusiveBuyerPrice(creatorSetPriceSol, options);
  return `${pricing.finalBuyerSol.toFixed(decimals)} SOL`;
}
