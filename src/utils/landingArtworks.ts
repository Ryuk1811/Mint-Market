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
  cyberCollectorPfp: '/src/assets/images/nft_cyber_collector_pfp_1796634877726.jpg',
  chromeDesignerToy: '/src/assets/images/nft_chrome_designer_toy_1796634877385.jpg',
  popStreetMascot: '/src/assets/images/nft_pop_street_mascot_1796634877793.jpg',
  glitchRelicCard: '/src/assets/images/nft_glitch_relic_card_1796634877517.jpg',
  astralCollagePrint: '/src/assets/images/nft_astral_collage_print_1796634893041.jpg',
  voxelCitadelDrop: '/src/assets/images/nft_voxel_citadel_drop_1796634878796.jpg',
  pixelPunkPortrait: '/src/assets/images/nft_pixel_punk_portrait_1796640321421.jpg',
  mechaKitsuneAvatar: '/src/assets/images/nft_mecha_kitsune_avatar_1796640322156.jpg',
  coolCatDj: '/src/assets/images/nft_cool_cat_dj_1796640323303.jpg',
  vinylFrogWizard: '/src/assets/images/nft_vinyl_frog_wizard_1796640323750.jpg',
  vaporwaveStatueDrop: '/src/assets/images/nft_vaporwave_statue_drop_1796640323822.jpg',
  astroApeCollectible: '/src/assets/images/nft_astro_ape_collectible_1796640324721.jpg',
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
    title: 'Neon Visor Nomad',
    creator: 'Mint Market',
    nftType: 'Art',
    priceSol: 2.4,
    imageUrl: AUTHENTIC_NFT_IMAGES.cyberCollectorPfp,
    aspect: '1:1',
    width: 1024,
    height: 1024,
    role: 'stack',
    stackPose: { leftPct: 6, bottomPct: 7, rotateDeg: -11, scale: 0.94, zIndex: 3 },
  },
  {
    id: 'lnft-stack-2',
    code: 'MM-102',
    title: 'Chrome Hare 01',
    creator: 'Mint Market',
    nftType: '3D',
    priceSol: 3.1,
    imageUrl: AUTHENTIC_NFT_IMAGES.chromeDesignerToy,
    aspect: '1:1',
    width: 1024,
    height: 1024,
    role: 'stack',
    stackPose: { leftPct: 33, bottomPct: 4, rotateDeg: 7, scale: 0.98, zIndex: 5 },
  },
  {
    id: 'lnft-stack-3',
    code: 'MM-103',
    title: 'Cypher Punk #084',
    creator: 'Mint Market',
    nftType: 'Pixel',
    priceSol: 1.5,
    imageUrl: AUTHENTIC_NFT_IMAGES.pixelPunkPortrait,
    aspect: '1:1',
    width: 1024,
    height: 1024,
    role: 'stack',
    stackPose: { leftPct: 57, bottomPct: 9, rotateDeg: 13, scale: 0.9, zIndex: 2 },
  },
  {
    id: 'lnft-stack-4',
    code: 'MM-104',
    title: 'Vaporwave Bust #42',
    creator: 'Mint Market',
    nftType: 'Aesthetic',
    priceSol: 2.25,
    imageUrl: AUTHENTIC_NFT_IMAGES.vaporwaveStatueDrop,
    aspect: '3:4',
    width: 960,
    height: 1280,
    role: 'stack',
    stackPose: { leftPct: 19, bottomPct: 15, rotateDeg: -5, scale: 0.92, zIndex: 4 },
  },
  {
    id: 'lnft-stack-5',
    code: 'MM-105',
    title: 'Voxel Pagoda Isle',
    creator: 'Mint Market',
    nftType: 'Collectible',
    priceSol: 2.75,
    imageUrl: AUTHENTIC_NFT_IMAGES.voxelCitadelDrop,
    aspect: '1:1',
    width: 1024,
    height: 1024,
    role: 'stack',
    stackPose: { leftPct: 44, bottomPct: 16, rotateDeg: -8, scale: 0.95, zIndex: 6 },
  },
  {
    id: 'lnft-stack-6',
    code: 'MM-106',
    title: 'Wizard Frog #07',
    creator: 'Mint Market',
    nftType: '3D',
    priceSol: 1.85,
    imageUrl: AUTHENTIC_NFT_IMAGES.vinylFrogWizard,
    aspect: '1:1',
    width: 1024,
    height: 1024,
    role: 'stack',
    stackPose: { leftPct: 26, bottomPct: 2, rotateDeg: 3, scale: 0.9, zIndex: 1 },
  },

  // ── Falling Waterfall Stream (6 cascading NFT works) ──
  {
    id: 'lnft-fall-1',
    code: 'MM-107',
    title: 'Shiba Soundcheck',
    creator: 'Mint Market',
    nftType: 'Meme',
    priceSol: 1.65,
    imageUrl: AUTHENTIC_NFT_IMAGES.popStreetMascot,
    aspect: '1:1',
    width: 1024,
    height: 1024,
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
    title: 'Prism Monolith IX',
    creator: 'Mint Market',
    nftType: 'Meta',
    priceSol: 2.9,
    imageUrl: AUTHENTIC_NFT_IMAGES.glitchRelicCard,
    aspect: '3:4',
    width: 960,
    height: 1280,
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
    title: 'Astral Arch Risograph',
    creator: 'Mint Market',
    nftType: 'Art',
    priceSol: 2.2,
    imageUrl: AUTHENTIC_NFT_IMAGES.astralCollagePrint,
    aspect: '3:4',
    width: 960,
    height: 1280,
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
    title: 'Mint Cool Cat #19',
    creator: 'Mint Market',
    nftType: 'Collectible',
    priceSol: 1.75,
    imageUrl: AUTHENTIC_NFT_IMAGES.coolCatDj,
    aspect: '1:1',
    width: 1024,
    height: 1024,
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
    title: 'Kitsune Mask #512',
    creator: 'Mint Market',
    nftType: 'Art',
    priceSol: 2.45,
    imageUrl: AUTHENTIC_NFT_IMAGES.mechaKitsuneAvatar,
    aspect: '1:1',
    width: 1024,
    height: 1024,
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
    title: 'Astro Ape #88',
    creator: 'Mint Market',
    nftType: 'Collectible',
    priceSol: 3.4,
    imageUrl: AUTHENTIC_NFT_IMAGES.astroApeCollectible,
    aspect: '3:4',
    width: 960,
    height: 1280,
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
