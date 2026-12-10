/**
 * Pure Edge- and browser-safe SEO, Schema.org JSON-LD, SSR HTML, Sitemap,
 * robots.txt, security.txt, and llms.txt engine for Mint Market.
 *
 * IMPORTANT: Keep this file strictly pure TypeScript with ZERO React, Node built-ins,
 * or `@solana/web3.js` imports so Cloudflare Pages `_middleware.ts` stays lightweight.
 */

import { DOCS_PAGES } from '../data/docsContent';
import type { CreatorProfile, DocsSectionPage, MarketplaceEdition } from '../types/marketplace';
import {
  computeAllInclusiveBuyerPrice,
  PURE_SELF_MINT_TOTAL_SOL,
} from './pricingMath';
import {
  getCreatorPath,
  getDocPath,
  getMarketFilterPath,
  getMarketListingPath,
  parseAppRoute,
  type AppRoute,
} from './routes';
import { getListingSlug } from './slugs';

export const DEFAULT_CANONICAL_ORIGIN = 'https://mintmarket.org';
export const DEFAULT_OG_IMAGE_URL =
  'https://mintmarket.org/assets/mint-market-og.png';
export const CANONICAL_TREASURY_ADDRESS =
  '98iB5m7uiZgjnSaLSovHS4qyNpzrZdzgCdFLegTNZqWa';

export interface ResolvedSeoMetadata {
  statusCode: number;
  title: string;
  description: string;
  canonicalUrl: string;
  robotsContent: string;
  ogType: 'website' | 'article' | 'product' | 'profile';
  ogImage: string;
  jsonLd: Record<string, unknown>;
  ssrHtml: string;
}

export function normalizeOrigin(rawOrigin?: string): string {
  const cleaned = (rawOrigin ?? '').trim().replace(/\/+$/, '');
  if (!cleaned) return DEFAULT_CANONICAL_ORIGIN;
  if (/^https?:\/\/[^/\s]+$/i.test(cleaned)) return cleaned;
  return DEFAULT_CANONICAL_ORIGIN;
}

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function escapeXml(raw: string): string {
  return escapeHtml(raw);
}

function getAllInclusiveSolString(edition: MarketplaceEdition): string {
  const pricing = computeAllInclusiveBuyerPrice(edition.priceSol, {
    hasArtworkSha256: Boolean(edition.sha256),
  });
  return pricing.finalBuyerSol.toFixed(4);
}

function buildAbsoluteImageUrl(origin: string, imageUrl?: string): string {
  const raw = (imageUrl ?? '').trim();
  if (!raw) return DEFAULT_OG_IMAGE_URL;
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.startsWith('data:') || raw.startsWith('blob:')) return DEFAULT_OG_IMAGE_URL;
  return `${origin}${raw.startsWith('/') ? '' : '/'}${raw}`;
}

function buildOrganizationGraphNode(origin: string): Record<string, unknown> {
  return {
    '@type': 'Organization',
    '@id': `${origin}/#organization`,
    name: 'Mint Market',
    legalName: 'Nullminds',
    url: origin,
    email: 'nullminds@outlook.com',
    founder: {
      '@type': 'Person',
      name: 'Gurutva Murdia',
    },
    address: {
      '@type': 'PostalAddress',
      addressLocality: 'Udaipur',
      addressRegion: 'Rajasthan',
      addressCountry: 'IN',
    },
    sameAs: ['https://nullminds.me'],
  };
}

function buildWebsiteGraphNode(origin: string): Record<string, unknown> {
  return {
    '@type': 'WebSite',
    '@id': `${origin}/#website`,
    url: origin,
    name: 'Mint Market',
    publisher: { '@id': `${origin}/#organization` },
    potentialAction: {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `${origin}/market?category={search_term_string}`,
      },
      'query-input': 'required name=search_term_string',
    },
  };
}

function buildBreadcrumbList(
  origin: string,
  items: Array<{ name: string; path: string }>
): Record<string, unknown> {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: `${origin}${item.path}`,
    })),
  };
}

