import type { Env } from './api/health';
import {
  fetchEdgeCreatorPortfolio,
  fetchEdgeListingBySlug,
  fetchEdgeListings,
  fetchEdgePublicCreators,
} from '../src/lib/firestoreRestEdge';
import { resolveIndexNowKey } from '../src/lib/indexNow';
import { parseAppRoute } from '../src/lib/routes';
import {
  buildCreatorsSitemapXml,
  buildDocsSitemapXml,
  buildListingsSitemapXml,
  buildLlmsFullTxt,
  buildLlmsTxt,
  buildPagesSitemapXml,
  buildRobotsTxt,
  buildSecurityTxt,
  buildSitemapIndexXml,
  normalizeOrigin,
  resolveRouteSeoAndHtml,
} from '../src/lib/seoEngine';
import type { CreatorProfile, MarketplaceEdition } from '../src/types/marketplace';

interface PagesEnv extends Env {
  ASSETS?: Fetcher;
}

const STATIC_EXT_REGEX =
  /\.(?:js|mjs|cjs|css|map|png|jpg|jpeg|webp|gif|svg|ico|woff|woff2|ttf|otf|wasm|json)$/i;

function textResponse(
  body: string,
  contentType: string,
  cacheControl: string = 'public, max-age=300, s-maxage=900, stale-while-revalidate=1800'
): Response {
  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Cache-Control': cacheControl,
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

function escapeJsonForHtmlScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
}

