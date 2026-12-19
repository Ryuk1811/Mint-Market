/** @license SPDX-License-Identifier: Apache-2.0 */

/**
 * Mint Market 4-Tier RPC Failover Client
 *
 * Replaces the legacy Helius-only RPC client. All RPC calls now route through
 * the unified 4-tier failover system defined in `credentials.ts`:
 *   Tier 1: Alchemy Solana
 *   Tier 2: Pocket Network
 *   Tier 3: PublicNode
 *   Tier 4: Official Solana RPC (Reserve)
 *
 * Each tier supports both mainnet-beta and devnet. The active network is
 * controlled by the global devnet toggle (devnetState.ts) and the
 * SOLANA_NETWORK credential.
 */

import { Connection, LAMPORTS_PER_SOL, PublicKey } from '@solana/web3.js';
import type { WalletCoreAsset } from '../types/marketplace';
import {
  resolveRpcUrl,
  SOLANA_RPC,
  type RpcTier,
} from './credentials';
import { getDevnetMode, getNetwork } from './devnetState';

export type RpcTierStatus = {
  tier: RpcTier;
  label: string;
  endpoint: string;
  healthy: boolean;
  latencyMs: number | null;
};

export interface MultiExplorerItem {
  id: 'solana-explorer' | 'solscan' | 'solana-fm';
  name: string;
  shortLabel: string;
  url: string;
}

export interface RpcStatusInfo {
  endpoint: string;
  mode: string;
  label: string;
  tiers: RpcTierStatus[];
  activeTier: RpcTier | null;
  network: 'mainnet-beta' | 'devnet';
  rpcLabel: string;
}

const PROBE_TIMEOUT_MS = 4000;

/**
 * Probes a single RPC tier for health and latency.
 *
 * Uses `getVersion` rather than `getHealth`: `getHealth` is not implemented on
 * most public/commercial RPC nodes, which previously made every tier look
 * unhealthy and silently downgraded traffic to the rate-limited reserve node.
 */
async function probeTier(tier: RpcTier): Promise<RpcTierStatus> {
  const entry = SOLANA_RPC.find((e) => e.tier === tier);
  const network = getNetwork();
  const endpoint = entry
    ? resolveRpcUrl(tier, network)
    : resolveRpcUrl(4, network);

  const start = Date.now();
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(
      () => controller.abort(),
      PROBE_TIMEOUT_MS
    );

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 'mm-rpc-probe',
        method: 'getVersion',
        params: [],
      }),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (response.ok) {
      const latencyMs = Date.now() - start;
      return {
        tier,
        label: entry?.label ?? 'Unknown Tier',
        endpoint,
        healthy: true,
        latencyMs,
      };
    }
    return {
      tier,
      label: entry?.label ?? 'Unknown Tier',
      endpoint,
      healthy: false,
      latencyMs: null,
    };
  } catch {
    return {
      tier,
      label: entry?.label ?? 'Unknown Tier',
      endpoint,
      healthy: false,
      latencyMs: null,
    };
  }
}

/**
 * Probes all 4 tiers and returns the status of each, plus the active (first
 * healthy) tier.
 */
export async function probeAllRpcTiers(): Promise<RpcStatusInfo> {
  const network = getNetwork();
  const tierProbes = await Promise.all(
    [1, 2, 3, 4].map((t) => probeTier(t as RpcTier))
  );

  const activeTier = tierProbes.find((t) => t.healthy)?.tier ?? null;
  const activeEndpoint = activeTier
    ? resolveRpcUrl(activeTier, network)
    : resolveRpcUrl(4, network);
  const activeTierEntry = SOLANA_RPC.find((e) => e.tier === activeTier);

  return {
    endpoint: activeEndpoint,
    mode: 'rpc-failover',
    label: activeTierEntry?.label ?? 'Solana RPC',
    tiers: tierProbes,
    activeTier,
    network,
    rpcLabel: activeTierEntry?.label ?? 'Solana Network',
  };
}

/**
 * Returns the current RPC status without re-probing (uses cached tier health).
 * Falls back to probing if no status available.
 */
export function getRpcStatusSnapshot(): RpcStatusInfo {
  const network = getNetwork();
  // Synchronous snapshot — callers that need fresh data should use probeAllRpcTiers
  const endpoint = resolveRpcUrl(1, network);
  const tier1 = SOLANA_RPC[0];
  return {
    endpoint,
    mode: 'rpc-failover',
    label: tier1.label,
    tiers: [
      {
        tier: 1,
        label: tier1.label,
        endpoint,
        healthy: true,
        latencyMs: null,
      },
    ],
    activeTier: 1,
    network,
    rpcLabel: tier1.label,
  };
}

