import type { NavTabId, NftType } from '../types/marketplace';
import { getListingSlug } from './slugs';

export type AppRoute =
  | { kind: 'home'; pathname: '/' }
  | { kind: 'market'; pathname: '/market'; category?: NftType; creatorSlug?: string }
  | { kind: 'listing'; pathname: string; slug: string }
  | { kind: 'mint'; pathname: '/mint' }
  | { kind: 'portfolio'; pathname: '/portfolio' }
  | { kind: 'creator'; pathname: string; slug: string }
  | { kind: 'docs'; pathname: string; docSlug?: string }
  | { kind: 'not-found'; pathname: string };

const NFT_TYPE_BY_LOWER = new Map<string, NftType>([
  ['art', 'Art'],
  ['photo', 'Photo'],
  ['meme', 'Meme'],
  ['meta', 'Meta'],
  ['aesthetic', 'Aesthetic'],
  ['random', 'Random'],
  ['generative', 'Generative'],
  ['3d', '3D'],
  ['pixel', 'Pixel'],
  ['collectible', 'Collectible'],
]);

function normalizePathname(rawPathname: string): string {
  const withoutQuery = rawPathname.split('?')[0]?.split('#')[0] || '/';
  const collapsed = withoutQuery.replace(/\/{2,}/g, '/');
  if (collapsed.length > 1 && collapsed.endsWith('/')) {
    return collapsed.slice(0, -1);
  }
  return collapsed || '/';
}

function safeDecodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment).trim();
  } catch {
    return segment.trim();
  }
}

export function parseAppRoute(
  rawPathname: string,
  rawSearch: string = ''
): AppRoute {
  const pathname = normalizePathname(rawPathname);
  const searchParams = new URLSearchParams(
    rawSearch.startsWith('?') ? rawSearch.slice(1) : rawSearch
  );

  // Support legacy ?page=...&doc=... links by resolving them to canonical paths
  const legacyPage = searchParams.get('page')?.trim().toLowerCase();
  const legacyDoc = searchParams.get('doc')?.trim().toLowerCase();

  if (pathname === '/' && legacyPage) {
    if (legacyPage === 'mint-market' || legacyPage === 'market') {
      const cat = searchParams.get('category')?.trim().toLowerCase();
      const creator = searchParams.get('creator')?.trim().toLowerCase();
      return {
        kind: 'market',
        pathname: '/market',
        category: cat ? NFT_TYPE_BY_LOWER.get(cat) : undefined,
        creatorSlug: creator || undefined,
      };
    }
    if (legacyPage === 'mint-machine' || legacyPage === 'mint') {
      return { kind: 'mint', pathname: '/mint' };
    }
    if (legacyPage === 'portfolio') {
      return { kind: 'portfolio', pathname: '/portfolio' };
    }
    if (legacyPage === 'docs') {
      return {
        kind: 'docs',
        pathname: legacyDoc ? `/docs/${legacyDoc}` : '/docs',
        docSlug: legacyDoc || undefined,
      };
    }
  }

  if (pathname === '/' && legacyDoc) {
    return {
      kind: 'docs',
      pathname: `/docs/${legacyDoc}`,
      docSlug: legacyDoc,
    };
  }

  if (pathname === '/' || pathname === '/index.html') {
    return { kind: 'home', pathname: '/' };
  }

  if (pathname === '/market') {
    const rawCat = searchParams.get('category')?.trim().toLowerCase();
    const rawCreator = searchParams.get('creator')?.trim().toLowerCase();
    return {
      kind: 'market',
      pathname: '/market',
      category: rawCat ? NFT_TYPE_BY_LOWER.get(rawCat) : undefined,
      creatorSlug: rawCreator || undefined,
    };
  }

  if (pathname.startsWith('/market/')) {
    const slug = safeDecodeSegment(pathname.slice('/market/'.length));
    if (!slug || slug.includes('/')) {
      return { kind: 'not-found', pathname };
    }
    return { kind: 'listing', pathname: `/market/${slug}`, slug };
  }

  if (pathname === '/mint') {
    return { kind: 'mint', pathname: '/mint' };
  }

  if (pathname === '/portfolio') {
    return { kind: 'portfolio', pathname: '/portfolio' };
  }

  if (pathname.startsWith('/creator/')) {
    const slug = safeDecodeSegment(pathname.slice('/creator/'.length)).toLowerCase();
    if (!slug || slug.includes('/')) {
      return { kind: 'not-found', pathname };
    }
    return { kind: 'creator', pathname: `/creator/${slug}`, slug };
  }

  if (pathname === '/docs') {
    return { kind: 'docs', pathname: '/docs' };
  }

  if (pathname.startsWith('/docs/')) {
    const docSlug = safeDecodeSegment(pathname.slice('/docs/'.length)).toLowerCase();
    if (!docSlug || docSlug.includes('/')) {
      return { kind: 'not-found', pathname };
    }
    return { kind: 'docs', pathname: `/docs/${docSlug}`, docSlug };
  }

  // Convenient aliases
  if (pathname === '/trust') {
    return {
      kind: 'docs',
      pathname: '/docs/trust-and-contracts',
      docSlug: 'trust-and-contracts',
    };
  }
  if (pathname === '/facts') {
    return {
      kind: 'docs',
      pathname: '/docs/facts',
      docSlug: 'facts',
    };
  }

  return { kind: 'not-found', pathname };
}

export function routeToActiveNavTab(route: AppRoute): NavTabId {
  switch (route.kind) {
    case 'home':
      return 'home';
    case 'market':
    case 'listing':
      return 'mint-market';
    case 'mint':
      return 'mint-machine';
    case 'portfolio':
    case 'creator':
      return 'portfolio';
    case 'docs':
      return 'docs';
    default:
      return 'home';
  }
}

export function getNavTabPath(tab: NavTabId): string {
  switch (tab) {
    case 'home':
      return '/';
    case 'docs':
      return '/docs';
    case 'mint-market':
      return '/market';
    case 'mint-machine':
      return '/mint';
    case 'portfolio':
      return '/portfolio';
  }
}

export function getDocPath(docId?: string): string {
  if (!docId) return '/docs';
  return `/docs/${encodeURIComponent(docId)}`;
}

export function getCreatorPath(slug: string): string {
  return `/creator/${encodeURIComponent(slug.trim().toLowerCase())}`;
}

export function getMarketListingPath(edition: {
  id: string;
  title: string;
  slug?: string;
}): string {
  return `/market/${encodeURIComponent(getListingSlug(edition))}`;
}

export function getMarketFilterPath(params?: {
  category?: NftType;
  creatorSlug?: string;
}): string {
  const qs = new URLSearchParams();
  if (params?.category) qs.set('category', params.category.toLowerCase());
  if (params?.creatorSlug) qs.set('creator', params.creatorSlug.toLowerCase());
  const query = qs.toString();
  return query ? `/market?${query}` : '/market';
}
