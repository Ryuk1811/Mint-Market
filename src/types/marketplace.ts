export type NavTabId = 'home' | 'docs' | 'mint-market' | 'mint-machine' | 'dashboard';

export type MaterialFinish = 'Frosted Mint' | 'Silky Travertine' | 'Magenta Anodized';

export type EditionSeries =
  | 'Refraction'
  | 'Monolith'
  | 'Botanical'
  | 'Chrono'
  | 'Studio Mint';

export type AspectHint = '4:3' | '3:4' | '1:1';

export interface MarketplaceEdition {
  id: string;
  code: string;
  title: string;
  series: EditionSeries;
  finish: MaterialFinish;
  creator: string;
  priceUsd: number;
  editionNumber: number;
  supplyCap: number;
  resonanceIndex: number;
  imageUrl: string;
  aspect: AspectHint;
  summary: string;
  featuredOnShelf?: boolean;
  masonryNote?: string;
}

export interface ActivityEntry {
  id: string;
  action: 'Minted' | 'Acquired' | 'Listed' | 'Verified';
  editionTitle: string;
  editionCode: string;
  amountUsd: number;
  timestampLabel: string;
}

export interface MintStudioConfig {
  title: string;
  series: EditionSeries;
  finish: MaterialFinish;
  supplyCap: number;
  refractionDepth: number; // 10 to 100
  baseRateUsd: number;
  notes: string;
}

export interface MintEstimate {
  unitMintPriceUsd: number;
  studioFeeUsd: number;
  scarcityMultiplier: number;
  rarityScore: number;
  totalReserveUsd: number;
}

export interface DocsSectionPage {
  id: string;
  number: string;
  title: string;
  shortLabel: string;
  subtitle: string;
  updatedLabel: string;
  markdownSource: string;
}