export const onRequest: PagesFunction<PagesEnv> = async ({
  request,
  env,
  next,
}) => {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return next();
  }

  const url = new URL(request.url);
  const pathname = url.pathname;
  const origin = normalizeOrigin(env.SITE_ORIGIN || url.origin);
  const projectId = env.FIREBASE_PROJECT_ID || 'mintmarket1';
  const indexNowKey = resolveIndexNowKey(env.INDEXNOW_KEY);

  // ── 1. Discovery, Crawler & Sitemap Endpoints ──────────────────────────
  if (pathname === '/robots.txt') {
    return textResponse(
      buildRobotsTxt(origin),
      'text/plain; charset=utf-8',
      'public, max-age=3600, s-maxage=86400'
    );
  }

  if (pathname === '/.well-known/security.txt') {
    return textResponse(
      buildSecurityTxt(origin),
      'text/plain; charset=utf-8',
      'public, max-age=3600, s-maxage=86400'
    );
  }

  if (pathname === `/${indexNowKey}.txt`) {
    return textResponse(
      `${indexNowKey}\n`,
      'text/plain; charset=utf-8',
      'public, max-age=86400'
    );
  }

  if (pathname === '/llms.txt') {
    return textResponse(
      buildLlmsTxt(origin),
      'text/plain; charset=utf-8',
      'public, max-age=600, s-maxage=3600, stale-while-revalidate=7200'
    );
  }

  if (pathname === '/llms-full.txt') {
    return textResponse(
      buildLlmsFullTxt(origin),
      'text/plain; charset=utf-8',
      'public, max-age=600, s-maxage=3600, stale-while-revalidate=7200'
    );
  }

  if (pathname === '/sitemap.xml') {
    return textResponse(
      buildSitemapIndexXml(origin),
      'application/xml; charset=utf-8'
    );
  }

  if (pathname === '/sitemap-pages.xml') {
    return textResponse(
      buildPagesSitemapXml(origin),
      'application/xml; charset=utf-8'
    );
  }

  if (pathname === '/sitemap-docs.xml') {
    return textResponse(
      buildDocsSitemapXml(origin),
      'application/xml; charset=utf-8'
    );
  }

  if (pathname === '/sitemap-listings.xml') {
    const listings = await fetchEdgeListings(projectId, 200);
    return textResponse(
      buildListingsSitemapXml(origin, listings),
      'application/xml; charset=utf-8',
      'public, max-age=120, s-maxage=300, stale-while-revalidate=900'
    );
  }

  if (pathname === '/sitemap-creators.xml') {
    const creators = await fetchEdgePublicCreators(projectId, 200);
    return textResponse(
      buildCreatorsSitemapXml(origin, creators),
      'application/xml; charset=utf-8',
      'public, max-age=120, s-maxage=300, stale-while-revalidate=900'
    );
  }

  // ── 2. Pass through API, IPFS Gateway & Static Assets ──────────────────
  if (
    pathname.startsWith('/api/') ||
    pathname.startsWith('/ipfs/') ||
    pathname.startsWith('/assets/') ||
    STATIC_EXT_REGEX.test(pathname)
  ) {
    return next();
  }

  // Only perform HTML SSR on document navigations (or unknown paths without extension)
  const route = parseAppRoute(pathname, url.search);

  let editions: MarketplaceEdition[] = [];
  let listing: MarketplaceEdition | null = null;
  let creatorProfile: CreatorProfile | null = null;
  let creatorWorks: MarketplaceEdition[] = [];
  let creatorSelfMints: MarketplaceEdition[] = [];

  if (route.kind === 'market') {
    editions = await fetchEdgeListings(projectId, 100);
  } else if (route.kind === 'listing') {
    listing = await fetchEdgeListingBySlug(projectId, route.slug);
  } else if (route.kind === 'creator') {
    const portfolio = await fetchEdgeCreatorPortfolio(projectId, route.slug);
    creatorProfile = portfolio.profile;
    creatorWorks = portfolio.listings;
    creatorSelfMints = portfolio.selfMints;
  }

  const seo = resolveRouteSeoAndHtml({
    route,
    origin,
    editions,
    listing,
    creatorProfile,
    creatorWorks,
    creatorSelfMints,
  });

  // Fetch base Vite-built index.html
  let baseHtmlResponse: Response | null = null;
  if (env.ASSETS) {
    baseHtmlResponse = await env.ASSETS.fetch(
      new Request(new URL('/index.html', request.url), {
        method: 'GET',
        headers: { Accept: 'text/html' },
      })
    );
  }
  if (!baseHtmlResponse || !baseHtmlResponse.ok) {
    baseHtmlResponse = await next();
  }

  const contentType = baseHtmlResponse.headers.get('Content-Type') || '';
  if (!contentType.toLowerCase().includes('text/html')) {
    return baseHtmlResponse;
  }

  const userAgent = request.headers.get('User-Agent') || '';
  const isBot =
    /bot|crawler|spider|crawling|googlebot|bingbot|yandex|duckduckbot|slurp|baiduspider|twitterbot|facebookexternalhit|linkedinbot|embedly|quora link preview|pinterest|slackbot|vkshare|w3c_validator|whatsapp|discordbot|applebot|telegrambot|ia_archiver/i.test(
      userAgent
    );

  const rewritten = new HTMLRewriter()
    .on('title', {
      element(el) {
        el.setInnerContent(seo.title);
      },
    })
    .on('meta[name="description"]', {
      element(el) {
        el.setAttribute('content', seo.description);
      },
    })
    .on('meta[name="robots"]', {
      element(el) {
        el.setAttribute('content', seo.robotsContent);
      },
    })
    .on('link[rel="canonical"]', {
      element(el) {
        el.setAttribute('href', seo.canonicalUrl);
      },
    })
    .on('meta[property="og:title"]', {
      element(el) {
        el.setAttribute('content', seo.title);
      },
    })
    .on('meta[property="og:description"]', {
      element(el) {
        el.setAttribute('content', seo.description);
      },
    })
    .on('meta[property="og:type"]', {
      element(el) {
        el.setAttribute('content', seo.ogType);
      },
    })
    .on('meta[property="og:url"]', {
      element(el) {
        el.setAttribute('content', seo.canonicalUrl);
      },
    })
    .on('meta[property="og:image"]', {
      element(el) {
        el.setAttribute('content', seo.ogImage);
      },
    })
    .on('meta[name="twitter:title"]', {
      element(el) {
        el.setAttribute('content', seo.title);
      },
    })
    .on('meta[name="twitter:description"]', {
      element(el) {
        el.setAttribute('content', seo.description);
      },
    })
    .on('head', {
      element(el) {
        el.append(
          `<script id="mm-jsonld" type="application/ld+json">${escapeJsonForHtmlScript(
            seo.jsonLd
          )}</script>`,
          { html: true }
        );
      },
    })
    .on('div#root', {
      element(el) {
        if (isBot) {
          el.setInnerContent(seo.ssrHtml, { html: true });
        }
      },
    })
    .on('noscript', {
      element(el) {
        el.setInnerContent(
          `<div class="mm-ssr-noscript">${seo.ssrHtml}</div>`,
          { html: true }
        );
      },
    })
    .transform(baseHtmlResponse);

  const headers = new Headers(rewritten.headers);
  headers.set('Content-Type', 'text/html; charset=utf-8');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set(
    'Cache-Control',
    seo.statusCode === 200 && route.kind !== 'portfolio'
      ? 'public, max-age=60, s-maxage=300, stale-while-revalidate=600'
      : 'no-store'
  );

  return new Response(rewritten.body, {
    status: seo.statusCode,
    headers,
  });
};
