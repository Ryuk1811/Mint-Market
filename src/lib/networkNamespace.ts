/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Single source of truth for Mint Market's dual-network (Mainnet / Devnet)
 * isolation on the same domain (`https://mintmarket.org`).
 *
 * Pure, Edge- and browser-safe (zero Node built-ins or heavy SDK imports).
 *
 * Isolation guarantees:
 *   - Firestore collections: `lazy_listings` vs `devnet_lazy_listings`,
 *     `self_mints` vs `devnet_self_mints`, `atomic_events` vs `devnet_atomic_events`.
 *   - Cloudflare R2 prefixes: `media/` vs `devnet/media/`, `metadata/` vs
 *     `devnet/metadata/`, `ipfs/` vs `devnet/ipfs/`, `seo-cache/` vs `seo-cache/devnet/`.
 *   - Deterministic marker seeds: V1 unchanged for Mainnet; V2 (`devnet:`) for Devnet.
 *   - Genesis hashes verified before signing so wallet/RPC mismatch is caught pre-flight.
 */

export type SolanaNetworkId = 'mainnet-beta' | 'devnet';

export const SOLANA_MAINNET_GENESIS_HASH =
  '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d' as const;
export const SOLANA_DEVNET_GENESIS_HASH =
  'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG' as const;

export function normalizeSolanaNetwork(
  raw?: string | string[] | null
): SolanaNetworkId {
  const val = Array.isArray(raw) ? raw[0] : raw;
  return typeof val === 'string' && val.trim().toLowerCase() === 'devnet'
    ? 'devnet'
    : 'mainnet-beta';
}

export function getExpectedGenesisHash(network: SolanaNetworkId): string {
  return network === 'devnet'
    ? SOLANA_DEVNET_GENESIS_HASH
    : SOLANA_MAINNET_GENESIS_HASH;
}

export function getNetworkDisplayLabel(network: SolanaNetworkId): string {
  return network === 'devnet' ? 'Solana Devnet' : 'Solana Mainnet';
}

export function getMinPriceSolForNetwork(network: SolanaNetworkId): number {
  return network === 'devnet' ? 0 : 1.0;
}

export function getMinLamportsForNetwork(network: SolanaNetworkId): number {
  return network === 'devnet' ? 0 : 1_000_000_000;
}

export interface FirestoreCollectionNames {
  listings: 'lazy_listings' | 'devnet_lazy_listings';
  selfMints: 'self_mints' | 'devnet_self_mints';
  atomicEvents: 'atomic_events' | 'devnet_atomic_events';
}

export function getFirestoreCollections(
  network: SolanaNetworkId
): FirestoreCollectionNames {
  if (network === 'devnet') {
    return {
      listings: 'devnet_lazy_listings',
      selfMints: 'devnet_self_mints',
      atomicEvents: 'devnet_atomic_events',
    };
  }
  return {
    listings: 'lazy_listings',
    selfMints: 'self_mints',
    atomicEvents: 'atomic_events',
  };
}

export interface R2NetworkNamespace {
  mediaPrefix: 'media' | 'devnet/media';
  metadataPrefix: 'metadata' | 'devnet/metadata';
  ipfsPrefix: 'ipfs' | 'devnet/ipfs';
  ipfsPathPrefix: '/ipfs' | '/ipfs/devnet';
  catalogCacheKey: 'seo-cache/catalog.json' | 'seo-cache/devnet/catalog.json';
  cancelledIdsCacheKey:
    | 'seo-cache/cancelled-ids.json'
    | 'seo-cache/devnet/cancelled-ids.json';
}

export function getR2Namespace(network: SolanaNetworkId): R2NetworkNamespace {
  if (network === 'devnet') {
    return {
      mediaPrefix: 'devnet/media',
      metadataPrefix: 'devnet/metadata',
      ipfsPrefix: 'devnet/ipfs',
      ipfsPathPrefix: '/ipfs/devnet',
      catalogCacheKey: 'seo-cache/devnet/catalog.json',
      cancelledIdsCacheKey: 'seo-cache/devnet/cancelled-ids.json',
    };
  }
  return {
    mediaPrefix: 'media',
    metadataPrefix: 'metadata',
    ipfsPrefix: 'ipfs',
    ipfsPathPrefix: '/ipfs',
    catalogCacheKey: 'seo-cache/catalog.json',
    cancelledIdsCacheKey: 'seo-cache/cancelled-ids.json',
  };
}

export function buildMediaObjectKey(
  id: string,
  ext: string,
  network: SolanaNetworkId
): string {
  return `${getR2Namespace(network).mediaPrefix}/${id}.${ext}`;
}

export function buildMetadataObjectKey(
  id: string,
  network: SolanaNetworkId
): string {
  return `${getR2Namespace(network).metadataPrefix}/${id}.json`;
}

export function buildIpfsObjectKey(
  cid: string,
  network: SolanaNetworkId
): string {
  return `${getR2Namespace(network).ipfsPrefix}/${cid}`;
}

export function buildIpfsPublicUri(
  origin: string,
  cid: string,
  network: SolanaNetworkId
): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  return `${cleanOrigin}${getR2Namespace(network).ipfsPathPrefix}/${cid}`;
}

export function detectNetworkFromR2Key(key?: string | null): SolanaNetworkId {
  return typeof key === 'string' && key.trim().startsWith('devnet/')
    ? 'devnet'
    : 'mainnet-beta';
}

export function detectNetworkFromIpfsUri(uri?: string | null): SolanaNetworkId {
  if (!uri) return 'mainnet-beta';
  try {
    const parsed = new URL(uri);
    return parsed.pathname.startsWith('/ipfs/devnet/') ? 'devnet' : 'mainnet-beta';
  } catch {
    return uri.includes('/ipfs/devnet/') ? 'devnet' : 'mainnet-beta';
  }
}
