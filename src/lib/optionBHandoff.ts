/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Shared Edge- & Node-compatible R2 Staging Key Extractor + Post-Purge
 * Origin Provenance Pointer builder.
 */

import type { LazyMintMetadata } from './lazyMintVoucher';
import { CANONICAL_SITE_ORIGIN, normalizeCanonicalSiteOrigin } from './ipfsR2Archive';

export interface OriginPointerRecord {
  listingId: string;
  name: string;
  symbol: string;
  craftedBy: string;
  nftType: string;
  beneficiaryAddress: string;
  originSite: string;
  sha256?: string;
  storageState: 'active_r2' | 'purged_sold' | 'purged_cancelled';
  txSignature?: string;
  mintedAssetAddress?: string;
  permanentImageUri?: string;
  permanentMetadataUri?: string;
  purgedAtIso?: string;
  /** Original media MIME type (e.g. model/gltf-binary) so purged pointers stay accurate. */
  imageMimeType?: string;
}

export function extractR2KeyFromUrl(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = url.startsWith('http')
      ? new URL(url)
      : new URL(url, CANONICAL_SITE_ORIGIN);
    const keyParam = parsed.searchParams.get('key');
    if (keyParam && /^[a-zA-Z0-9/_.-]+$/.test(keyParam) && !keyParam.includes('..')) {
      return keyParam.replace(/^\/+/, '');
    }
    const mediaMatch = parsed.pathname.match(
      /\/api\/media\/([a-zA-Z0-9-]+\.(?:png|jpg|webp|gif|svg|glb))$/
    );
    if (mediaMatch?.[1]) {
      return `media/${mediaMatch[1]}`;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Builds canonical Origin Provenance Pointer JSON for historical /api/metadata?id=... queries
 * when staging objects have been purged post-sale (backed permanently by /ipfs/<cid>) or post-cancellation.
 */
export function buildPurgedOriginPointerMetadata(record: OriginPointerRecord): LazyMintMetadata {
  const cleanSite = normalizeCanonicalSiteOrigin(record.originSite);
  const sealParams = new URLSearchParams({
    n: record.name.slice(0, 32),
    t: record.nftType,
    id: record.listingId,
  });
  const provenanceSealUrl =
    record.permanentImageUri || `${cleanSite}/api/provenance-seal.svg?${sealParams.toString()}`;

  const isGlb = record.imageMimeType === 'model/gltf-binary';
  const ALLOWED_FILE_TYPES = [
    'image/png',
    'image/jpeg',
    'image/webp',
    'image/gif',
    'image/svg+xml',
    'model/gltf-binary',
  ] as const;
  type AllowedFileType = (typeof ALLOWED_FILE_TYPES)[number];
  const rawFileType = record.permanentImageUri
    ? (record.imageMimeType || 'image/png')
    : 'image/svg+xml';
  const purgedFileType: AllowedFileType = (ALLOWED_FILE_TYPES as readonly string[]).includes(
    rawFileType
  )
    ? (rawFileType as AllowedFileType)
    : 'image/png';
  const purgedCategory: 'image' | 'vr' = isGlb ? 'vr' : 'image';

  return {
    name: record.name.slice(0, 32),
    symbol: (record.symbol || 'MM1').slice(0, 10),
    description:
      record.storageState === 'purged_sold'
        ? `Originated on Mint Market (${cleanSite}). This 1-of-1 Solana artwork settled permanently with archived provenance metadata.`
        : `Originated on Mint Market (${cleanSite}). This 1-of-1 listing was cancelled by its creator and removed from Mint Market.`,
    image: provenanceSealUrl,
    external_url: cleanSite,
    origin_provenance: {
      platform: 'Mint Market',
      site: cleanSite,
      listing_id: record.listingId,
      protocol: 'solana',
      supply: '1 of 1',
      royalty: '0%',
      ...(record.sha256 ? { sha256: record.sha256 } : {}),
      storage_state: record.storageState,
      ...(record.txSignature ? { tx_signature: record.txSignature } : {}),
      ...(record.mintedAssetAddress ? { asset_address: record.mintedAssetAddress } : {}),
      ...(record.permanentImageUri ? { permanent_image_uri: record.permanentImageUri } : {}),
    },
    attributes: [
      { trait_type: 'Origin Platform', value: 'Mint Market' },
      { trait_type: 'Originated Site', value: cleanSite },
      { trait_type: 'Type', value: record.nftType },
      { trait_type: 'Crafted By', value: record.craftedBy },
      { trait_type: 'Supply', value: '1 of 1' },
      { trait_type: 'Protocol', value: 'Solana' },
      { trait_type: 'Royalty', value: '0%' },
      { trait_type: 'Storage State', value: record.storageState },
      ...(record.sha256 ? [{ trait_type: 'SHA-256 Digest', value: record.sha256 }] : []),
    ],
    properties: {
      category: purgedCategory,
      files: [
        {
          uri: provenanceSealUrl,
          type: purgedFileType,
        },
      ],
      creators: [{ address: record.beneficiaryAddress, share: 100 }],
    },
  };
}

export function buildProvenanceSealSvg(params: {
  name: string;
  nftType: string;
  listingId: string;
  site: string;
}): string {
  const esc = (v: string) =>
    v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800" viewBox="0 0 800 800">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#E8D8C3"/>
      <stop offset="55%" stop-color="#98E2C6"/>
      <stop offset="100%" stop-color="#D81B80"/>
    </linearGradient>
  </defs>
  <rect width="800" height="800" fill="url(#bg)"/>
  <rect x="48" y="48" width="704" height="704" rx="36" fill="#FFF8EE" fill-opacity="0.82" stroke="#1F1916" stroke-width="3"/>
  <text x="88" y="136" font-family="monospace" font-size="24" font-weight="bold" fill="#D81B80">MINT MARKET · VERIFIED 1 OF 1</text>
  <text x="88" y="230" font-family="sans-serif" font-size="44" font-weight="bold" fill="#1F1916">${esc(params.name.slice(0, 28))}</text>
  <text x="88" y="295" font-family="monospace" font-size="22" fill="#4B4039">TYPE: ${esc(params.nftType)} · 1 OF 1 · 0% ROYALTY</text>
  <text x="88" y="440" font-family="monospace" font-size="20" fill="#1F1916">SITE: ${esc(params.site.slice(0, 48))}</text>
  <text x="88" y="490" font-family="monospace" font-size="18" fill="#4B4039">ID: ${esc(params.listingId.slice(0, 40))}</text>
  <text x="88" y="672" font-family="monospace" font-size="18" fill="#4B4039">PERMANENT SOLANA PROVENANCE RECORD</text>
</svg>`;
}
