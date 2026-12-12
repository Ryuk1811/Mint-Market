/**
 * Pure Edge-, Node-, and browser-safe SEO, GEO, Schema.org JSON-LD, SSR HTML,
 * Markdown Content Negotiation, XML Sitemap / Image Sitemap, RSS Feed,
 * robots.txt (Content-Signal), security.txt, and llms.txt v2 engine for Mint Market.
 *
 * IMPORTANT: Keep this file strictly pure TypeScript with ZERO React, Node built-ins,
 * or `@solana/web3.js` imports so Cloudflare Pages `_middleware.ts` stays lightweight.
 */

import { DOCS_PAGES } from '../data/docsContent';
import type {
  CreatorProfile,
  DocsSectionPage,
  MarketplaceEdition,
  NftType,
} from '../types/marketplace';
import { NFT_TYPES } from './nftTypes';
import {
  computeAllInclusiveBuyerPrice,
  PURE_SELF_MINT_TOTAL_SOL,
} from './pricingMath';
import {
  getCreatorPath,
  getDocPath,
  getMarketCategoryPath,
  getMarketListingPath,
  parseAppRoute,
  stripMarkdownTwinSuffix,
  type AppRoute,
} from './routes';
import { getListingSlug } from './slugs';

export const DEFAULT_CANONICAL_ORIGIN = 'https://mintmarket.org';
export const DEFAULT_OG_IMAGE_URL =
  'https://mintmarket.org/assets/mint-market-og.png';
export const DEFAULT_BRAND_LOGO_URL =
  'https://mintmarket.org/assets/mint-market-logo.png';
export const CANONICAL_TREASURY_ADDRESS =
  '98iB5m7uiZgjnSaLSovHS4qyNpzrZdzgCdFLegTNZqWa';
export const CONTENT_SIGNAL_HEADER = 'search=yes, ai-input=yes, ai-train=yes';

const STATIC_DOCS_LASTMOD = '2026-12-11';

interface MediumSeoMetadata {
  headline: string;
  summary: string;
  faqQuestion: string;
  faqAnswer: string;
}

const MEDIUM_SEO_COPY: Record<NftType, MediumSeoMetadata> = {
  Art: {
    headline: 'Original 1-of-1 Digital Art on Solana',
    summary:
      'Collect one-of-one paintings, digital illustrations, and studio editions listed with 0 SOL upfront, all-inclusive Buy Now pricing, and 0% enforced resale royalties.',
    faqQuestion: 'How do 1-of-1 digital art editions settle on Mint Market?',
    faqAnswer:
      'Every piece is strictly 1 of 1 and created directly in the collector wallet upon purchase with single-approval settlement: 91.9% goes directly to the artist and 8.1% goes to Mint Market.',
  },
  Photo: {
    headline: '1-of-1 Fine Art Photography on Solana',
    summary:
      'Browse high-resolution archival photographs, documentary plates, and camera studies verified as single-edition Metaplex Core collectibles with permanent IPFS CID archiving.',
    faqQuestion: 'Are photographs on Mint Market stored in full resolution?',
    faqAnswer:
      'Yes. Mint Market verifies minimum 720px shortest-edge resolution, checks SHA-256 uniqueness across the catalog, and archives permanent IPFS CIDs upon transaction finality.',
  },
  Meme: {
    headline: '1-of-1 Meme Art & Internet Culture Collectibles',
    summary:
      'Discover singular internet artifacts, satirical compositions, and original cultural works authenticated as 1-of-1 Solana collectibles without supply dilution.',
    faqQuestion: 'Can duplicate meme uploads be listed multiple times?',
    faqAnswer:
      'No. Every artwork undergoes SHA-256 content normalization and on-chain uniqueness lock checks so each digital image can only be minted once on Mint Market.',
  },
  Meta: {
    headline: 'Conceptual & Internet-Native Meta Artworks',
    summary:
      'Explore conceptual systems, protocol commentary, and experimental internet-native works minted cleanly as unfrozen 1-of-1 Solana Core collectibles.',
    faqQuestion: 'What makes Mint Market listings non-custodial?',
    faqAnswer:
      'Artists retain full control without transferring assets into escrow vaults; the 1-of-1 Core asset mints straight to the buyer wallet at the exact instant of payment.',
  },
  Aesthetic: {
    headline: '1-of-1 Aesthetic & Atmospheric Digital Studies',
    summary:
      'Curated light studies, architectural moods, and visual minimalism priced transparently in SOL with zero hidden fees or secondary transfer lock-ins.',
    faqQuestion: 'Are secondary resales taxed with royalties?',
    faqAnswer:
      'No. Every Mint Market collectible ships strictly unfrozen with 0% enforced resale royalties.',
  },
  Random: {
    headline: 'Eclectic 1-of-1 Experimental Works',
    summary:
      'Unconventional studio experiments, mixed-media curiosities, and uncategorized 1-of-1 drops verified on Solana Mainnet-Beta.',
    faqQuestion: 'What is the minimum Buy Now price on Mint Market?',
    faqAnswer:
      'Creator listings start at a 1.00 SOL base price floor, with an all-inclusive network creation fee computed clearly upfront before purchase.',
  },
  Generative: {
    headline: '1-of-1 Generative & Algorithmic Art on Solana',
    summary:
      'Algorithmic visuals, procedural geometry, and SVG/raster outputs published as authentic single-edition Solana collectibles with verifiable creator provenance.',
    faqQuestion: 'Does Mint Market support pure vector SVG generative art?',
    faqAnswer:
      'Yes. Safe static PNG, JPG, and SVG artworks up to 5.00 MB are validated, deduplicated, and archived with permanent IPFS CIDv1 metadata.',
  },
  '3D': {
    headline: '1-of-1 3D Renders & Spatial Artwork',
    summary:
      'Sculptural renders, digital architecture, and spatial compositions minted cleanly as 1-of-1 Solana collectibles with direct creator wallet payouts.',
    faqQuestion: 'How fast do 3D collectible purchases settle?',
    faqAnswer:
      'Purchases settle in a single Solana transaction that transfers SOL to the artist and treasury while minting the 1-of-1 asset directly to your wallet.',
  },
  Pixel: {
    headline: '1-of-1 Pixel Art & Retro Digital Craft',
    summary:
      'Hand-crafted sprites, isometric pixel scenes, and low-bit masterpieces verified as unique 1-of-1 collectibles with instant on-chain explorer proof.',
    faqQuestion: 'Can creators self-mint pixel artworks directly to their wallet?',
    faqAnswer: `Yes. Creators can either list on Mint Market for 0.000 SOL upfront or Direct Self Mint straight to their wallet for a flat ${PURE_SELF_MINT_TOTAL_SOL.toFixed(3)} SOL fee.`,
  },
  Collectible: {
    headline: 'Curated 1-of-1 Digital Collectibles on Solana',
    summary:
      'Singular digital artifacts and verified 1-of-1 keepsakes backed by duplicate-hash locks, non-custodial settlement, and multi-explorer verification.',
    faqQuestion: 'Which Solana explorers can verify Mint Market assets?',
    faqAnswer:
      'Every minted collectible and transaction links directly to Solana Explorer, Solscan, and SolanaFM for independent on-chain verification.',
  },
};

export interface ResolvedSeoMetadata {
  statusCode: number;
  title: string;
  description: string;
  canonicalUrl: string;
  markdownUrl: string;
  robotsContent: string;
  ogType: 'website' | 'article' | 'product' | 'profile';
  ogImage: string;
  ogImageAlt: string;
  jsonLd: Record<string, unknown>;
  ssrHtml: string;
}

