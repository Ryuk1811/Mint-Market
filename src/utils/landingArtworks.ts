import { NFT_TYPES } from '../lib/nftTypes';
import {
  DEFAULT_MARKETPLACE_FEE_BPS,
  MIN_LISTING_PRICE_SOL,
  SELF_MINT_TOTAL_SOL,
} from '../lib/solanaConfig';
import type { NftType } from '../types/marketplace';

export interface LandingNftArtwork {
  id: string;
  code: string;
  title: string;
  creator: string;
  nftType: NftType;
  priceSol: number;
  imageUrl: string;
  aspect: '1:1' | '3:4';
  width: number;
  height: number;
  role: 'stack' | 'falling';
  stackPose?: {
    leftPct: number;
    bottomPct: number;
    rotateDeg: number;
    scale: number;
    zIndex: number;
  };
  fallPose?: {
    leftPct: number;
    startXPct: number;
    endXPct: number;
    startRotateDeg: number;
    midRotateDeg: number;
    endRotateDeg: number;
    scale: number;
    durationSec: number;
    delaySec: number;
    zIndex: number;
  };
}

export const AUTHENTIC_NFT_IMAGES = {
  monkeyBananaMeme: '/assets/nft_monkey_banana_clean.webp', // Meme (802x1036)
  dogMonocleArt: '/assets/nft_dog_monocle_clean.png', // Collectible (897x873)
  abstractGeometric: '/assets/nft_abstract_geometric_clean.png', // Generative (600x600)
  pixelDragon: '/assets/nft_pixel_dragon_clean.webp', // Pixel (322x242)
  pixelBurger: '/assets/nft_pixel_burger_clean.png', // Pixel (720x560)
  abstractMosaic: '/assets/nft_abstract_mosaic_clean.webp', // Aesthetic (766x725)
  cubistPortrait: '/assets/nft_cubist_portrait_clean.webp', // Art (1047x1143)
  tigerFloral: '/assets/nft_tiger_floral_clean.webp', // Collectible (714x970)
  botanicalLines: '/assets/nft_botanical_lines_clean.png', // Aesthetic (610x973)
  coolTroll: '/assets/nft_cool_troll_clean.png', // Meme (1787x1424)
  watercolorBrain: '/assets/nft_watercolor_brain_clean.webp', // Generative (525x700)
  animeStrike: '/assets/nft_anime_strike_clean.png', // Meta (731x918)

  // Legacy aliases for backward compatibility across marketplace catalog items
  cyberCollectorPfp: '/assets/nft_monkey_banana_clean.webp',
  chromeDesignerToy: '/assets/nft_dog_monocle_clean.png',
  popStreetMascot: '/assets/nft_cool_troll_clean.png',
  glitchRelicCard: '/assets/nft_abstract_geometric_clean.png',
  astralCollagePrint: '/assets/nft_botanical_lines_clean.png',
  voxelCitadelDrop: '/assets/nft_tiger_floral_clean.webp',
  pixelPunkPortrait: '/assets/nft_pixel_dragon_clean.webp',
  mechaKitsuneAvatar: '/assets/nft_cubist_portrait_clean.webp',
  coolCatDj: '/assets/nft_pixel_burger_clean.png',
  vinylFrogWizard: '/assets/nft_anime_strike_clean.png',
  vaporwaveStatueDrop: '/assets/nft_abstract_mosaic_clean.webp',
  astroApeCollectible: '/assets/nft_watercolor_brain_clean.webp',
} as const;

export const GENERATED_NFT_IMAGES = AUTHENTIC_NFT_IMAGES;

/**
 * 12 authentic 1-of-1 NFT collectible artworks:
 * - 6 arranged in the resting waterfall pile
 * - 6 cascading gently down onto the stack
 */
