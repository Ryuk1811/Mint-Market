/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Shared Edge- & Node-compatible Option B Pre-Purge Handoff + Post-Purge
 * Origin Provenance Pointer builder + Helius finality check.
 */

import { gzipDecompressBytes } from './compression';
import type { LazyMintMetadata } from './lazyMintVoucher';
import { getR2Object, type R2RuntimeEnv } from './r2Storage';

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
}

export function extractR2KeyFromUrl(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = url.startsWith('http') ? new URL(url) : new URL(url, 'https://mintmarket.pages.dev');
    const keyParam = parsed.searchParams.get('key');
    if (keyParam && /^[a-zA-Z0-9/_.-]+$/.test(keyParam) && !keyParam.includes('..')) {
      return keyParam.replace(/^\/+/, '');
    }
    const mediaMatch = parsed.pathname.match(/\/api\/media\/([a-zA-Z0-9-]+\.(?:png|jpg|svg))$/);
    if (mediaMatch?.[1]) {
      return `media/${mediaMatch[1]}`;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Builds canonical Option B Origin Provenance Pointer JSON served when a 1-of-1
 * has been purged from R2 (post-sale or post-cancellation), ensuring wallets and
 * indexers on Solana always resolve provenance pointing back to this Mint Market site.
 */
export function buildPurgedOriginPointerMetadata(record: OriginPointerRecord): LazyMintMetadata {
  const cleanSite = record.originSite.replace(/\/+$/, '') || 'https://mintmarket.pages.dev';
  const sealParams = new URLSearchParams({
    n: record.name.slice(0, 32),
    t: record.nftType,
    id: record.listingId,
  });
  const provenanceSealUrl =
    record.permanentImageUri || `${cleanSite}/api/provenance-seal.svg?${sealParams.toString()}`;

  return {
    name: record.name.slice(0, 32),
    symbol: (record.symbol || 'MM1').slice(0, 10),
    description:
      record.storageState === 'purged_sold'
        ? `Originated on Mint Market (${cleanSite}). This 1-of-1 Solana NFT was settled atomically on Mainnet-Beta and its temporary staging objects were purged per Option B lifecycle.`
        : `Originated on Mint Market (${cleanSite}). This 1-of-1 listing was cancelled by its creator and purged from staging storage.`,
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
      category: 'image',
      files: [
        {
          uri: provenanceSealUrl,
          type: record.permanentImageUri ? 'image/png' : 'image/svg+xml',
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
  <text x="88" y="136" font-family="monospace" font-size="24" font-weight="bold" fill="#D81B80">MINT MARKET · ORIGINATED ON-CHAIN</text>
  <text x="88" y="230" font-family="sans-serif" font-size="44" font-weight="bold" fill="#1F1916">${esc(params.name.slice(0, 28))}</text>
  <text x="88" y="295" font-family="monospace" font-size="22" fill="#4B4039">TYPE: ${esc(params.nftType)} · 1 OF 1 · 0% ROYALTY</text>
  <text x="88" y="440" font-family="monospace" font-size="20" fill="#1F1916">SITE: ${esc(params.site.slice(0, 48))}</text>
  <text x="88" y="490" font-family="monospace" font-size="18" fill="#4B4039">ID: ${esc(params.listingId.slice(0, 40))}</text>
  <text x="88" y="672" font-family="monospace" font-size="18" fill="#4B4039">STAGING STORAGE PURGED POST-SETTLEMENT · SOLANA MAINNET</text>
</svg>`;
}

/**
 * Optional IPFS Pinata handoff prior to Cloudflare R2 deletion when PINATA_JWT is configured.
 * Decompresses R2 object cleanly before pinning so IPFS receives standard un-gzipped media & JSON.
 */
export async function attemptPinataHandoffBeforePurge(params: {
  env: R2RuntimeEnv & { PINATA_JWT?: string };
  listingId: string;
  mediaKey: string | null;
  metadata: LazyMintMetadata;
}): Promise<{ permanentImageUri?: string; permanentMetadataUri?: string }> {
  const jwt = params.env.PINATA_JWT?.trim();
  if (!jwt) return {};

  try {
    let permanentImageUri: string | undefined;
    if (params.mediaKey) {
      const mediaObj = await getR2Object(params.env, params.mediaKey);
      if (mediaObj) {
        const rawBytes =
          mediaObj.contentEncoding === 'gzip'
            ? await gzipDecompressBytes(mediaObj.bytes)
            : mediaObj.bytes;
        const form = new FormData();
        const copy = new Uint8Array(rawBytes.byteLength);
        copy.set(rawBytes);
        const blob = new Blob([copy.buffer], { type: mediaObj.contentType });
        form.append('file', blob, `${params.listingId}.${params.mediaKey.split('.').pop() || 'bin'}`);
        const imgResp = await fetch('https://api.pinata.cloud/pinning/pinFileToIPFS', {
          method: 'POST',
          headers: { Authorization: `Bearer ${jwt}` },
          body: form,
        });
        if (imgResp.ok) {
          const imgJson = (await imgResp.json()) as { IpfsHash?: string };
          if (imgJson.IpfsHash) {
            permanentImageUri = `https://gateway.pinata.cloud/ipfs/${imgJson.IpfsHash}`;
          }
        }
      }
    }

    const updatedMeta: LazyMintMetadata = permanentImageUri
      ? {
          ...params.metadata,
          image: permanentImageUri,
          origin_provenance: params.metadata.origin_provenance
            ? {
                ...params.metadata.origin_provenance,
                permanent_image_uri: permanentImageUri,
                storage_state: 'purged_sold',
              }
            : undefined,
        }
      : params.metadata;

    const jsonResp = await fetch('https://api.pinata.cloud/pinning/pinJSONToIPFS', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${jwt}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        pinataContent: updatedMeta,
        pinataMetadata: { name: `mintmarket-${params.listingId}.json` },
      }),
    });
    if (jsonResp.ok) {
      const jsonOut = (await jsonResp.json()) as { IpfsHash?: string };
      if (jsonOut.IpfsHash) {
        return {
          permanentImageUri,
          permanentMetadataUri: `https://gateway.pinata.cloud/ipfs/${jsonOut.IpfsHash}`,
        };
      }
    }
    return { permanentImageUri };
  } catch {
    return {};
  }
}