export function normalizeOrigin(rawOrigin?: string): string {
  const cleaned = (rawOrigin ?? '').trim().replace(/\/+$/, '');
  if (!cleaned) return DEFAULT_CANONICAL_ORIGIN;
  try {
    const parsed = new URL(cleaned);
    if (
      parsed.hostname.toLowerCase() === 'www.mintmarket.org' ||
      parsed.hostname.toLowerCase() === 'mintmarket.org'
    ) {
      return DEFAULT_CANONICAL_ORIGIN;
    }
  } catch {
    return DEFAULT_CANONICAL_ORIGIN;
  }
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
    logo: {
      '@type': 'ImageObject',
      url: DEFAULT_BRAND_LOGO_URL,
      width: 512,
      height: 512,
    },
    email: 'nullminds@outlook.com',
    contactPoint: {
      '@type': 'ContactPoint',
      contactType: 'customer support',
      email: 'nullminds@outlook.com',
      availableLanguage: ['English'],
    },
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
    description:
      'Non-custodial 1-of-1 digital art marketplace and creation studio on Solana with all-inclusive Buy Now pricing and 0% resale royalties.',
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

function buildWebApplicationGraphNode(origin: string): Record<string, unknown> {
  return {
    '@type': 'WebApplication',
    '@id': `${origin}/#webapp`,
    name: 'Mint Market',
    url: origin,
    applicationCategory: 'MarketplaceApplication',
    operatingSystem: 'All',
    browserRequirements: 'Requires JavaScript and a Web3 Solana wallet for transactions',
    description:
      'Create, list for 0 SOL upfront, and collect 1-of-1 Solana digital art with single-approval settlement and 0% enforced resale royalties.',
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'SOL',
      description: 'Free 1-of-1 marketplace listing for creators',
    },
    publisher: { '@id': `${origin}/#organization` },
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

function renderSsrChrome(origin: string, bodyHtml: string): string {
  const mediumNavLinks = NFT_TYPES.map(
    (item, idx) =>
      `<a href="${escapeHtml(getMarketCategoryPath(item.id))}" style="color:#4B4039;text-decoration:underline;">[M${String(idx + 1).padStart(2, '0')}] ${escapeHtml(item.label)}</a>`
  ).join(' &middot; ');

  const docNavLinks = DOCS_PAGES.map(
    (doc, idx) =>
      `<a href="${escapeHtml(getDocPath(doc.id))}" style="color:#4B4039;">[D${String(idx + 1).padStart(2, '0')}] ${escapeHtml(doc.navLabel)}</a>`
  ).join(' &middot; ');

  return `
<div class="mm-ssr-shell" style="max-width:72rem;margin:0 auto;padding:2rem 1.25rem;font-family:Poppins,system-ui,-apple-system,sans-serif;color:#1F1916;">
  <header style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:1rem;padding-bottom:1rem;border-bottom:1px solid rgba(31,25,22,0.12);">
    <a href="/" style="font-weight:700;font-size:1.125rem;color:#1F1916;text-decoration:none;">Mint Market</a>
    <nav aria-label="Primary Views" style="display:flex;flex-wrap:wrap;gap:1rem;font-size:0.875rem;">
      <a href="/" style="color:#1F1916;">[P01] Home</a>
      <a href="/market" style="color:#1F1916;">[P02] Mint Market</a>
      <a href="/mint" style="color:#1F1916;">[P03] Mint Machine</a>
      <a href="/portfolio" style="color:#1F1916;">[P04] Portfolio</a>
      <a href="/docs" style="color:#1F1916;">[P05] Guides</a>
      <a href="/trust" style="color:#1F1916;">[P06] Trust</a>
      <a href="/facts" style="color:#1F1916;">[P07] Facts</a>
    </nav>
  </header>
  <main style="padding:1.75rem 0;">
    ${bodyHtml}
  </main>
  <section aria-label="Browse by Artwork Medium" style="padding:1rem 0;border-top:1px solid rgba(31,25,22,0.08);font-size:0.8125rem;color:#4B4039;">
    <strong>Browse 1-of-1 Categories (M01&ndash;M10):</strong> ${mediumNavLinks}
  </section>
  <section aria-label="All Platform Guides and Policies" style="padding:1rem 0;border-top:1px solid rgba(31,25,22,0.08);font-size:0.8125rem;color:#4B4039;">
    <strong>Guides &amp; Legal Directory (D01&ndash;D14):</strong> ${docNavLinks}
  </section>
  <footer style="padding-top:1rem;border-top:1px solid rgba(31,25,22,0.12);font-size:0.8125rem;color:#4B4039;display:flex;flex-wrap:wrap;justify-content:space-between;gap:1rem;">
    <span>Mint Market &middot; <a href="https://nullminds.me" rel="noopener noreferrer" style="color:#D81B80;">a nullminds project</a> (${escapeHtml(origin)})</span>
    <nav aria-label="Trust, Legal and Directory Links" style="display:flex;flex-wrap:wrap;gap:0.875rem;">
      <a href="/#section-faq" style="color:#4B4039;">FAQ (L07)</a>
      <a href="/trust" style="color:#4B4039;">Trust</a>
      <a href="/facts" style="color:#4B4039;">Facts</a>
      <a href="/docs/terms-of-service" style="color:#4B4039;">Terms</a>
      <a href="/docs/privacy-cookies" style="color:#4B4039;">Privacy</a>
      <a href="/docs/royalties-risk-disclosures" style="color:#4B4039;">Risk</a>
      <a href="/rss.xml" style="color:#4B4039;">Gallery Feed</a>
      <a href="/sitemap.xml" style="color:#4B4039;">Sitemap</a>
    </nav>
  </footer>
</div>`.trim();
}

function summarizeDocPlainText(doc: DocsSectionPage, maxLen: number = 1400): string {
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

export function buildMarkdownUrlForPath(origin: string, canonicalPath: string): string {
  const clean = canonicalPath.split('?')[0]?.split('#')[0] || '/';
  if (clean === '/') return `${origin}/index.md`;
  return `${origin}${clean.replace(/\/+$/, '')}.md`;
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
  const cleanedRaw = stripMarkdownTwinSuffix(input.pathname ?? '/');
  const route =
    input.route ??
    parseAppRoute(cleanedRaw.pathname, input.search ?? '');

  const orgNode = buildOrganizationGraphNode(origin);
  const siteNode = buildWebsiteGraphNode(origin);
  const appNode = buildWebApplicationGraphNode(origin);

  // ── 1. HOME (/) ────────────────────────────────────────────────────────
  if (route.kind === 'home') {
    const title = 'Mint Market | 1-of-1 Digital Art on Solana';
    const description =
      '1-of-1 digital art marketplace and minting studio on Solana with all-inclusive Buy Now pricing, 0% resale royalties, free listing, and single-approval checkout.';
    const canonicalUrl = `${origin}/`;
    const samplePrice = computeAllInclusiveBuyerPrice(1.0).finalBuyerSol.toFixed(4);
    const jsonLd = {
      '@context': 'https://schema.org',
      '@graph': [
        orgNode,
        siteNode,
        appNode,
        {
          '@type': 'WebPage',
          '@id': `${canonicalUrl}#webpage`,
          url: canonicalUrl,
          name: title,
          description,
          isPartOf: { '@id': `${origin}/#website` },
        },
        {
          '@type': 'HowTo',
          name: 'How to List or Mint 1-of-1 Artwork on Mint Market',
          description:
            'Publish a zero-upfront 1-of-1 Buy Now listing or Direct Self Mint directly to your Solana wallet.',
          step: [
            {
              '@type': 'HowToStep',
              position: 1,
              name: 'Upload Original Artwork',
              text: 'Choose a PNG, JPG, or SVG artwork (minimum 720px, up to 5.00 MB) in Mint Machine for automatic SHA-256 uniqueness verification.',
              url: `${origin}/mint`,
            },
            {
              '@type': 'HowToStep',
              position: 2,
              name: 'Choose Listing or Direct Self Mint',
              text: 'List for 0.000 SOL upfront at 1.00 SOL or higher with 91.9% payout on sale, or self-mint directly to your wallet for a flat 0.025 SOL fee.',
              url: `${origin}/mint`,
            },
            {
              '@type': 'HowToStep',
              position: 3,
              name: 'Single-Approval On-Chain Settlement',
              text: 'Confirmed Mainnet-Beta finality locks permanent uniqueness records, archives IPFS CIDv1 metadata, and links straight to Solana Explorer, Solscan, and SolanaFM.',
              url: `${origin}/market`,
            },
          ],
        },
        {
          '@type': 'FAQPage',
          mainEntity: [
            {
              '@type': 'Question',
              name: 'How is 1-of-1 exclusivity guaranteed?',
              acceptedAnswer: {
                '@type': 'Answer',
                text: 'Every artwork on Mint Market is created as a single, unique item on Solana. Duplicate copies or extra editions are never issued, ensuring each collector owns the one and only original.',
              },
            },
            {
              '@type': 'Question',
              name: 'How does listing for free work?',
              acceptedAnswer: {
                '@type': 'Answer',
                text: 'When you publish an artwork in Mint Machine, it goes live in the gallery immediately without charging you anything upfront. The final collectible is created on Solana the moment a buyer checks out.',
              },
            },
            {
              '@type': 'Question',
              name: 'Can an artist cancel an unsold listing?',
              acceptedAnswer: {
                '@type': 'Answer',
                text: 'Yes, anytime. Open your Portfolio and cancel any active listing with a quick two-step confirmation. It is completely free and takes effect right away.',
              },
            },
            {
              '@type': 'Question',
              name: 'Where does the money go when a piece sells?',
              acceptedAnswer: {
                '@type': 'Answer',
                text: `91.9% of the sale goes straight into the artist's designated wallet as soon as the purchase completes, while 8.1% supports Mint Market. Every listed Buy Now price (such as ${samplePrice} SOL for a 1.00 SOL listing) is clear and settled immediately.`,
              },
            },
            {
              '@type': 'Question',
              name: 'What is Direct Self Mint and when should I use it?',
              acceptedAnswer: {
                '@type': 'Answer',
                text: 'Direct Self Mint creates a 1-of-1 artwork directly inside your own Solana wallet for a single flat 0.025 SOL fee—ideal for personal archives, collector gifts, or keeping a private edition.',
              },
            },
            {
              '@type': 'Question',
              name: 'Why does Mint Market charge 0% resale fees?',
              acceptedAnswer: {
                '@type': 'Answer',
                text: 'Collectors keep full ownership and freedom to hold, gift, or trade their artwork anywhere without extra charges on future transfers, while artists earn a clear 91.9% upfront on every primary sale.',
              },
            },
            {
              '@type': 'Question',
              name: 'Which wallets and artwork files are supported?',
              acceptedAnswer: {
                '@type': 'Answer',
                text: 'Mint Market works with popular Solana wallets such as Phantom and Solflare. Artists can upload crisp PNG, JPG, or SVG files up to 5 MB (at least 720px) in their original aspect ratio.',
              },
            },
            {
              '@type': 'Question',
              name: 'How are artworks kept safe and accessible?',
              acceptedAnswer: {
                '@type': 'Answer',
                text: 'Published artwork files and ownership details are preserved permanently without locking unsold works inside shared holding accounts. Buyers receive full ownership in one single wallet confirmation.',
              },
            },
            {
              '@type': 'Question',
              name: 'Who builds and supports Mint Market?',
              acceptedAnswer: {
                '@type': 'Answer',
                text: 'Mint Market is built and operated by nullminds from Udaipur, Rajasthan, Republic of India. Platform facts, legal terms, and direct support contacts are published openly for every artist and buyer.',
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
        <h1>1-of-1 digital art on Solana.</h1>
        <p>${escapeHtml(description)}</p>
        <p>
          <a href="/market">Browse Mint Market</a> &middot;
          <a href="/mint">Open Mint Machine</a> &middot;
          <a href="/portfolio">Manage Portfolio</a> &middot;
          <a href="/docs">Guides &amp; FAQ</a> &middot;
          <a href="/docs/mint-market-vs-alternatives">Compare Platforms</a>
        </p>
        <ul>
          <li>Strictly 1-of-1 Solana editions (0% resale fees, full collector freedom)</li>
          <li>Zero upfront SOL to list (1.00 SOL floor &middot; 91.9% artist payout / 8.1% platform fee)</li>
          <li>Direct Self Mint directly to wallet (${PURE_SELF_MINT_TOTAL_SOL.toFixed(3)} SOL)</li>
          <li>Single all-inclusive Buy Now price with single-approval checkout</li>
        </ul>
        <h2>Frequently Asked Questions</h2>
        <dl>
          <dt>How is 1-of-1 exclusivity guaranteed?</dt>
          <dd>Every artwork on Mint Market is created as a single, unique item on Solana with duplicate checks.</dd>
          <dt>How does listing for free work?</dt>
          <dd>Artists publish listings in Mint Machine with zero upfront fees; collectors pay creation costs at checkout.</dd>
          <dt>Can an artist cancel an unsold listing?</dt>
          <dd>Yes, anytime from Portfolio at zero charge.</dd>
          <dt>Where does the money go when a piece sells?</dt>
          <dd>91.9% goes immediately to the artist&apos;s wallet and 8.1% supports Mint Market.</dd>
          <dt>What is Direct Self Mint and when should I use it?</dt>
          <dd>Create a 1-of-1 collectible directly in your own wallet for a flat 0.025 SOL fee.</dd>
          <dt>Why does Mint Market charge 0% resale fees?</dt>
          <dd>Collectors keep full transfer freedom with zero extra resale deductions.</dd>
          <dt>Which wallets and artwork files are supported?</dt>
          <dd>Supports Phantom, Solflare, and other Solana wallets, plus PNG, JPG, or SVG artwork up to 5 MB (720px+).</dd>
          <dt>How are artworks kept safe and accessible?</dt>
          <dd>Published artworks and ownership proofs are preserved permanently without holding unsold pieces in escrow.</dd>
          <dt>Who builds and supports Mint Market?</dt>
          <dd>Built and operated by nullminds in Udaipur, Rajasthan, Republic of India.</dd>
        </dl>
      </section>`
    );

    return {
      statusCode: 200,
      title,
      description,
      canonicalUrl,
      markdownUrl: buildMarkdownUrlForPath(origin, '/'),
      robotsContent: 'index, follow, max-image-preview:large, max-snippet:-1',
      ogType: 'website',
      ogImage: DEFAULT_OG_IMAGE_URL,
      ogImageAlt: 'Mint Market — 1-of-1 Digital Art on Solana',
      jsonLd,
      ssrHtml,
    };
  }

  // ── 2. MARKET & PROGRAMMATIC CATEGORY HUBS (/market, /market/:medium) ──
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

    const canonicalPath = route.creatorSlug
      ? route.category
        ? `${getMarketCategoryPath(route.category)}?creator=${encodeURIComponent(route.creatorSlug.toLowerCase())}`
        : `/market?creator=${encodeURIComponent(route.creatorSlug.toLowerCase())}`
      : route.category
        ? getMarketCategoryPath(route.category)
        : '/market';
    const canonicalUrl = `${origin}${canonicalPath}`;

    const mediumGuide = route.category ? MEDIUM_SEO_COPY[route.category] : null;
    const title = route.category
      ? `${route.category} 1-of-1 Artworks | Mint Market`
      : route.creatorSlug
        ? `Works by @${route.creatorSlug} | Mint Market`
        : 'Mint Market | Live 1-of-1 Listings';
    const description = mediumGuide
      ? mediumGuide.summary
      : 'Browse 1-of-1 digital artworks on Solana with all-inclusive Buy Now pricing, 0% resale royalties, and single-approval purchase.';

    const availableCount = activeListings.filter(
      (i) => i.status === 'listed' && !i.mintedAssetAddress
    ).length;
    const floorSol =
      activeListings.length > 0
        ? Math.min(...activeListings.map((i) => Number(getAllInclusiveSolString(i))))
        : null;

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
          image: buildAbsoluteImageUrl(origin, item.permanentImageUri || item.imageUrl),
          url: `${origin}${path}`,
          category: `1-of-1 ${item.nftType}`,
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

    const breadcrumbs = [
      { name: 'Home', path: '/' },
      { name: 'Mint Market', path: '/market' },
      ...(route.category
        ? [{ name: route.category, path: getMarketCategoryPath(route.category) }]
        : []),
    ];

    const graph: Array<Record<string, unknown>> = [
      orgNode,
      siteNode,
      {
        '@type': 'CollectionPage',
        '@id': `${canonicalUrl}#webpage`,
        url: canonicalUrl,
        name: title,
        description,
        isPartOf: { '@id': `${origin}/#website` },
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: activeListings.length,
          itemListElement: itemListElements,
        },
      },
      buildBreadcrumbList(origin, breadcrumbs),
    ];

    if (mediumGuide) {
      graph.push({
        '@type': 'FAQPage',
        mainEntity: [
          {
            '@type': 'Question',
            name: mediumGuide.faqQuestion,
            acceptedAnswer: {
              '@type': 'Answer',
              text: mediumGuide.faqAnswer,
            },
          },
        ],
      });
    }

    const jsonLd = {
      '@context': 'https://schema.org',
      '@graph': graph,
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
          <strong>${isSold ? 'Sold' : `Buy Now &middot; ${priceSol} SOL`}</strong>
        </li>`;
      })
      .join('\n');

    const statsBarHtml = `<p style="font-size:0.875rem;color:#4B4039;">
      Active Listings: <strong>${availableCount}</strong> available of <strong>${activeListings.length}</strong> catalogued 1-of-1 works${
        floorSol !== null ? ` &middot; All-Inclusive Floor: <strong>${floorSol.toFixed(4)} SOL</strong>` : ''
      } &middot; <strong>0% Resale Royalty</strong>
    </p>`;

    const mediumFaqHtml = mediumGuide
      ? `<section style="margin-top:1.5rem;"><h2>${escapeHtml(mediumGuide.faqQuestion)}</h2><p>${escapeHtml(mediumGuide.faqAnswer)}</p></section>`
      : '';

    const ssrHtml = renderSsrChrome(
      origin,
      `
      <section>
        <h1>${escapeHtml(mediumGuide ? mediumGuide.headline : 'Mint Market | Live 1-of-1 Listings')}</h1>
        <p>${escapeHtml(description)}</p>
        ${statsBarHtml}
        ${
          activeListings.length > 0
            ? `<ul>${cardsHtml}</ul>`
            : `<p>No live ${route.category ? `${escapeHtml(route.category)} ` : ''}artworks are currently listed. <a href="/mint">List or self-mint a 1-of-1 edition in Mint Machine</a>.</p>`
        }
        ${mediumFaqHtml}
      </section>`
    );

    const leadListingImg = activeListings[0]
      ? buildAbsoluteImageUrl(
          origin,
          activeListings[0].permanentImageUri || activeListings[0].imageUrl
        )
      : DEFAULT_OG_IMAGE_URL;

    return {
      statusCode: 200,
      title,
      description,
      canonicalUrl,
      markdownUrl: buildMarkdownUrlForPath(
        origin,
        route.category ? getMarketCategoryPath(route.category) : '/market'
      ),
      robotsContent: route.creatorSlug
        ? 'noindex, follow'
        : 'index, follow, max-image-preview:large, max-snippet:-1',
      ogType: 'website',
      ogImage: leadListingImg,
      ogImageAlt: title,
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
        markdownUrl: buildMarkdownUrlForPath(origin, `/market/${route.slug}`),
        robotsContent: 'noindex, nofollow',
        ogType: 'website',
        ogImage: DEFAULT_OG_IMAGE_URL,
        ogImageAlt: 'Mint Market Artwork Unavailable',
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
    const ogImage = buildAbsoluteImageUrl(
      origin,
      edition.permanentImageUri || edition.imageUrl
    );
    const title = `${edition.title} · ${finalPriceSol} SOL | Mint Market`;
    const description =
      edition.sidenote?.trim() ||
      `1-of-1 ${edition.nftType} artwork by ${edition.craftedBy} on Solana via Mint Market.`;
    const creatorUrl = edition.creatorSlug
      ? `${origin}${getCreatorPath(edition.creatorSlug)}`
      : undefined;

    const additionalProperties: Array<Record<string, unknown>> = [
      { '@type': 'PropertyValue', name: 'Blockchain', value: 'Solana Mainnet-Beta' },
      { '@type': 'PropertyValue', name: 'Token Standard', value: 'Metaplex Core (1 of 1)' },
      { '@type': 'PropertyValue', name: 'Secondary Royalty', value: '0%' },
    ];
    if (edition.mintedAssetAddress) {
      additionalProperties.push({
        '@type': 'PropertyValue',
        name: 'Core Asset Address',
        value: edition.mintedAssetAddress,
      });
    }
    if (edition.sha256) {
      additionalProperties.push({
        '@type': 'PropertyValue',
        name: 'Artwork SHA-256',
        value: edition.sha256,
      });
    }

    const productNode: Record<string, unknown> = {
      '@type': 'Product',
      '@id': `${canonicalUrl}#product`,
      name: edition.title,
      description,
      image: ogImage,
      sku: edition.code,
      category: edition.nftType,
      url: canonicalUrl,
      additionalProperty: additionalProperties,
      brand: {
        '@type': 'Person',
        name: edition.craftedBy,
        ...(creatorUrl ? { url: creatorUrl } : {}),
      },
      subjectOf: {
        '@type': 'VisualArtwork',
        name: edition.title,
        artform: '1-of-1 Digital Art',
        artMedium: edition.nftType,
        artEdition: '1 of 1',
        artist: {
          '@type': 'Person',
          name: edition.craftedBy,
          ...(creatorUrl ? { url: creatorUrl } : {}),
        },
        ...(edition.imageWidth ? { width: `${edition.imageWidth} px` } : {}),
        ...(edition.imageHeight ? { height: `${edition.imageHeight} px` } : {}),
      },
      offers: {
        '@type': 'Offer',
        url: canonicalUrl,
        price: finalPriceSol,
        priceCurrency: 'SOL',
        availability: isSold
          ? 'https://schema.org/SoldOut'
          : 'https://schema.org/InStock',
        itemCondition: 'https://schema.org/NewCondition',
        seller: {
          '@type': 'Person',
          name: edition.craftedBy,
          ...(creatorUrl ? { url: creatorUrl } : {}),
        },
        acceptedPaymentMethod: {
          '@type': 'PaymentMethod',
          name: 'Solana (SOL)',
        },
      },
    };

    if (edition.permanentImageUri || edition.permanentMetadataUri) {
      productNode.isBasedOn = {
        '@type': 'DigitalDocument',
        name: `${edition.title} Permanent Archive`,
        encodingFormat: edition.imageMimeType || 'image/png',
        url: edition.permanentMetadataUri || edition.permanentImageUri,
      };
    }

    const jsonLd = {
      '@context': 'https://schema.org',
      '@graph': [
        orgNode,
        siteNode,
        productNode,
        buildBreadcrumbList(origin, [
          { name: 'Home', path: '/' },
          { name: 'Mint Market', path: '/market' },
          { name: edition.nftType, path: getMarketCategoryPath(edition.nftType) },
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
        <p><a href="/market">Mint Market</a> &rsaquo; <a href="${escapeHtml(getMarketCategoryPath(edition.nftType))}">${escapeHtml(edition.nftType)}</a> &rsaquo; ${escapeHtml(edition.title)}</p>
        <h1>${escapeHtml(edition.title)}</h1>
        <p><strong>1-of-1 ${escapeHtml(edition.nftType)}</strong> created by ${creatorAttributionHtml} &middot; <strong>${isSold ? 'Sold' : `Buy Now · ${finalPriceSol} SOL`}</strong></p>
        <img src="${escapeHtml(ogImage)}" alt="${escapeHtml(`${edition.title} — 1-of-1 ${edition.nftType} artwork by ${edition.craftedBy}`)}" style="max-width:100%;height:auto;border-radius:1rem;" />
        <p>${escapeHtml(description)}</p>
        <ul>
          <li>Edition: 1 of 1 &middot; 0% resale royalty</li>
          <li>Creator Payout Wallet: ${escapeHtml(edition.beneficiaryAddress)}</li>
          <li>Price Shown: ${finalPriceSol} SOL (all-inclusive)</li>
          ${edition.mintedAssetAddress ? `<li>Collectible ID: ${escapeHtml(edition.mintedAssetAddress)}</li>` : ''}
        </ul>
      </article>`
    );

    return {
      statusCode: 200,
      title,
      description,
      canonicalUrl,
      markdownUrl: buildMarkdownUrlForPath(origin, listingPath),
      robotsContent: 'index, follow, max-image-preview:large, max-snippet:-1',
      ogType: 'product',
      ogImage,
      ogImageAlt: `${edition.title} by ${edition.craftedBy}`,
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
        markdownUrl: buildMarkdownUrlForPath(origin, getCreatorPath(route.slug)),
        robotsContent: 'noindex, nofollow',
        ogType: 'profile',
        ogImage: DEFAULT_OG_IMAGE_URL,
        ogImageAlt: `Creator @${route.slug} Not Found`,
        jsonLd: { '@context': 'https://schema.org', '@graph': [orgNode, siteNode] },
        ssrHtml: renderSsrChrome(
          origin,
          `<h1>Creator portfolio not found</h1><p>No creator profile is registered for @${escapeHtml(route.slug)}. <a href="/market">Explore Mint Market</a>.</p>`
        ),
      };
    }

    const creatorPath = getCreatorPath(profile.slug);
    const canonicalUrl = `${origin}${creatorPath}`;
    const title = `${profile.displayName} (@${profile.slug}) | Mint Market`;
    const description =
      profile.bio?.trim() ||
      `1-of-1 digital artworks by ${profile.displayName} (@${profile.slug}) on Mint Market.`;
    const sameAs: string[] = [];
    if (profile.websiteUrl) sameAs.push(profile.websiteUrl);
    if (profile.twitterHandle) {
      sameAs.push(`https://x.com/${profile.twitterHandle.replace(/^@/, '')}`);
    }

    const leadImage = works[0]
      ? buildAbsoluteImageUrl(origin, works[0].permanentImageUri || works[0].imageUrl)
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
            ...(profile.walletAddress ? { identifier: profile.walletAddress } : {}),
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
        return `<li><a href="${escapeHtml(href)}">${escapeHtml(work.title)}</a> (${escapeHtml(work.nftType)}) — ${
          isSelfMint
            ? 'Direct Self Mint'
            : isSold
              ? 'Sold'
              : `Buy Now &middot; ${priceSol} SOL`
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
      markdownUrl: buildMarkdownUrlForPath(origin, creatorPath),
      robotsContent: 'index, follow, max-image-preview:large, max-snippet:-1',
      ogType: 'profile',
      ogImage: leadImage,
      ogImageAlt: `${profile.displayName} (@${profile.slug}) portfolio on Mint Market`,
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
        markdownUrl: buildMarkdownUrlForPath(origin, route.pathname),
        robotsContent: 'noindex, nofollow',
        ogType: 'article',
        ogImage: DEFAULT_OG_IMAGE_URL,
        ogImageAlt: 'Mint Market Documentation',
        jsonLd: { '@context': 'https://schema.org', '@graph': [orgNode, siteNode] },
        ssrHtml: renderSsrChrome(
          origin,
          `<h1>Documentation page not found</h1><p>Explore <a href="/docs">Mint Market Documentation</a>, <a href="/trust">Trust & Contracts</a>, or <a href="/facts">Facts</a>.</p>`
        ),
      };
    }

    const docPath = requestedDocId ? getDocPath(matchedDoc.id) : '/docs';
    const canonicalUrl = `${origin}${docPath}`;
    const title = `${matchedDoc.title} | Mint Market`;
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
          dateModified: STATIC_DOCS_LASTMOD,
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
        `<li><a href="${escapeHtml(getDocPath(page.id))}">${escapeHtml(page.number)} &middot; ${escapeHtml(page.title)}</a> — ${escapeHtml(page.subtitle)}</li>`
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
      markdownUrl: buildMarkdownUrlForPath(origin, docPath),
      robotsContent: 'index, follow, max-snippet:-1',
      ogType: 'article',
      ogImage: DEFAULT_OG_IMAGE_URL,
      ogImageAlt: matchedDoc.title,
      jsonLd,
      ssrHtml,
    };
  }

  // ── 6. MINT MACHINE (/mint) ────────────────────────────────────────────
  if (route.kind === 'mint') {
    const canonicalUrl = `${origin}/mint`;
    const title = 'Mint Machine | Mint Market';
    const description =
      'Publish PNG, JPG, or SVG 1-of-1 artworks on Mint Market for 0 SOL upfront, or Direct Self Mint to your Solana wallet for 0.025 SOL.';
    const jsonLd = {
      '@context': 'https://schema.org',
      '@graph': [
        orgNode,
        siteNode,
        appNode,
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
        <h1>Mint Machine</h1>
        <p>${escapeHtml(description)}</p>
        <ul>
          <li>List on Mint Market: 0.000 SOL upfront (1.00 SOL minimum floor, 91.9% artist payout)</li>
          <li>Direct Self Mint: 0.025 SOL flat fee straight to your connected Solana wallet</li>
          <li>Formats: PNG, JPG/JPEG, and safe SVG up to 5.00 MB with automatic duplicate protection</li>
        </ul>
      </section>`
    );

    return {
      statusCode: 200,
      title,
      description,
      canonicalUrl,
      markdownUrl: buildMarkdownUrlForPath(origin, '/mint'),
      robotsContent: 'index, follow, max-snippet:-1',
      ogType: 'website',
      ogImage: DEFAULT_OG_IMAGE_URL,
      ogImageAlt: 'Mint Machine 1-of-1 Studio on Solana',
      jsonLd,
      ssrHtml,
    };
  }

  // ── 7. PORTFOLIO (/portfolio) ──────────────────────────────────────────
  if (route.kind === 'portfolio') {
    const canonicalUrl = `${origin}/portfolio`;
    const title = 'Portfolio | Mint Market';
    const description =
      'Manage active 1-of-1 listings, claim your /creator/slug portfolio link, view connected Solana wallet holdings, and check Direct Self Mints.';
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
      markdownUrl: buildMarkdownUrlForPath(origin, '/portfolio'),
      robotsContent: 'noindex, follow',
      ogType: 'website',
      ogImage: DEFAULT_OG_IMAGE_URL,
      ogImageAlt: 'Mint Market Portfolio',
      jsonLd,
      ssrHtml: renderSsrChrome(
        origin,
        `<section><h1>Portfolio</h1><p>${escapeHtml(description)}</p></section>`
      ),
    };
  }

  // ── 8. NOT FOUND (fallback) ────────────────────────────────────────────
  const canonicalUrl = `${origin}${route.pathname}`;
  return {
    statusCode: 404,
    title: 'Page Not Found | Mint Market',
    description: 'The requested Mint Market page could not be found.',
    canonicalUrl,
    markdownUrl: buildMarkdownUrlForPath(origin, route.pathname),
    robotsContent: 'noindex, nofollow',
    ogType: 'website',
    ogImage: DEFAULT_OG_IMAGE_URL,
    ogImageAlt: 'Mint Market — Page Not Found',
    jsonLd: { '@context': 'https://schema.org', '@graph': [orgNode, siteNode] },
    ssrHtml: renderSsrChrome(
      origin,
      `<section><h1>Page not found</h1><p>Return to <a href="/">Mint Market Home</a> or <a href="/market">Browse Mint Market</a>.</p></section>`
    ),
  };
}

// ── Markdown Twin & GEO Renderer ────────────────────────────────────────────

export function estimateMarkdownTokens(markdown: string): number {
  return Math.max(1, Math.ceil(markdown.length / 4));
}

export function buildDiscoveryLinkHeader(origin: string, rawPath: string): string {
  const cleanOrigin = normalizeOrigin(origin);
  const mdUrl = buildMarkdownUrlForPath(cleanOrigin, rawPath);
  return [
    `<${cleanOrigin}/llms.txt>; rel="describedby"; type="text/plain"`,
    `<${cleanOrigin}/sitemap.xml>; rel="sitemap"; type="application/xml"`,
    `<${cleanOrigin}/feed.xml>; rel="alternate"; type="application/rss+xml"`,
    `<${mdUrl}>; rel="alternate"; type="text/markdown"`,
  ].join(', ');
}

export function buildRouteMarkdown(input: ResolveRouteSeoInput): {
  statusCode: number;
  markdown: string;
} {
  const origin = normalizeOrigin(input.origin);
  const cleaned = stripMarkdownTwinSuffix(input.pathname ?? '/');
  const route =
    input.route ?? parseAppRoute(cleaned.pathname, input.search ?? '');
  const seo = resolveRouteSeoAndHtml({ ...input, route, origin });

  if (route.kind === 'docs') {
    const matchedDoc = route.docSlug
      ? DOCS_PAGES.find((page) => page.id === route.docSlug)
      : DOCS_PAGES[0];
    if (!matchedDoc) {
      return {
        statusCode: 404,
        markdown: `# Page Not Found\n\nCanonical: ${seo.canonicalUrl}\nReturn to [Docs](${origin}/docs).`,
      };
    }
    return {
      statusCode: 200,
      markdown: [
        `# ${matchedDoc.title}`,
        `> ${matchedDoc.subtitle}`,
        '',
        `- Canonical URL: ${seo.canonicalUrl}`,
        `- Section: ${matchedDoc.group} (${matchedDoc.updatedLabel})`,
        '',
        matchedDoc.markdownSource,
        '',
      ].join('\n'),
    };
  }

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
    const mediumGuide = route.category ? MEDIUM_SEO_COPY[route.category] : null;
    const rows =
      activeListings.length > 0
        ? activeListings
            .slice(0, 50)
            .map((item) => {
              const url = `${origin}${getMarketListingPath(item)}`;
              const price = getAllInclusiveSolString(item);
              const sold = item.status === 'minted' || Boolean(item.mintedAssetAddress);
              return `- [${item.title}](${url}) · ${item.nftType} · ${
                sold ? 'Sold' : `${price} SOL`
              } · by ${item.craftedBy}`;
            })
            .join('\n')
        : '_No active listings in this view yet._';

    const categoryLinks = NFT_TYPES.map(
      (t) => `- [${t.label}](${origin}${getMarketCategoryPath(t.id)}): ${t.tagline}`
    ).join('\n');

    return {
      statusCode: 200,
      markdown: [
        `# ${seo.title}`,
        `> ${seo.description}`,
        '',
        `Canonical URL: ${seo.canonicalUrl}`,
        mediumGuide ? `\n## Key Answer\n**${mediumGuide.faqQuestion}**\n${mediumGuide.faqAnswer}\n` : '',
        '## Catalog Listings',
        rows,
        '',
        '## All 1-of-1 Medium Hubs',
        categoryLinks,
        '',
      ]
        .filter(Boolean)
        .join('\n'),
    };
  }

  if (route.kind === 'listing') {
    const edition = input.listing ?? null;
    if (!edition || edition.status === 'cancelled') {
      return {
        statusCode: 404,
        markdown: `# Artwork Not Found\n\nCanonical: ${seo.canonicalUrl}\nReturn to [Mint Market](${origin}/market).`,
      };
    }
    const price = getAllInclusiveSolString(edition);
    const isSold = edition.status === 'minted' || Boolean(edition.mintedAssetAddress);
    return {
      statusCode: 200,
      markdown: [
        `# ${edition.title}`,
        `> ${seo.description}`,
        '',
        `- Canonical URL: ${seo.canonicalUrl}`,
        `- Medium: ${edition.nftType}`,
        `- Edition: 1 of 1 (Metaplex Core, 0% resale royalty)`,
        `- Artist: ${edition.craftedBy}${edition.creatorSlug ? ` (${origin}${getCreatorPath(edition.creatorSlug)})` : ''}`,
        `- Status: ${isSold ? 'Sold / Minted' : `Available · Buy Now ${price} SOL (all-inclusive)`}`,
        `- Beneficiary Wallet: ${edition.beneficiaryAddress}`,
        edition.mintedAssetAddress ? `- Collectible ID: ${edition.mintedAssetAddress}` : '',
        edition.mintTxSignature ? `- Mint Signature: ${edition.mintTxSignature}` : '',
        edition.permanentImageUri ? `- Permanent IPFS Image: ${edition.permanentImageUri}` : '',
        '',
      ]
        .filter(Boolean)
        .join('\n'),
    };
  }

  if (route.kind === 'creator') {
    const profile = input.creatorProfile ?? null;
    if (!profile) {
      return {
        statusCode: 404,
        markdown: `# Creator Portfolio Not Found\n\nReturn to [Mint Market](${origin}/market).`,
      };
    }
    const works = [...(input.creatorWorks ?? []), ...(input.creatorSelfMints ?? [])].filter(
      (item) => item.status !== 'cancelled'
    );
    const workLines =
      works.length > 0
        ? works
            .slice(0, 40)
            .map(
              (w) =>
                `- [${w.title}](${origin}${getMarketListingPath(w)}) (${w.nftType}) — ${
                  w.status === 'minted' || w.mintedAssetAddress
                    ? 'Sold'
                    : `${getAllInclusiveSolString(w)} SOL`
                }`
            )
            .join('\n')
        : '_No published works yet._';

    return {
      statusCode: 200,
      markdown: [
        `# ${profile.displayName} (@${profile.slug})`,
        `> ${seo.description}`,
        '',
        `- Canonical URL: ${seo.canonicalUrl}`,
        profile.walletAddress ? `- Solana Wallet: ${profile.walletAddress}` : '',
        profile.websiteUrl ? `- Website: ${profile.websiteUrl}` : '',
        profile.twitterHandle ? `- X/Twitter: https://x.com/${profile.twitterHandle.replace(/^@/, '')}` : '',
        '',
        `## Published 1-of-1 Works (${works.length})`,
        workLines,
        '',
      ]
        .filter(Boolean)
        .join('\n'),
    };
  }

  return {
    statusCode: seo.statusCode,
    markdown: [
      `# ${seo.title}`,
      `> ${seo.description}`,
      '',
      `- Canonical URL: ${seo.canonicalUrl}`,
      `- Complete AI Overview: ${origin}/llms.txt`,
      `- Full Documentation Markdown: ${origin}/llms-full.txt`,
      `- Live XML Sitemap: ${origin}/sitemap.xml`,
      `- RSS Feed: ${origin}/feed.xml`,
      `- MCP Server Card: ${origin}/.well-known/mcp.json`,
      `- A2A Agent Card: ${origin}/.well-known/agent-card.json`,
      '',
      '## Key Verified Facts',
      '- Edition Rule: Strictly 1-of-1 (`1 of 1`), 0% enforced resale royalties, unfrozen Metaplex Core assets.',
      '- Listing Fee: `0.000 SOL` upfront (`>= 1.00 SOL` creator base price). Upon sale: `91.9%` creator / `8.1%` platform.',
      `- Direct Self Mint: \`${PURE_SELF_MINT_TOTAL_SOL.toFixed(3)} SOL\` flat total fee.`,
      '',
      '## Medium Category Hubs',
      ...NFT_TYPES.map(
        (t) => `- [${t.label}](${origin}${getMarketCategoryPath(t.id)}): ${t.tagline}`
      ),
      '',
    ].join('\n'),
  };
}

// ── Crawler, GEO & Discovery File Builders ───────────────────────────────────

export function buildRobotsTxt(rawOrigin?: string): string {
  const origin = normalizeOrigin(rawOrigin);
  const agents = [
    'Googlebot',
    'Google-InspectionTool',
    'Googlebot-Image',
    'Google-Extended',
    'Bingbot',
    'OAI-SearchBot',
    'GPTBot',
    'ChatGPT-User',
    'ClaudeBot',
    'Claude-Web',
    'PerplexityBot',
    'Perplexity-User',
    'Applebot',
    'Applebot-Extended',
    'meta-externalagent',
    'Amazonbot',
    'cohere-ai',
    'DuckAssistBot',
    'MistralAI-User',
    'YouBot',
  ];

  const blocks = [
    'User-agent: *',
    `Content-Signal: ${CONTENT_SIGNAL_HEADER}`,
    'Allow: /',
    'Disallow: /api/',
    'Disallow: /portfolio',
    '',
    ...agents.flatMap((ua) => [
      `User-agent: ${ua}`,
      'Allow: /',
      'Disallow: /api/',
      'Disallow: /portfolio',
      '',
    ]),
    `Sitemap: ${origin}/sitemap.xml`,
    '',
  ];

  return blocks.join('\n');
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
  const categoryLines = NFT_TYPES.map(
    (t) => `- [${t.label}](${origin}${getMarketCategoryPath(t.id)}): ${t.tagline}`
  ).join('\n');
  const docLines = DOCS_PAGES.map(
    (doc) => `- [${doc.title}](${origin}${getDocPath(doc.id)}): ${doc.subtitle}`
  ).join('\n');

  return [
    '# Mint Market',
    '',
    '> Mint Market (https://mintmarket.org) is a non-custodial 1-of-1 digital art marketplace and creation studio on Solana, built and operated by Nullminds (https://nullminds.me), founded by Gurutva Murdia in Udaipur, Rajasthan, India.',
    '',
    '## Machine Discovery & Agent Protocols',
    `- [Sitemap Index](${origin}/sitemap.xml): Live XML sitemap index`,
    `- [RSS Feed](${origin}/feed.xml): Live RSS 2.0 syndication of artworks and updates`,
    `- [MCP Server Card](${origin}/.well-known/mcp.json): Model Context Protocol discovery manifest`,
    `- [A2A Agent Card](${origin}/.well-known/agent-card.json): Agent-to-Agent discovery manifest`,
    `- [Agents Workflow Spec](${origin}/agents.json): Structured agent workflows`,
    `- [OpenAPI Specification](${origin}/openapi.json): Read-only public catalog API schema`,
    `- [Full Documentation Bundle](${origin}/llms-full.txt): Complete plain-text documentation`,
    '',
    '## Key Verified Facts',
    '- **Edition Rule:** Strictly 1-of-1 (`1 of 1`) with automatic duplicate artwork protection and 0% enforced resale royalties.',
    '- **Listing & Fee Model:** Artists list for `0.000 SOL` upfront (`>= 1.00 SOL` floor). Buyers see one single all-inclusive Buy Now price. Upon single-approval sale, `91.9%` of the creator set price goes directly to the creator and `8.1%` goes to treasury `98iB5m7uiZgjnSaLSovHS4qyNpzrZdzgCdFLegTNZqWa`.',
    `- **Direct Self Mint:** \`${PURE_SELF_MINT_TOTAL_SOL.toFixed(3)} SOL\` flat fee directly to the creator's connected Solana wallet.`,
    '- **Artwork Upload Ceiling:** `5.00 MB` max (PNG, JPG/JPEG, safe static SVG; minimum 720px shortest side).',
    '- **Legal Jurisdiction:** Republic of India (exclusive courts & arbitration venue in Udaipur, Rajasthan). Support: `nullminds@outlook.com`.',
    '',
    '## Core Routes',
    `- [Home](${origin}/): Platform overview, fee table, and core commitments`,
    `- [Mint Market](${origin}/market): Live 1-of-1 Buy Now catalog`,
    `- [Mint Machine](${origin}/mint): 1-of-1 listing and Direct Self Mint creator studio`,
    `- [Trust & Contracts](${origin}/trust): Official Solana programs & security verification`,
    `- [Facts](${origin}/facts): Official Mint Market fact sheet`,
    '',
    '## Artwork Medium Category Hubs',
    categoryLines,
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
      `## ${doc.number}. ${doc.title}\nCanonical URL: ${origin}${getDocPath(doc.id)}\nMarkdown URL: ${buildMarkdownUrlForPath(origin, getDocPath(doc.id))}\nGroup: ${doc.group} | ${doc.updatedLabel}\n\n${doc.markdownSource}\n`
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

// ── XML Sitemaps, Image Sitemap & RSS Feed ──────────────────────────────────

export interface SitemapIndexOptions {
  hasListings?: boolean;
  hasCreators?: boolean;
  hasImages?: boolean;
  lastmod?: string;
}

export function buildSitemapIndexXml(
  rawOrigin?: string,
  options?: SitemapIndexOptions
): string {
  const origin = normalizeOrigin(rawOrigin);
  const hasListings = options?.hasListings ?? true;
  const hasCreators = options?.hasCreators ?? true;
  const hasImages = options?.hasImages ?? true;
  const lastmod = options?.lastmod ?? STATIC_DOCS_LASTMOD;

  const sitemaps: string[] = [
    '/sitemap-pages.xml',
    '/sitemap-categories.xml',
    '/sitemap-docs.xml',
  ];
  if (hasListings) sitemaps.push('/sitemap-listings.xml');
  if (hasCreators) sitemaps.push('/sitemap-creators.xml');
  if (hasImages) sitemaps.push('/sitemap-images.xml');

  const entries = sitemaps
    .map(
      (path) =>
        `  <sitemap><loc>${escapeXml(`${origin}${path}`)}</loc><lastmod>${escapeXml(lastmod)}</lastmod></sitemap>`
    )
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
    { loc: `${origin}/`, lastmod: STATIC_DOCS_LASTMOD, changefreq: 'daily', priority: '1.0' },
    { loc: `${origin}/market`, lastmod: STATIC_DOCS_LASTMOD, changefreq: 'hourly', priority: '0.9' },
    { loc: `${origin}/mint`, lastmod: STATIC_DOCS_LASTMOD, changefreq: 'weekly', priority: '0.8' },
    { loc: `${origin}/docs`, lastmod: STATIC_DOCS_LASTMOD, changefreq: 'weekly', priority: '0.8' },
    { loc: `${origin}/trust`, lastmod: STATIC_DOCS_LASTMOD, changefreq: 'monthly', priority: '0.8' },
    { loc: `${origin}/facts`, lastmod: STATIC_DOCS_LASTMOD, changefreq: 'monthly', priority: '0.8' },
  ]);
}

export function buildCategoriesSitemapXml(rawOrigin?: string): string {
  const origin = normalizeOrigin(rawOrigin);
  return wrapUrlSetXml(
    NFT_TYPES.map((t) => ({
      loc: `${origin}${getMarketCategoryPath(t.id)}`,
      lastmod: STATIC_DOCS_LASTMOD,
      changefreq: 'daily',
      priority: '0.85',
    }))
  );
}

export function buildDocsSitemapXml(rawOrigin?: string): string {
  const origin = normalizeOrigin(rawOrigin);
  return wrapUrlSetXml(
    DOCS_PAGES.map((doc) => ({
      loc: `${origin}${getDocPath(doc.id)}`,
      lastmod: STATIC_DOCS_LASTMOD,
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

export function buildImageSitemapXml(
  rawOrigin: string | undefined,
  listings: readonly MarketplaceEdition[]
): string {
  const origin = normalizeOrigin(rawOrigin);
  const valid = listings.filter((item) => {
    if (item.status === 'cancelled') return false;
    const raw = (item.permanentImageUri || item.imageUrl || '').trim();
    return raw.length > 0 && !raw.startsWith('data:') && !raw.startsWith('blob:');
  });

  const body = valid
    .map((item) => {
      const pageLoc = `${origin}${getMarketListingPath(item)}`;
      const imgLoc = buildAbsoluteImageUrl(
        origin,
        item.permanentImageUri || item.imageUrl
      );
      const caption =
        item.sidenote?.trim() ||
        `1-of-1 ${item.nftType} artwork by ${item.craftedBy} on Mint Market`;
      return `  <url><loc>${escapeXml(pageLoc)}</loc><image:image><image:loc>${escapeXml(
        imgLoc
      )}</image:loc><image:title>${escapeXml(
        item.title
      )}</image:title><image:caption>${escapeXml(
        caption.slice(0, 240)
      )}</image:caption><image:license>${escapeXml(
        `${origin}/docs/terms-of-service`
      )}</image:license></image:image></url>`;
    })
    .join('\n');

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">',
    body,
    '</urlset>',
    '',
  ].join('\n');
}

export function buildFeedXml(
  rawOrigin: string | undefined,
  listings: readonly MarketplaceEdition[] = [],
  creators: readonly CreatorProfile[] = []
): string {
  const origin = normalizeOrigin(rawOrigin);
  const active = listings.filter((item) => item.status !== 'cancelled').slice(0, 25);

  const listingItems = active.map((item) => {
    const link = `${origin}${getMarketListingPath(item)}`;
    const price = getAllInclusiveSolString(item);
    const pubDate = new Date(item.publishedAtIso || Date.now()).toUTCString();
    const statusLabel =
      item.status === 'minted' || item.mintedAssetAddress
        ? 'Sold / Minted'
        : `Buy Now · ${price} SOL`;
    return [
      '    <item>',
      `      <title>${escapeXml(`${item.title} (${item.nftType}) — ${statusLabel}`)}</title>`,
      `      <link>${escapeXml(link)}</link>`,
      `      <guid isPermaLink="true">${escapeXml(link)}</guid>`,
      `      <pubDate>${escapeXml(pubDate)}</pubDate>`,
      `      <description>${escapeXml(
        `${item.sidenote || item.title} · 1-of-1 by ${item.craftedBy} on Solana.`
      )}</description>`,
      '    </item>',
    ].join('\n');
  });

  const creatorItems = creators.slice(0, 10).map((c) => {
    const link = `${origin}${getCreatorPath(c.slug)}`;
    const pubDate = new Date(c.updatedAtIso || c.createdAtIso || Date.now()).toUTCString();
    return [
      '    <item>',
      `      <title>${escapeXml(`Creator Portfolio: ${c.displayName} (@${c.slug})`)}</title>`,
      `      <link>${escapeXml(link)}</link>`,
      `      <guid isPermaLink="true">${escapeXml(link)}</guid>`,
      `      <pubDate>${escapeXml(pubDate)}</pubDate>`,
      `      <description>${escapeXml(
        c.bio || `Explore 1-of-1 works by ${c.displayName} on Mint Market.`
      )}</description>`,
      '    </item>',
    ].join('\n');
  });

  const coreGuideItems =
    listingItems.length === 0 && creatorItems.length === 0
      ? DOCS_PAGES.slice(0, 6).map((doc) => {
          const link = `${origin}${getDocPath(doc.id)}`;
          return [
            '    <item>',
            `      <title>${escapeXml(doc.title)}</title>`,
            `      <link>${escapeXml(link)}</link>`,
            `      <guid isPermaLink="true">${escapeXml(link)}</guid>`,
            `      <pubDate>${escapeXml(new Date(`${STATIC_DOCS_LASTMOD}T00:00:00Z`).toUTCString())}</pubDate>`,
            `      <description>${escapeXml(doc.subtitle)}</description>`,
            '    </item>',
          ].join('\n');
        })
      : [];

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    '  <channel>',
    '    <title>Mint Market — 1-of-1 Solana Digital Art Feed</title>',
    `    <link>${escapeXml(origin)}</link>`,
    `    <atom:link href="${escapeXml(`${origin}/feed.xml`)}" rel="self" type="application/rss+xml" />`,
    '    <description>Live 1-of-1 Solana digital artwork listings, verified creator portfolios, and Mint Market protocol updates.</description>',
    '    <language>en-us</language>',
    ...listingItems,
    ...creatorItems,
    ...coreGuideItems,
    '  </channel>',
    '</rss>',
    '',
  ].join('\n');
}
