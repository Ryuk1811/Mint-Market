/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Connection, LAMPORTS_PER_SOL, PublicKey } from '@solana/web3.js';
import type { WalletCoreAsset } from '../types/marketplace';
import { DEFAULT_MAINNET_RPC_URL, resolveMainnetRpcUrl } from './solanaConfig';
import { getDevnetMode } from './devnetState';

export type RpcProviderMode = 'helius-proxy' | 'helius-direct' | 'custom-mainnet' | 'mainnet-fallback';

export interface RpcStatusInfo {
  endpoint: string;
  mode: RpcProviderMode;
  label: string;
  heliusActive: boolean;
}

export interface HealthProbeResponse {
  ok?: boolean;
  heliusConfigured?: boolean;
  solanaRpcConfigured?: boolean;
  d1Configured?: boolean;
  r2BindingConfigured?: boolean;
  r2S3Configured?: boolean;
}

export async function probeHeliusProxy(): Promise<RpcStatusInfo> {
  // 1. Explicit Vite build-time Helius or custom Mainnet RPC URL
  const envRpc =
    typeof import.meta !== 'undefined' && import.meta.env
      ? (import.meta.env.VITE_SOLANA_RPC_URL as string | undefined)
      : undefined;

  if (envRpc && envRpc.trim()) {
    const clean = resolveMainnetRpcUrl(envRpc);
    const isHelius = clean.toLowerCase().includes('helius');
    return {
      endpoint: clean,
      mode: isHelius ? 'helius-direct' : 'custom-mainnet',
      label: isHelius ? 'Solana Fast Node' : 'Solana Network',
      heliusActive: isHelius,
    };
  }

  // 2. Check Mint Market API health endpoint
  if (typeof window !== 'undefined') {
    try {
      const resp = await fetch('/api/health', { cache: 'no-store' });
      const contentType = resp.headers.get('content-type') ?? '';
      if (resp.ok && contentType.includes('application/json')) {
        const data = (await resp.json()) as HealthProbeResponse;
        const proxyEndpoint = `${window.location.origin}/api/rpc`;
        if (data.heliusConfigured) {
          return {
            endpoint: proxyEndpoint,
            mode: 'helius-proxy',
            label: 'Solana Fast Node',
            heliusActive: true,
          };
        }
        return {
          endpoint: proxyEndpoint,
          mode: 'mainnet-fallback',
          label: 'Solana Network',
          heliusActive: false,
        };
      }
    } catch {
      // Fall through to public Solana endpoint
    }
  }

  return {
    endpoint: DEFAULT_MAINNET_RPC_URL,
    mode: 'mainnet-fallback',
    label: 'Solana Network',
    heliusActive: false,
  };
}

export function buildRpcStatusFromCustomUrl(rawUrl: string): RpcStatusInfo {
  const clean = resolveMainnetRpcUrl(rawUrl);
  const isHelius = clean.toLowerCase().includes('helius');
  return {
    endpoint: clean,
    mode: isHelius ? 'helius-direct' : 'custom-mainnet',
    label: isHelius ? 'Solana Fast Node' : 'Custom Solana Network',
    heliusActive: isHelius,
  };
}

async function rpcJsonCall<T>(
  endpoint: string,
  method: string,
  params: unknown
): Promise<T> {
  // Forward the active network so the server proxy routes to matching
  // mainnet/devnet endpoints across every provider tier.
  const networkHeader = getDevnetMode() ? 'devnet' : 'mainnet-beta';

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-MM-Network': networkHeader,
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: `mm-${Date.now()}`,
      method,
      params,
    }),
  });

  const contentType = response.headers.get('content-type') ?? '';
  if (!response.ok || !contentType.includes('application/json')) {
    throw new Error(`RPC HTTP ${response.status} from ${method}`);
  }

  const json = (await response.json()) as {
    result?: T;
    error?: { code?: number; message?: string };
  };
  if (json.error) {
    throw new Error(json.error.message ?? `RPC error ${json.error.code ?? ''}`);
  }
  if (json.result === undefined) {
    throw new Error(`Missing RPC result for ${method}`);
  }
  return json.result;
}

/**
 * Estimates priority fee in micro-lamports using Helius `getPriorityFeeEstimate`
 * when routed through Helius / `/api/rpc`, falling back to standard Solana
 * `getRecentPrioritizationFees` cleanly on standard RPC nodes.
 */
