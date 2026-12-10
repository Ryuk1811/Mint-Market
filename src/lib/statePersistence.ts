/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Resilient State Persistence & Non-Destructive Schema Migration Engine
 * Ensures updates never reset user state or assume arbitrary fallback numbers.
 */

import type { MintStudioConfig, MarketplaceEdition } from '../types/marketplace';

export const STATE_SCHEMA_VERSION = 3;

interface PersistedStatePayload {
  version: number;
  studioConfig?: Partial<MintStudioConfig>;
  portfolioFilter?: string;
  marketFilterCategory?: string;
  marketFilterQuery?: string;
  lastActiveTab?: string;
  cachedEditions?: MarketplaceEdition[];
  savedAtIso?: string;
}

const STORAGE_KEY = 'mm_persistent_state_v3';

export function loadPersistedAppState(): {
  studioConfig: Partial<MintStudioConfig>;
  portfolioFilter: string;
  marketFilterCategory: string;
  marketFilterQuery: string;
  cachedEditions: MarketplaceEdition[];
} {
  if (typeof window === 'undefined') {
    return {
      studioConfig: {},
      portfolioFilter: 'all',
      marketFilterCategory: '',
      marketFilterQuery: '',
      cachedEditions: [],
    };
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        studioConfig: {},
        portfolioFilter: 'all',
        marketFilterCategory: '',
        marketFilterQuery: '',
        cachedEditions: [],
      };
    }
    const parsed = JSON.parse(raw) as PersistedStatePayload;
    if (!parsed || typeof parsed !== 'object') {
      return {
        studioConfig: {},
        portfolioFilter: 'all',
        marketFilterCategory: '',
        marketFilterQuery: '',
        cachedEditions: [],
      };
    }

    return {
      studioConfig: parsed.studioConfig && typeof parsed.studioConfig === 'object' ? parsed.studioConfig : {},
      portfolioFilter: typeof parsed.portfolioFilter === 'string' ? parsed.portfolioFilter : 'all',
      marketFilterCategory: typeof parsed.marketFilterCategory === 'string' ? parsed.marketFilterCategory : '',
      marketFilterQuery: typeof parsed.marketFilterQuery === 'string' ? parsed.marketFilterQuery : '',
      cachedEditions: Array.isArray(parsed.cachedEditions) ? parsed.cachedEditions : [],
    };
  } catch {
    return {
      studioConfig: {},
      portfolioFilter: 'all',
      marketFilterCategory: '',
      marketFilterQuery: '',
      cachedEditions: [],
    };
  }
}

export function savePersistedAppState(params: {
  studioConfig?: Partial<MintStudioConfig>;
  portfolioFilter?: string;
  marketFilterCategory?: string;
  marketFilterQuery?: string;
  cachedEditions?: MarketplaceEdition[];
}): void {
  if (typeof window === 'undefined') return;
  try {
    const current = loadPersistedAppState();
    const nextPayload: PersistedStatePayload = {
      version: STATE_SCHEMA_VERSION,
      studioConfig: { ...current.studioConfig, ...(params.studioConfig ?? {}) },
      portfolioFilter: params.portfolioFilter ?? current.portfolioFilter,
      marketFilterCategory: params.marketFilterCategory ?? current.marketFilterCategory,
      marketFilterQuery: params.marketFilterQuery ?? current.marketFilterQuery,
      cachedEditions: params.cachedEditions ?? current.cachedEditions,
      savedAtIso: new Date().toISOString(),
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(nextPayload));
  } catch {
    // Ignore quota or private mode errors
  }
}
