/**
 * Pure Edge-, Node-, and browser-safe SEO, GEO, Schema.org JSON-LD, SSR HTML,
 * Markdown Content Negotiation, XML Sitemap / Image Sitemap, RSS Feed,
 * robots.txt (Content-Signal), security.txt, and llms.txt v2 engine for Mint Market.
 *
 * IMPORTANT: Keep this file strictly pure TypeScript with ZERO React, Node built-ins,
 * or `@solana/web3.js` imports so Cloudflare Pages `_middleware.ts` stays lightweight.
 */

import { DOCS_PAGES } from '../data/docsContent';
import {
  INSIGHTS_ARTICLES,
  INSIGHT_CATEGORIES,
  getInsightBySlug,
} from '../data/insightsContent';
import type {
  CreatorProfile,
  DocsSectionPage,
  InsightArticle,
  MarketplaceEdition,
  NftType,
} from '../types/marketplace';
import { NFT_TYPES } from './nftTypes';
import {
  computeAllInclusiveBuyerPrice,
  PURE_SELF_MINT_TOTAL_SOL,
} from './pricingMath';
import {
  getAboutPath,
  getCreatorPath,
  getDocPath,
  getInsightDetailPath,
  getInsightsPath,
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

const STATIC_DOCS_LASTMOD = '2026-12-12';

interface MediumFaqItem {
  question: string;
  answer: string;
}

export interface MediumSeoMetadata {
  seoTitle: string;
  headline: string;
  summary: string;
  collectorNotes: string;
  relatedInsightSlug: string;
  faqs: MediumFaqItem[];
}

export const MEDIUM_SEO_COPY: Record<NftType, MediumSeoMetadata> = {
  Art: {
    seoTitle: '1-of-1 Digital Art on Solana | Mint Market',
    headline: '1-of-1 Digital Art on Solana',
    summary:
      'Collect one-of-one paintings, digital illustrations, and studio editions on Solana listed with 0 SOL upfront, all-inclusive Buy Now pricing, and 0% enforced resale royalties.',
    collectorNotes:
      'Every piece in the Mint Market Art category is restricted strictly to a 1-of-1 Metaplex Core edition minted directly to your wallet upon Buy Now checkout. Portrait, square, and landscape compositions render in native proportions without forced cropping, while SHA-256 fingerprint locking prevents duplicate uploads.',
    relatedInsightSlug: 'how-to-mint-and-sell-1-of-1-art-on-solana',
    faqs: [
      {
        question: 'How do 1-of-1 digital art editions settle on Mint Market?',
        answer:
          'Every piece is strictly 1 of 1 and created directly in the collector wallet upon purchase with single-approval settlement: 91.9% goes directly to the artist and 8.1% goes to Mint Market.',
      },
      {
        question: 'Can artists list paintings on Mint Market without paying SOL upfront?',
        answer:
          'Yes. Creators signed into Mint Market can list PNG, JPG, or safe SVG artworks at 1.00 SOL or higher with 0.000 SOL upfront cost; on-chain minting happens only when a collector buys.',
      },
      {
        question: 'Do 1-of-1 artworks on Mint Market keep their native aspect ratios?',
        answer:
          'Yes. Every artwork renders inside a native-proportion frame across the marketplace, detail pages, and creator portfolios without forced square cropping.',
      },
    ],
  },
  Photo: {
    seoTitle: '1-of-1 Fine Art Photography on Solana | Mint Market',
    headline: '1-of-1 Fine Art Photography on Solana',
    summary:
      'Browse high-resolution archival photographs, documentary plates, and camera studies verified as single-edition Metaplex Core collectibles with permanent IPFS CID archiving.',
    collectorNotes:
      'Photographers on Mint Market release singular 1-of-1 camera plates instead of inflated multi-copy drops. All image uploads enforce at least 720px along the shortest edge, strip non-essential bloat, lock a unique SHA-256 hash on-chain, and anchor permanent IPFS CIDv1 assets.',
    relatedInsightSlug: 'fine-art-photography-and-3d-collecting-solana',
    faqs: [
      {
        question: 'Are photographs on Mint Market archived in full resolution?',
        answer:
          'Yes. Mint Market verifies minimum 720px shortest-edge resolution, checks SHA-256 uniqueness across the catalog, and archives permanent IPFS CIDs upon transaction finality.',
      },
      {
        question: 'Why do photographers choose Mint Market for 1-of-1 camera work?',
        answer:
          'Because creators pay 0.000 SOL upfront to publish listings, keep 91.9% of primary sales instantaneously, and display wide or vertical plates without cropping.',
      },
      {
        question: 'Does buying a 1-of-1 photograph transfer underlying copyright?',
        answer:
          'No. Collectors gain permanent ownership of the unfrozen 1-of-1 Solana collectible and personal display rights, while copyright remains with the photographer unless transferred separately.',
      },
    ],
  },
  Meme: {
    seoTitle: '1-of-1 Meme Art & Internet Culture NFTs on Solana | Mint Market',
    headline: '1-of-1 Meme Art & Internet Culture Collectibles',
    summary:
      'Discover singular internet artifacts, satirical compositions, and original cultural works authenticated as 1-of-1 Solana collectibles without supply dilution.',
    collectorNotes:
      'Internet satire loses provenance quickly when copies proliferate everywhere. Mint Market enforces a single-edition rule and SHA-256 binary deduplication lock so verified original internet artifacts carry permanent on-chain origin pointers on Solana.',
    relatedInsightSlug: 'pixel-art-and-internet-culture-1-of-1-guide',
    faqs: [
      {
        question: 'Can duplicate meme uploads be listed multiple times on Mint Market?',
        answer:
          'No. Every artwork undergoes SHA-256 content normalization and on-chain uniqueness lock checks so each digital image can only be minted once on Mint Market.',
      },
      {
        question: 'What is the minimum price for 1-of-1 Meme works?',
        answer:
          'All Mint Market creator listings start at a 1.00 SOL minimum floor to discourage spam drops and preserve curatorial clarity.',
      },
      {
        question: 'Are Meme collectibles unfrozen after purchase?',
        answer:
          'Yes. Every edition mints as an unfrozen Metaplex Core asset with 0% enforced resale royalties.',
      },
    ],
  },
  Meta: {
    seoTitle: 'Conceptual & Internet-Native Meta Art on Solana | Mint Market',
    headline: 'Conceptual & Internet-Native Meta Artworks',
    summary:
      'Explore conceptual systems, protocol commentary, and experimental internet-native works minted cleanly as unfrozen 1-of-1 Solana Core collectibles.',
    collectorNotes:
      'Conceptual Meta works examine digital permanence, ownership architecture, and internet culture. Mint Market provides clean non-custodial execution without escrow vaults, storing permanent provenance memos and IPFS links natively on Solana Mainnet-Beta.',
    relatedInsightSlug: 'non-custodial-vs-escrow-nft-marketplaces',
    faqs: [
      {
        question: 'What makes Mint Market listings non-custodial?',
        answer:
          'Artists retain full control without transferring assets into escrow vaults; the 1-of-1 Core asset mints straight to the buyer wallet at the exact instant of payment.',
      },
      {
        question: 'Can artists mint experimental vector SVG pieces in the Meta hub?',
        answer:
          'Yes. Safe static SVG files up to 5.00 MB are automatically sanitized of executable scripts and supported for both 0 SOL marketplace listings and Direct Self Mints.',
      },
      {
        question: 'How do collectors verify a Meta edition on-chain?',
        answer:
          'Each listing and settled piece surfaces direct links to Solana Explorer, Solscan, and SolanaFM along with beneficiary payout wallets and SHA-256 fingerprints.',
      },
    ],
  },
  Aesthetic: {
    seoTitle: '1-of-1 Aesthetic & Atmospheric Digital Studies on Solana | Mint Market',
    headline: '1-of-1 Aesthetic & Atmospheric Digital Studies',
    summary:
      'Curated light studies, architectural moods, and visual minimalism priced transparently in SOL with zero hidden fees or secondary transfer lock-ins.',
    collectorNotes:
      'Designed for atmospheric minimalists, ambient worldbuilders, and color theorists, Mint Market’s Aesthetic category showcases singular digital studies at all-inclusive fixed Buy Now prices with zero marketplace auction clutter.',
    relatedInsightSlug: 'why-0-percent-royalties-matter-for-collectors',
    faqs: [
      {
        question: 'Are secondary resales taxed with royalties?',
        answer:
          'No. Every Mint Market collectible ships strictly unfrozen with 0% enforced resale royalties.',
      },
      {
        question: 'What currency settles Aesthetic 1-of-1 purchases?',
        answer:
          'All works settle directly wallet-to-wallet in native Solana (SOL) with one single all-inclusive price shown upfront.',
      },
      {
        question: 'Can collectors transfer Aesthetic artworks to cold storage?',
        answer:
          'Yes. Because assets ship unfrozen on Metaplex Core with 0% transfer gates, works move freely to Ledger or external Solana wallets.',
      },
    ],
  },
  Random: {
    seoTitle: 'Eclectic 1-of-1 Experimental Art on Solana | Mint Market',
    headline: 'Eclectic 1-of-1 Experimental Works',
    summary:
      'Unconventional studio experiments, mixed-media curiosities, and uncategorized 1-of-1 drops verified on Solana Mainnet-Beta.',
    collectorNotes:
      'When hybrid collage, glitched scanner plates, or cross-genre experiments resist rigid taxonomy, the Random hub ensures uncategorizable 1-of-1 studio pieces still get full metadata verification, single-approval checkout, and 91.9% artist payouts.',
    relatedInsightSlug: 'all-inclusive-solana-nft-pricing-math',
    faqs: [
      {
        question: 'What is the minimum Buy Now price on Mint Market?',
        answer:
          'Creator listings start at a 1.00 SOL base price floor, with an all-inclusive network creation fee computed clearly upfront before purchase.',
      },
      {
        question: 'Are experimental works protected by the same duplicate lock?',
        answer:
          'Yes. Every uploaded work regardless of medium passes binary validation and SHA-256 uniqueness locking on Solana.',
      },
      {
        question: 'How much does Direct Self Mint cost for experimental studies?',
        answer: `Direct Self Mint costs a flat ${PURE_SELF_MINT_TOTAL_SOL.toFixed(3)} SOL to place an unfrozen 1-of-1 Metaplex Core collectible straight into your own wallet.`,
      },
    ],
  },
  Generative: {
    seoTitle: '1-of-1 Generative & Algorithmic SVG Art on Solana | Mint Market',
    headline: '1-of-1 Generative & Algorithmic Art on Solana',
    summary:
      'Algorithmic visuals, procedural geometry, and pure vector SVG outputs published as authentic single-edition Solana collectibles with verifiable creator provenance.',
    collectorNotes:
      'Generative coders and plotter artists need crisp vector fidelity and zero wasted mint rent on iterative outputs. Mint Market accepts pure static SVG alongside high-res PNG/JPG exports, lets artists curate and publish winning outputs for 0 SOL upfront, and anchors permanent IPFS CIDv1 metadata upon sale.',
    relatedInsightSlug: 'generative-and-svg-art-on-solana-guide',
    faqs: [
      {
        question: 'Does Mint Market support pure vector SVG generative art?',
        answer:
          'Yes. Safe static PNG, JPG, and SVG artworks up to 5.00 MB are validated, stripped of unsafe scripts, deduplicated by normalized SHA-256 digest, and archived with permanent IPFS CIDv1 metadata.',
      },
      {
        question: 'Can generative artists deploy 1-of-1 outputs without building a custom Candy Machine?',
        answer:
          'Yes. Mint Machine lets generative artists publish true 1-of-1 editions for 0.000 SOL upfront—no smart contract setup or multi-edition boilerplate needed.',
      },
      {
        question: 'Does the 8.1% platform fee apply to Solana rent on generative purchases?',
        answer:
          'No. The 8.1% Mint Market fee is calculated strictly on the creator set price alone, never on Metaplex Core storage rent or validator transaction fees.',
      },
    ],
  },
  '3D': {
    seoTitle: '1-of-1 3D Digital Sculptures & Spatial Art on Solana | Mint Market',
    headline: '1-of-1 3D Renders & Spatial Artwork',
    summary:
      'Sculptural renders, digital architecture, and spatial compositions minted cleanly as 1-of-1 Solana collectibles with direct creator wallet payouts.',
    collectorNotes:
      '3D illustrators, Blender/Houdini artists, and architectural visualizers showcase singular stills up to 5.00 MB on Mint Market with zero compression cropping, 91.9% instant primary payouts, and permanent IPFS provenance.',
    relatedInsightSlug: 'fine-art-photography-and-3d-collecting-solana',
    faqs: [
      {
        question: 'How fast do 3D collectible purchases settle on Solana?',
        answer:
          'Purchases settle in a single Solana transaction that transfers SOL to the artist and treasury while minting the 1-of-1 asset directly to your wallet in seconds.',
      },
      {
        question: 'What resolution should 3D stills meet before uploading?',
        answer:
          'PNG and JPG/JPEG renders must measure at least 720px on their shortest edge and stay within the 5.00 MB upload ceiling.',
      },
      {
        question: 'Can 3D creators verify payouts before listing?',
        answer:
          'Yes. Artists specify their own Solana payout address when publishing, and buyers see that verified address on every listing card and detail view.',
      },
    ],
  },
  Pixel: {
    seoTitle: '1-of-1 Pixel Art & Retro Digital Craft on Solana | Mint Market',
    headline: '1-of-1 Pixel Art & Retro Digital Craft',
    summary:
      'Hand-crafted sprites, isometric pixel scenes, and low-bit masterpieces verified as unique 1-of-1 collectibles with instant on-chain explorer proof.',
    collectorNotes:
      'Pixel artists work at disciplined sprite resolutions before exporting crisp integer-scaled master canvases (>= 720px or pure SVG grid masters). Mint Market preserves crisp presentation, supports 0.025 SOL Direct Self Minting, and routes 91.9% of sales straight to creators.',
    relatedInsightSlug: 'pixel-art-and-internet-culture-1-of-1-guide',
    faqs: [
      {
        question: 'Can creators self-mint pixel artworks directly to their wallet?',
        answer: `Yes. Creators can either list on Mint Market for 0.000 SOL upfront or Direct Self Mint straight to their wallet for a flat ${PURE_SELF_MINT_TOTAL_SOL.toFixed(3)} SOL fee.`,
      },
      {
        question: 'How should pixel artists export canvases for Mint Market?',
        answer:
          'Upscale using nearest-neighbor integer scaling to at least 720px on the shortest edge (PNG) or upload a clean vector SVG under 5.00 MB to preserve razor-sharp pixel edges.',
      },
      {
        question: 'Can collectors cancel or reverse a completed pixel art sale?',
        answer:
          'No. Once confirmed on Solana Mainnet-Beta, purchases are permanent; creators can however cancel unsold listings at zero charge before a sale settles.',
      },
    ],
  },
  Collectible: {
    seoTitle: 'Curated 1-of-1 Solana Digital Collectibles | Mint Market',
    headline: 'Curated 1-of-1 Digital Collectibles on Solana',
    summary:
      'Singular digital artifacts and verified 1-of-1 keepsakes backed by duplicate-hash locks, non-custodial settlement, and multi-explorer verification.',
    collectorNotes:
      'Rather than 10,000-unit algorithmic series, Mint Market’s Collectible medium focuses strictly on singular 1-of-1 digital keepsakes on Metaplex Core—paired with SHA-256 uniqueness verification, 0% resale royalties, and transparent treasury auditing.',
    relatedInsightSlug: 'metaplex-core-architecture-guide',
    faqs: [
      {
        question: 'Which Solana explorers can verify Mint Market collectibles?',
        answer:
          'Every minted collectible and transaction links directly to Solana Explorer, Solscan, and SolanaFM for independent on-chain verification.',
      },
      {
        question: 'What token standard powers Mint Market 1-of-1 collectibles?',
        answer:
          'Mint Market uses the modern Metaplex Core program (CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d) with immutable metadata and zero freeze authorities.',
      },
      {
        question: 'Are Mint Market collectibles restricted by marketplace blocklists?',
        answer:
        'No. Every collectible ships unfrozen with 0% enforced royalties so owners retain full transfer freedom across Solana wallets and external marketplaces.',
      },
    ],
  },
  Animated: {
    seoTitle: '1-of-1 Animated Digital Art & Motion NFTs on Solana | Mint Market',
    headline: '1-of-1 Animated Digital Art on Solana',
    summary:
      'Discover singular animated compositions, motion graphics, and time-based digital works minted as unfrozen Metaplex Core collectibles with permanent archiving.',
    collectorNotes:
      'Animated editions on Mint Market are strictly 1-of-1 with SHA-256 binary uniqueness locks, supporting animated GIF and WebP media stored permanently on IPFS.',
    relatedInsightSlug: 'animated-digital-art-solana-collecting-guide',
    faqs: [
      {
        question: 'What animated formats are supported on Mint Market?',
        answer:
          'Mint Market supports animated GIF and WebP motion media for 1-of-1 animated editions, each archived with a permanent IPFS CIDv1.',
      },
      {
        question: 'Are animated NFTs on Mint Market single edition?',
        answer:
          'Yes. Every animated work is strictly 1-of-1 with on-chain SHA-256 content locking to prevent duplicate mints.',
      },
    ],
  },
  Glitch: {
    seoTitle: '1-of-1 Glitch Art & Digital Decay on Solana | Mint Market',
    headline: '1-of-1 Glitch Art & Digital Decay Collectibles',
    summary:
      'Explore singular glitch art, data moshing, and digital decay experiments authenticated as unfrozen Metaplex Core collectibles on Solana Mainnet-Beta.',
    collectorNotes:
      'Glitch editions on Mint Market are strictly 1-of-1 with SHA-256 content normalization and on-chain uniqueness locks, preserving the integrity of each corrupted artifact.',
    relatedInsightSlug: 'glitch-art-and-digital-decay-solana-guide',
    faqs: [
      {
        question: 'What media formats support glitch art on Mint Market?',
        answer:
          'Mint Market supports GIF, WebP, PNG, and JPG glitch media for permanent IPFS archiving with SHA-256 uniqueness verification.',
      },
      {
        question: 'Are glitch art editions limited to one copy?',
        answer:
          'Yes. Every glitch work is strictly 1-of-1 with SHA-256 deduplication locking on-chain.',
      },
    ],
  },
  Illustration: {
    seoTitle: '1-of-1 Digital Illustration & Hand-Drawn Art on Solana | Mint Market',
    headline: '1-of-1 Digital Illustration on Solana',
    summary:
      'Collect singular hand-drawn and vector illustrations verified as unique Metaplex Core assets with zero upfront cost and permanent IPFS archiving.',
    collectorNotes:
      'Every illustration edition on Mint Market is strictly 1-of-1 with SHA-256 fingerprint locking, rendered in native proportions without forced cropping across all surfaces.',
    relatedInsightSlug: 'digital-illustration-collecting-solana-guide',
    faqs: [
      {
        question: 'What illustration formats does Mint Market accept?',
        answer:
          'Mint Market accepts PNG, JPG, WebP, and safe static SVG illustrations for 1-of-1 editions with permanent IPFS CID archiving.',
      },
      {
        question: 'Are illustration editions on Mint Market single copy?',
        answer:
          'Yes. Every illustration is strictly 1-of-1 with on-chain SHA-256 uniqueness locking.',
      },
    ],
  },
  Text: {
    seoTitle: '1-of-1 Text-Based & Typographic Art on Solana | Mint Market',
    headline: '1-of-1 Text & Typographic Art on Solana',
    summary:
      'Discover singular text-based compositions, concrete poetry, and typographic experiments authenticated as unfrozen Metaplex Core collectibles on Solana.',
    collectorNotes:
      'Text editions on Mint Market are strictly 1-of-1 with SHA-256 content locking, supporting static SVG and PNG typographic works archived permanently on IPFS.',
    relatedInsightSlug: 'text-based-art-and-typography-solana-collecting',
    faqs: [
      {
        question: 'What text art formats are supported on Mint Market?',
        answer:
          'Mint Market supports static SVG and PNG text-based works for permanent IPFS archiving with SHA-256 uniqueness verification.',
      },
      {
        question: 'Are text art editions limited to one copy?',
        answer:
          'Yes. Every text-based work is strictly 1-of-1 with on-chain SHA-256 deduplication locking.',
      },
    ],
  },
  'Pop Culture': {
    seoTitle: '1-of-1 Pop Culture & Internet Art on Solana | Mint Market',
    headline: '1-of-1 Pop Culture Collectibles on Solana',
    summary:
      'Explore singular pop culture artifacts, internet memes, and cultural commentary authenticated as unfrozen Metaplex Core collectibles with permanent archiving.',
    collectorNotes:
      'Pop Culture editions on Mint Market are strictly 1-of-1 with SHA-256 binary deduplication locks, preserving provenance for each verified original internet artifact.',
    relatedInsightSlug: 'pop-culture-and-internet-art-1-of-1-guide',
    faqs: [
      {
        question: 'Can duplicate pop culture uploads be listed on Mint Market?',
        answer:
          'No. Every artwork undergoes SHA-256 content normalization and on-chain uniqueness lock checks so each digital image can only be minted once.',
      },
      {
        question: 'Are pop culture collectibles unfrozen after purchase?',
        answer:
          'Yes. Every edition mints as an unfrozen Metaplex Core asset with 0% enforced resale royalties.',
      },
    ],
  },
  Steampunk: {
    seoTitle: '1-of-1 Steampunk & Retro-Futurist Art on Solana | Mint Market',
    headline: '1-of-1 Steampunk Art on Solana',
    summary:
      'Discover singular steampunk aesthetics, retro-futurist compositions, and Victorian-inspired digital works minted as unfrozen Metaplex Core collectibles.',
    collectorNotes:
      'Steampunk editions on Mint Market are strictly 1-of-1 with SHA-256 content locking, rendered in native proportions without forced cropping and archived permanently on IPFS.',
    relatedInsightSlug: 'steampunk-retro-futurist-art-solana-collecting',
    faqs: [
      {
        question: 'What media formats support steampunk art on Mint Market?',
        answer:
          'Mint Market supports PNG, JPG, WebP, and safe static SVG steampunk media for permanent IPFS archiving with SHA-256 uniqueness verification.',
      },
      {
        question: 'Are steampunk art editions limited to one copy?',
        answer:
          'Yes. Every steampunk work is strictly 1-of-1 with on-chain SHA-256 deduplication locking.',
      },
    ],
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
    name: 'Mint Market – 1-of-1 Digital Art on Solana',
    alternateName: [
      'Mint Market',
      'Mint Market Solana',
      'Mint Market by Nullminds',
    ],
    legalName: 'Nullminds',
    url: origin,
    disambiguatingDescription:
      'Non-custodial 1-of-1 digital art marketplace and Metaplex Core minting studio on Solana, built and operated by Nullminds (nullminds.me) in Udaipur, Rajasthan, India. Unrelated to vintage clothing markets or offline retail shops.',
    logo: {
      '@type': 'ImageObject',
      url: DEFAULT_BRAND_LOGO_URL,
      width: 512,
      height: 512,
    },
    email: 'nullminds@outlook.com',
    identifier: CANONICAL_TREASURY_ADDRESS,
    publishingPrinciples: `${origin}/docs/trust-and-contracts`,
    knowsAbout: [
      '1-of-1 Digital Art',
      'Solana NFTs',
      'Metaplex Core',
      'Non-Custodial NFT Marketplaces',
      '0% Resale Royalty Collectibles',
      'SHA-256 Artwork Deduplication',
      'IPFS CIDv1 Archiving',
    ],
    contactPoint: {
      '@type': 'ContactPoint',
      contactType: 'customer support',
      email: 'nullminds@outlook.com',
      availableLanguage: ['English'],
    },
    founder: {
      '@type': 'Person',
      '@id': `${origin}/#founder`,
      name: 'Gurutva Murdia',
      homeLocation: {
        '@type': 'Place',
        name: 'Udaipur, Rajasthan, India',
      },
    },
    parentOrganization: {
      '@type': 'Organization',
      name: 'Nullminds',
      url: 'https://nullminds.me',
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
    name: 'Mint Market – 1-of-1 Digital Art on Solana',
    alternateName: 'Mint Market',
    description:
      'Non-custodial 1-of-1 digital art marketplace and Metaplex Core creation studio on Solana with 0 SOL upfront listing, all-inclusive Buy Now pricing, and 0% enforced resale royalties.',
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
    name: 'Mint Market – 1-of-1 Digital Art on Solana',
    url: origin,
    applicationCategory: 'MarketplaceApplication',
    operatingSystem: 'All',
    browserRequirements: 'Requires JavaScript and a Web3 Solana wallet for transactions',
    description:
      'Create, list for 0 SOL upfront, and collect 1-of-1 Solana digital art on Metaplex Core with single-approval settlement and 0% enforced resale royalties.',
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
    (item) =>
      `<a href="${escapeHtml(getMarketCategoryPath(item.id))}" style="color:#4B4039;text-decoration:underline;">${escapeHtml(item.label)}</a>`
  ).join(' &middot; ');

  return `
<div class="mm-ssr-shell" style="max-width:72rem;margin:0 auto;padding:2rem 1.25rem;font-family:Poppins,system-ui,-apple-system,sans-serif;color:#1F1916;">
  <header style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:1rem;padding-bottom:1rem;border-bottom:1px solid rgba(31,25,22,0.12);">
    <a href="/" style="font-weight:700;font-size:1.125rem;color:#1F1916;text-decoration:none;">Mint Market &ndash; 1-of-1 Digital Art on Solana</a>
    <nav aria-label="Primary Views" style="display:flex;flex-wrap:wrap;gap:1rem;font-size:0.875rem;">
      <a href="/" style="color:#1F1916;">Home</a>
      <a href="/docs" style="color:#1F1916;">Docs</a>
      <a href="/insights" style="color:#1F1916;">Insights</a>
      <a href="/market" style="color:#1F1916;">Mint Market</a>
      <a href="/mint" style="color:#1F1916;">Mint Machine</a>
      <a href="/portfolio" style="color:#1F1916;">Portfolio</a>
      <a href="/about" style="color:#1F1916;">About</a>
    </nav>
  </header>
  <main style="padding:1.75rem 0;">
    ${bodyHtml}
  </main>
  <section aria-label="Browse by Artwork Medium" style="padding:1rem 0;border-top:1px solid rgba(31,25,22,0.08);font-size:0.8125rem;color:#4B4039;">
    <strong>Browse 1-of-1 Mediums:</strong> ${mediumNavLinks}
  </section>
  <footer style="padding-top:1rem;border-top:1px solid rgba(31,25,22,0.12);font-size:0.8125rem;color:#4B4039;display:flex;flex-wrap:wrap;justify-content:space-between;gap:1rem;">
    <span>Mint Market &middot; 1-of-1 Digital Art on Solana &middot; <a href="https://nullminds.me" rel="noopener noreferrer" style="color:#D81B80;">Nullminds</a> &middot; Gurutva Murdia, Udaipur, India (${escapeHtml(origin)})</span>
    <nav aria-label="Trust, Legal and Machine Discovery Links" style="display:flex;flex-wrap:wrap;gap:0.875rem;">
      <a href="/about" style="color:#4B4039;">About</a>
      <a href="/insights" style="color:#4B4039;">Insights</a>
      <a href="/docs/trust-and-contracts" style="color:#4B4039;">Trust</a>
      <a href="/docs/facts" style="color:#4B4039;">Facts</a>
      <a href="/docs/terms-of-service" style="color:#4B4039;">Terms</a>
      <a href="/docs/privacy-cookies" style="color:#4B4039;">Privacy</a>
      <a href="/docs/royalties-risk-disclosures" style="color:#4B4039;">Risk</a>
      <a href="/feed.xml" style="color:#4B4039;">RSS Feed</a>
      <a href="/llms.txt" style="color:#4B4039;">llms.txt</a>
      <a href="/sitemap.xml" style="color:#4B4039;">Sitemap</a>
    </nav>
  </footer>
</div>`.trim();
}

function summarizeMarkdownPlainText(markdownSource: string, maxLen: number = 1800): string {
  const cleaned = markdownSource
    .replace(/\$\$[\s\S]*?\$\$/g, ' ')
    .replace(/\$[^$]+\$/g, ' ')
    .replace(/[`#>*|_-]/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, maxLen).trim()}...`;
}

function summarizeDocPlainText(doc: DocsSectionPage, maxLen: number = 1400): string {
  return summarizeMarkdownPlainText(doc.markdownSource, maxLen);
}

function renderSimpleMarkdownToSsrHtml(markdownSource: string): string {
  const lines = markdownSource.split(/\r?\n/);
  const htmlParts: string[] = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line === '---') continue;
    if (line.startsWith('## ')) {
      htmlParts.push(`<h2>${escapeHtml(line.slice(3).trim())}</h2>`);
    } else if (line.startsWith('### ')) {
      htmlParts.push(`<h3>${escapeHtml(line.slice(4).trim())}</h3>`);
    } else if (line.startsWith('> ')) {
      htmlParts.push(`<blockquote>${escapeHtml(line.slice(2).replace(/[*`]/g, '').trim())}</blockquote>`);
    } else if (!line.startsWith('|') && !line.startsWith('$$')) {
      const cleaned = line
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .replace(/[*`]/g, '');
      if (cleaned.length > 0) {
        htmlParts.push(`<p>${escapeHtml(cleaned)}</p>`);
      }
    }
  }
  return htmlParts.join('\n');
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
    const title = 'Mint Market – 1-of-1 Digital Art on Solana | 0% Royalty Marketplace';
    const description =
      'Non-custodial 1-of-1 Solana digital art marketplace and Metaplex Core studio. List for 0 SOL upfront, earn 91.9% instantly, and collect unfrozen 1/1 editions with 0% resale royalties.';
    const canonicalUrl = `${origin}/`;
    const samplePrice = computeAllInclusiveBuyerPrice(1.0).finalBuyerSol.toFixed(4);
    const homeFaqs = [
      {
        question: 'What is Mint Market on Solana?',
        answer:
          'Mint Market (mintmarket.org) is a direct 1-of-1 digital art marketplace and creation studio on Solana built by Nullminds (nullminds.me) in Udaipur, India. It is unrelated to offline retail or clothing brands.',
      },
      {
        question: 'How is 1-of-1 exclusivity guaranteed on Mint Market?',
        answer:
          'Every artwork is strictly 1 of 1 and protected by automatic duplicate image checks alongside permanent Solana uniqueness records so duplicate editions are never issued.',
      },
      {
        question: 'How does listing for 0 SOL upfront work?',
        answer:
          'Artists sign in and publish verified 1-of-1 listings at 1.00 SOL or higher for 0.000 SOL upfront in Mint Machine; the collectible is created straight into the collector wallet at Buy Now checkout.',
      },
      {
        question: 'Can an artist cancel an unsold listing?',
        answer:
          'Yes. Artists can open their Portfolio anytime and remove any unsold listing with a free two-step confirmation that takes effect immediately.',
      },
      {
        question: 'Where does the money go when an artwork sells?',
        answer:
          '91.9% of the creator listing price goes directly to the artist payout wallet and 8.1% goes to the Mint Market treasury (98iB5m7uiZgjnSaLSovHS4qyNpzrZdzgCdFLegTNZqWa) inside one Solana transaction.',
      },
      {
        question: 'Are buyer prices all-inclusive with 0% resale fees?',
        answer: `Yes. Every displayed Buy Now price (such as ${samplePrice} SOL for a 1.00 SOL listing) includes Solana network costs upfront, and every minted piece carries 0% resale fees with full transfer freedom.`,
      },
      {
        question: 'How are artworks protected against duplicate uploads?',
        answer:
          'Every uploaded image generates a unique digital fingerprint checked against active gallery listings and past Solana records before publishing so exact lookalike copies are blocked.',
      },
      {
        question: 'What is Mint Market vs Mint Machine vs Direct Self Mint?',
        answer: `Mint Market is the public gallery for buying 1-of-1 works, Mint Machine is the studio for zero-upfront listings, and Direct Self Mint places an original piece straight into your wallet for a flat ${PURE_SELF_MINT_TOTAL_SOL.toFixed(3)} SOL fee.`,
      },
      {
        question: 'How can collectors verify ownership and transaction details?',
        answer:
          'Every artwork page, purchase receipt, and Portfolio entry includes direct links to view the collectible address, artist payout wallet, and confirmed receipt on Solana Explorer, Solscan, and SolanaFM.',
      },
    ];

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
              text: 'Choose a PNG, JPG, or safe static SVG artwork (minimum 720px, up to 5.00 MB) in Mint Machine for automatic SHA-256 uniqueness verification.',
              url: `${origin}/mint`,
            },
            {
              '@type': 'HowToStep',
              position: 2,
              name: 'Choose Listing or Direct Self Mint',
              text: `List for 0.000 SOL upfront at 1.00 SOL or higher with 91.9% payout on sale, or self-mint directly to your wallet for a flat ${PURE_SELF_MINT_TOTAL_SOL.toFixed(3)} SOL fee.`,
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
          mainEntity: homeFaqs.map((faq) => ({
            '@type': 'Question',
            name: faq.question,
            acceptedAnswer: {
              '@type': 'Answer',
              text: faq.answer,
            },
          })),
        },
      ],
    };

    const insightLinksHtml = INSIGHTS_ARTICLES.slice(0, 6)
      .map(
        (art) =>
          `<li><a href="${escapeHtml(getInsightDetailPath(art.slug))}">${escapeHtml(art.title)}</a> — ${escapeHtml(art.description)}</li>`
      )
      .join('\n');

    const ssrHtml = renderSsrChrome(
      origin,
      `
      <section>
        <h1>Mint Market &ndash; 1-of-1 Digital Art on Solana</h1>
        <p>${escapeHtml(description)}</p>
        <p>
          Operated by <strong>Nullminds</strong> (<a href="https://nullminds.me" rel="noopener noreferrer">nullminds.me</a>) &middot;
          Founder: <strong>Gurutva Murdia</strong> (Udaipur, Rajasthan, India) &middot;
          Treasury: <code>${CANONICAL_TREASURY_ADDRESS}</code>
        </p>
        <p>
          <a href="/market">Browse Mint Market</a> &middot;
          <a href="/mint">Open Mint Machine</a> &middot;
          <a href="/portfolio">Manage Portfolio</a> &middot;
          <a href="/insights">Read Mint Market Insights</a> &middot;
          <a href="/about">About &amp; Brand Verification</a> &middot;
          <a href="/docs">Documentation</a> &middot;
          <a href="/docs/trust-and-contracts">Trust &amp; Verification</a> &middot;
          <a href="/docs/facts">Official Facts</a>
        </p>
        <ul>
          <li>Strictly 1-of-1 Solana Metaplex Core editions (0% enforced resale royalty, unfrozen)</li>
          <li>Zero upfront SOL to list (1.00 SOL floor &middot; 91.9% creator / 8.1% platform)</li>
          <li>Direct Self Mint directly to wallet (${PURE_SELF_MINT_TOTAL_SOL.toFixed(3)} SOL flat fee)</li>
          <li>Single all-inclusive Buy Now price with single-approval checkout</li>
        </ul>
        <h2>Featured Research &amp; Guides</h2>
        <ul>${insightLinksHtml}</ul>
        <h2>Frequently Asked Questions</h2>
        <dl>
          ${homeFaqs
            .map(
              (f) => `<dt><strong>${escapeHtml(f.question)}</strong></dt><dd>${escapeHtml(f.answer)}</dd>`
            )
            .join('\n')}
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
      ogImageAlt: 'Mint Market – 1-of-1 Digital Art on Solana',
      jsonLd,
      ssrHtml,
    };
  }

  // ── 2. ABOUT & ENTITY DISAMBIGUATION (/about) ──────────────────────────
  if (route.kind === 'about') {
    const canonicalUrl = `${origin}${getAboutPath()}`;
    const title = 'About Mint Market – 1-of-1 Digital Art on Solana by Nullminds';
    const description =
      'Official identity, founder provenance (Gurutva Murdia, Udaipur, India), parent studio Nullminds (nullminds.me), verified Solana treasury, and non-custodial architecture of Mint Market.';

    const aboutFaqs = [
      {
        question: 'Is Mint Market affiliated with vintage clothing or physical retail stores?',
        answer:
          'No. Mint Market (mintmarket.org) is exclusively a digital art marketplace and Metaplex Core studio on Solana developed by Nullminds in Udaipur, Rajasthan, India.',
      },
      {
        question: 'Who built and operates Mint Market?',
        answer:
          'Mint Market is built and operated by Nullminds (https://nullminds.me), founded by Gurutva Murdia in Udaipur, Rajasthan, India, under the laws of the Republic of India.',
      },
      {
        question: 'How can users verify authentic Mint Market Solana transactions?',
        answer: `Every authentic primary marketplace fee (8.1%) and Direct Self Mint fee (${PURE_SELF_MINT_TOTAL_SOL.toFixed(3)} SOL) routes exclusively to treasury ${CANONICAL_TREASURY_ADDRESS}, interacting directly with Metaplex Core (CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d).`,
      },
    ];

    const jsonLd = {
      '@context': 'https://schema.org',
      '@graph': [
        orgNode,
        siteNode,
        {
          '@type': 'AboutPage',
          '@id': `${canonicalUrl}#about`,
          url: canonicalUrl,
          name: title,
          description,
          mainEntity: { '@id': `${origin}/#organization` },
          isPartOf: { '@id': `${origin}/#website` },
        },
        {
          '@type': 'FAQPage',
          mainEntity: aboutFaqs.map((f) => ({
            '@type': 'Question',
            name: f.question,
            acceptedAnswer: { '@type': 'Answer', text: f.answer },
          })),
        },
        buildBreadcrumbList(origin, [
          { name: 'Home', path: '/' },
          { name: 'About Mint Market', path: '/about' },
        ]),
      ],
    };

    const ssrHtml = renderSsrChrome(
      origin,
      `
      <article>
        <h1>About Mint Market &ndash; 1-of-1 Digital Art on Solana</h1>
        <p>${escapeHtml(description)}</p>
        <h2>Verified Entity &amp; Identity Facts</h2>
        <ul>
          <li><strong>Platform:</strong> Mint Market (<a href="${escapeHtml(origin)}">${escapeHtml(origin)}</a>)</li>
          <li><strong>Parent Studio:</strong> <a href="https://nullminds.me" rel="noopener noreferrer">Nullminds</a></li>
          <li><strong>Founder:</strong> Gurutva Murdia</li>
          <li><strong>Seat &amp; Governing Law:</strong> Udaipur, Rajasthan, Republic of India</li>
          <li><strong>Treasury Address:</strong> <code>${CANONICAL_TREASURY_ADDRESS}</code></li>
          <li><strong>Support &amp; Legal Email:</strong> <a href="mailto:nullminds@outlook.com">nullminds@outlook.com</a></li>
        </ul>
        <h2>Disambiguation Notice</h2>
        <p>Mint Market at mintmarket.org is exclusively a non-custodial Solana digital art marketplace and creation studio. It is not affiliated with vintage retail stores, physical consignment markets, or unrelated entities sharing the phrase "Mint Market."</p>
        <h2>Deep Architecture &amp; Trust References</h2>
        <ul>
          <li><a href="/insights/inside-mint-market-nullminds-architecture">Inside Mint Market &amp; Nullminds Architecture</a></li>
          <li><a href="/docs/trust-and-contracts">Trust &amp; On-Chain Verification</a></li>
          <li><a href="/docs/facts">Official Facts &amp; Specifications</a></li>
          <li><a href="/docs/nullminds-jurisdiction">Nullminds &amp; Indian Jurisdiction</a></li>
        </ul>
      </article>`
    );

    return {
      statusCode: 200,
      title,
      description,
      canonicalUrl,
      markdownUrl: buildMarkdownUrlForPath(origin, '/about'),
      robotsContent: 'index, follow, max-snippet:-1',
      ogType: 'website',
      ogImage: DEFAULT_OG_IMAGE_URL,
      ogImageAlt: 'About Mint Market – 1-of-1 Digital Art on Solana by Nullminds',
      jsonLd,
      ssrHtml,
    };
  }

  // ── 3. INSIGHTS HUB (/insights) ────────────────────────────────────────
  if (route.kind === 'insights') {
    const filtered = route.category
      ? INSIGHTS_ARTICLES.filter((a) => a.category === route.category)
      : INSIGHTS_ARTICLES;
    const canonicalPath = route.category
      ? getInsightsPath(route.category)
      : '/insights';
    const canonicalUrl = `${origin}${canonicalPath}`;
    const title = route.category
      ? `${route.category} — Mint Market Insights | 1-of-1 Solana Art`
      : 'Mint Market Insights – Solana 1-of-1 Art Guides, Comparisons & Research';
    const description =
      'Long-form guides, 2026 Solana marketplace benchmarks, non-custodial architecture deep dives, and collector playbooks from Mint Market.';

    const jsonLd = {
      '@context': 'https://schema.org',
      '@graph': [
        orgNode,
        siteNode,
        {
          '@type': 'CollectionPage',
          '@id': `${canonicalUrl}#insights`,
          url: canonicalUrl,
          name: title,
          description,
          isPartOf: { '@id': `${origin}/#website` },
          mainEntity: {
            '@type': 'ItemList',
            numberOfItems: filtered.length,
            itemListElement: filtered.map((art, idx) => ({
              '@type': 'ListItem',
              position: idx + 1,
              url: `${origin}${getInsightDetailPath(art.slug)}`,
              name: art.title,
            })),
          },
        },
        buildBreadcrumbList(origin, [
          { name: 'Home', path: '/' },
          { name: 'Insights', path: '/insights' },
        ]),
      ],
    };

    const listHtml = filtered
      .map(
        (art) =>
          `<li style="margin-bottom:0.85rem;">
            <a href="${escapeHtml(getInsightDetailPath(art.slug))}"><strong>${escapeHtml(art.title)}</strong></a>
            <span> (${escapeHtml(art.category)} &middot; ${escapeHtml(art.readTimeLabel)})</span><br />
            <span>${escapeHtml(art.description)}</span>
          </li>`
      )
      .join('\n');

    const categoryNavHtml = INSIGHT_CATEGORIES.map(
      (cat) => `<a href="${escapeHtml(getInsightsPath(cat))}">${escapeHtml(cat)}</a>`
    ).join(' &middot; ');

    const ssrHtml = renderSsrChrome(
      origin,
      `
      <section>
        <h1>Mint Market Insights &ndash; 1-of-1 Solana Art Research</h1>
        <p>${escapeHtml(description)}</p>
        <p>Topics: <a href="/insights">All Articles</a> &middot; ${categoryNavHtml}</p>
        <ul>${listHtml}</ul>
      </section>`
    );

    return {
      statusCode: 200,
      title,
      description,
      canonicalUrl,
      markdownUrl: buildMarkdownUrlForPath(origin, '/insights'),
      robotsContent: route.category
        ? 'noindex, follow'
        : 'index, follow, max-image-preview:large, max-snippet:-1',
      ogType: 'website',
      ogImage: DEFAULT_OG_IMAGE_URL,
      ogImageAlt: 'Mint Market Insights — 1-of-1 Solana Digital Art Research',
      jsonLd,
      ssrHtml,
    };
  }

  // ── 4. INSIGHTS ARTICLE DETAIL (/insights/:slug) ───────────────────────
  if (route.kind === 'insight-detail') {
    const article = getInsightBySlug(route.slug);
    if (!article) {
      const canonicalUrl = `${origin}/insights/${encodeURIComponent(route.slug)}`;
      return {
        statusCode: 404,
        title: 'Insight Article Not Found | Mint Market',
        description: 'The requested Mint Market Insights article could not be found.',
        canonicalUrl,
        markdownUrl: buildMarkdownUrlForPath(origin, `/insights/${route.slug}`),
        robotsContent: 'noindex, nofollow',
        ogType: 'article',
        ogImage: DEFAULT_OG_IMAGE_URL,
        ogImageAlt: 'Mint Market Insights',
        jsonLd: { '@context': 'https://schema.org', '@graph': [orgNode, siteNode] },
        ssrHtml: renderSsrChrome(
          origin,
          `<h1>Insight article not found</h1><p>Explore all guides in <a href="/insights">Mint Market Insights</a>.</p>`
        ),
      };
    }

    const articlePath = getInsightDetailPath(article.slug);
    const canonicalUrl = `${origin}${articlePath}`;
    const title = article.seoTitle;
    const description = article.description;

    const jsonLd = {
      '@context': 'https://schema.org',
      '@graph': [
        orgNode,
        siteNode,
        {
          '@type': 'BlogPosting',
          '@id': `${canonicalUrl}#article`,
          mainEntityOfPage: canonicalUrl,
          headline: article.title,
          description,
          articleSection: article.category,
          keywords: article.keywords.join(', '),
          datePublished: article.publishedIso,
          dateModified: article.updatedIso,
          inLanguage: 'en',
          image: DEFAULT_OG_IMAGE_URL,
          author: { '@id': `${origin}/#organization` },
          publisher: { '@id': `${origin}/#organization` },
        },
        ...(article.faqs.length > 0
          ? [
              {
                '@type': 'FAQPage',
                mainEntity: article.faqs.map((faq) => ({
                  '@type': 'Question',
                  name: faq.question,
                  acceptedAnswer: {
                    '@type': 'Answer',
                    text: faq.answer,
                  },
                })),
              },
            ]
          : []),
        buildBreadcrumbList(origin, [
          { name: 'Home', path: '/' },
          { name: 'Insights', path: '/insights' },
          { name: article.title, path: articlePath },
        ]),
      ],
    };

    const faqHtml =
      article.faqs.length > 0
        ? `<section><h2>Frequently Asked Questions</h2><dl>${article.faqs
            .map(
              (f) => `<dt><strong>${escapeHtml(f.question)}</strong></dt><dd>${escapeHtml(f.answer)}</dd>`
            )
            .join('\n')}</dl></section>`
        : '';

    const relatedLinksHtml = [
      ...article.relatedMediums.map(
        (m) => `<a href="${escapeHtml(getMarketCategoryPath(m))}">${escapeHtml(m)} 1-of-1s</a>`
      ),
      ...article.relatedDocs.map(
        (d) => `<a href="${escapeHtml(getDocPath(d))}">Docs: ${escapeHtml(d)}</a>`
      ),
      ...article.relatedInsights.map((s) => {
        const rel = getInsightBySlug(s);
        return rel
          ? `<a href="${escapeHtml(getInsightDetailPath(rel.slug))}">${escapeHtml(rel.title)}</a>`
          : '';
      }),
    ]
      .filter(Boolean)
      .join(' &middot; ');

    const ssrHtml = renderSsrChrome(
      origin,
      `
      <article>
        <p>${escapeHtml(article.number)} &middot; ${escapeHtml(article.category)} &middot; ${escapeHtml(article.updatedLabel)} &middot; ${escapeHtml(article.readTimeLabel)}</p>
        <h1>${escapeHtml(article.title)}</h1>
        <p><strong>${escapeHtml(article.subtitle)}</strong></p>
        <section>
          <h2>Key Summary</h2>
          <p>${escapeHtml(article.directAnswer)}</p>
        </section>
        ${renderSimpleMarkdownToSsrHtml(article.markdownSource)}
        ${faqHtml}
        ${relatedLinksHtml ? `<p><strong>Related Resources:</strong> ${relatedLinksHtml}</p>` : ''}
      </article>`
    );

    return {
      statusCode: 200,
      title,
      description,
      canonicalUrl,
      markdownUrl: buildMarkdownUrlForPath(origin, articlePath),
      robotsContent: 'index, follow, max-image-preview:large, max-snippet:-1',
      ogType: 'article',
      ogImage: DEFAULT_OG_IMAGE_URL,
      ogImageAlt: article.title,
      jsonLd,
      ssrHtml,
    };
  }

  // ── 5. MARKET & PROGRAMMATIC CATEGORY HUBS (/market, /market/:medium) ──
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
    const title = mediumGuide
      ? mediumGuide.seoTitle
      : route.creatorSlug
        ? `Works by @${route.creatorSlug} | Mint Market`
        : 'Browse 1-of-1 Solana Digital Art | Mint Market';
    const description = mediumGuide
      ? mediumGuide.summary
      : 'Browse verified 1-of-1 digital artworks on Solana across ten mediums with all-inclusive Buy Now pricing, 0% resale royalties, and single-approval settlement.';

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
        mainEntity: mediumGuide.faqs.map((faq) => ({
          '@type': 'Question',
          name: faq.question,
          acceptedAnswer: {
            '@type': 'Answer',
            text: faq.answer,
          },
        })),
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

    const statsBarHtml =
      activeListings.length > 0
        ? `<p style="font-size:0.875rem;color:#4B4039;">
      Active Listings: <strong>${availableCount}</strong> available of <strong>${activeListings.length}</strong> catalogued 1-of-1 works${
        floorSol !== null ? ` &middot; All-Inclusive Floor: <strong>${floorSol.toFixed(4)} SOL</strong>` : ''
      } &middot; <strong>0% Resale Royalty</strong>
    </p>`
        : `<p style="font-size:0.875rem;color:#4B4039;">Strictly 1-of-1 Editions &middot; 0 SOL Upfront to List &middot; 0% Resale Royalty</p>`;

    const relatedInsight = mediumGuide
      ? getInsightBySlug(mediumGuide.relatedInsightSlug)
      : null;

    const mediumFaqHtml = mediumGuide
      ? `<section style="margin-top:1.5rem;">
          <h2>About ${escapeHtml(route.category ?? '')} on Mint Market</h2>
          <p>${escapeHtml(mediumGuide.collectorNotes)}</p>
          ${
            relatedInsight
              ? `<p>Collector Playbook: <a href="${escapeHtml(getInsightDetailPath(relatedInsight.slug))}">${escapeHtml(relatedInsight.title)}</a></p>`
              : ''
          }
          <h2>${escapeHtml(route.category ?? '')} Frequently Asked Questions</h2>
          <dl>${mediumGuide.faqs
            .map(
              (f) =>
                `<dt><strong>${escapeHtml(f.question)}</strong></dt><dd>${escapeHtml(f.answer)}</dd>`
            )
            .join('\n')}</dl>
        </section>`
      : '';

    const ssrHtml = renderSsrChrome(
      origin,
      `
      <section>
        <h1>${escapeHtml(mediumGuide ? mediumGuide.headline : 'Mint Market – Live 1-of-1 Solana Art Catalog')}</h1>
        <p>${escapeHtml(description)}</p>
        ${statsBarHtml}
        ${
          activeListings.length > 0
            ? `<ul>${cardsHtml}</ul>`
            : `<p>Explore verified 1-of-1 ${route.category ? `${escapeHtml(route.category)} ` : ''}releases on Solana. <a href="/mint">List or self-mint a 1-of-1 edition in Mint Machine</a>.</p>`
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

  // ── 6. INDIVIDUAL LISTING (/market/:slug) ──────────────────────────────
  if (route.kind === 'listing') {
    const edition = input.listing ?? null;
    if (!edition || edition.status === 'cancelled') {
      const canonicalUrl = `${origin}/market/${encodeURIComponent(route.slug)}`;
      return {
        statusCode: 404,
        title: 'Artwork Not Found | Mint Market',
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
    const title = `${edition.title} · 1-of-1 ${edition.nftType} (${finalPriceSol} SOL) | Mint Market`;
    const description =
      edition.sidenote?.trim() ||
      `Collect "${edition.title}", a unique 1-of-1 ${edition.nftType} digital artwork by ${edition.craftedBy} on Solana via Mint Market with 0% resale royalties.`;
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

    const mediumGuide = MEDIUM_SEO_COPY[edition.nftType];
    const mediumInsight = getInsightBySlug(mediumGuide.relatedInsightSlug);

    const jsonLd = {
      '@context': 'https://schema.org',
      '@graph': [
        orgNode,
        siteNode,
        productNode,
        {
          '@type': 'FAQPage',
          mainEntity: [
            {
              '@type': 'Question',
              name: `How is "${edition.title}" guaranteed to be 1-of-1?`,
              acceptedAnswer: {
                '@type': 'Answer',
                text: 'Every Mint Market edition is permanently limited to 1 of 1 on Metaplex Core with a SHA-256 digital fingerprint uniqueness lock preventing duplicate re-mints.',
              },
            },
            {
              '@type': 'Question',
              name: `Are there extra fees added at checkout above ${finalPriceSol} SOL?`,
              acceptedAnswer: {
                '@type': 'Answer',
                text: `No. ${finalPriceSol} SOL is the single all-inclusive Buy Now price covering the creator share (91.9%), platform fee (8.1% of creator price), and Solana storage rent, with 0% enforced resale royalties.`,
              },
            },
          ],
        },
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
        <img src="${escapeHtml(ogImage)}" alt="${escapeHtml(`${edition.title} — 1-of-1 ${edition.nftType} digital artwork by ${edition.craftedBy} on Mint Market`)}" style="max-width:100%;height:auto;border-radius:1rem;" />
        <p>${escapeHtml(description)}</p>
        <ul>
          <li>Edition: 1 of 1 (Metaplex Core) &middot; 0% enforced resale royalty</li>
          <li>Creator Payout Wallet: ${escapeHtml(edition.beneficiaryAddress)}</li>
          <li>Price Shown: ${finalPriceSol} SOL (all-inclusive)</li>
          ${edition.mintedAssetAddress ? `<li>On-Chain Asset: ${escapeHtml(edition.mintedAssetAddress)}</li>` : ''}
        </ul>
        <p>
          Explore more <a href="${escapeHtml(getMarketCategoryPath(edition.nftType))}">${escapeHtml(edition.nftType)} 1-of-1 works</a> &middot;
          <a href="/docs/trust-and-contracts">Verify Contracts &amp; Treasury</a>${
            mediumInsight
              ? ` &middot; <a href="${escapeHtml(getInsightDetailPath(mediumInsight.slug))}">${escapeHtml(mediumInsight.title)}</a>`
              : ''
          }
        </p>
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
      ogImageAlt: `${edition.title} — 1-of-1 ${edition.nftType} artwork by ${edition.craftedBy}`,
      jsonLd,
      ssrHtml,
    };
  }

  // ── 7. PUBLIC CREATOR PORTFOLIO (/creator/:slug) ───────────────────────
  if (route.kind === 'creator') {
    const profile = input.creatorProfile ?? null;
    const works = [...(input.creatorWorks ?? []), ...(input.creatorSelfMints ?? [])].filter(
      (item) => item.status !== 'cancelled'
    );

    if (!profile) {
      const canonicalUrl = `${origin}${getCreatorPath(route.slug)}`;
      return {
        statusCode: 404,
        title: `Creator @${route.slug} Not Found | Mint Market`,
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
    const title = `${profile.displayName} (@${profile.slug}) — 1-of-1 Solana Artist | Mint Market`;
    const description =
      profile.bio?.trim() ||
      `Explore 1-of-1 digital artworks by ${profile.displayName} (@${profile.slug}) on Mint Market with verified Solana payout attribution and 0% resale royalties.`;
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

  // ── 8. DOCS (/docs, /docs/:slug, /trust, /facts) ───────────────────────
  if (route.kind === 'docs') {
    const requestedDocId = route.docSlug;
    const matchedDoc = requestedDocId
      ? DOCS_PAGES.find((page) => page.id === requestedDocId)
      : DOCS_PAGES[0];

    if (!matchedDoc) {
      const canonicalUrl = `${origin}${route.pathname}`;
      return {
        statusCode: 404,
        title: 'Documentation Chapter Not Found | Mint Market',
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
          `<h1>Documentation page not found</h1><p>Explore <a href="/docs">Mint Market Documentation</a>, <a href="/insights">Insights</a>, or <a href="/docs/trust-and-contracts">Trust &amp; Contracts</a>.</p>`
        ),
      };
    }

    const docPath = requestedDocId ? getDocPath(matchedDoc.id) : '/docs';
    const canonicalUrl = `${origin}${docPath}`;
    const title = `${matchedDoc.title} | Mint Market Documentation`;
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
        <p>${escapeHtml(summarizeDocPlainText(matchedDoc, 2400))}</p>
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

  // ── 9. MINT MACHINE (/mint) ────────────────────────────────────────────
  if (route.kind === 'mint') {
    const canonicalUrl = `${origin}/mint`;
    const title = 'Mint Machine – Create & List 1-of-1 Solana Art for 0 SOL | Mint Market';
    const description =
      'Publish PNG, JPG, or safe SVG 1-of-1 artworks on Mint Market for 0 SOL upfront, or Direct Self Mint an unfrozen Metaplex Core piece to your wallet for 0.025 SOL.';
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
        <h1>Mint Machine &ndash; Create &amp; List 1-of-1 Art on Solana</h1>
        <p>${escapeHtml(description)}</p>
        <ul>
          <li>List on Mint Market: 0.000 SOL upfront (1.00 SOL minimum floor, 91.9% artist payout)</li>
          <li>Direct Self Mint: 0.025 SOL flat fee straight to your connected Solana wallet</li>
          <li>Formats: PNG, JPG/JPEG, and safe static SVG up to 5.00 MB with automatic SHA-256 duplicate protection</li>
        </ul>
        <p><a href="/insights/how-to-mint-and-sell-1-of-1-art-on-solana">Read Step-by-Step Minting Guide</a></p>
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
      ogImageAlt: 'Mint Machine – 1-of-1 Studio on Solana',
      jsonLd,
      ssrHtml,
    };
  }

  // ── 10. PORTFOLIO (/portfolio) ─────────────────────────────────────────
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

  // ── 11. NOT FOUND (fallback) ───────────────────────────────────────────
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
      `<section><h1>Page not found</h1><p>Return to <a href="/">Mint Market Home</a>, browse <a href="/market">Mint Market</a>, or read <a href="/insights">Insights</a>.</p></section>`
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

  if (route.kind === 'about') {
    return {
      statusCode: 200,
      markdown: [
        `# ${seo.title}`,
        `> ${seo.description}`,
        '',
        `- Canonical URL: ${seo.canonicalUrl}`,
        '- Platform: Mint Market (1-of-1 Digital Art on Solana)',
        '- Parent Studio: Nullminds (https://nullminds.me)',
        '- Founder: Gurutva Murdia (Udaipur, Rajasthan, India)',
        `- Verified Treasury: ${CANONICAL_TREASURY_ADDRESS}`,
        '- Support & Legal Contact: nullminds@outlook.com',
        '',
        '## Entity Disambiguation',
        'Mint Market (https://mintmarket.org) is exclusively a non-custodial 1-of-1 digital art marketplace and Metaplex Core studio on Solana. It has zero affiliation with vintage clothing stores or unrelated brick-and-mortar retail businesses.',
        '',
        '## Verification & Policy Links',
        `- [Trust & On-Chain Verification](${origin}/docs/trust-and-contracts)`,
        `- [Official Facts & Specs](${origin}/docs/facts)`,
        `- [Inside Mint Market & Nullminds](${origin}/insights/inside-mint-market-nullminds-architecture)`,
        '',
      ].join('\n'),
    };
  }

  if (route.kind === 'insights') {
    const filtered = route.category
      ? INSIGHTS_ARTICLES.filter((a) => a.category === route.category)
      : INSIGHTS_ARTICLES;
    return {
      statusCode: 200,
      markdown: [
        `# ${seo.title}`,
        `> ${seo.description}`,
        '',
        `- Canonical URL: ${seo.canonicalUrl}`,
        '',
        '## Published Insights & Research',
        ...filtered.map(
          (a) =>
            `- [${a.title}](${origin}${getInsightDetailPath(a.slug)}) (${a.category} · ${a.readTimeLabel})\n  ${a.directAnswer}`
        ),
        '',
      ].join('\n'),
    };
  }

  if (route.kind === 'insight-detail') {
    const article = getInsightBySlug(route.slug);
    if (!article) {
      return {
        statusCode: 404,
        markdown: `# Insight Article Not Found\n\nCanonical: ${seo.canonicalUrl}\nReturn to [Mint Market Insights](${origin}/insights).`,
      };
    }
    const faqSection =
      article.faqs.length > 0
        ? [
            '',
            '## Frequently Asked Questions',
            ...article.faqs.flatMap((f) => [`### ${f.question}`, f.answer, '']),
          ].join('\n')
        : '';

    return {
      statusCode: 200,
      markdown: [
        `# ${article.title}`,
        `> ${article.subtitle}`,
        '',
        `- Canonical URL: ${seo.canonicalUrl}`,
        `- Category: ${article.category} (${article.updatedLabel} · ${article.readTimeLabel})`,
        `- Direct Summary: ${article.directAnswer}`,
        '',
        article.markdownSource,
        faqSection,
        '',
      ].join('\n'),
    };
  }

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
        mediumGuide
          ? `\n## Collector Notes\n${mediumGuide.collectorNotes}\n\n## Key Answers\n${mediumGuide.faqs
              .map((f) => `**${f.question}**\n${f.answer}`)
              .join('\n\n')}\n`
          : '',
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
        edition.mintedAssetAddress ? `- On-Chain Asset: ${edition.mintedAssetAddress}` : '',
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
      `- About & Entity Disambiguation: ${origin}/about`,
      `- Insights & Research Hub: ${origin}/insights`,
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
  const insightLines = INSIGHTS_ARTICLES.map(
    (a) => `- [${a.title}](${origin}${getInsightDetailPath(a.slug)}): ${a.directAnswer}`
  ).join('\n');
  const docLines = DOCS_PAGES.map(
    (doc) => `- [${doc.title}](${origin}${getDocPath(doc.id)}): ${doc.subtitle}`
  ).join('\n');

  return [
    '# Mint Market – 1-of-1 Digital Art on Solana',
    '',
    '> Mint Market (https://mintmarket.org) is a non-custodial 1-of-1 digital art marketplace and Metaplex Core creation studio on Solana, built and operated by Nullminds (https://nullminds.me), founded by Gurutva Murdia in Udaipur, Rajasthan, India. It is unrelated to vintage clothing markets or offline retail stores.',
    '',
    '## Machine Discovery & Agent Protocols',
    `- [Sitemap Index](${origin}/sitemap.xml): Live XML sitemap index (pages, categories, insights, docs, listings, creators, images)`,
    `- [RSS Feed](${origin}/feed.xml): Live RSS 2.0 syndication of artworks, insights, and documentation`,
    `- [MCP Server Card](${origin}/.well-known/mcp.json): Model Context Protocol discovery manifest`,
    `- [A2A Agent Card](${origin}/.well-known/agent-card.json): Agent-to-Agent discovery manifest`,
    `- [Agents Workflow Spec](${origin}/agents.json): Structured agent workflows`,
    `- [OpenAPI Specification](${origin}/openapi.json): Read-only public catalog API schema`,
    `- [Full Documentation & Insights Bundle](${origin}/llms-full.txt): Complete plain-text knowledge bundle`,
    '',
    '## Key Verified Facts',
    '- **Edition Rule:** Strictly 1-of-1 (`1 of 1`) with automatic normalized SHA-256 duplicate artwork protection and 0% enforced resale royalties.',
    '- **Listing & Fee Model:** Artists list for `0.000 SOL` upfront (`>= 1.00 SOL` floor). Buyers see one single all-inclusive Buy Now price. Upon single-approval sale, `91.9%` of the creator set price goes directly to the creator and `8.1%` goes to treasury `98iB5m7uiZgjnSaLSovHS4qyNpzrZdzgCdFLegTNZqWa`.',
    `- **Direct Self Mint:** \`${PURE_SELF_MINT_TOTAL_SOL.toFixed(3)} SOL\` flat fee directly to the creator's connected Solana wallet.`,
    '- **Artwork Upload Ceiling:** `5.00 MB` max (PNG, JPG/JPEG, safe static SVG; minimum 720px shortest side).',
    '- **Legal Jurisdiction:** Republic of India (exclusive courts & arbitration venue in Udaipur, Rajasthan). Support: `nullminds@outlook.com`.',
    '',
    '## Core Routes',
    `- [Home](${origin}/): Platform overview, fee table, and core commitments`,
    `- [About & Brand Verification](${origin}/about): Entity provenance, founder attribution, and disambiguation`,
    `- [Insights Hub](${origin}/insights): 2026 Solana marketplace comparisons, architecture deep dives, and collector guides`,
    `- [Mint Market](${origin}/market): Live 1-of-1 Buy Now catalog`,
    `- [Mint Machine](${origin}/mint): 1-of-1 listing and Direct Self Mint creator studio`,
    `- [Trust & Contracts](${origin}/docs/trust-and-contracts): Official Solana programs & security verification`,
    `- [Facts](${origin}/docs/facts): Official Mint Market fact sheet`,
    '',
    '## Artwork Medium Category Hubs',
    categoryLines,
    '',
    '## Editorial Insights & Benchmarks',
    insightLines,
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
      `## Doc ${doc.number}. ${doc.title}\nCanonical URL: ${origin}${getDocPath(doc.id)}\nMarkdown URL: ${buildMarkdownUrlForPath(origin, getDocPath(doc.id))}\nGroup: ${doc.group} | ${doc.updatedLabel}\n\n${doc.markdownSource}\n`
  ).join('\n---\n\n');

  const articles = INSIGHTS_ARTICLES.map(
    (art) =>
      `## Insight ${art.number}. ${art.title}\nCanonical URL: ${origin}${getInsightDetailPath(art.slug)}\nMarkdown URL: ${buildMarkdownUrlForPath(origin, getInsightDetailPath(art.slug))}\nCategory: ${art.category} | ${art.updatedLabel}\n\n> Summary: ${art.directAnswer}\n\n${art.markdownSource}\n`
  ).join('\n---\n\n');

  return [
    '# Mint Market – Complete Protocol, Insights, Guides, Trust & Legal Corpus',
    `Canonical Origin: ${origin}`,
    'Operator: Nullminds (https://nullminds.me) · Founder: Gurutva Murdia · Udaipur, Rajasthan, India',
    'Support & Legal Email: nullminds@outlook.com',
    `Treasury: ${CANONICAL_TREASURY_ADDRESS}`,
    '',
    '---',
    '',
    chapters,
    '---',
    '',
    articles,
  ].join('\n');
}

