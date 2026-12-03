import type {
  ActivityEntry,
  EditionSeries,
  MarketplaceEdition,
  MaterialFinish,
  MintEstimate,
  MintStudioConfig,
} from '../types/marketplace';

export interface FilterCriteria {
  query: string;
  series: EditionSeries | 'All';
  finish: MaterialFinish | 'All';
  maxPrice: number;
  sortBy: 'featured' | 'price-asc' | 'price-desc' | 'resonance-desc';
}

export function filterAndSortListings(
  listings: readonly MarketplaceEdition[],
  criteria: FilterCriteria
): MarketplaceEdition[] {
  const normalizedQuery = criteria.query.trim().toLowerCase();

  const filtered = listings.filter((item) => {
    if (criteria.series !== 'All' && item.series !== criteria.series) {
      return false;
    }
    if (criteria.finish !== 'All' && item.finish !== criteria.finish) {
      return false;
    }
    if (item.priceUsd > criteria.maxPrice) {
      return false;
    }
    if (!normalizedQuery) {
      return true;
    }
    return (
      item.title.toLowerCase().includes(normalizedQuery) ||
      item.series.toLowerCase().includes(normalizedQuery) ||
      item.finish.toLowerCase().includes(normalizedQuery) ||
      item.creator.toLowerCase().includes(normalizedQuery) ||
      item.code.toLowerCase().includes(normalizedQuery)
    );
  });

  const sorted = [...filtered];
  switch (criteria.sortBy) {
    case 'price-asc':
      sorted.sort((a, b) => a.priceUsd - b.priceUsd);
      break;
    case 'price-desc':
      sorted.sort((a, b) => b.priceUsd - a.priceUsd);
      break;
    case 'resonance-desc':
      sorted.sort((a, b) => b.resonanceIndex - a.resonanceIndex);
      break;
    case 'featured':
    default:
      break;
  }
  return sorted;
}

const FINISH_WEIGHT: Record<MaterialFinish, number> = {
  'Frosted Mint': 1.15,
  'Silky Travertine': 1.0,
  'Magenta Anodized': 1.32,
};

/**
 * Computes live Mint Machine economics matching the LaTeX specification in Docs:
 *   P_mint = B_0 * w_f * (1 + alpha * (D / 100)) * (100 / S)^0.35
 */
export function calculateMintEstimate(config: MintStudioConfig): MintEstimate {
  const clampedSupply = Math.max(1, Math.min(500, Math.round(config.supplyCap)));
  const clampedDepth = Math.max(10, Math.min(100, config.refractionDepth));
  const base = Math.max(10, config.baseRateUsd);
  const finishWeight = FINISH_WEIGHT[config.finish];

  const scarcityMultiplier = Number(Math.pow(100 / clampedSupply, 0.35).toFixed(3));
  const depthFactor = 1 + 0.45 * (clampedDepth / 100);
  const unitMintPriceUsd = Number((base * finishWeight * depthFactor * scarcityMultiplier).toFixed(2));
  const studioFeeUsd = Number((unitMintPriceUsd * 0.045).toFixed(2));
  const rarityScore = Math.min(
    99,
    Math.round(42 + (1 - clampedSupply / 500) * 34 + (clampedDepth / 100) * 20)
  );
  const totalReserveUsd = Number((unitMintPriceUsd * Math.min(clampedSupply, 10)).toFixed(2));

  return {
    unitMintPriceUsd,
    studioFeeUsd,
    scarcityMultiplier,
    rarityScore,
    totalReserveUsd,
  };
}

export interface DashboardSummary {
  portfolioValueUsd: number;
  editionsHeld: number;
  uniqueSeriesCount: number;
  avgResonance: number;
  recentVolumeUsd: number;
}

export function computeDashboardMetrics(
  holdings: readonly MarketplaceEdition[],
  activity: readonly ActivityEntry[]
): DashboardSummary {
  const portfolioValueUsd = Number(
    holdings.reduce((sum, item) => sum + item.priceUsd, 0).toFixed(2)
  );
  const editionsHeld = holdings.length;
  const uniqueSeriesCount = new Set(holdings.map((h) => h.series)).size;
  const avgResonance =
    editionsHeld > 0
      ? Math.round(holdings.reduce((sum, item) => sum + item.resonanceIndex, 0) / editionsHeld)
      : 0;
  const recentVolumeUsd = Number(
    activity.reduce((sum, entry) => sum + entry.amountUsd, 0).toFixed(2)
  );

  return {
    portfolioValueUsd,
    editionsHeld,
    uniqueSeriesCount,
    avgResonance,
    recentVolumeUsd,
  };
}

export interface ParsedDocBlock {
  type: 'h2' | 'h3' | 'paragraph' | 'display-math' | 'callout' | 'list';
  content: string;
  items?: string[];
}

export interface InlineToken {
  type: 'text' | 'bold' | 'code' | 'inline-math';
  value: string;
}

export function tokenizeInlineMarkdown(line: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  const pattern = /(\$[^$\n]+\$|\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(line)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'text', value: line.slice(lastIndex, match.index) });
    }
    const raw = match[0];
    if (raw.startsWith('$') && raw.endsWith('$')) {
      tokens.push({ type: 'inline-math', value: raw.slice(1, -1).trim() });
    } else if (raw.startsWith('**') && raw.endsWith('**')) {
      tokens.push({ type: 'bold', value: raw.slice(2, -2) });
    } else if (raw.startsWith('`') && raw.endsWith('`')) {
      tokens.push({ type: 'code', value: raw.slice(1, -1) });
    }
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < line.length) {
    tokens.push({ type: 'text', value: line.slice(lastIndex) });
  }

  return tokens;
}

export function parseMarkdownDocument(source: string): ParsedDocBlock[] {
  const lines = source.trim().split('\n');
  const blocks: ParsedDocBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i].trim();

    if (!line) {
      i++;
      continue;
    }

    if (line.startsWith('$$')) {
      if (line.endsWith('$$') && line.length > 4) {
        blocks.push({ type: 'display-math', content: line.slice(2, -2).trim() });
        i++;
      } else {
        const mathLines: string[] = [];
        i++;
        while (i < lines.length && !lines[i].trim().startsWith('$$')) {
          mathLines.push(lines[i]);
          i++;
        }
        i++; // skip closing $$
        blocks.push({ type: 'display-math', content: mathLines.join('\n').trim() });
      }
      continue;
    }

    if (line.startsWith('## ')) {
      blocks.push({ type: 'h2', content: line.slice(3).trim() });
      i++;
      continue;
    }

    if (line.startsWith('### ')) {
      blocks.push({ type: 'h3', content: line.slice(4).trim() });
      i++;
      continue;
    }

    if (line.startsWith('> ')) {
      const calloutLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('> ')) {
        calloutLines.push(lines[i].trim().slice(2));
        i++;
      }
      blocks.push({ type: 'callout', content: calloutLines.join(' ') });
      continue;
    }

    if (line.startsWith('- ')) {
      const items: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('- ')) {
        items.push(lines[i].trim().slice(2));
        i++;
      }
      blocks.push({ type: 'list', content: '', items });
      continue;
    }

    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !lines[i].trim().startsWith('## ') &&
      !lines[i].trim().startsWith('### ') &&
      !lines[i].trim().startsWith('$$') &&
      !lines[i].trim().startsWith('> ') &&
      !lines[i].trim().startsWith('- ')
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }
    blocks.push({ type: 'paragraph', content: paraLines.join(' ') });
  }

  return blocks;
}
