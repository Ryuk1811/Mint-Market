/**
 * Browser-side W3C WebMCP integration (`document.modelContext` / `navigator.modelContext`).
 * Registers strictly read-only discovery, pricing, and navigation tools for AI browser agents.
 * Never auto-executes or requests Solana wallet signatures.
 */

import { NFT_TYPES } from './nftTypes';
import {
  LAMPORTS_PER_SOL_NUM,
  computeAllInclusiveBuyerPrice,
  PURE_SELF_MINT_TOTAL_SOL,
} from './pricingMath';
import { getMarketCategoryPath, getMarketListingPath } from './routes';
import type { MarketplaceEdition, NftType } from '../types/marketplace';
import { filterAndSortListings } from '../utils/marketplaceLogic';

interface ModelContextToolDescriptor {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations?: {
    readOnlyHint?: boolean;
  };
  execute: (args: Record<string, unknown>) => Promise<unknown> | unknown;
}

interface ModelContextContainer {
  registerTool?: (tool: ModelContextToolDescriptor) => void;
  unregisterTool?: (name: string) => void;
}

function isToolsFeatureAllowed(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  try {
    if (window.self !== window.top) {
      return false;
    }

    const docAny = document as unknown as {
      permissionsPolicy?: {
        allowedFeatures?: () => string[];
        allowsFeature?: (feature: string) => boolean;
      };
      featurePolicy?: {
        allowedFeatures?: () => string[];
        allowsFeature?: (feature: string) => boolean;
      };
    };
    const policy = docAny.permissionsPolicy ?? docAny.featurePolicy;

    if (policy && typeof policy.allowedFeatures === 'function') {
      const allowed = policy.allowedFeatures();
      if (!Array.isArray(allowed) || !allowed.includes('tools')) {
        return false;
      }
    }

    if (policy && typeof policy.allowsFeature === 'function') {
      if (!policy.allowsFeature('tools')) {
        return false;
      }
    }

    return true;
  } catch {
    return false;
  }
}

function getModelContextContainer(): ModelContextContainer | null {
  if (!isToolsFeatureAllowed()) return null;
  try {
    const docCtx = (document as unknown as { modelContext?: ModelContextContainer }).modelContext;
    if (docCtx && typeof docCtx.registerTool === 'function') return docCtx;
  } catch {
    // Disallowed by browser permissions policy
  }
  try {
    const navCtx = (navigator as unknown as { modelContext?: ModelContextContainer }).modelContext;
    if (navCtx && typeof navCtx.registerTool === 'function') return navCtx;
  } catch {
    // Disallowed by browser permissions policy
  }
  return null;
}

