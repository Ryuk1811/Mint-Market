import { MIN_MEDIA_DIMENSION_PX } from '../lib/mediaValidation';
import {
  computeAllInclusiveBuyerPrice,
  getMinListingPriceSol,
  isValidSolanaAddress,
} from '../lib/solanaConfig';
import type { MarketplaceEdition, NftType } from '../types/marketplace';

export type DateRangeFilter = 'all' | '24h' | '7d' | '30d';
export type StatusFilter = 'all' | 'listed' | 'minted';
export type SortOption = 'finest' | 'newest' | 'price-asc' | 'price-desc';

export interface FilterCriteria {
  query: string;
  selectedTypes: readonly NftType[];
  dateRange: DateRangeFilter;
  minPriceSol: number;
  maxPriceSol: number | null;
  statusFilter: StatusFilter;
  verifiedOnly: boolean;
  sortBy: SortOption;
  creatorSlug?: string | null;
}

export function formatSol(amountSol: number, decimals: number = 2): string {
  if (!Number.isFinite(amountSol)) return '0.00 SOL';
  return `${amountSol.toFixed(decimals)} SOL`;
}

export function getEditionDisplayPriceSol(edition: {
  priceSol: number;
  sha256?: string;
  voucher?: { sha256?: string };
}): number {
  return computeAllInclusiveBuyerPrice(edition.priceSol, {
    hasArtworkSha256: Boolean(edition.sha256 || edition.voucher?.sha256),
  }).finalBuyerSol;
}

export function truncateAddress(address: string, head: number = 4, tail: number = 4): string {
  const clean = address.trim();
  if (clean.length <= head + tail + 3) return clean;
  return `${clean.slice(0, head)}...${clean.slice(-tail)}`;
}

export type EditionActionKind =
  | 'owned'
  | 'sold'
  | 'creator'
  | 'unavailable'
  | 'connect_to_collect'
  | 'collect';

export interface EditionActionState {
  kind: EditionActionKind;
  statusLabel: string;
  ctaLabel: string;
  finalPriceSol: number;
  isMinted: boolean;
  hasLiveVoucher: boolean;
  isCreator: boolean;
  canCollect: boolean;
  isLowBalance: boolean;
  helperMessage: string | null;
}

export function resolveEditionActionState(
  edition: MarketplaceEdition,
  params: {
    isOwned: boolean;
    connected: boolean;
    walletAddress: string | null;
    solBalance: number | null;
  }
): EditionActionState {
  const isMinted = edition.status === 'minted' || Boolean(edition.mintedAssetAddress);
  const hasLiveVoucher = Boolean(edition.voucher && edition.creatorSignatureBase58);
  const finalPriceSol = getEditionDisplayPriceSol(edition);
  const isCreator = Boolean(
    params.walletAddress && edition.beneficiaryAddress === params.walletAddress
  );
  const canCollect = !params.isOwned && !isMinted && hasLiveVoucher && !isCreator;
  const isLowBalance = Boolean(
    canCollect &&
      params.connected &&
      params.solBalance !== null &&
      params.solBalance < finalPriceSol
  );

  if (params.isOwned) {
    return {
      kind: 'owned',
      statusLabel: 'Owned',
      ctaLabel: 'Owned',
      finalPriceSol,
      isMinted,
      hasLiveVoucher,
      isCreator,
      canCollect: false,
      isLowBalance: false,
      helperMessage: null,
    };
  }

  if (isMinted) {
    return {
      kind: 'sold',
      statusLabel: 'Sold',
      ctaLabel: 'Sold',
      finalPriceSol,
      isMinted: true,
      hasLiveVoucher,
      isCreator,
      canCollect: false,
      isLowBalance: false,
      helperMessage: null,
    };
  }

  if (isCreator) {
    return {
      kind: 'creator',
      statusLabel: 'Your Listing',
      ctaLabel: 'Your Listing',
      finalPriceSol,
      isMinted: false,
      hasLiveVoucher,
      isCreator: true,
      canCollect: false,
      isLowBalance: false,
      helperMessage: 'You are the creator of this 1-of-1 listing.',
    };
  }

  if (!hasLiveVoucher) {
    return {
      kind: 'unavailable',
      statusLabel: 'Unavailable',
      ctaLabel: 'Unavailable',
      finalPriceSol,
      isMinted: false,
      hasLiveVoucher: false,
      isCreator: false,
      canCollect: false,
      isLowBalance: false,
      helperMessage: null,
    };
  }

  if (!params.connected) {
    return {
      kind: 'connect_to_collect',
      statusLabel: 'Available',
      ctaLabel: 'Buy Now',
      finalPriceSol,
      isMinted: false,
      hasLiveVoucher: true,
      isCreator: false,
      canCollect: true,
      isLowBalance: false,
      helperMessage: `Connect your Solana wallet to buy "${edition.title}" (${edition.code}) for ${formatSol(finalPriceSol, 4)}.`,
    };
  }

  return {
    kind: 'collect',
    statusLabel: 'Available',
    ctaLabel: 'Buy Now',
    finalPriceSol,
    isMinted: false,
    hasLiveVoucher: true,
    isCreator: false,
    canCollect: true,
    isLowBalance,
    helperMessage: isLowBalance
      ? `Your SOL balance (${params.solBalance!.toFixed(4)} SOL) is lower than ${formatSol(finalPriceSol, 4)}.`
      : null,
  };
}