function renderSsrChrome(
  origin: string,
  bodyHtml: string
): string {
  return `
<div class="mm-ssr-shell" style="max-width:72rem;margin:0 auto;padding:2rem 1.25rem;font-family:Poppins,system-ui,-apple-system,sans-serif;color:#1F1916;">
  <header style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:1rem;padding-bottom:1rem;border-bottom:1px solid rgba(31,25,22,0.12);">
    <a href="/" style="font-weight:700;font-size:1.125rem;color:#1F1916;text-decoration:none;">Mint Market</a>
    <nav aria-label="Primary Views" style="display:flex;flex-wrap:wrap;gap:1rem;font-size:0.875rem;">
      <a href="/" style="color:#1F1916;">Home</a>
      <a href="/market" style="color:#1F1916;">Mint Market</a>
      <a href="/mint" style="color:#1F1916;">Mint Machine</a>
      <a href="/portfolio" style="color:#1F1916;">Portfolio</a>
      <a href="/docs" style="color:#1F1916;">Docs</a>
      <a href="/trust" style="color:#1F1916;">Trust</a>
      <a href="/facts" style="color:#1F1916;">Facts</a>
    </nav>
  </header>
  <main style="padding:1.75rem 0;">
    ${bodyHtml}
  </main>
  <footer style="padding-top:1rem;border-top:1px solid rgba(31,25,22,0.12);font-size:0.8125rem;color:#4B4039;display:flex;flex-wrap:wrap;justify-content:space-between;gap:1rem;">
    <span>Mint Market &middot; <a href="https://nullminds.me" rel="noopener noreferrer" style="color:#D81B80;">a nullminds project</a> (${escapeHtml(origin)})</span>
    <nav aria-label="Trust and Legal Documentation Links" style="display:flex;flex-wrap:wrap;gap:0.875rem;">
      <a href="/docs/trust-and-contracts" style="color:#4B4039;">Trust</a>
      <a href="/docs/facts" style="color:#4B4039;">Facts</a>
      <a href="/docs/terms-of-service" style="color:#4B4039;">Terms</a>
      <a href="/docs/privacy-cookies" style="color:#4B4039;">Privacy</a>
      <a href="/docs/royalties-risk-disclosures" style="color:#4B4039;">Risk</a>
      <a href="mailto:nullminds@outlook.com" style="color:#D81B80;">nullminds@outlook.com</a>
    </nav>
  </footer>
</div>`.trim();
}

