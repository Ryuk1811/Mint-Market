import type { Env } from './api/health';
import {
  buildA2aAgentCard,
  buildAgentsJson,
  buildMcpServerCard,
  buildOpenApiSpec,
} from '../src/lib/aiDiscovery';
import {
  fetchEdgeCreatorPortfolio,
  fetchEdgeListingBySlug,
  fetchEdgeListings,
  fetchEdgePublicCreators,
} from '../src/lib/firestoreRestEdge';
import { resolveIndexNowKey } from '../src/lib/indexNow';
import { parseAppRoute, stripMarkdownTwinSuffix } from '../src/lib/routes';
import { buildEdgeHtmlCspHeader } from '../src/lib/securityEdge';
import {
  CONTENT_SIGNAL_HEADER,
  buildCategoriesSitemapXml,
  buildCreatorsSitemapXml,
  buildDiscoveryLinkHeader,
  buildDocsSitemapXml,
  buildFeedXml,
  buildImageSitemapXml,
  buildInsightsSitemapXml,
  buildListingsSitemapXml,
  buildLlmsFullTxt,
  buildLlmsTxt,
  buildPagesSitemapXml,
  buildRobotsTxt,
  buildRouteMarkdown,
  buildSecurityTxt,
  buildSitemapIndexXml,
  escapeHtml,
  estimateMarkdownTokens,
  normalizeOrigin,
  resolveRouteSeoAndHtml,
} from '../src/lib/seoEngine';
import type { CreatorProfile, MarketplaceEdition } from '../src/types/marketplace';

interface PagesEnv extends Env {
  ASSETS?: Fetcher;
}

const STATIC_EXT_REGEX =
  /\.(?:js|mjs|cjs|css|map|png|jpg|jpeg|webp|gif|svg|ico|woff|woff2|ttf|otf|wasm|json|webmanifest)$/i;

const BOT_OR_AI_UA_REGEX =
  /bot|crawler|spider|crawling|googlebot|google-inspectiontool|googlebot-image|google-extended|bingbot|oai-searchbot|gptbot|chatgpt-user|claudebot|claude-web|perplexitybot|perplexity-user|applebot|applebot-extended|meta-externalagent|amazonbot|bytespider|cohere-ai|duckassistbot|mistralai-user|youbot|yandex|duckduckbot|slurp|baiduspider|twitterbot|facebookexternalhit|linkedinbot|embedly|quora link preview|pinterest|slackbot|vkshare|w3c_validator|whatsapp|discordbot|telegrambot|ia_archiver/i;

function textResponse(
  body: string,
  contentType: string,
  cacheControl: string = 'public, max-age=300, s-maxage=900, stale-while-revalidate=1800',
  extraHeaders?: Record<string, string>
): Response {
  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Cache-Control': cacheControl,
      'X-Content-Type-Options': 'nosniff',
      ...(extraHeaders ?? {}),
    },
  });
}

function escapeJsonForHtmlScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
}

