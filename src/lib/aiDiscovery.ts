/**
 * Pure Edge- and browser-safe 2026 AI & Agent Discovery Manifests:
 *   - /.well-known/mcp.json (SEP-2127 Model Context Protocol server card)
 *   - /.well-known/agent-card.json (A2A v1.0.0 Agent-to-Agent discovery card)
 *   - /agents.json (Structured workflow descriptors atop OpenAPI)
 *   - /openapi.json (OpenAPI 3.1 public read-only catalog & pricing spec)
 *
 * Strictly zero Node built-ins or React dependencies so Cloudflare Pages Workers stay lightweight.
 */

import { NFT_TYPES } from './nftTypes';
import { PURE_SELF_MINT_TOTAL_SOL } from './pricingMath';
import {
  CANONICAL_TREASURY_ADDRESS,
  DEFAULT_BRAND_LOGO_URL,
  normalizeOrigin,
} from './seoEngine';

export function buildMcpServerCard(rawOrigin?: string): Record<string, unknown> {
  const origin = normalizeOrigin(rawOrigin);
  return {
    schemaVersion: '2026-03-01',
    protocol: 'mcp',
    name: 'mint-market',
    displayName: 'Mint Market – 1-of-1 Digital Art on Solana',
    description:
      'Non-custodial 1-of-1 digital art marketplace and Metaplex Core creation studio on Solana with 0 SOL upfront listing, all-inclusive Buy Now pricing, and 0% enforced resale royalties (by Nullminds).',
    homepage: origin,
    documentation: `${origin}/llms.txt`,
    operator: {
      name: 'Nullminds',
      url: 'https://nullminds.me',
      email: 'nullminds@outlook.com',
      location: 'Udaipur, Rajasthan, India',
    },
    capabilities: {
      resources: true,
      tools: true,
      prompts: false,
    },
    resources: [
      {
        uri: `${origin}/llms.txt`,
        name: 'Platform Overview',
        mimeType: 'text/plain',
      },
      {
        uri: `${origin}/llms-full.txt`,
        name: 'Complete Documentation & Insights Bundle',
        mimeType: 'text/plain',
      },
      {
        uri: `${origin}/about`,
        name: 'Official Entity & Brand Verification',
        mimeType: 'text/html',
      },
      {
        uri: `${origin}/insights`,
        name: 'Mint Market Insights & 2026 Comparisons',
        mimeType: 'text/html',
      },
      {
        uri: `${origin}/feed.xml`,
        name: 'Live 1-of-1 Catalog & Editorial Feed',
        mimeType: 'application/rss+xml',
      },
      {
        uri: `${origin}/openapi.json`,
        name: 'Public Catalog & Verification API',
        mimeType: 'application/json',
      },
    ],
    tools: [
      {
        name: 'browse_mint_market',
        description:
          'Browse live 1-of-1 Solana digital artworks filtered by medium category or creator handle.',
        readOnlyHint: true,
        endpoint: `${origin}/api/listings`,
        method: 'GET',
      },
      {
        name: 'read_route_markdown',
        description:
          'Fetch token-efficient Markdown for any public Mint Market page, category, artwork, Insights article, About entity sheet, or documentation chapter.',
        readOnlyHint: true,
        acceptHeader: 'text/markdown',
      },
      {
        name: 'check_protocol_health',
        description:
          'Verify Mint Market network configuration, Solana Mainnet-Beta status, fee split (8.1% / 91.9%), and self-mint fee (0.025 SOL).',
        readOnlyHint: true,
        endpoint: `${origin}/api/health`,
        method: 'GET',
      },
    ],
    security: {
      humanApprovalRequiredForWalletTransactions: true,
      custodyModel: 'non-custodial',
    },
  };
}

export function buildA2aAgentCard(rawOrigin?: string): Record<string, unknown> {
  const origin = normalizeOrigin(rawOrigin);
  return {
    protocolVersion: '1.0.0',
    name: 'Mint Market – 1-of-1 Digital Art on Solana',
    description:
      'Discover, verify, and inspect 1-of-1 Solana digital artworks, artist portfolios, 2026 marketplace comparisons, pricing math, and on-chain explorer proofs on Mint Market.',
    url: origin,
    iconUrl: DEFAULT_BRAND_LOGO_URL,
    documentationUrl: `${origin}/llms.txt`,
    provider: {
      organization: 'Nullminds',
      url: 'https://nullminds.me',
    },
    capabilities: {
      streaming: false,
      pushNotifications: false,
      stateTransitionHistory: false,
    },
    defaultInputModes: ['text/plain', 'application/json'],
    defaultOutputModes: ['text/markdown', 'application/json', 'application/xml'],
    skills: [
      {
        id: 'catalog-discovery',
        name: '1-of-1 Art Catalog Discovery',
        description:
          'Find 1-of-1 Solana artworks across 10 curated mediums with transparent all-inclusive SOL Buy Now pricing.',
        tags: ['solana', '1-of-1', 'digital-art', 'marketplace', ...NFT_TYPES.map((t) => t.id.toLowerCase())],
        examples: [
          'Show available 1-of-1 Generative artworks on Mint Market',
          'Summarize Mint Market fee splits and 0% resale royalty policy',
        ],
      },
      {
        id: 'creator-portfolio-lookup',
        name: 'Creator Portfolio & Provenance Lookup',
        description:
          'Inspect public /creator/:slug portfolios, SHA-256 uniqueness verification, About entity attribution, and Solana Explorer / Solscan / SolanaFM proofs.',
        tags: ['provenance', 'metaplex-core', 'ipfs', 'solana-explorer', 'insights'],
        examples: [
          'Verify Mint Market Solana treasury address and settlement rules',
          'Read Mint Market 2026 marketplace comparison in /insights/best-1-of-1-solana-marketplaces-2026',
        ],
      },
    ],
    authentication: {
      schemes: ['none'],
      note: 'Read-only discovery endpoints require no authentication. On-chain buys and mints strictly require direct human wallet approval.',
    },
  };
}