function summarizeDocPlainText(doc: DocsSectionPage, maxLen: number = 900): string {
  const cleaned = doc.markdownSource
    .replace(/\$\$[\s\S]*?\$\$/g, ' ')
    .replace(/\$[^$]+\$/g, ' ')
    .replace(/[`#>*|_-]/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, maxLen).trim()}...`;
}

export interface ResolveRouteSeoInput {
  route?: AppRoute;
  pathname?: string;
  search?: string;
  origin?: string;
  editions?: readonly MarketplaceEdition[];
  listing?: MarketplaceEdition | null;
  creatorProfile?: CreatorProfile | null;
  creatorWorks?: readonly MarketplaceEdition[];
  creatorSelfMints?: readonly MarketplaceEdition[];
}

export function resolveRouteSeoAndHtml(
  input: ResolveRouteSeoInput
): ResolvedSeoMetadata {
  const origin = normalizeOrigin(input.origin);
  const route =
    input.route ??
    parseAppRoute(input.pathname ?? '/', input.search ?? '');

  const orgNode = buildOrganizationGraphNode(origin);
  const siteNode = buildWebsiteGraphNode(origin);

  // ── 1. HOME (/) ────────────────────────────────────────────────────────
  if (route.kind === 'home') {
    const title = 'Mint Market — Curated 1-of-1 Digital Art Marketplace on Solana';
    const description =
      'Collect original 1-of-1 digital art on Solana with all-inclusive Buy Now prices, 0% resale royalties, zero upfront listing cost, and single-approval checkout.';
    const canonicalUrl = `${origin}/`;
    const samplePrice = computeAllInclusiveBuyerPrice(1.0).finalBuyerSol.toFixed(4);
    const jsonLd = {
      '@context': 'https://schema.org',
      '@graph': [
        orgNode,
        siteNode,
        {
          '@type': 'WebPage',
          '@id': `${canonicalUrl}#webpage`,
          url: canonicalUrl,
          name: title,
          description,
          isPartOf: { '@id': `${origin}/#website` },
        },
        {
          '@type': 'FAQPage',
          mainEntity: [
            {
              '@type': 'Question',
              name: 'How is 1-of-1 exclusivity guaranteed on Mint Market?',
              acceptedAnswer: {
                '@type': 'Answer',
                text: 'Every artwork is strictly 1 of 1 and protected by automatic duplicate checks and permanent Solana uniqueness records.',
              },
            },
            {
              '@type': 'Question',
              name: 'How does listing for free work?',
              acceptedAnswer: {
                '@type': 'Answer',
                text: 'Artists sign in and publish verified 1-of-1 listings for 0.000 SOL upfront; the collectible is created directly in the collector wallet when they click Buy Now.',
              },
            },
            {
              '@type': 'Question',
              name: 'Where does the money go when an artwork sells?',
              acceptedAnswer: {
                '@type': 'Answer',
                text: '91.9% of the creator listing price goes directly to the creator payout wallet and 8.1% goes to the Mint Market treasury in a single Solana transaction.',
              },
            },
            {
              '@type': 'Question',
              name: 'Are buyer prices all-inclusive?',
              acceptedAnswer: {
                '@type': 'Answer',
                text: `Yes. Every listed Buy Now price (such as ${samplePrice} SOL for a 1.00 SOL listing) includes all network creation overhead upfront with 0% secondary royalties.`,
              },
            },
          ],
        },
      ],
    };

    const ssrHtml = renderSsrChrome(
      origin,
      `
      <section>
        <h1>One-of-one digital art, collected without noise.</h1>
        <p>${escapeHtml(description)}</p>
        <p>
          <a href="/market">Browse Mint Market</a> &middot;
          <a href="/mint">Open Mint Machine</a> &middot;
          <a href="/docs/mint-market-vs-alternatives">Compare Platforms</a>
        </p>
        <ul>
          <li>Strictly 1-of-1 Solana editions (0% resale royalty, unfrozen)</li>
          <li>Zero upfront SOL to list (1.00 SOL floor · 91.9% creator / 8.1% platform)</li>
          <li>Direct Self Mint directly to wallet (${PURE_SELF_MINT_TOTAL_SOL.toFixed(3)} SOL)</li>
          <li>Single all-inclusive Buy Now price with single-approval checkout</li>
        </ul>
      </section>`
    );

    return {
      statusCode: 200,
      title,
      description,
      canonicalUrl,
      robotsContent: 'index, follow',
      ogType: 'website',
      ogImage: DEFAULT_OG_IMAGE_URL,
      jsonLd,
      ssrHtml,
    };
  }

  // ── 2. MARKET (/market) ────────────────────────────────────────────────
  if (route.kind === 'market') {
    const activeListings = (input.editions ?? []).filter((item) => {
      if (item.status === 'cancelled') return false;
      if (route.category && item.nftType !== route.category) return false;
      if (
        route.creatorSlug &&
        item.creatorSlug?.toLowerCase() !== route.creatorSlug.toLowerCase()
      ) {
        return false;
      }
      return true;
    });
    const filterPath = getMarketFilterPath({
      category: route.category,
      creatorSlug: route.creatorSlug,
    });
    const canonicalUrl = `${origin}${filterPath}`;
    const title = route.category
      ? `${route.category} 1-of-1 Digital Art — Mint Market`
      : route.creatorSlug
        ? `Works by @${route.creatorSlug} — Mint Market`
        : 'Mint Market — Live 1-of-1 Digital Art Catalog on Solana';
    const description =
      'Browse live 1-of-1 digital artworks available to Buy Now on Solana with all-inclusive pricing and instant single-approval ownership.';

    const itemListElements = activeListings.slice(0, 40).map((item, idx) => {
      const path = getMarketListingPath(item);
      const priceSol = getAllInclusiveSolString(item);
      return {
        '@type': 'ListItem',
        position: idx + 1,
        url: `${origin}${path}`,
        item: {
          '@type': 'Product',
          name: item.title,
          image: buildAbsoluteImageUrl(origin, item.imageUrl),
          url: `${origin}${path}`,
          offers: {
            '@type': 'Offer',
            price: priceSol,
            priceCurrency: 'SOL',
            availability:
              item.status === 'minted' || item.mintedAssetAddress
                ? 'https://schema.org/SoldOut'
                : 'https://schema.org/InStock',
          },
        },
      };
    });

    const jsonLd = {
      '@context': 'https://schema.org',
      '@graph': [
        orgNode,
        siteNode,
        {
          '@type': 'CollectionPage',
          '@id': `${canonicalUrl}#webpage`,
          url: canonicalUrl,
          name: title,
          description,
          mainEntity: {
            '@type': 'ItemList',
            numberOfItems: activeListings.length,
            itemListElement: itemListElements,
          },
        },
        buildBreadcrumbList(origin, [
          { name: 'Home', path: '/' },
          { name: 'Mint Market', path: '/market' },
        ]),
      ],
    };

    const cardsHtml = activeListings
      .slice(0, 30)
      .map((item) => {
        const href = getMarketListingPath(item);
        const priceSol = getAllInclusiveSolString(item);
        const isSold = item.status === 'minted' || Boolean(item.mintedAssetAddress);
        const creatorHtml = item.creatorSlug
          ? ` by <a href="${escapeHtml(getCreatorPath(item.creatorSlug))}">@${escapeHtml(item.creatorSlug)}</a>`
          : ` by ${escapeHtml(item.craftedBy)}`;
        return `<li style="padding:0.75rem 0;border-bottom:1px solid rgba(31,25,22,0.08);">
          <a href="${escapeHtml(href)}" style="font-weight:700;color:#1F1916;">${escapeHtml(item.title)}</a> (${escapeHtml(item.nftType)})${creatorHtml} —
          <strong>${isSold ? 'Sold' : `Buy Now · ${priceSol} SOL`}</strong>
        </li>`;
      })
      .join('\n');

    const ssrHtml = renderSsrChrome(
      origin,
      `
      <section>
        <h1>${escapeHtml(route.category ? `${route.category} — Mint Market` : 'Mint Market — Live 1-of-1 Gallery')}</h1>
        <p>${escapeHtml(description)}</p>
        ${
          activeListings.length > 0
            ? `<ul>${cardsHtml}</ul>`
            : `<p>No live artworks match the active catalog filters yet. <a href="/mint">List or self-mint a 1-of-1 edition in Mint Machine</a>.</p>`
        }
      </section>`
    );

    return {
      statusCode: 200,
      title,
      description,
      canonicalUrl,
      robotsContent: 'index, follow',
      ogType: 'website',
      ogImage: DEFAULT_OG_IMAGE_URL,
      jsonLd,
      ssrHtml,
    };
  }

  // ── 3. INDIVIDUAL LISTING (/market/:slug) ──────────────────────────────
  if (route.kind === 'listing') {
    const edition = input.listing ?? null;
    if (!edition || edition.status === 'cancelled') {
      const canonicalUrl = `${origin}/market/${encodeURIComponent(route.slug)}`;
      return {
        statusCode: 404,
        title: 'Artwork Not Found — Mint Market',
        description: 'This 1-of-1 digital artwork listing is unavailable or cancelled.',
        canonicalUrl,
        robotsContent: 'noindex, nofollow',
        ogType: 'website',
        ogImage: DEFAULT_OG_IMAGE_URL,
        jsonLd: { '@context': 'https://schema.org', '@graph': [orgNode, siteNode] },
        ssrHtml: renderSsrChrome(
          origin,
          `<h1>Artwork not found</h1><p>This 1-of-1 listing is no longer available. <a href="/market">Return to Mint Market</a>.</p>`
        ),
      };
    }

    const slug = getListingSlug(edition);
    const listingPath = `/market/${encodeURIComponent(slug)}`;
    const canonicalUrl = `${origin}${listingPath}`;
    const finalPriceSol = getAllInclusiveSolString(edition);
    const isSold = edition.status === 'minted' || Boolean(edition.mintedAssetAddress);
    const ogImage = buildAbsoluteImageUrl(origin, edition.imageUrl);
    const title = `${edition.title} by ${edition.craftedBy} (${finalPriceSol} SOL) — Mint Market`;
    const description =
      edition.sidenote?.trim() ||
      `Collect ${edition.title}, a verified 1-of-1 ${edition.nftType} artwork created by ${edition.craftedBy} on Solana via Mint Market.`;
    const creatorUrl = edition.creatorSlug
      ? `${origin}${getCreatorPath(edition.creatorSlug)}`
      : undefined;

    const jsonLd = {
      '@context': 'https://schema.org',
      '@graph': [
        orgNode,
        siteNode,
        {
          '@type': 'Product',
          '@id': `${canonicalUrl}#product`,
          name: edition.title,
          description,
          image: ogImage,
          sku: edition.code,
          category: edition.nftType,
          url: canonicalUrl,
          brand: {
            '@type': 'Person',
            name: edition.craftedBy,
            ...(creatorUrl ? { url: creatorUrl } : {}),
          },
          offers: {
            '@type': 'Offer',
            url: canonicalUrl,
            price: finalPriceSol,
            priceCurrency: 'SOL',
            availability: isSold
              ? 'https://schema.org/SoldOut'
              : 'https://schema.org/InStock',
            seller: {
              '@type': 'Person',
              name: edition.craftedBy,
              ...(creatorUrl ? { url: creatorUrl } : {}),
            },
          },
        },
        buildBreadcrumbList(origin, [
          { name: 'Home', path: '/' },
          { name: 'Mint Market', path: '/market' },
          { name: edition.title, path: listingPath },
        ]),
      ],
    };

    const creatorAttributionHtml = edition.creatorSlug
      ? `<a href="${escapeHtml(getCreatorPath(edition.creatorSlug))}">${escapeHtml(edition.craftedBy)} (@${escapeHtml(edition.creatorSlug)})</a>`
      : escapeHtml(edition.craftedBy);

    const ssrHtml = renderSsrChrome(
      origin,
      `
      <article>
        <p><a href="/market">Mint Market</a> &rsaquo; ${escapeHtml(edition.nftType)} &rsaquo; ${escapeHtml(edition.title)}</p>
        <h1>${escapeHtml(edition.title)}</h1>
        <p><strong>1-of-1 ${escapeHtml(edition.nftType)}</strong> created by ${creatorAttributionHtml} &middot; <strong>${isSold ? 'Sold' : `Buy Now · ${finalPriceSol} SOL`}</strong></p>
        <img src="${escapeHtml(ogImage)}" alt="${escapeHtml(edition.title)}" style="max-width:100%;height:auto;border-radius:1rem;" />
        <p>${escapeHtml(description)}</p>
        <ul>
          <li>Edition: 1 of 1 · 0% resale royalty</li>
          <li>Creator Payout Wallet: ${escapeHtml(edition.beneficiaryAddress)}</li>
          <li>Price Shown: ${finalPriceSol} SOL (all-inclusive)</li>
        </ul>
      </article>`
    );

    return {
      statusCode: 200,
      title,
      description,
      canonicalUrl,
      robotsContent: 'index, follow',
      ogType: 'product',
      ogImage,
      jsonLd,
      ssrHtml,
    };
  }

  // ── 4. PUBLIC CREATOR PORTFOLIO (/creator/:slug) ───────────────────────
  if (route.kind === 'creator') {
    const profile = input.creatorProfile ?? null;
    const works = [...(input.creatorWorks ?? []), ...(input.creatorSelfMints ?? [])].filter(
      (item) => item.status !== 'cancelled'
    );

    if (!profile) {
      const canonicalUrl = `${origin}${getCreatorPath(route.slug)}`;
      return {
        statusCode: 404,
        title: `Creator @${route.slug} Not Found — Mint Market`,
        description: 'This public Mint Market creator portfolio handle has not been claimed yet.',
        canonicalUrl,
        robotsContent: 'noindex, nofollow',
        ogType: 'profile',
        ogImage: DEFAULT_OG_IMAGE_URL,
        jsonLd: { '@context': 'https://schema.org', '@graph': [orgNode, siteNode] },
        ssrHtml: renderSsrChrome(
          origin,
          `<h1>Creator portfolio not found</h1><p>No creator profile is registered for @${escapeHtml(route.slug)}. <a href="/market">Explore Mint Market</a>.</p>`
        ),
      };
    }

    const creatorPath = getCreatorPath(profile.slug);
    const canonicalUrl = `${origin}${creatorPath}`;
    const title = `${profile.displayName} (@${profile.slug}) — Mint Market Creator Portfolio`;
    const description =
      profile.bio?.trim() ||
      `Explore verified 1-of-1 digital artworks by ${profile.displayName} (@${profile.slug}) on Mint Market.`;
    const sameAs: string[] = [];
    if (profile.websiteUrl) sameAs.push(profile.websiteUrl);
    if (profile.twitterHandle) {
      sameAs.push(`https://x.com/${profile.twitterHandle.replace(/^@/, '')}`);
    }

    const leadImage = works[0]
      ? buildAbsoluteImageUrl(origin, works[0].imageUrl)
      : DEFAULT_OG_IMAGE_URL;

    const jsonLd = {
      '@context': 'https://schema.org',
      '@graph': [
        orgNode,
        siteNode,
        {
          '@type': 'ProfilePage',
          '@id': `${canonicalUrl}#profile`,
          url: canonicalUrl,
          name: title,
          description,
          mainEntity: {
            '@type': 'Person',
            name: profile.displayName,
            alternateName: `@${profile.slug}`,
            description,
            url: canonicalUrl,
            ...(sameAs.length > 0 ? { sameAs } : {}),
          },
        },
        {
          '@type': 'ItemList',
          numberOfItems: works.length,
          itemListElement: works.slice(0, 30).map((work, idx) => ({
            '@type': 'ListItem',
            position: idx + 1,
            url: `${origin}${getMarketListingPath(work)}`,
            name: work.title,
          })),
        },
        buildBreadcrumbList(origin, [
          { name: 'Home', path: '/' },
          { name: 'Mint Market', path: '/market' },
          { name: profile.displayName, path: creatorPath },
        ]),
      ],
    };

    const selfMintIds = new Set(
      (input.creatorSelfMints ?? []).map((item) => item.id)
    );
    const worksHtml = works
      .slice(0, 30)
      .map((work) => {
        const href = getMarketListingPath(work);
        const priceSol = getAllInclusiveSolString(work);
        const isSold = work.status === 'minted' || Boolean(work.mintedAssetAddress);
        const isSelfMint =
          selfMintIds.has(work.id) || Boolean(work.selfMintOverheadLamports);
        return `<li><a href="${escapeHtml(href)}">${escapeHtml(work.title)}</a> — ${
          isSelfMint
            ? 'Direct Self Mint'
            : isSold
              ? 'Sold'
              : `Buy Now · ${priceSol} SOL`
        }</li>`;
      })
      .join('\n');

    const ssrHtml = renderSsrChrome(
      origin,
      `
      <section>
        <h1>${escapeHtml(profile.displayName)} (@${escapeHtml(profile.slug)})</h1>
        <p>${escapeHtml(description)}</p>
        ${profile.walletAddress ? `<p>Verified Solana Wallet: <code>${escapeHtml(profile.walletAddress)}</code></p>` : ''}
        <h2>Published 1-of-1 Works (${works.length})</h2>
        ${works.length > 0 ? `<ul>${worksHtml}</ul>` : `<p>No published 1-of-1 works yet.</p>`}
      </section>`
    );

    return {
      statusCode: 200,
      title,
      description,
      canonicalUrl,
      robotsContent: 'index, follow',
      ogType: 'profile',
      ogImage: leadImage,
      jsonLd,
      ssrHtml,
    };
  }

  // ── 5. DOCS (/docs, /docs/:slug, /trust, /facts) ───────────────────────
  if (route.kind === 'docs') {
    const requestedDocId = route.docSlug;
    const matchedDoc = requestedDocId
      ? DOCS_PAGES.find((page) => page.id === requestedDocId)
      : DOCS_PAGES[0];

    if (!matchedDoc) {
      const canonicalUrl = `${origin}${route.pathname}`;
      return {
        statusCode: 404,
        title: 'Documentation Chapter Not Found — Mint Market',
        description: 'The requested Mint Market documentation page could not be found.',
        canonicalUrl,
        robotsContent: 'noindex, nofollow',
        ogType: 'article',
        ogImage: DEFAULT_OG_IMAGE_URL,
        jsonLd: { '@context': 'https://schema.org', '@graph': [orgNode, siteNode] },
        ssrHtml: renderSsrChrome(
          origin,
          `<h1>Documentation page not found</h1><p>Explore <a href="/docs">Mint Market Documentation</a>, <a href="/trust">Trust & Contracts</a>, or <a href="/facts">Facts</a>.</p>`
        ),
      };
    }

    const docPath = requestedDocId ? getDocPath(matchedDoc.id) : '/docs';
    const canonicalUrl = `${origin}${docPath}`;
    const title = `${matchedDoc.title} — Mint Market Docs`;
    const description = matchedDoc.subtitle;
    const jsonLd = {
      '@context': 'https://schema.org',
      '@graph': [
        orgNode,
        siteNode,
        {
          '@type': 'TechArticle',
          '@id': `${canonicalUrl}#article`,
          headline: matchedDoc.title,
          description,
          url: canonicalUrl,
          dateModified: '2026-12-09',
          author: { '@id': `${origin}/#organization` },
          publisher: { '@id': `${origin}/#organization` },
        },
        buildBreadcrumbList(origin, [
          { name: 'Home', path: '/' },
          { name: 'Docs', path: '/docs' },
          ...(requestedDocId ? [{ name: matchedDoc.shortLabel, path: docPath }] : []),
        ]),
      ],
    };

    const chapterLinksHtml = DOCS_PAGES.map(
      (page) =>
        `<li><a href="${escapeHtml(getDocPath(page.id))}">${escapeHtml(page.number)} · ${escapeHtml(page.title)}</a></li>`
    ).join('\n');

    const ssrHtml = renderSsrChrome(
      origin,
      `
      <article>
        <p>${escapeHtml(matchedDoc.group)} &middot; ${escapeHtml(matchedDoc.updatedLabel)}</p>
        <h1>${escapeHtml(matchedDoc.title)}</h1>
        <p>${escapeHtml(description)}</p>
        <p>${escapeHtml(summarizeDocPlainText(matchedDoc))}</p>
        <h2>All Documentation Chapters</h2>
        <ul>${chapterLinksHtml}</ul>
      </article>`
    );

    return {
      statusCode: 200,
      title,
      description,
      canonicalUrl,
      robotsContent: 'index, follow',
      ogType: 'article',
      ogImage: DEFAULT_OG_IMAGE_URL,
      jsonLd,
      ssrHtml,
    };
  }

  // ── 6. MINT MACHINE (/mint) ────────────────────────────────────────────
  if (route.kind === 'mint') {
    const canonicalUrl = `${origin}/mint`;
    const title = 'Mint Machine — List 1-of-1 Art Free or Direct Self Mint — Mint Market';
    const description =
      'Publish PNG, JPG, or SVG 1-of-1 artworks on Mint Market for 0 SOL upfront, or Direct Self Mint straight to your Solana wallet for 0.025 SOL.';
    const jsonLd = {
      '@context': 'https://schema.org',
      '@graph': [
        orgNode,
        siteNode,
        {
          '@type': 'WebPage',
          '@id': `${canonicalUrl}#webpage`,
          url: canonicalUrl,
          name: title,
          description,
        },
        buildBreadcrumbList(origin, [
          { name: 'Home', path: '/' },
          { name: 'Mint Machine', path: '/mint' },
        ]),
      ],
    };

    const ssrHtml = renderSsrChrome(
      origin,
      `
      <section>
        <h1>Mint Machine — Create 1-of-1 Digital Art on Solana</h1>
        <p>${escapeHtml(description)}</p>
        <ul>
          <li>List on Mint Market: 0.000 SOL upfront (1.00 SOL minimum floor, 91.9% artist payout)</li>
          <li>Direct Self Mint: 0.025 SOL flat fee straight to your connected Solana wallet</li>
          <li>Formats: PNG, JPG/JPEG, and safe SVG up to 2.00 MB with automatic duplicate protection</li>
        </ul>
      </section>`
    );

    return {
      statusCode: 200,
      title,
      description,
      canonicalUrl,
      robotsContent: 'index, follow',
      ogType: 'website',
      ogImage: DEFAULT_OG_IMAGE_URL,
      jsonLd,
      ssrHtml,
    };
  }

  // ── 7. PORTFOLIO (/portfolio) ──────────────────────────────────────────
  if (route.kind === 'portfolio') {
    const canonicalUrl = `${origin}/portfolio`;
    const title = 'Creator Portfolio Control Center — Mint Market';
    const description =
      'Manage active 1-of-1 listings, claim your public /creator/slug portfolio link, inspect connected Solana wallet holdings, and view Direct Self Mints.';
    const jsonLd = {
      '@context': 'https://schema.org',
      '@graph': [
        orgNode,
        siteNode,
        {
          '@type': 'WebPage',
          '@id': `${canonicalUrl}#webpage`,
          url: canonicalUrl,
          name: title,
          description,
        },
      ],
    };

    return {
      statusCode: 200,
      title,
      description,
      canonicalUrl,
      robotsContent: 'noindex, follow',
      ogType: 'website',
      ogImage: DEFAULT_OG_IMAGE_URL,
      jsonLd,
      ssrHtml: renderSsrChrome(
        origin,
        `<section><h1>Portfolio Control Center</h1><p>${escapeHtml(description)}</p></section>`
      ),
    };
  }

  // ── 8. NOT FOUND (fallback) ────────────────────────────────────────────
  const canonicalUrl = `${origin}${route.pathname}`;
  return {
    statusCode: 404,
    title: 'Page Not Found — Mint Market',
    description: 'The requested Mint Market page could not be found.',
    canonicalUrl,
    robotsContent: 'noindex, nofollow',
    ogType: 'website',
    ogImage: DEFAULT_OG_IMAGE_URL,
    jsonLd: { '@context': 'https://schema.org', '@graph': [orgNode, siteNode] },
    ssrHtml: renderSsrChrome(
      origin,
      `<section><h1>Page not found</h1><p>Return to <a href="/">Mint Market Home</a> or <a href="/market">Browse Mint Market</a>.</p></section>`
    ),
  };
}

// ── Crawler & Discovery File Builders ────────────────────────────────────────

export function buildRobotsTxt(rawOrigin?: string): string {
  const origin = normalizeOrigin(rawOrigin);
  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /api/',
    'Disallow: /portfolio',
    '',
    'User-agent: Googlebot',
    'Allow: /',
    'Disallow: /api/',
    '',
    'User-agent: Bingbot',
    'Allow: /',
    'Disallow: /api/',
    '',
    'User-agent: OAI-SearchBot',
    'Allow: /',
    'Disallow: /api/',
    '',
    'User-agent: GPTBot',
    'Allow: /',
    'Disallow: /api/',
    '',
    'User-agent: ChatGPT-User',
    'Allow: /',
    '',
    'User-agent: ClaudeBot',
    'Allow: /',
    'Disallow: /api/',
    '',
    'User-agent: PerplexityBot',
    'Allow: /',
    'Disallow: /api/',
    '',
    `Sitemap: ${origin}/sitemap.xml`,
    '',
  ].join('\n');
}

export function buildSecurityTxt(rawOrigin?: string): string {
  const origin = normalizeOrigin(rawOrigin);
  return [
    'Contact: mailto:nullminds@outlook.com',
    'Expires: 2027-12-31T23:59:59.000Z',
    'Preferred-Languages: en',
    `Canonical: ${origin}/.well-known/security.txt`,
    `Policy: ${origin}/docs/security-governance`,
    '',
  ].join('\n');
}

export function buildLlmsTxt(rawOrigin?: string): string {
  const origin = normalizeOrigin(rawOrigin);
  const docLines = DOCS_PAGES.map(
    (doc) => `- [${doc.title}](${origin}${getDocPath(doc.id)}): ${doc.subtitle}`
  ).join('\n');

  return [
    '# Mint Market',
    '',
    '> Mint Market (https://mintmarket.org) is a non-custodial 1-of-1 digital art marketplace and creation studio on Solana, built and operated by Nullminds (https://nullminds.me), founded by Gurutva Murdia in Udaipur, Rajasthan, India.',
    '',
    '## Key Verified Facts',
    '- **Edition Rule:** Strictly 1-of-1 (`1 of 1`) with automatic duplicate artwork protection and 0% enforced resale royalties.',
    '- **Listing & Fee Model:** Artists list for `0.000 SOL` upfront (`>= 1.00 SOL` floor). Buyers see one single all-inclusive Buy Now price. Upon single-approval sale, `91.9%` of the creator set price goes directly to the creator and `8.1%` goes to treasury `98iB5m7uiZgjnSaLSovHS4qyNpzrZdzgCdFLegTNZqWa`.',
    `- **Direct Self Mint:** \`${PURE_SELF_MINT_TOTAL_SOL.toFixed(3)} SOL\` flat fee directly to the creator's connected Solana wallet.`,
    '- **Legal Jurisdiction:** Republic of India (exclusive courts & arbitration venue in Udaipur, Rajasthan). Support: `nullminds@outlook.com`.',
    '',
    '## Core Routes',
    `- [Home](${origin}/): Platform overview, fee table, and core commitments`,
    `- [Mint Market](${origin}/market): Live 1-of-1 Buy Now catalog`,
    `- [Mint Machine](${origin}/mint): 1-of-1 listing and Direct Self Mint creator studio`,
    `- [Trust & Contracts](${origin}/trust): Official Solana programs & security verification`,
    `- [Facts](${origin}/facts): Official Mint Market fact sheet`,
    '',
    '## Full Documentation Chapters',
    docLines,
    '',
  ].join('\n');
}

export function buildLlmsFullTxt(rawOrigin?: string): string {
  const origin = normalizeOrigin(rawOrigin);
  const chapters = DOCS_PAGES.map(
    (doc) =>
      `## ${doc.number}. ${doc.title}\nCanonical URL: ${origin}${getDocPath(doc.id)}\nGroup: ${doc.group} | ${doc.updatedLabel}\n\n${doc.markdownSource}\n`
  ).join('\n---\n\n');

  return [
    '# Mint Market — Complete Protocol, Guide, Trust & Legal Documentation',
    `Canonical Origin: ${origin}`,
    'Operator: Nullminds (https://nullminds.me) · Founder: Gurutva Murdia · Udaipur, Rajasthan, India',
    'Support & Legal Email: nullminds@outlook.com',
    `Treasury: ${CANONICAL_TREASURY_ADDRESS}`,
    '',
    '---',
    '',
    chapters,
  ].join('\n');
}

export function buildSitemapIndexXml(rawOrigin?: string): string {
  const origin = normalizeOrigin(rawOrigin);
  const sitemaps = [
    '/sitemap-pages.xml',
    '/sitemap-docs.xml',
    '/sitemap-listings.xml',
    '/sitemap-creators.xml',
  ];
  const entries = sitemaps
    .map((path) => `  <sitemap><loc>${escapeXml(`${origin}${path}`)}</loc></sitemap>`)
    .join('\n');
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    entries,
    '</sitemapindex>',
    '',
  ].join('\n');
}

