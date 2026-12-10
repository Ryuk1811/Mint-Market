/**
 * Pure Edge- and browser-safe URL slug helpers for Mint Market listings and public creator portfolios.
 */

export const RESERVED_CREATOR_SLUGS = new Set([
  'admin',
  'api',
  'app',
  'auth',
  'collection',
  'collections',
  'creator',
  'creators',
  'docs',
  'explorer',
  'facts',
  'faq',
  'guide',
  'health',
  'help',
  'home',
  'index',
  'ipfs',
  'legal',
  'llms',
  'login',
  'market',
  'marketplace',
  'mint',
  'mintmarket',
  'nullminds',
  'portfolio',
  'privacy',
  'profile',
  'robots',
  'security',
  'settings',
  'signin',
  'signup',
  'sitemap',
  'solana',
  'status',
  'support',
  'terms',
  'trust',
  'user',
  'users',
  'wallet',
  'well-known',
]);

export function slugifyText(input: string, maxLength: number = 64): string {
  const normalized = input
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-');

  if (!normalized) return '';
  if (normalized.length <= maxLength) return normalized;
  return normalized.slice(0, maxLength).replace(/-+$/g, '');
}

export function getListingSlug(edition: {
  id: string;
  title: string;
  slug?: string;
}): string {
  const existing = edition.slug?.trim().toLowerCase();
  if (existing && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(existing)) {
    return existing;
  }
  const titlePart = slugifyText(edition.title, 48) || 'artwork';
  const cleanId = edition.id
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 8);
  return cleanId ? `${titlePart}-${cleanId}` : titlePart;
}

export function extractListingIdPrefixFromSlug(slug: string): string | null {
  const clean = slug.trim().toLowerCase();
  if (!clean) return null;
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(clean)) {
    return clean;
  }
  const match = /-([a-z0-9]{6,12})$/.exec(clean);
  if (match) {
    return match[1];
  }
  return clean;
}

export function matchesListingSlug(
  edition: { id: string; title: string; slug?: string },
  candidateSlug: string
): boolean {
  const target = candidateSlug.trim().toLowerCase();
  if (!target) return false;
  if (edition.id.toLowerCase() === target) return true;
  if (edition.slug && edition.slug.toLowerCase() === target) return true;
  return getListingSlug(edition) === target;
}

export function normalizeCreatorSlug(raw: string): string {
  return raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[_\s]+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
}

export function validateCreatorSlug(raw: string): {
  valid: boolean;
  normalized: string;
  reason?: string;
} {
  const normalized = normalizeCreatorSlug(raw);
  if (!normalized || normalized.length < 3) {
    return {
      valid: false,
      normalized,
      reason: 'Portfolio handle must be at least 3 characters (letters, numbers, or hyphens).',
    };
  }
  if (normalized.length > 32) {
    return {
      valid: false,
      normalized,
      reason: 'Portfolio handle cannot exceed 32 characters.',
    };
  }
  if (!/^[a-z0-9](?:[a-z0-9-]{1,30}[a-z0-9])?$/.test(normalized)) {
    return {
      valid: false,
      normalized,
      reason: 'Use only lowercase letters, numbers, and single hyphens between words.',
    };
  }
  if (RESERVED_CREATOR_SLUGS.has(normalized)) {
    return {
      valid: false,
      normalized,
      reason: `"${normalized}" is a reserved Mint Market path. Choose another portfolio handle.`,
    };
  }
  return { valid: true, normalized };
}
