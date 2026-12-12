import type { InsightCategory, NavTabId, NftType } from '../types/marketplace';
import { getListingSlug } from './slugs';

export type AppRoute =
  | { kind: 'home'; pathname: '/' }
  | { kind: 'about'; pathname: '/about' }
  | { kind: 'market'; pathname: string; category?: NftType; creatorSlug?: string }
  | { kind: 'listing'; pathname: string; slug: string }
  | { kind: 'mint'; pathname: '/mint' }
  | { kind: 'portfolio'; pathname: '/portfolio' }
  | { kind: 'creator'; pathname: string; slug: string }
  | { kind: 'insights'; pathname: '/insights'; category?: InsightCategory }
  | { kind: 'insight-detail'; pathname: string; slug: string }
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

const INSIGHT_CATEGORY_BY_SLUG = new Map<string, InsightCategory>([
  ['comparisons', 'Comparisons'],
  ['collector-guides', 'Collector Guides'],
  ['artist-guides', 'Artist Guides'],
  ['architecture-and-security', 'Architecture & Security'],
  ['medium-spotlights', 'Medium Spotlights'],
]);

export function resolveInsightCategorySegment(raw?: string | null): InsightCategory | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim().toLowerCase();
  const direct = INSIGHT_CATEGORY_BY_SLUG.get(trimmed);
  if (direct) return direct;
  for (const [, val] of INSIGHT_CATEGORY_BY_SLUG.entries()) {
    if (val.toLowerCase() === trimmed) return val;
  }
  return undefined;
}

export function getInsightCategorySlug(category: InsightCategory): string {
  for (const [slug, val] of INSIGHT_CATEGORY_BY_SLUG.entries()) {
    if (val === category) return slug;
  }
  return category.toLowerCase().replace(/[^a-z0-9]+/g, '-');
}

export function resolveNftTypeFromSegment(segment: string): NftType | undefined {
  return NFT_TYPE_BY_LOWER.get(segment.trim().toLowerCase());
}

