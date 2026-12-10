import type { ActivityEntry, MarketplaceEdition } from '../types/marketplace';
import { AUTHENTIC_NFT_IMAGES } from '../utils/landingArtworks';

export const ASSET_IMAGES = AUTHENTIC_NFT_IMAGES;

/**
 * Live marketplace catalog initialized empty; listings hydrate
 * from live records and connected wallet artworks.
 */
export const INITIAL_EDITIONS: MarketplaceEdition[] = [];

export const INITIAL_HOLDINGS: MarketplaceEdition[] = [];

export const INITIAL_ACTIVITY: ActivityEntry[] = [];