export function buildAgentsJson(rawOrigin?: string): Record<string, unknown> {
  const origin = normalizeOrigin(rawOrigin);
  return {
    apiVersion: '1.0.0',
    baseUrl: origin,
    openapiUrl: `${origin}/openapi.json`,
    mcpCardUrl: `${origin}/.well-known/mcp.json`,
    agentCardUrl: `${origin}/.well-known/agent-card.json`,
    llmsTxtUrl: `${origin}/llms.txt`,
    aboutUrl: `${origin}/about`,
    insightsUrl: `${origin}/insights`,
    flows: [
      {
        id: 'discover-catalog',
        title: 'Discover Available 1-of-1 Solana Artworks',
        description: 'Fetch public verified listings and inspect pricing, medium, and creator links.',
        steps: [
          {
            method: 'GET',
            path: '/api/listings',
            outputHint: 'Array of verified 1-of-1 listings with status, priceSol, and slug.',
          },
          {
            method: 'GET',
            path: '/market/{slug}',
            headers: { Accept: 'text/markdown' },
            outputHint: 'Markdown summary and Schema.org Product/VisualArtwork metadata.',
          },
        ],
      },
      {
        id: 'browse-medium-category',
        title: 'Browse Artwork Medium Hub',
        description: 'Inspect curated category pages for Art, Photo, Generative, 3D, Pixel, and more.',
        steps: [
          {
            method: 'GET',
            path: '/market/{medium}',
            headers: { Accept: 'text/markdown' },
          },
        ],
      },
      {
        id: 'read-insights-and-entity',
        title: 'Read Editorial Insights & Verify Brand Identity',
        description: 'Inspect entity disambiguation (/about) and long-form guides (/insights/{slug}).',
        steps: [
          {
            method: 'GET',
            path: '/about',
            headers: { Accept: 'text/markdown' },
          },
          {
            method: 'GET',
            path: '/insights/{slug}',
            headers: { Accept: 'text/markdown' },
          },
        ],
      },
      {
        id: 'verify-protocol-rules',
        title: 'Verify Fee Rules & Treasury',
        description: 'Check immutable 8.1% marketplace split, 0.025 SOL self-mint fee, and treasury address.',
        steps: [
          {
            method: 'GET',
            path: '/api/health',
          },
        ],
      },
    ],
  };
}

export function buildOpenApiSpec(rawOrigin?: string): Record<string, unknown> {
  const origin = normalizeOrigin(rawOrigin);
  return {
    openapi: '3.1.0',
    info: {
      title: 'Mint Market Public Discovery API',
      version: '1.0.0',
      description:
        `Read-only discovery endpoints for Mint Market – 1-of-1 Digital Art on Solana (Treasury: ${CANONICAL_TREASURY_ADDRESS}, Self-Mint: ${PURE_SELF_MINT_TOTAL_SOL.toFixed(3)} SOL).`,
      contact: {
        name: 'Nullminds',
        url: 'https://nullminds.me',
        email: 'nullminds@outlook.com',
      },
    },
    servers: [{ url: origin, description: 'Mint Market Production' }],
    paths: {
      '/api/health': {
        get: {
          operationId: 'getHealth',
          summary: 'Get protocol parameters and network status',
          responses: {
            '200': { description: 'Protocol configuration and live health flags' },
          },
        },
      },
      '/api/listings': {
        get: {
          operationId: 'listCatalog',
          summary: 'List verified public 1-of-1 Mint Market artworks',
          responses: {
            '200': { description: 'JSON list of public 1-of-1 editions' },
          },
        },
      },
      '/sitemap.xml': {
        get: {
          operationId: 'getSitemapIndex',
          summary: 'Fetch XML sitemap index (pages, categories, docs, insights, listings, creators, images)',
          responses: {
            '200': { description: 'XML sitemapindex referencing non-empty child sitemaps' },
          },
        },
      },
      '/sitemap-insights.xml': {
        get: {
          operationId: 'getInsightsSitemap',
          summary: 'Fetch XML sitemap of Mint Market Insights editorial articles',
          responses: {
            '200': { description: 'XML urlset for /insights/:slug guides' },
          },
        },
      },
      '/feed.xml': {
        get: {
          operationId: 'getRssFeed',
          summary: 'Fetch RSS 2.0 feed of artworks, insights, and documentation',
          responses: {
            '200': { description: 'RSS 2.0 XML feed' },
          },
        },
      },
      '/llms.txt': {
        get: {
          operationId: 'getLlmsTxt',
          summary: 'Fetch compact LLM navigation and verified facts summary',
          responses: {
            '200': { description: 'Plain-text Markdown summary' },
          },
        },
      },
    },
  };
}
