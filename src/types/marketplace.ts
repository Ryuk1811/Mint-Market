import type { LazyMintMetadata, LazyMintVoucher } from '../lib/lazyMintVoucher';

export type NavTabId = 'home' | 'docs' | 'mint-market' | 'mint-machine' | 'dashboard';

export type MaterialFinish = 'Frosted Mint' | 'Silky Travertine' | 'Magenta Anodized';

export type EditionSeries =
  | 'Refraction'
  | 'Monolith'
  | 'Botanical'
  | 'Chrono'
  | 'Studio Mint';

export type AspectHint = '4:3' | '3:4' | '1:1';

export type ListingMode = 'lazy-voucher' | 'on-chain';
export type ListingStatus = 'listed' | 'settling' | 'minted' | 'cancelled';
export type MintPublishMode = 'lazy-list' | 'self-mint';

export interface MarketplaceEdition {
  id: string;
  code: string;
  title: string;
  series: EditionSeries;
  finish: MaterialFinish;
  creator: string;
  priceSol: number;
  royaltyBps: number;
  editionNumber: number;
  supplyCap: number;
  resonanceIndex: number;
  imageUrl: string;
  aspect: AspectHint;
  summary: string;
  listingMode: ListingMode;
  status: ListingStatus;
  featuredOnShelf?: boolean;
  masonryNote?: string;
  creatorPubkey?: string;
  creatorUid?: string;
  metadataUri?: string;
  metadataPayload?: LazyMintMetadata;
  voucher?: LazyMintVoucher;
  creatorSignatureBase58?: string;
  mintedAssetAddress?: string;
  mintTxSignature?: string;
  buyerPubkey?: string;
}

export type AtomicEventKind =
  | 'LAZY_LIST'
  | 'ATOMIC_BUY_MINT'
  | 'SELF_MINT'
  | 'SIWS_VERIFY'
  | 'CANCEL_LISTING';

export type AtomicEventStage =
  | 'preparing'
  | 'locking'
  | 'simulating'
  | 'signing'
  | 'broadcasting'
  | 'confirming'
  | 'committed'
  | 'rolled_back';

export interface AtomicEventEntry {
  id: string;
  kind: AtomicEventKind;
  stage: AtomicEventStage;
  editionTitle: string;
  editionCode: string;
  amountSol: number;
  lamports: number;
  walletAddress: string;
  detail: string;
  txSignature?: string;
  assetAddress?: string;
  timestampIso: string;
  timestampLabel: string;
}

export interface ActivityEntry {
  id: string;
  action: 'Minted' | 'Acquired' | 'Listed' | 'Verified';
  editionTitle: string;
  editionCode: string;
  amountSol: number;
  timestampLabel: string;
  txSignature?: string;
  assetAddress?: string;
}

export interface MintStudioConfig {
  title: string;
  series: EditionSeries;
  finish: MaterialFinish;
  supplyCap: number;
  refractionDepth: number; // 10 to 100
  baseRateSol: number;
  royaltyBps: number; // 0 to 1500
  publishMode: MintPublishMode;
  notes: string;
}

export interface MintEstimate {
  unitMintPriceSol: number;
  studioFeeSol: number;
  scarcityMultiplier: number;
  rarityScore: number;
  totalReserveSol: number;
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

export interface WalletCoreAsset {
  id: string;
  name: string;
  uri: string;
  imageUrl?: string;
  collectionAddress?: string;
  royaltyBps?: number;
  interfaceType: string;
}