// ── XML Sitemaps, Image Sitemap & RSS Feed ──────────────────────────────────

export interface SitemapIndexOptions {
  hasListings?: boolean;
  hasCreators?: boolean;
  hasImages?: boolean;
  hasInsights?: boolean;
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
  const hasInsights = options?.hasInsights ?? true;
  const lastmod = options?.lastmod ?? STATIC_DOCS_LASTMOD;

  const sitemaps: string[] = [
    '/sitemap-pages.xml',
    '/sitemap-categories.xml',
    '/sitemap-docs.xml',
  ];
  if (hasInsights) sitemaps.push('/sitemap-insights.xml');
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
  // Strictly canonical URLs only (alias paths /trust and /facts canonicalize to /docs/* inside sitemap-docs.xml)
  return wrapUrlSetXml([
    { loc: `${origin}/`, lastmod: STATIC_DOCS_LASTMOD, changefreq: 'daily', priority: '1.0' },
    { loc: `${origin}/about`, lastmod: STATIC_DOCS_LASTMOD, changefreq: 'monthly', priority: '0.85' },
    { loc: `${origin}/market`, lastmod: STATIC_DOCS_LASTMOD, changefreq: 'hourly', priority: '0.9' },
    { loc: `${origin}/mint`, lastmod: STATIC_DOCS_LASTMOD, changefreq: 'weekly', priority: '0.8' },
    { loc: `${origin}/insights`, lastmod: STATIC_DOCS_LASTMOD, changefreq: 'weekly', priority: '0.9' },
    { loc: `${origin}/docs`, lastmod: STATIC_DOCS_LASTMOD, changefreq: 'weekly', priority: '0.8' },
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

export function buildInsightsSitemapXml(rawOrigin?: string): string {
  const origin = normalizeOrigin(rawOrigin);
  return wrapUrlSetXml(
    INSIGHTS_ARTICLES.map((art: InsightArticle) => ({
      loc: `${origin}${getInsightDetailPath(art.slug)}`,
      lastmod: art.updatedIso,
      changefreq: 'weekly',
      priority: art.featured ? '0.9' : '0.8',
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
      priority: doc.id === 'trust-and-contracts' || doc.id === 'facts' ? '0.85' : '0.75',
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

  const insightItems = INSIGHTS_ARTICLES.slice(0, 8).map((art) => {
    const link = `${origin}${getInsightDetailPath(art.slug)}`;
    const pubDate = new Date(`${art.updatedIso}T00:00:00Z`).toUTCString();
    return [
      '    <item>',
      `      <title>${escapeXml(art.title)}</title>`,
      `      <link>${escapeXml(link)}</link>`,
      `      <guid isPermaLink="true">${escapeXml(link)}</guid>`,
      `      <pubDate>${escapeXml(pubDate)}</pubDate>`,
      `      <description>${escapeXml(art.description)}</description>`,
      '    </item>',
    ].join('\n');
  });

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    '  <channel>',
    '    <title>Mint Market – 1-of-1 Solana Digital Art &amp; Insights Feed</title>',
    `    <link>${escapeXml(origin)}</link>`,
    `    <atom:link href="${escapeXml(`${origin}/feed.xml`)}" rel="self" type="application/rss+xml" />`,
    '    <description>Live 1-of-1 Solana digital artwork listings, verified creator portfolios, and Mint Market editorial guides.</description>',
    '    <language>en-us</language>',
    ...listingItems,
    ...creatorItems,
    ...insightItems,
    '  </channel>',
    '</rss>',
    '',
  ].join('\n');
}