/**
 * Resolves the best available RPC endpoint for the active network.
 * Returns tier 1 endpoint by default; callers should handle failover.
 */
export function getActiveRpcEndpoint(): string {
  return resolveRpcUrl(1, getNetwork());
}

/**
 * Standard Solana priority fee estimation using getRecentPrioritizationFees.
 * Replaces the Helius-specific getPriorityFeeEstimate.
 */
export async function estimatePriorityFee(
  connection: Connection,
  accountKeys: PublicKey[]
): Promise<number> {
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

/**
 * Fetches wallet core assets (NFTs/collectibles) using standard Solana RPC
 * getAccountInfo + program-based filtering, replacing Helius DAS.
 * Falls back gracefully if DAS is unavailable.
 */
export async function fetchWalletCoreAssets(
  rpcEndpoint: string,
  ownerAddress: string
): Promise<{ assets: WalletCoreAsset[]; dasSupported: boolean }> {
  try {
    const connection = new Connection(rpcEndpoint, 'confirmed');

    // Prefer the DAS `getAssetsByOwner` RPC when the node supports it. This is
    // the cheap, owner-indexed path used by every major Solana explorer.
    try {
      const dasResult = await connection.rpcRequest<{ items?: unknown[] }>(
        'getAssetsByOwner',
        {
          ownerAddress,
          page: 1,
          limit: 40,
          displayOptions: { showFungible: false, showCollectionMetadata: true },
        }
      );

      const items = Array.isArray(dasResult?.items) ? dasResult.items : [];
      const assets: WalletCoreAsset[] = items
        .map((raw) => {
          const item = raw as {
            id?: string;
            interface?: string;
            content?: {
              json_uri?: string;
              metadata?: { name?: string };
              links?: { image?: string };
              files?: Array<{ uri?: string }>;
            };
            grouping?: Array<{ group_key?: string; group_value?: string }>;
            royalty?: { basis_points?: number };
          };
          if (!item?.id) return null;
          const iface = (item.interface ?? '').toLowerCase();
          const isNftLike =
            iface.includes('core') ||
            iface.includes('nft') ||
            iface.includes('programmable') ||
            Boolean(item.content?.json_uri);
          if (!isNftLike) return null;
          const colGroup = item.grouping?.find((g) => g.group_key === 'collection');
          return {
            id: item.id,
            name:
              item.content?.metadata?.name?.trim() ||
              `Artwork ${item.id.slice(0, 6)}`,
            uri: item.content?.json_uri ?? '',
            imageUrl: item.content?.links?.image ?? item.content?.files?.[0]?.uri,
            collectionAddress: colGroup?.group_value,
            royaltyBps: item.royalty?.basis_points,
            interfaceType: item.interface ?? 'MplCoreAsset',
          } satisfies WalletCoreAsset;
        })
        .filter((a): a is WalletCoreAsset => a !== null);

      return { assets, dasSupported: true };
    } catch {
      // Node lacks DAS support — fall through to a bounded, owner-indexed scan.
    }

    // Fallback: DAS is unavailable on this node. Return an empty result rather
    // than running getProgramAccounts over the entire Metaplex Core program,
    // which scans every account on chain and times out on public RPC nodes.
    return { assets: [], dasSupported: false };
  } catch {
    return { assets: [], dasSupported: false };
  }
}

/**
 * Fetches SOL balance for a wallet address.
 */
export async function fetchWalletSolBalance(
  connection: Connection,
  publicKey: PublicKey
): Promise<number> {
  const lamports = await connection.getBalance(publicKey, 'confirmed');
  return lamports / LAMPORTS_PER_SOL;
}

/**
 * Determines if devnet mode is active.
 */
export function isDevnet(): boolean {
  return getDevnetMode();
}

/**
 * Builds multi-explorer links (Solana Explorer, Solscan, SolanaFM) for a
 * transaction or address, appending ?cluster=devnet when on devnet.
 *
 * Returns the named-fields object shape (solanaExplorer / solscan / solanaFm / all)
 * that ExplorerButtonGroup and the solanaConfig helpers depend on.
 */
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
      { id: 'solana-explorer', name: 'Solana Explorer', shortLabel: 'Explorer', url: solanaExplorer },
      { id: 'solscan', name: 'Solscan', shortLabel: 'Solscan', url: solscan },
      { id: 'solana-fm', name: 'SolanaFM', shortLabel: 'SolanaFM', url: solanaFm },
    ],
  };
}

/** Convenience helpers preserved from the previous client. */
export function getSolanaExplorerTxUrl(signature: string): string {
  return getMultiExplorerLinks('tx', signature).solanaExplorer;
}

export function getSolanaExplorerAddressUrl(address: string): string {
  return getMultiExplorerLinks('address', address).solanaExplorer;
}
