import type { NftType } from '../types/marketplace';

export interface NftTypeMetadata {
  id: NftType;
  label: string;
  indicatorHex: string;
  borderHex?: string;
  tagline: string;
}

export const NFT_TYPES: readonly NftTypeMetadata[] = [
  {
    id: 'Art',
    label: 'Art',
    indicatorHex: '#D81B80',
    tagline: 'Original 1-of-1 visual artwork and illustration',
  },
  {
    id: 'Photo',
    label: 'Photo',
    indicatorHex: '#0F766E',
    tagline: 'High-resolution photography and archival stills',
  },
  {
    id: 'Meme',
    label: 'Meme',
    indicatorHex: '#EA580C',
    tagline: 'Internet culture, satire, and viral graphics',
  },
  {
    id: 'Meta',
    label: 'Meta',
    indicatorHex: '#4338CA',
    tagline: 'Conceptual, on-chain, and protocol-native pieces',
  },
  {
    id: 'Aesthetic',
    label: 'Aesthetic',
    indicatorHex: '#98E2C6',
    borderHex: '#1F1916',
    tagline: 'Atmospheric studies, glass optics, and mood compositions',
  },
  {
    id: 'Random',
    label: 'Random',
    indicatorHex: '#B45309',
    tagline: 'Unclassified experiments and serendipitous drops',
  },
  {
    id: 'Generative',
    label: 'Generative',
    indicatorHex: '#0284C7',
    tagline: 'Algorithmic code outputs and procedural systems',
  },
  {
    id: '3D',
    label: '3D',
    indicatorHex: '#7E22CE',
    tagline: 'Sculptural renders, CGI forms, and spatial studies',
  },
  {
    id: 'Pixel',
    label: 'Pixel',
    indicatorHex: '#15803D',
    tagline: 'Crisp pixel-grid sprites and retro digital craft',
  },
  {
    id: 'Collectible',
    label: 'Collectible',
    indicatorHex: '#1F1916',
    tagline: 'Curated one-of-one vault artifacts and memorabilia',
  },
] as const;

const NFT_TYPE_MAP = new Map<NftType, NftTypeMetadata>(
  NFT_TYPES.map((item) => [item.id, item])
);

export function getNftTypeMeta(type: NftType): NftTypeMetadata {
  return NFT_TYPE_MAP.get(type) ?? NFT_TYPES[0];
}
