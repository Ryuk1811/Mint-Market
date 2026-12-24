import type { Env } from './health';
import { runEdgeSecurityGuards } from './security/_helpers';
import {
  fetchJsonRpcWithFailover,
  resolveEffectiveClusterEnv,
  resolveServerRpcEndpoints,
  type ServerRpcEndpoint,
} from '../../src/lib/protocolSettlement';
import { buildCorsHeaders } from '../../src/lib/securityEdge';

const ALLOWED_SOLANA_RPC_METHODS = new Set([
  'getHealth',
  'getGenesisHash',
  'getVersion',
  'getAccountInfo',
  'getBalance',
  'getLatestBlockhash',
  'getBlockHeight',
  'getSignatureStatuses',
  'getTransaction',
  'simulateTransaction',
  'sendTransaction',
  'getRecentPrioritizationFees',
  'getMinimumBalanceForRentExemption',
  'getEpochInfo',
  'getSlot',
  'getFeeForMessage',
  'getMultipleAccounts',
  'isBlockhashValid',
  'getPriorityFeeEstimate',
  'getAssetsByOwner',
  'getAsset',
]);

function validateJsonRpcPayload(payload: unknown): string | null {
  const items = Array.isArray(payload) ? payload : [payload];
  if (items.length === 0 || items.length > 10) {
    return 'Too many network requests in a single batch (1-10 allowed).';
  }

  for (const item of items) {
    if (!item || typeof item !== 'object') {
      return 'Invalid network request.';
    }
    const method = (item as Record<string, unknown>).method;
    if (typeof method !== 'string' || !ALLOWED_SOLANA_RPC_METHODS.has(method)) {
      return 'Requested Solana network action is not supported.';
    }
  }
  return null;
}

export const onRequestOptions: PagesFunction<Env> = async ({ request, env }) => {
  const corsHeaders = buildCorsHeaders(request.headers.get('Origin'), env, 'POST, OPTIONS');
  return new Response(null, {
    status: 204,
    headers: corsHeaders,
  });
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const guard = await runEdgeSecurityGuards({
    request,
    env,
    routeKey: 'rpc-post',
    rateLimitPerMin: 90,
    requireAppCheck: false,
  });
  if (!guard.ok) return guard.response;

  const rawText = await request.text();
  if (new TextEncoder().encode(rawText).byteLength > 64 * 1024) {
    return Response.json(
      { jsonrpc: '2.0', error: { code: -32700, message: 'Request size exceeds limit.' }, id: null },
      { status: 413, headers: { 'Cache-Control': 'no-store', ...guard.corsHeaders } }
    );
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawText);
  } catch {
    return Response.json(
      { jsonrpc: '2.0', error: { code: -32700, message: 'Invalid request format.' }, id: null },
      { status: 400, headers: { 'Cache-Control': 'no-store', ...guard.corsHeaders } }
    );
  }

  const validationError = validateJsonRpcPayload(payload);
  if (validationError) {
    return Response.json(
      { jsonrpc: '2.0', error: { code: -32601, message: validationError }, id: null },
      { status: 403, headers: { 'Cache-Control': 'no-store', ...guard.corsHeaders } }
    );
  }

  let endpoints: ServerRpcEndpoint[];
  let effectiveNetwork: 'mainnet-beta' | 'devnet' = 'mainnet-beta';
  try {
    // Only honor `X-MM-Network` when explicitly enabled (`ALLOW_DEVNET_HEADER=true`),
    // so production mainnet cannot be spoofed to devnet by a client header.
    const cluster = resolveEffectiveClusterEnv(env, request.headers.get('X-MM-Network'));
    effectiveNetwork = cluster.network;
    endpoints = resolveServerRpcEndpoints(cluster.env);
  } catch {
    return Response.json(
      {
        jsonrpc: '2.0',
        error: {
          code: -32000,
          message: 'Solana network connection is temporarily unavailable.',
        },
        id: null,
      },
      { status: 500, headers: { 'Cache-Control': 'no-store', ...guard.corsHeaders } }
    );
  }

  try {
    const rpcRes = await fetchJsonRpcWithFailover(endpoints, payload);
    return new Response(rpcRes.bodyText, {
      status: rpcRes.status,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'X-MintMarket-RPC-Provider': rpcRes.provider,
        'X-MintMarket-RPC-Failover': String(rpcRes.failoverCount),
        'X-MintMarket-Network': effectiveNetwork,
        ...guard.corsHeaders,
      },
    });
  } catch {
    return Response.json(
      {
        jsonrpc: '2.0',
        error: {
          code: -32000,
          message: 'Unable to reach Solana network right now.',
        },
        id: null,
      },
      { status: 502, headers: { 'Cache-Control': 'no-store', ...guard.corsHeaders } }
    );
  }
};