function acceptsMarkdown(acceptHeader: string): boolean {
  const lower = acceptHeader.toLowerCase();
  if (!lower.includes('text/markdown')) return false;
  // Prefer HTML when a browser explicitly asks for text/html alongside wildcard or equal quality
  if (!lower.includes('text/html')) return true;
  const mdIdx = lower.indexOf('text/markdown');
  const htmlIdx = lower.indexOf('text/html');
  return mdIdx < htmlIdx;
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
  if (url.hostname.toLowerCase() === 'www.mintmarket.org') {
    url.hostname = 'mintmarket.org';
    url.protocol = 'https:';
    return Response.redirect(url.toString(), 301);
  }

  const pathname = url.pathname;
  const lowerPath = pathname.toLowerCase();
  if (
    !pathname.startsWith('/api/') &&
    !pathname.startsWith('/ipfs/') &&
    !pathname.startsWith('/assets/') &&
    !STATIC_EXT_REGEX.test(pathname)
  ) {
    if (pathname.length > 1 && pathname.endsWith('/')) {
      const target = new URL(url.toString());
      target.pathname = pathname.replace(/\/+$/, '') || '/';
      return Response.redirect(target.toString(), 301);
    }
    if (lowerPath === '/trust') {
      const target = new URL(url.toString());
      target.pathname = '/docs/trust-and-contracts';
      return Response.redirect(target.toString(), 301);
    }
    if (lowerPath === '/facts') {
      const target = new URL(url.toString());
      target.pathname = '/docs/facts';
      return Response.redirect(target.toString(), 301);
    }
  }

  const origin = normalizeOrigin(env.SITE_ORIGIN || url.origin);
  const projectId = env.FIREBASE_PROJECT_ID || 'mintmarket1';
  const indexNowKey = resolveIndexNowKey(env.INDEXNOW_KEY);

  // ── 1. Discovery, Crawler, Feed, AI & Sitemap Endpoints ────────────────
  if (pathname === '/robots.txt') {
    return textResponse(
      buildRobotsTxt(origin),
      'text/plain; charset=utf-8',
      'public, max-age=3600, s-maxage=86400',
      { 'Content-Signal': CONTENT_SIGNAL_HEADER }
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
      'public, max-age=600, s-maxage=3600, stale-while-revalidate=7200',
      { 'Content-Signal': CONTENT_SIGNAL_HEADER }
    );
  }

  if (pathname === '/llms-full.txt') {
    return textResponse(
      buildLlmsFullTxt(origin),
      'text/plain; charset=utf-8',
      'public, max-age=600, s-maxage=3600, stale-while-revalidate=7200',
      { 'Content-Signal': CONTENT_SIGNAL_HEADER }
    );
  }

  if (pathname === '/.well-known/mcp.json') {
    return textResponse(
      JSON.stringify(buildMcpServerCard(origin), null, 2),
      'application/json; charset=utf-8',
      'public, max-age=600, s-maxage=3600',
      { 'Access-Control-Allow-Origin': '*' }
    );
  }

  if (pathname === '/.well-known/agent-card.json') {
    return textResponse(
      JSON.stringify(buildA2aAgentCard(origin), null, 2),
      'application/json; charset=utf-8',
      'public, max-age=600, s-maxage=3600',
      { 'Access-Control-Allow-Origin': '*' }
    );
  }

  if (pathname === '/agents.json') {
    return textResponse(
      JSON.stringify(buildAgentsJson(origin), null, 2),
      'application/json; charset=utf-8',
      'public, max-age=600, s-maxage=3600',
      { 'Access-Control-Allow-Origin': '*' }
    );
  }

  if (pathname === '/openapi.json') {
    return textResponse(
      JSON.stringify(buildOpenApiSpec(origin), null, 2),
      'application/json; charset=utf-8',
      'public, max-age=600, s-maxage=3600',
      { 'Access-Control-Allow-Origin': '*' }
    );
  }

  if (pathname === '/sitemap.xml') {
    const [listings, creators] = await Promise.all([
      fetchEdgeListings(projectId, 200, env),
      fetchEdgePublicCreators(projectId, 200, env),
    ]);
    const hasListings = listings.some((i) => i.status !== 'cancelled');
    const hasCreators = creators.some((c) => Boolean(c.slug?.trim()));
    const hasImages = listings.some((i) => {
      if (i.status === 'cancelled') return false;
      const raw = (i.permanentImageUri || i.imageUrl || '').trim();
      return raw.length > 0 && !raw.startsWith('data:') && !raw.startsWith('blob:');
    });
    return textResponse(
      buildSitemapIndexXml(origin, {
        hasListings,
        hasCreators,
        hasImages,
        hasInsights: true,
      }),
      'application/xml; charset=utf-8'
    );
  }

  if (pathname === '/sitemap-pages.xml') {
    return textResponse(
      buildPagesSitemapXml(origin),
      'application/xml; charset=utf-8'
    );
  }

  if (pathname === '/sitemap-categories.xml') {
    return textResponse(
      buildCategoriesSitemapXml(origin),
      'application/xml; charset=utf-8'
    );
  }

  if (pathname === '/sitemap-docs.xml') {
    return textResponse(
      buildDocsSitemapXml(origin),
      'application/xml; charset=utf-8'
    );
  }

  if (pathname === '/sitemap-insights.xml') {
    return textResponse(
      buildInsightsSitemapXml(origin),
      'application/xml; charset=utf-8'
    );
  }

  if (pathname === '/sitemap-listings.xml') {
    const listings = await fetchEdgeListings(projectId, 200, env);
    return textResponse(
      buildListingsSitemapXml(origin, listings),
      'application/xml; charset=utf-8',
      'public, max-age=120, s-maxage=300, stale-while-revalidate=900'
    );
  }

  if (pathname === '/sitemap-creators.xml') {
    const creators = await fetchEdgePublicCreators(projectId, 200, env);
    return textResponse(
      buildCreatorsSitemapXml(origin, creators),
      'application/xml; charset=utf-8',
      'public, max-age=120, s-maxage=300, stale-while-revalidate=900'
    );
  }

  if (pathname === '/sitemap-images.xml') {
    const listings = await fetchEdgeListings(projectId, 200, env);
    return textResponse(
      buildImageSitemapXml(origin, listings),
      'application/xml; charset=utf-8',
      'public, max-age=120, s-maxage=300, stale-while-revalidate=900'
    );
  }

  if (pathname === '/feed.xml') {
    const [listings, creators] = await Promise.all([
      fetchEdgeListings(projectId, 40, env),
      fetchEdgePublicCreators(projectId, 20, env),
    ]);
    return textResponse(
      buildFeedXml(origin, listings, creators),
      'application/rss+xml; charset=utf-8',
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

  const strippedMd = stripMarkdownTwinSuffix(pathname);
  const route = parseAppRoute(strippedMd.pathname, url.search);
  const wantsMarkdown =
    strippedMd.wantsMarkdownTwin || acceptsMarkdown(request.headers.get('Accept') || '');

  let editions: MarketplaceEdition[] = [];
  let listing: MarketplaceEdition | null = null;
  let creatorProfile: CreatorProfile | null = null;
  let creatorWorks: MarketplaceEdition[] = [];
  let creatorSelfMints: MarketplaceEdition[] = [];

  if (route.kind === 'market') {
    editions = await fetchEdgeListings(projectId, 100, env);
  } else if (route.kind === 'listing') {
    listing = await fetchEdgeListingBySlug(projectId, route.slug, env);
  } else if (route.kind === 'creator') {
    const portfolio = await fetchEdgeCreatorPortfolio(projectId, route.slug, env);
    creatorProfile = portfolio.profile;
    creatorWorks = portfolio.listings;
    creatorSelfMints = portfolio.selfMints;
  }

  if (wantsMarkdown) {
    const mdResult = buildRouteMarkdown({
      route,
      pathname: strippedMd.pathname,
      search: url.search,
      origin,
      editions,
      listing,
      creatorProfile,
      creatorWorks,
      creatorSelfMints,
    });
    return new Response(mdResult.markdown, {
      status: mdResult.statusCode,
      headers: {
        'Content-Type': 'text/markdown; charset=utf-8',
        'Cache-Control':
          mdResult.statusCode === 200 && route.kind !== 'portfolio'
            ? 'public, max-age=120, s-maxage=600, stale-while-revalidate=1200'
            : 'no-store',
        Vary: 'Accept',
        'Content-Signal': CONTENT_SIGNAL_HEADER,
        'x-markdown-tokens': String(estimateMarkdownTokens(mdResult.markdown)),
        Link: buildDiscoveryLinkHeader(origin, strippedMd.pathname),
        'X-Content-Type-Options': 'nosniff',
      },
    });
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
  const isBot = BOT_OR_AI_UA_REGEX.test(userAgent);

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
    .on('meta[property="og:image:alt"]', {
      element(el) {
        el.setAttribute('content', seo.ogImageAlt);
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
    .on('meta[name="twitter:image"]', {
      element(el) {
        el.setAttribute('content', seo.ogImage);
      },
    })
    .on('link[rel="alternate"][type="text/markdown"]', {
      element(el) {
        el.setAttribute('href', seo.markdownUrl);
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
  headers.set('X-Frame-Options', 'SAMEORIGIN');
  headers.set('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  headers.set('Content-Security-Policy', buildEdgeHtmlCspHeader(url.protocol === 'https:'));
  headers.set('Vary', 'Accept');
  headers.set('Content-Signal', CONTENT_SIGNAL_HEADER);
  headers.set('X-Robots-Tag', seo.robotsContent);
  headers.set('Link', buildDiscoveryLinkHeader(origin, strippedMd.pathname));
  const isDynamicCatalogRoute =
    route.kind === 'market' ||
    route.kind === 'listing' ||
    route.kind === 'creator' ||
    route.kind === 'portfolio';

  headers.set(
    'Cache-Control',
    seo.statusCode === 200 && !isDynamicCatalogRoute
      ? 'public, max-age=60, s-maxage=300, stale-while-revalidate=600'
      : 'no-store'
  );

  return new Response(rewritten.body, {
    status: seo.statusCode,
    headers,
  });
};