export function registerWebMcpTools(params: {
  getEditions: () => readonly MarketplaceEdition[];
  onNavigateUrl: (url: string) => void;
}): () => void {
  const ctx = getModelContextContainer();
  if (!ctx || typeof ctx.registerTool !== 'function') {
    return () => {};
  }

  const toolNames = [
    'search_mint_market',
    'get_listing_pricing_quote',
    'navigate_mint_market',
  ];

  const validMediums = NFT_TYPES.map((item) => item.id);

  const tools: ModelContextToolDescriptor[] = [
    {
      name: 'search_mint_market',
      description:
        'Search and filter live 1-of-1 Solana digital artworks on Mint Market by keyword, artwork medium category, or maximum SOL price.',
      annotations: { readOnlyHint: true },
      inputSchema: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: 'Optional keyword to match title, artist, or description.',
          },
          medium: {
            type: 'string',
            enum: validMediums,
            description: 'Optional medium category such as Art, Photo, Generative, 3D, or Pixel.',
          },
          maxPriceSol: {
            type: 'number',
            description: 'Optional upper price cap in SOL.',
          },
          availableOnly: {
            type: 'boolean',
            description: 'When true, returns only currently available Buy Now listings.',
          },
        },
      },
      execute: (rawArgs) => {
        const query = typeof rawArgs.query === 'string' ? rawArgs.query : '';
        const medium =
          typeof rawArgs.medium === 'string' && validMediums.includes(rawArgs.medium as NftType)
            ? ([rawArgs.medium as NftType] as NftType[])
            : [];
        const maxPriceSol =
          typeof rawArgs.maxPriceSol === 'number' && Number.isFinite(rawArgs.maxPriceSol)
            ? rawArgs.maxPriceSol
            : null;
        const availableOnly = rawArgs.availableOnly === true;

        const matches = filterAndSortListings(params.getEditions(), {
          query,
          selectedTypes: medium,
          dateRange: 'all',
          minPriceSol: 0,
          maxPriceSol,
          statusFilter: availableOnly ? 'listed' : 'all',
          verifiedOnly: false,
          sortBy: 'finest',
        }).slice(0, 20);

        return {
          totalMatches: matches.length,
          results: matches.map((item) => {
            const pricing = computeAllInclusiveBuyerPrice(item.priceSol, {
              hasArtworkSha256: Boolean(item.sha256),
            });
            return {
              id: item.id,
              title: item.title,
              medium: item.nftType,
              craftedBy: item.craftedBy,
              status: item.status === 'minted' || item.mintedAssetAddress ? 'sold' : 'available',
              buyNowSol: pricing.finalBuyerSol,
              url: getMarketListingPath(item),
            };
          }),
        };
      },
    },
    {
      name: 'get_listing_pricing_quote',
      description:
        'Compute exact Mint Market all-inclusive Buy Now price breakdown (91.9% artist payout, 8.1% Mint Market share, network account creation overhead) or Direct Self Mint flat fee.',
      annotations: { readOnlyHint: true },
      inputSchema: {
        type: 'object',
        properties: {
          mode: {
            type: 'string',
            enum: ['market-buy', 'self-mint'],
            description: 'Pricing calculation mode.',
          },
          creatorPriceSol: {
            type: 'number',
            description: 'Creator base price in SOL (>= 1.00 SOL for market-buy).',
          },
        },
      },
      execute: (rawArgs) => {
        const mode = rawArgs.mode === 'self-mint' ? 'self-mint' : 'market-buy';
        if (mode === 'self-mint') {
          return {
            mode: 'self-mint',
            totalBuyerSol: PURE_SELF_MINT_TOTAL_SOL,
            upfrontListingFeeSol: 0,
            resaleRoyaltyPercent: 0,
          };
        }
        const rawPrice =
          typeof rawArgs.creatorPriceSol === 'number' && Number.isFinite(rawArgs.creatorPriceSol)
            ? Math.max(1, rawArgs.creatorPriceSol)
            : 1;
        const pricing = computeAllInclusiveBuyerPrice(rawPrice, { hasArtworkSha256: true });
        return {
          mode: 'market-buy',
          creatorBasePriceSol: pricing.creatorSetSol,
          allInclusiveBuyerSol: pricing.finalBuyerSol,
          creatorReceivesSol: Number(
            (pricing.creatorPayoutLamports / LAMPORTS_PER_SOL_NUM).toFixed(6)
          ),
          creatorSharePercent: 91.9,
          platformSharePercent: 8.1,
          networkCreationOverheadSol: pricing.overheadSol,
          resaleRoyaltyPercent: 0,
        };
      },
    },
    {
      name: 'navigate_mint_market',
      description:
        'Navigate the open browser view to a Mint Market section such as Market, a Medium Category Hub, Mint Machine, Docs, Trust, or Facts.',
      annotations: { readOnlyHint: true },
      inputSchema: {
        type: 'object',
        properties: {
          section: {
            type: 'string',
            enum: ['home', 'market', 'mint', 'docs', 'trust', 'facts', 'category'],
          },
          medium: {
            type: 'string',
            enum: validMediums,
            description: 'Required when section is "category".',
          },
        },
        required: ['section'],
      },
      execute: (rawArgs) => {
        const section = typeof rawArgs.section === 'string' ? rawArgs.section : 'market';
        let targetPath = '/';
        if (section === 'market') targetPath = '/market';
        else if (section === 'mint') targetPath = '/mint';
        else if (section === 'docs') targetPath = '/docs';
        else if (section === 'trust') targetPath = '/trust';
        else if (section === 'facts') targetPath = '/facts';
        else if (
          section === 'category' &&
          typeof rawArgs.medium === 'string' &&
          validMediums.includes(rawArgs.medium as NftType)
        ) {
          targetPath = getMarketCategoryPath(rawArgs.medium as NftType);
        }
        params.onNavigateUrl(targetPath);
        return { navigatedTo: targetPath };
      },
    },
  ];

  for (const tool of tools) {
    try {
      ctx.registerTool(tool);
    } catch {
      // Non-fatal in case browser implementation is partial
    }
  }

  return () => {
    if (typeof ctx.unregisterTool === 'function') {
      for (const name of toolNames) {
        try {
          ctx.unregisterTool(name);
        } catch {
          // Ignore cleanup errors
        }
      }
    }
  };
}