export interface MintMachineActionState {
  disabled: boolean;
  isLowBalance: boolean;
  buttonLabel: string;
  ctaText: string;
  ctaValueLabel: string;
  gateNotice: string | null;
}

export function resolveMintMachineActionState(params: {
  publishMode: 'mintmarket-listing' | 'self-mint';
  isSignedIn: boolean;
  walletConnected: boolean;
  solBalance: number | null;
  selfMintTotalSol: number;
  listingPriceSol?: number;
  submitting: boolean;
  uploadingMedia: boolean;
}): MintMachineActionState {
  if (params.publishMode === 'mintmarket-listing') {
    const minListingPriceSol = getMinListingPriceSol();
    const safePrice =
      typeof params.listingPriceSol === 'number' &&
      Number.isFinite(params.listingPriceSol) &&
      params.listingPriceSol >= minListingPriceSol
        ? params.listingPriceSol
        : minListingPriceSol;
    const ctaText = !params.isSignedIn
      ? 'Sign In to Publish'
      : params.submitting
        ? 'Publishing Listing...'
        : 'Publish Listing';
    return {
      disabled: params.submitting || params.uploadingMedia,
      isLowBalance: false,
      buttonLabel: ctaText,
      ctaText,
      ctaValueLabel: formatSol(safePrice, 2),
      gateNotice: !params.isSignedIn
        ? 'Sign in to publish and manage your listing.'
        : null,
    };
  }

  const isLowBalance = Boolean(
    params.walletConnected &&
      params.solBalance !== null &&
      params.solBalance < params.selfMintTotalSol
  );

  const ctaText = !params.walletConnected
    ? 'Connect Wallet to Mint'
    : params.submitting
      ? 'Minting on Solana...'
      : isLowBalance
        ? 'Insufficient SOL for Minting'
        : 'Mint to Wallet';

  const ctaValueLabel = formatSol(params.selfMintTotalSol, 3);

  const buttonLabel = !params.walletConnected
    ? 'Connect Wallet to Mint'
    : params.submitting
      ? 'Minting on Solana...'
      : isLowBalance
        ? 'Insufficient SOL for Minting'
        : `Mint to Wallet (${ctaValueLabel})`;

  const gateNotice = !params.walletConnected
    ? 'Connect your Solana wallet to mint directly.'
    : isLowBalance
      ? `${ctaValueLabel} required to mint to wallet (wallet balance: ${params.solBalance!.toFixed(4)} SOL).`
      : null;

  return {
    disabled: params.submitting || params.uploadingMedia,
    isLowBalance,
    buttonLabel,
    ctaText,
    ctaValueLabel,
    gateNotice,
  };
}

/**
 * Transparent multi-signal "Finest Items First" ranking score [0..100].
 * Combines metadata completeness, >=720p media fidelity, active voucher/beneficiary provenance,
 * curator quality score, and gentle recency decay.
 */