export function stripMarkdownTwinSuffix(rawPathname: string): {
  pathname: string;
  wantsMarkdownTwin: boolean;
} {
  const clean = normalizePathname(rawPathname);
  if (clean === '/index.md') {
    return { pathname: '/', wantsMarkdownTwin: true };
  }
  if (clean.endsWith('.md') && clean.length > 3) {
    const stripped = clean.slice(0, -3) || '/';
    return { pathname: stripped, wantsMarkdownTwin: true };
  }
  return { pathname: clean, wantsMarkdownTwin: false };
}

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
  const lowerPath = pathname.toLowerCase();
  const searchParams = new URLSearchParams(
    rawSearch.startsWith('?') ? rawSearch.slice(1) : rawSearch
  );

  // Support legacy ?page=...&doc=... links by resolving them to canonical paths
  const legacyPage = searchParams.get('page')?.trim().toLowerCase();
  const legacyDoc = searchParams.get('doc')?.trim().toLowerCase();

  if (lowerPath === '/' && legacyPage) {
    if (legacyPage === 'mint-market' || legacyPage === 'market') {
      const cat = searchParams.get('category')?.trim().toLowerCase();
      const creator = searchParams.get('creator')?.trim().toLowerCase();
      const matchedCategory = cat ? NFT_TYPE_BY_LOWER.get(cat) : undefined;
      return {
        kind: 'market',
        pathname: matchedCategory ? `/market/${matchedCategory.toLowerCase()}` : '/market',
        category: matchedCategory,
        creatorSlug: creator || undefined,
      };
    }
    if (legacyPage === 'mint-machine' || legacyPage === 'mint') {
      return { kind: 'mint', pathname: '/mint' };
    }
    if (legacyPage === 'portfolio') {
      return { kind: 'portfolio', pathname: '/portfolio' };
    }
    if (legacyPage === 'about') {
      return { kind: 'about', pathname: '/about' };
    }
    if (legacyPage === 'insights') {
      const cat = resolveInsightCategorySegment(searchParams.get('category'));
      return { kind: 'insights', pathname: '/insights', ...(cat ? { category: cat } : {}) };
    }
    if (legacyPage === 'docs') {
      return {
        kind: 'docs',
        pathname: legacyDoc ? `/docs/${legacyDoc}` : '/docs',
        docSlug: legacyDoc || undefined,
      };
    }
  }

  if (lowerPath === '/' && legacyDoc) {
    return {
      kind: 'docs',
      pathname: `/docs/${legacyDoc}`,
      docSlug: legacyDoc,
    };
  }

  if (lowerPath === '/' || lowerPath === '/index.html') {
    return { kind: 'home', pathname: '/' };
  }

  if (lowerPath === '/about') {
    return { kind: 'about', pathname: '/about' };
  }

  if (lowerPath === '/insights') {
    const cat = resolveInsightCategorySegment(searchParams.get('category'));
    return {
      kind: 'insights',
      pathname: '/insights',
      ...(cat ? { category: cat } : {}),
    };
  }

  if (lowerPath.startsWith('/insights/')) {
    const slug = safeDecodeSegment(lowerPath.slice('/insights/'.length)).toLowerCase();
    if (!slug || slug.includes('/')) {
      return { kind: 'not-found', pathname };
    }
    return { kind: 'insight-detail', pathname: `/insights/${slug}`, slug };
  }

  if (lowerPath === '/market') {
    const rawCat = searchParams.get('category')?.trim().toLowerCase();
    const rawCreator = searchParams.get('creator')?.trim().toLowerCase();
    return {
      kind: 'market',
      pathname: '/market',
      category: rawCat ? NFT_TYPE_BY_LOWER.get(rawCat) : undefined,
      creatorSlug: rawCreator || undefined,
    };
  }

  if (lowerPath.startsWith('/market/')) {
    const seg = safeDecodeSegment(pathname.slice('/market/'.length));
    if (!seg || seg.includes('/')) {
      return { kind: 'not-found', pathname };
    }
    const categoryMatch = NFT_TYPE_BY_LOWER.get(seg.toLowerCase());
    if (categoryMatch) {
      const rawCreator = searchParams.get('creator')?.trim().toLowerCase();
      return {
        kind: 'market',
        pathname: `/market/${categoryMatch.toLowerCase()}`,
        category: categoryMatch,
        ...(rawCreator ? { creatorSlug: rawCreator } : {}),
      };
    }
    return { kind: 'listing', pathname: `/market/${seg}`, slug: seg };
  }

  if (lowerPath === '/mint') {
    return { kind: 'mint', pathname: '/mint' };
  }

  if (lowerPath === '/portfolio') {
    return { kind: 'portfolio', pathname: '/portfolio' };
  }

  if (lowerPath.startsWith('/creator/')) {
    const slug = safeDecodeSegment(lowerPath.slice('/creator/'.length)).toLowerCase();
    if (!slug || slug.includes('/')) {
      return { kind: 'not-found', pathname };
    }
    return { kind: 'creator', pathname: `/creator/${slug}`, slug };
  }

  if (lowerPath === '/docs') {
    return { kind: 'docs', pathname: '/docs' };
  }

  if (lowerPath.startsWith('/docs/')) {
    const docSlug = safeDecodeSegment(lowerPath.slice('/docs/'.length)).toLowerCase();
    if (!docSlug || docSlug.includes('/')) {
      return { kind: 'not-found', pathname };
    }
    return { kind: 'docs', pathname: `/docs/${docSlug}`, docSlug };
  }

  // Convenient aliases that canonicalize cleanly to /docs/...
  if (lowerPath === '/trust') {
    return {
      kind: 'docs',
      pathname: '/docs/trust-and-contracts',
      docSlug: 'trust-and-contracts',
    };
  }
  if (lowerPath === '/facts') {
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
    case 'about':
      return 'home';
    case 'market':
    case 'listing':
      return 'mint-market';
    case 'mint':
      return 'mint-machine';
    case 'portfolio':
    case 'creator':
      return 'portfolio';
    case 'insights':
    case 'insight-detail':
      return 'insights';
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
    case 'insights':
      return '/insights';
    case 'mint-market':
      return '/market';
    case 'mint-machine':
      return '/mint';
    case 'portfolio':
      return '/portfolio';
  }
}

export function getAboutPath(): string {
  return '/about';
}

export function getInsightsPath(category?: InsightCategory): string {
  if (!category) return '/insights';
  return `/insights?category=${encodeURIComponent(getInsightCategorySlug(category))}`;
}

export function getInsightDetailPath(slug: string): string {
  return `/insights/${encodeURIComponent(slug.trim().toLowerCase())}`;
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

export function getMarketCategoryPath(category: NftType): string {
  return `/market/${encodeURIComponent(category.toLowerCase())}`;
}

export function getMarketFilterPath(params?: {
  category?: NftType;
  creatorSlug?: string;
}): string {
  const basePath = params?.category
    ? getMarketCategoryPath(params.category)
    : '/market';
  if (params?.creatorSlug) {
    const qs = new URLSearchParams();
    qs.set('creator', params.creatorSlug.toLowerCase());
    return `${basePath}?${qs.toString()}`;
  }
  return basePath;
}