function wrapUrlSetXml(
  entries: Array<{ loc: string; lastmod?: string; changefreq?: string; priority?: string }>
): string {
  const body = entries
    .map((entry) => {
      const parts = [`<loc>${escapeXml(entry.loc)}</loc>`];
      if (entry.lastmod) parts.push(`<lastmod>${escapeXml(entry.lastmod)}</lastmod>`);
      if (entry.changefreq) parts.push(`<changefreq>${escapeXml(entry.changefreq)}</changefreq>`);
      if (entry.priority) parts.push(`<priority>${escapeXml(entry.priority)}</priority>`);
      return `  <url>${parts.join('')}</url>`;
    })
    .join('\n');

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    body,
    '</urlset>',
    '',
  ].join('\n');
}

export function buildPagesSitemapXml(rawOrigin?: string): string {
  const origin = normalizeOrigin(rawOrigin);
  return wrapUrlSetXml([
    { loc: `${origin}/`, changefreq: 'daily', priority: '1.0' },
    { loc: `${origin}/market`, changefreq: 'hourly', priority: '0.9' },
    { loc: `${origin}/mint`, changefreq: 'weekly', priority: '0.8' },
    { loc: `${origin}/docs`, changefreq: 'weekly', priority: '0.8' },
    { loc: `${origin}/trust`, changefreq: 'monthly', priority: '0.8' },
    { loc: `${origin}/facts`, changefreq: 'monthly', priority: '0.8' },
  ]);
}