export function computeFinestScore(
  item: MarketplaceEdition,
  nowMs: number = Date.now()
): number {
  // 1. Metadata completeness (0..35)
  let metadataScore = 10;
  if (item.sidenote.trim().length >= 40) metadataScore += 12;
  else if (item.sidenote.trim().length >= 16) metadataScore += 6;
  if ((item.attributes?.length ?? 0) >= 2) metadataScore += 7;
  if (item.externalUrl || item.optionalSymbol) metadataScore += 6;

  // 2. Media fidelity (0..25)
  let mediaScore = 14;
  if (item.imageMimeType === 'image/svg+xml') {
    mediaScore = 25;
  } else if (
    typeof item.imageWidth === 'number' &&
    typeof item.imageHeight === 'number' &&
    Math.min(item.imageWidth, item.imageHeight) >= MIN_MEDIA_DIMENSION_PX
  ) {
    const shortest = Math.min(item.imageWidth, item.imageHeight);
    mediaScore = shortest >= 1080 ? 25 : 21;
  }

  // 3. Provenance & acquisition readiness (0..25)
  let provenanceScore = 5;
  if (isValidSolanaAddress(item.beneficiaryAddress)) {
    provenanceScore += 7;
  }
  if (item.voucher && item.creatorSignatureBase58) provenanceScore += 8;
  if (item.status === 'listed') provenanceScore += 5;

  // 4. Curator signal (0..15)
  const normalizedCurator = Math.max(0, Math.min(100, item.curatorScore || 75));
  const curatorComponent = (normalizedCurator / 100) * 15;

  const baseScore = metadataScore + mediaScore + provenanceScore + curatorComponent;

  // 5. Recency decay D(dt) in [0.85, 1.00]
  const publishedMs = Date.parse(item.publishedAtIso);
  const ageDays = Number.isFinite(publishedMs)
    ? Math.max(0, (nowMs - publishedMs) / (1000 * 60 * 60 * 24))
    : 7;
  const decayFactor = 0.85 + 0.15 * Math.exp(-ageDays / 21);

  return Number((baseScore * decayFactor).toFixed(3));
}

export function filterAndSortListings(
  listings: readonly MarketplaceEdition[],
  criteria: FilterCriteria,
  nowMs: number = Date.now()
): MarketplaceEdition[] {
  const normalizedQuery = criteria.query.trim().toLowerCase();
  const typeSet = new Set(criteria.selectedTypes);
  const minListingPriceSol = getMinListingPriceSol();
  const safeMinPrice = Math.max(
    minListingPriceSol,
    criteria.minPriceSol || minListingPriceSol
  );

  const windowMs =
    criteria.dateRange === '24h'
      ? 24 * 60 * 60 * 1000
      : criteria.dateRange === '7d'
        ? 7 * 24 * 60 * 60 * 1000
        : criteria.dateRange === '30d'
          ? 30 * 24 * 60 * 60 * 1000
          : null;

  const normalizedCreatorSlug = criteria.creatorSlug?.trim().toLowerCase() || '';

  const filtered = listings.filter((item) => {
    if (item.status === 'cancelled') {
      return false;
    }
    if (item.priceSol < minListingPriceSol) {
      return false;
    }
    if (normalizedCreatorSlug && item.creatorSlug?.toLowerCase() !== normalizedCreatorSlug) {
      return false;
    }
    if (typeSet.size > 0 && !typeSet.has(item.nftType)) {
      return false;
    }
    if (criteria.statusFilter !== 'all' && item.status !== criteria.statusFilter) {
      return false;
    }
    if (criteria.verifiedOnly && !(item.voucher && item.creatorSignatureBase58)) {
      return false;
    }
    const displayPrice = getEditionDisplayPriceSol(item);
    if (displayPrice < safeMinPrice) {
      return false;
    }
    if (criteria.maxPriceSol !== null && displayPrice > criteria.maxPriceSol) {
      return false;
    }
    if (windowMs !== null) {
      const publishedMs = Date.parse(item.publishedAtIso);
      if (!Number.isFinite(publishedMs) || nowMs - publishedMs > windowMs) {
        return false;
      }
    }
    if (!normalizedQuery) {
      return true;
    }
    return (
      item.title.toLowerCase().includes(normalizedQuery) ||
      item.craftedBy.toLowerCase().includes(normalizedQuery) ||
      item.nftType.toLowerCase().includes(normalizedQuery) ||
      item.sidenote.toLowerCase().includes(normalizedQuery) ||
      item.code.toLowerCase().includes(normalizedQuery)
    );
  });

  const sorted = [...filtered];
  switch (criteria.sortBy) {
    case 'price-asc':
      sorted.sort((a, b) => getEditionDisplayPriceSol(a) - getEditionDisplayPriceSol(b));
      break;
    case 'price-desc':
      sorted.sort((a, b) => getEditionDisplayPriceSol(b) - getEditionDisplayPriceSol(a));
      break;
    case 'newest':
      sorted.sort((a, b) => Date.parse(b.publishedAtIso) - Date.parse(a.publishedAtIso));
      break;
    case 'finest':
    default:
      sorted.sort((a, b) => computeFinestScore(b, nowMs) - computeFinestScore(a, nowMs));
      break;
  }
  return sorted;
}