export const LANDING_NFT_COLLECTION: readonly LandingNftArtwork[] = [
  // ── Resting Stack Base (6 staggered NFT works) ──
  {
    id: 'lnft-stack-1',
    code: 'MM-101',
    title: 'Bananini Ape Sculpture',
    creator: 'Mint Market',
    nftType: 'Meme',
    priceSol: 2.4,
    imageUrl: AUTHENTIC_NFT_IMAGES.monkeyBananaMeme,
    aspect: '3:4',
    width: 802,
    height: 1036,
    role: 'stack',
    stackPose: { leftPct: 6, bottomPct: 7, rotateDeg: -11, scale: 0.94, zIndex: 3 },
  },
  {
    id: 'lnft-stack-2',
    code: 'MM-102',
    title: 'Sir Jake Monocle',
    creator: 'Mint Market',
    nftType: 'Collectible',
    priceSol: 3.1,
    imageUrl: AUTHENTIC_NFT_IMAGES.dogMonocleArt,
    aspect: '1:1',
    width: 897,
    height: 873,
    role: 'stack',
    stackPose: { leftPct: 33, bottomPct: 4, rotateDeg: 7, scale: 0.98, zIndex: 5 },
  },
  {
    id: 'lnft-stack-3',
    code: 'MM-103',
    title: 'Pixel Ember Dragon',
    creator: 'Mint Market',
    nftType: 'Pixel',
    priceSol: 1.5,
    imageUrl: AUTHENTIC_NFT_IMAGES.pixelDragon,
    aspect: '1:1',
    width: 322,
    height: 242,
    role: 'stack',
    stackPose: { leftPct: 57, bottomPct: 9, rotateDeg: 13, scale: 0.9, zIndex: 2 },
  },
  {
    id: 'lnft-stack-4',
    code: 'MM-104',
    title: 'Coral Mosaic Fields',
    creator: 'Mint Market',
    nftType: 'Aesthetic',
    priceSol: 2.25,
    imageUrl: AUTHENTIC_NFT_IMAGES.abstractMosaic,
    aspect: '1:1',
    width: 766,
    height: 725,
    role: 'stack',
    stackPose: { leftPct: 19, bottomPct: 15, rotateDeg: -5, scale: 0.92, zIndex: 4 },
  },
  {
    id: 'lnft-stack-5',
    code: 'MM-105',
    title: 'Cubist Gentleman #08',
    creator: 'Mint Market',
    nftType: 'Art',
    priceSol: 2.75,
    imageUrl: AUTHENTIC_NFT_IMAGES.cubistPortrait,
    aspect: '3:4',
    width: 1047,
    height: 1143,
    role: 'stack',
    stackPose: { leftPct: 44, bottomPct: 16, rotateDeg: -8, scale: 0.95, zIndex: 6 },
  },
  {
    id: 'lnft-stack-6',
    code: 'MM-106',
    title: 'Floral Bengal Tiger',
    creator: 'Mint Market',
    nftType: 'Collectible',
    priceSol: 1.85,
    imageUrl: AUTHENTIC_NFT_IMAGES.tigerFloral,
    aspect: '3:4',
    width: 714,
    height: 970,
    role: 'stack',
    stackPose: { leftPct: 26, bottomPct: 2, rotateDeg: 3, scale: 0.9, zIndex: 1 },
  },

  // ── Falling Waterfall Stream (6 cascading NFT works) ──
  {
    id: 'lnft-fall-1',
    code: 'MM-107',
    title: 'Pixel Kawaii Burger',
    creator: 'Mint Market',
    nftType: 'Pixel',
    priceSol: 1.65,
    imageUrl: AUTHENTIC_NFT_IMAGES.pixelBurger,
    aspect: '1:1',
    width: 720,
    height: 560,
    role: 'falling',
    fallPose: {
      leftPct: 11,
      startXPct: -14,
      endXPct: 12,
      startRotateDeg: -22,
      midRotateDeg: 6,
      endRotateDeg: -9,
      scale: 0.92,
      durationSec: 7.4,
      delaySec: 0,
      zIndex: 9,
    },
  },
  {
    id: 'lnft-fall-2',
    code: 'MM-108',
    title: 'Bauhaus Prism Grid',
    creator: 'Mint Market',
    nftType: 'Generative',
    priceSol: 2.9,
    imageUrl: AUTHENTIC_NFT_IMAGES.abstractGeometric,
    aspect: '1:1',
    width: 600,
    height: 600,
    role: 'falling',
    fallPose: {
      leftPct: 48,
      startXPct: 16,
      endXPct: -10,
      startRotateDeg: 19,
      midRotateDeg: -8,
      endRotateDeg: 7,
      scale: 0.88,
      durationSec: 8.1,
      delaySec: -2.6,
      zIndex: 10,
    },
  },
  {
    id: 'lnft-fall-3',
    code: 'MM-109',
    title: 'Botanical Ink Flow',
    creator: 'Mint Market',
    nftType: 'Aesthetic',
    priceSol: 2.2,
    imageUrl: AUTHENTIC_NFT_IMAGES.botanicalLines,
    aspect: '3:4',
    width: 610,
    height: 973,
    role: 'falling',
    fallPose: {
      leftPct: 29,
      startXPct: -8,
      endXPct: 18,
      startRotateDeg: 14,
      midRotateDeg: -5,
      endRotateDeg: 11,
      scale: 0.9,
      durationSec: 7.8,
      delaySec: -5.1,
      zIndex: 8,
    },
  },
  {
    id: 'lnft-fall-4',
    code: 'MM-110',
    title: 'Deal With It Troll',
    creator: 'Mint Market',
    nftType: 'Meme',
    priceSol: 1.75,
    imageUrl: AUTHENTIC_NFT_IMAGES.coolTroll,
    aspect: '1:1',
    width: 1787,
    height: 1424,
    role: 'falling',
    fallPose: {
      leftPct: 56,
      startXPct: 8,
      endXPct: -16,
      startRotateDeg: -16,
      midRotateDeg: 9,
      endRotateDeg: -6,
      scale: 0.86,
      durationSec: 8.5,
      delaySec: -1.4,
      zIndex: 11,
    },
  },
  {
    id: 'lnft-fall-5',
    code: 'MM-111',
    title: 'Watercolor Synapse',
    creator: 'Mint Market',
    nftType: 'Generative',
    priceSol: 2.45,
    imageUrl: AUTHENTIC_NFT_IMAGES.watercolorBrain,
    aspect: '3:4',
    width: 525,
    height: 700,
    role: 'falling',
    fallPose: {
      leftPct: 16,
      startXPct: 18,
      endXPct: -6,
      startRotateDeg: -12,
      midRotateDeg: -18,
      endRotateDeg: 5,
      scale: 0.85,
      durationSec: 7.2,
      delaySec: -3.9,
      zIndex: 7,
    },
  },
  {
    id: 'lnft-fall-6',
    code: 'MM-112',
    title: 'Isagi Meta Vision',
    creator: 'Mint Market',
    nftType: 'Meta',
    priceSol: 3.4,
    imageUrl: AUTHENTIC_NFT_IMAGES.animeStrike,
    aspect: '3:4',
    width: 731,
    height: 918,
    role: 'falling',
    fallPose: {
      leftPct: 37,
      startXPct: -12,
      endXPct: 10,
      startRotateDeg: 17,
      midRotateDeg: 4,
      endRotateDeg: -10,
      scale: 0.91,
      durationSec: 8.0,
      delaySec: -6.3,
      zIndex: 12,
    },
  },
] as const;

export interface LandingPricingConstants {
  minListingSol: number;
  platformFeePercent: number;
  creatorKeepPercent: number;
  selfMintTotalSol: number;
  categoryCount: number;
  supplyCap: number;
  royaltyPercent: number;
}

export function getLandingPricingConstants(): LandingPricingConstants {
  const platformFeePercent = Number((DEFAULT_MARKETPLACE_FEE_BPS / 100).toFixed(1));
  const creatorKeepPercent = Number((100 - platformFeePercent).toFixed(1));
  return {
    minListingSol: MIN_LISTING_PRICE_SOL,
    platformFeePercent,
    creatorKeepPercent,
    selfMintTotalSol: SELF_MINT_TOTAL_SOL,
    categoryCount: NFT_TYPES.length,
    supplyCap: 1,
    royaltyPercent: 0,
  };
}
