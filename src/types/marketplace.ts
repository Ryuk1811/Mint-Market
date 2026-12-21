import type { LazyMintMetadata, LazyMintVoucher } from '../lib/lazyMintVoucher';

export type NavTabId =
  | 'home'
  | 'docs'
  | 'insights'
  | 'mint-market'
  | 'mint-machine'
  | 'portfolio';

export type NftType =
  | 'Art'
  | 'Photo'
  | 'Meme'
  | 'Meta'
  | 'Aesthetic'
  | 'Random'
  | 'Generative'
  | '3D'
  | 'Pixel'
  | 'Collectible'
  | 'Animated'
  | 'Illustration'
  | 'Glitch'
  | 'Text'
  | 'Pop Culture'
  | 'Steampunk';

export type ProtocolNetwork = 'solana';

export type AllowedMediaMime = 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif' | 'image/svg+xml' | 'model/gltf-binary';

export type AspectHint = '4:3' | '3:4' | '1:1';

export type ListingMode = 'lazy-voucher' | 'on-chain';
export type ListingStatus = 'listed' | 'settling' | 'minted' | 'cancelled';
export type MintPublishMode = 'mintmarket-listing' | 'self-mint';
export type StorageState =
  | 'active_r2'
  | 'purged_sold'
  | 'purged_cancelled'
  | 'uncompressed_seed';

export interface CustomMetadataTrait {
  trait_type: string;
  value: string;
}

export interface UploadedMediaAsset {
  url: string;
  mimeType: AllowedMediaMime;
  byteSize: number;
  width: number;
  height: number;
  aspectRatioLabel: string;
  aspectHint: AspectHint;
  fileName: string;
  objectKey?: string;
  storageBucket?: string;
  rawBytes?: number;
  storedBytes?: number;
  compressionCodec?: 'gzip' | 'none';
  savingsPercent?: number;
  sha256?: string;
  dataBase64?: string;
  localBlobUrl?: string;
  draftMediaId?: string;
}

export interface MarketplaceEdition {
  id: string;
  code: string;
  title: string;
  nftType: NftType;
  craftedBy: string;
  sidenote: string;
  protocol: ProtocolNetwork;
  beneficiaryAddress: string;
  priceSol: number;
  supplyCap: 1;
  royaltyBps: 0;
  publishedAtIso: string;
  publishedAtLabel: string;
  imageUrl: string;
  imageMimeType?: AllowedMediaMime;
  imageWidth?: number;
  imageHeight?: number;
  aspect: AspectHint;
  optionalSymbol?: string;
  externalUrl?: string;
  attributes?: CustomMetadataTrait[];
  curatorScore?: number;
  listingMode: ListingMode;
  status: ListingStatus;
  featuredOnShelf?: boolean;
  creatorPubkey?: string;
  creatorUid?: string;
  metadataUri?: string;
  metadataPayload?: LazyMintMetadata;
  voucher?: LazyMintVoucher;
  creatorSignatureBase58?: string;
  mintedAssetAddress?: string;
  mintTxSignature?: string;
  buyerPubkey?: string;
  storageBucket?: string;
  mediaObjectKey?: string;
  metadataObjectKey?: string;
  storageState?: StorageState;
  rawBytes?: number;
  storedBytes?: number;
  compressionCodec?: 'gzip' | 'none';
  savingsPercent?: number;
  sha256?: string;
  originPointerMemo?: string;
  permanentImageUri?: string;
  permanentMetadataUri?: string;
  purgedAtIso?: string;
  slug?: string;
  creatorSlug?: string;
  updatedAtIso?: string;
  artworkMarkerPubkey?: string;
  listingMarkerPubkey?: string;
  netPlatformFeeLamports?: number;
  selfMintOverheadLamports?: number;
}

export interface CreatorProfile {
  uid: string;
  slug: string;
  displayName: string;
  bio: string;
  walletAddress?: string;
  websiteUrl?: string;
  twitterHandle?: string;
  isPublic: boolean;
  createdAtIso?: string;
  updatedAtIso?: string;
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
  /** Classifies this event as an NFT mint (Metaplex Core 1-of-1) vs token transfer */
  nftMint?: boolean;
  stage: AtomicEventStage;
  editionTitle: string;
  editionCode: string;
  amountSol: number;
  lamports: number;
  /** Creator payout after platform fee (91.9% of listing price) */
  creatorPayoutLamports?: number;
  /** Platform treasury fee (8.1% of listing price) */
  platformFeeLamports?: number;
  /** Network gas + priority fees paid */
  gasFeeLamports?: number;
  /** Total lamports involved in the atomic transaction */
  totalLamports?: number;
  walletAddress: string;
  detail: string;
  txSignature?: string;
  assetAddress?: string;
  platformName?: 'Mint Market';
  platformLogoUrl?: string;
  timestampIso: string;
  timestampLabel: string;
  network?: 'mainnet-beta' | 'devnet';
  rpcTier?: number;
}

export interface ActivityEntry {
  id: string;
  action: 'Minted' | 'Acquired' | 'Listed' | 'Verified' | 'Cancelled';
  editionTitle: string;
  editionCode: string;
  amountSol: number;
  timestampLabel: string;
  txSignature?: string;
  assetAddress?: string;
}

export interface MintStudioConfig {
  name: string;
  craftedBy: string;
  nftType: NftType;
  sidenote: string;
  protocol: ProtocolNetwork;
  beneficiaryAddress: string;
  priceSol: number;
  publishMode: MintPublishMode;
  symbol: string;
  externalUrl: string;
  customTraits: CustomMetadataTrait[];
  uploadedMedia: UploadedMediaAsset | null;
}

export type DocsGroupId =
  | 'Platform & Economics'
  | 'Guides & Comparisons'
  | 'Core Legal Policies'
  | 'Regulatory & Compliance'
  | 'Trust & Verification'
  | 'Security & Operations';

export interface DocsSectionPage {
  id: string;
  number: string;
  group: DocsGroupId;
  title: string;
  shortLabel: string;
  subtitle: string;
  updatedLabel: string;
  readTimeLabel: string;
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

export type InsightCategory =
  | 'Comparisons'
  | 'Collector Guides'
  | 'Artist Guides'
  | 'Architecture & Security'
  | 'Medium Spotlights';

export interface InsightFaqItem {
  question: string;
  answer: string;
}

export interface InsightArticle {
  slug: string;
  number: string;
  category: InsightCategory;
  title: string;
  seoTitle: string;
  subtitle: string;
  description: string;
  directAnswer: string;
  publishedIso: string;
  updatedIso: string;
  updatedLabel: string;
  readTimeLabel: string;
  featured?: boolean;
  keywords: readonly string[];
  relatedMediums: readonly NftType[];
  relatedDocs: readonly string[];
  relatedInsights: readonly string[];
  faqs: readonly InsightFaqItem[];
  markdownSource: string;
}