export type PortfolioStatusFilter = 'all' | 'listed' | 'sold' | 'cancelled';

export interface PortfolioStatusCounts {
  all: number;
  listed: number;
  sold: number;
  cancelled: number;
}

export function isUserMarketListing(
  edition: MarketplaceEdition,
  creatorUid: string | null | undefined
): boolean {
  if (!creatorUid || edition.creatorUid !== creatorUid) {
    return false;
  }
  if (edition.selfMintOverheadLamports !== undefined && edition.selfMintOverheadLamports > 0) {
    return false;
  }
  return (
    edition.listingMode === 'lazy-voucher' ||
    Boolean(edition.voucher) ||
    Boolean(edition.storageBucket) ||
    Boolean(edition.metadataObjectKey)
  );
}

export function computePortfolioCounts(
  listings: readonly MarketplaceEdition[]
): PortfolioStatusCounts {
  let listed = 0;
  let sold = 0;
  let cancelled = 0;

  for (const item of listings) {
    if (item.status === 'minted') {
      sold += 1;
    } else if (item.status === 'cancelled') {
      cancelled += 1;
    } else {
      listed += 1;
    }
  }

  return {
    all: listings.length,
    listed,
    sold,
    cancelled,
  };
}

export function filterPortfolioListings(
  listings: readonly MarketplaceEdition[],
  options: { statusFilter: PortfolioStatusFilter; query: string }
): MarketplaceEdition[] {
  const q = options.query.trim().toLowerCase();

  return listings
    .filter((item) => {
      if (options.statusFilter === 'listed') {
        if (item.status !== 'listed' && item.status !== 'settling') return false;
      } else if (options.statusFilter === 'sold') {
        if (item.status !== 'minted') return false;
      } else if (options.statusFilter === 'cancelled') {
        if (item.status !== 'cancelled') return false;
      }

      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.code.toLowerCase().includes(q) ||
        item.nftType.toLowerCase().includes(q) ||
        item.beneficiaryAddress.toLowerCase().includes(q)
      );
    })
    .slice()
    .sort((a, b) => Date.parse(b.publishedAtIso) - Date.parse(a.publishedAtIso));
}

export interface ParsedDocBlock {
  type:
    | 'h2'
    | 'h3'
    | 'paragraph'
    | 'display-math'
    | 'callout'
    | 'list'
    | 'ordered-list'
    | 'table'
    | 'divider';
  content: string;
  id?: string;
  items?: string[];
  headers?: string[];
  rows?: string[][];
}

export interface InlineToken {
  type: 'text' | 'bold' | 'code' | 'inline-math' | 'link';
  value: string;
  href?: string;
}

export interface DocOutlineItem {
  id: string;
  title: string;
}

export function slugifyDocHeading(text: string): string {
  const base = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return base || 'section';
}

export function sanitizeSafeDocHref(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('doc:') && /^doc:[a-z0-9-]+$/i.test(trimmed)) {
    return trimmed;
  }
  if (trimmed.startsWith('insight:') && /^insight:[a-z0-9-]+$/i.test(trimmed)) {
    return trimmed;
  }
  if (trimmed.startsWith('route:') && /^route:\/[a-z0-9/_-]*$/i.test(trimmed)) {
    return trimmed;
  }
  if (trimmed.startsWith('#') && /^#[a-z0-9-]+$/i.test(trimmed)) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (
      parsed.protocol === 'https:' ||
      parsed.protocol === 'http:' ||
      parsed.protocol === 'mailto:'
    ) {
      return trimmed;
    }
  } catch {
    return null;
  }
  return null;
}