export function buildDocsSitemapXml(rawOrigin?: string): string {
  const origin = normalizeOrigin(rawOrigin);
  return wrapUrlSetXml(
    DOCS_PAGES.map((doc) => ({
      loc: `${origin}${getDocPath(doc.id)}`,
      lastmod: '2026-12-09',
      changefreq: 'monthly',
      priority: doc.id === 'trust-and-contracts' || doc.id === 'facts' ? '0.8' : '0.7',
    }))
  );
}

export function buildListingsSitemapXml(
  rawOrigin: string | undefined,
  listings: readonly MarketplaceEdition[]
): string {
  const origin = normalizeOrigin(rawOrigin);
  const valid = listings.filter((item) => item.status !== 'cancelled');
  return wrapUrlSetXml(
    valid.map((item) => {
      const isAvailable = item.status === 'listed' && !item.mintedAssetAddress;
      const lastmod = (item.updatedAtIso || item.purgedAtIso || item.publishedAtIso || '').slice(
        0,
        10
      );
      return {
        loc: `${origin}${getMarketListingPath(item)}`,
        lastmod: /^\d{4}-\d{2}-\d{2}$/.test(lastmod) ? lastmod : undefined,
        changefreq: isAvailable ? 'daily' : 'monthly',
        priority: isAvailable ? '0.9' : '0.5',
      };
    })
  );
}

export function buildCreatorsSitemapXml(
  rawOrigin: string | undefined,
  profiles: readonly CreatorProfile[]
): string {
  const origin = normalizeOrigin(rawOrigin);
  const valid = profiles.filter((p) => Boolean(p.slug?.trim()));
  return wrapUrlSetXml(
    valid.map((profile) => {
      const lastmod = (profile.updatedAtIso || profile.createdAtIso || '').slice(0, 10);
      return {
        loc: `${origin}${getCreatorPath(profile.slug)}`,
        lastmod: /^\d{4}-\d{2}-\d{2}$/.test(lastmod) ? lastmod : undefined,
        changefreq: 'daily',
        priority: '0.8',
      };
    })
  );
}