export async function estimateHeliusPriorityFee(
  connection: Connection,
  accountKeys: PublicKey[]
): Promise<number> {
  const endpoint = connection.rpcEndpoint;
  const keyStrings = accountKeys.map((k) => k.toBase58());

  try {
    const result = await rpcJsonCall<{ priorityFeeEstimate?: number }>(
      endpoint,
      'getPriorityFeeEstimate',
      [
        {
          accountKeys: keyStrings,
          options: { priorityLevel: 'High' },
        },
      ]
    );
    if (
      typeof result?.priorityFeeEstimate === 'number' &&
      Number.isFinite(result.priorityFeeEstimate) &&
      result.priorityFeeEstimate > 0
    ) {
      return Math.max(5_000, Math.min(300_000, Math.round(result.priorityFeeEstimate)));
    }
  } catch {
    // Non-Helius fallback node does not implement getPriorityFeeEstimate
  }

  try {
    const recentFees = await connection.getRecentPrioritizationFees({
      lockedWritableAccounts: accountKeys,
    });
    if (!recentFees.length) {
      return 10_000;
    }
    const sorted = recentFees
      .map((entry) => entry.prioritizationFee)
      .filter((fee) => Number.isFinite(fee) && fee >= 0)
      .sort((a, b) => a - b);
    if (!sorted.length) {
      return 10_000;
    }
    const p75 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.75))];
    return Math.max(5_000, Math.min(250_000, p75));
  } catch {
    return 10_000;
  }
}

interface HeliusDasAssetItem {
  id: string;
  interface?: string;
  content?: {
    json_uri?: string;
    metadata?: { name?: string };
    links?: { image?: string };
    files?: Array<{ uri?: string }>;
  };
  grouping?: Array<{ group_key?: string; group_value?: string }>;
  royalty?: { basis_points?: number };
}

/**
 * Queries Helius Digital Asset Standard (DAS) `getAssetsByOwner` for live
 * Metaplex Core NFTs and collectibles held by the connected Mainnet wallet.
 */
export async function fetchWalletCoreAssets(
  rpcEndpoint: string,
  ownerAddress: string
): Promise<{ assets: WalletCoreAsset[]; dasSupported: boolean }> {
  try {
    const result = await rpcJsonCall<{ items?: HeliusDasAssetItem[] }>(
      rpcEndpoint,
      'getAssetsByOwner',
      {
        ownerAddress,
        page: 1,
        limit: 40,
        displayOptions: {
          showCollectionMetadata: true,
        },
      }
    );

    const rawItems = Array.isArray(result?.items) ? result.items : [];
    const nftLike = rawItems.filter((item) => {
      const iface = (item.interface ?? '').toLowerCase();
      return (
        iface.includes('core') ||
        iface.includes('nft') ||
        iface.includes('programmable') ||
        iface === 'custom' ||
        Boolean(item.content?.json_uri)
      );
    });

    const assets: WalletCoreAsset[] = nftLike.map((item) => {
      const colGroup = item.grouping?.find((g) => g.group_key === 'collection');
      return {
        id: item.id,
        name: item.content?.metadata?.name?.trim() || `Solana Artwork ${item.id.slice(0, 6)}`,
        uri: item.content?.json_uri ?? '',
        imageUrl: item.content?.links?.image ?? item.content?.files?.[0]?.uri,
        collectionAddress: colGroup?.group_value,
        royaltyBps: item.royalty?.basis_points,
        interfaceType: item.interface ?? 'MplCoreAsset',
      };
    });

    return { assets, dasSupported: true };
  } catch {
    return { assets: [], dasSupported: false };
  }
}

export async function fetchWalletSolBalance(
  connection: Connection,
  publicKey: PublicKey
): Promise<number> {
  const lamports = await connection.getBalance(publicKey, 'confirmed');
  return lamports / LAMPORTS_PER_SOL;
}

export interface MultiExplorerItem {
  id: 'solana-explorer' | 'solscan' | 'solana-fm';
  name: string;
  shortLabel: string;
  url: string;
}

export interface MultiExplorerLinks {
  solanaExplorer: string;
  solscan: string;
  solanaFm: string;
  all: MultiExplorerItem[];
}

export function getMultiExplorerLinks(
  type: 'tx' | 'address',
  target: string
): MultiExplorerLinks {
  const clean = encodeURIComponent(target.trim());
  const cluster = getDevnetMode() ? '?cluster=devnet' : '';
  const solanaExplorer =
    type === 'tx'
      ? `https://explorer.solana.com/tx/${clean}${cluster}`
      : `https://explorer.solana.com/address/${clean}${cluster}`;
  const solscan =
    type === 'tx'
      ? `https://solscan.io/tx/${clean}${cluster}`
      : `https://solscan.io/account/${clean}${cluster}`;
  const solanaFm =
    type === 'tx'
      ? `https://solana.fm/tx/${clean}${cluster}`
      : `https://solana.fm/address/${clean}${cluster}`;

  return {
    solanaExplorer,
    solscan,
    solanaFm,
    all: [
      {
        id: 'solana-explorer',
        name: 'Solana Explorer',
        shortLabel: 'Explorer',
        url: solanaExplorer,
      },
      {
        id: 'solscan',
        name: 'Solscan',
        shortLabel: 'Solscan',
        url: solscan,
      },
      {
        id: 'solana-fm',
        name: 'SolanaFM',
        shortLabel: 'SolanaFM',
        url: solanaFm,
      },
    ],
  };
}

export function getSolanaExplorerTxUrl(signature: string): string {
  return getMultiExplorerLinks('tx', signature).solanaExplorer;
}

export function getSolanaExplorerAddressUrl(address: string): string {
  return getMultiExplorerLinks('address', address).solanaExplorer;
}