export function tokenizeInlineMarkdown(line: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  const pattern = /(\$[^$\n]+\$|\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)\s]+\))/g;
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
    } else if (raw.startsWith('[')) {
      const linkMatch = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(raw);
      if (linkMatch) {
        const safeHref = sanitizeSafeDocHref(linkMatch[2]);
        if (safeHref) {
          tokens.push({ type: 'link', value: linkMatch[1], href: safeHref });
        } else {
          tokens.push({ type: 'text', value: linkMatch[1] });
        }
      } else {
        tokens.push({ type: 'text', value: raw });
      }
    }
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < line.length) {
    tokens.push({ type: 'text', value: line.slice(lastIndex) });
  }

  return tokens;
}

function parseTableCells(rowLine: string): string[] {
  const stripped = rowLine.trim().replace(/^\|/, '').replace(/\|$/, '');
  return stripped.split('|').map((cell) => cell.trim());
}

function isTableSeparatorLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('|') || !trimmed.includes('-')) return false;
  const cells = parseTableCells(trimmed);
  return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

function isOrderedListLine(line: string): boolean {
  return /^\d+\.\s+/.test(line.trim());
}

export function parseMarkdownDocument(source: string): ParsedDocBlock[] {
  const lines = source.trim().split('\n');
  const blocks: ParsedDocBlock[] = [];
  const usedSlugs = new Map<string, number>();
  let i = 0;

  const nextUniqueSlug = (headingText: string): string => {
    const base = slugifyDocHeading(headingText);
    const seen = usedSlugs.get(base) ?? 0;
    usedSlugs.set(base, seen + 1);
    return seen === 0 ? base : `${base}-${seen + 1}`;
  };

  while (i < lines.length) {
    const line = lines[i].trim();

    if (!line) {
      i++;
      continue;
    }

    if (line === '---' || line === '***') {
      blocks.push({ type: 'divider', content: '' });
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
        i++;
        blocks.push({ type: 'display-math', content: mathLines.join('\n').trim() });
      }
      continue;
    }

    if (line.startsWith('## ')) {
      const content = line.slice(3).trim();
      blocks.push({ type: 'h2', id: nextUniqueSlug(content), content });
      i++;
      continue;
    }

    if (line.startsWith('### ')) {
      const content = line.slice(4).trim();
      blocks.push({ type: 'h3', id: nextUniqueSlug(content), content });
      i++;
      continue;
    }

    if (
      line.startsWith('|') &&
      i + 1 < lines.length &&
      isTableSeparatorLine(lines[i + 1])
    ) {
      const headers = parseTableCells(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(parseTableCells(lines[i]));
        i++;
      }
      blocks.push({ type: 'table', content: '', headers, rows });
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

    if (isOrderedListLine(line)) {
      const items: string[] = [];
      while (i < lines.length && isOrderedListLine(lines[i])) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i++;
      }
      blocks.push({ type: 'ordered-list', content: '', items });
      continue;
    }

    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      lines[i].trim() !== '---' &&
      lines[i].trim() !== '***' &&
      !lines[i].trim().startsWith('## ') &&
      !lines[i].trim().startsWith('### ') &&
      !lines[i].trim().startsWith('$$') &&
      !lines[i].trim().startsWith('> ') &&
      !lines[i].trim().startsWith('- ') &&
      !isOrderedListLine(lines[i]) &&
      !(
        lines[i].trim().startsWith('|') &&
        i + 1 < lines.length &&
        isTableSeparatorLine(lines[i + 1])
      )
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }
    blocks.push({ type: 'paragraph', content: paraLines.join(' ') });
  }

  return blocks;
}

export function extractDocOutline(blocks: readonly ParsedDocBlock[]): DocOutlineItem[] {
  return blocks
    .filter((block): block is ParsedDocBlock & { id: string } => block.type === 'h2' && Boolean(block.id))
    .map((block) => ({ id: block.id, title: block.content }));
}
