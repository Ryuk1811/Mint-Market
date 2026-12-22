/**
 * @license SPDX-License-Identifier: Apache-2.0
 *
 * Cloudflare Edge Cache Purge Utilities
 * 
 * Provides cache invalidation for Cloudflare edge HTML cache when listing
 * status changes (minted/cancelled). Uses Cloudflare's Cache Purge API.
 */

export interface CloudflareCachePurgeOptions {
  accountId: string;
  zoneId: string;
  apiToken: string;
}

export interface PurgeResult {
  success: boolean;
  errors?: Array<{ code: number; message: string }>;
  messages?: Array<{ code: number; message: string }>;
}

/**
 * Purges Cloudflare edge cache for specific URLs or entire zone.
 * Uses Cloudflare's Cache Purge API (by URL or tag).
 */
export async function purgeCloudflareEdgeCache(
  options: CloudflareCachePurgeOptions,
  urls?: string[],
  tags?: string[],
  purgeEverything = false
): Promise<PurgeResult> {
  const { accountId, zoneId, apiToken } = options;
  
  if (!accountId || !zoneId || !apiToken) {
    return { success: false, errors: [{ code: 400, message: 'Missing Cloudflare credentials for cache purge' }] };
  }

  try {
    const body: Record<string, unknown> = {};
    
    if (purgeEverything) {
      body.purge_everything = true;
    } else if (urls && urls.length > 0) {
      body.files = urls;
    } else if (tags && tags.length > 0) {
      body.tags = tags;
    } else {
      return { success: false, errors: [{ code: 400, message: 'No purge target specified (urls, tags, or purgeEverything)' }] };
    }

    const response = await fetch(
      `https://api.cloudflare.com/client/v4/zones/${zoneId}/purge_cache`,
      {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      }
    );

    const result = await response.json() as {
      success: boolean;
      errors?: Array<{ code: number; message: string }>;
      messages?: Array<{ code: number; message: string }>;
    };

    return result;
  } catch (err) {
    console.error('[Cloudflare Purge] Failed:', err);
    return { 
      success: false, 
      errors: [{ code: 500, message: err instanceof Error ? err.message : 'Unknown error' }] 
    };
  }
}

/**
 * Purges cache for a specific listing's public URLs.
 * Called when listing status changes (minted/cancelled).
 */
export async function purgeListingCache(
  options: CloudflareCachePurgeOptions,
  listingSlug: string,
  origin: string
): Promise<PurgeResult> {
  const urls = [
    `${origin}/market`,
    `${origin}/market/${encodeURIComponent(listingSlug)}`,
    `${origin}/sitemap-listings.xml`,
    `${origin}/sitemap.xml`,
    `${origin}/feed.xml`,
  ];

  // Also purge by cache tags if using tag-based purging
  const tags = [`listing-${listingSlug}`, 'catalog'];

  return purgeCloudflareEdgeCache(options, urls, tags);
}

/**
 * Purges catalog-related cache (market page, sitemaps, feeds).
 * Called on any listing status change.
 */
export async function purgeCatalogCache(
  options: CloudflareCachePurgeOptions,
  origin: string
): Promise<PurgeResult> {
  const urls = [
    `${origin}/market`,
    `${origin}/sitemap-listings.xml`,
    `${origin}/sitemap.xml`,
    `${origin}/feed.xml`,
    `${origin}/sitemap-images.xml`,
  ];

  const tags = ['catalog', 'market-page'];

  return purgeCloudflareEdgeCache(options, urls, tags);
}

/**
 * Resolves Cloudflare cache purge credentials from server environment.
 * Returns null if not configured (purge silently skipped).
 */
export function getCloudflareCachePurgeOptions(env?: Record<string, unknown>): CloudflareCachePurgeOptions | null {
  const read = (key: string): string => {
    const fromEnv = env?.[key];
    if (typeof fromEnv === 'string' && fromEnv.trim()) return fromEnv.trim();
    const fromProc = typeof process !== 'undefined' && process.env ? process.env[key] : undefined;
    if (typeof fromProc === 'string' && fromProc.trim()) return fromProc.trim();
    return '';
  };

  const accountId = read('CLOUDFLARE_ACCOUNT_ID');
  const zoneId = read('CLOUDFLARE_ZONE_ID');
  const apiToken = read('CLOUDFLARE_CACHE_PURGE_API_TOKEN');

  if (!accountId || !zoneId || !apiToken) {
    return null;
  }

  return { accountId, zoneId, apiToken };
}