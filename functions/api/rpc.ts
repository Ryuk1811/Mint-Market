import type { Env } from './health';
import { runEdgeSecurityGuards } from './security/_helpers';
import { buildCorsHeaders } from '../../src/lib/securityEdge';

const ALLOWED_SOLANA_RPC_METHODS = new Set([
  'getHealth',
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

function resolveUpstreamRpc(env: Env): { url: string; provider: string } {
  const customUrl = (env.SOLANA_RPC_URL ?? '').trim();
  const heliusKey = (env.HELIUS_API_KEY ?? '').trim();

  if (heliusKey) {
    return {
      url: `https://mainnet.helius-rpc.com/?api-key=${encodeURIComponent(heliusKey)}`,
      provider: 'helius',
    };
  }

  if (customUrl) {
    const lower = customUrl.toLowerCase();
    if (lower.includes('devnet') || lower.includes('testnet')) {
      throw new Error('Unsupported Solana network address.');
    }
    return {
      url: customUrl,
      provider: lower.includes('helius') ? 'helius' : 'fallback',
    };
  }

  const fallback = (env.SOLANA_RPC_FALLBACK_URL ?? 'https://api.mainnet-beta.solana.com').trim();
  return { url: fallback, provider: 'fallback' };
}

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

  let upstream: { url: string; provider: string };
  try {
    upstream = resolveUpstreamRpc(env);
  } catch (err) {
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

  const upstreamResp = await fetch(upstream.url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const bodyText = await upstreamResp.text();

  return new Response(bodyText, {
    status: upstreamResp.status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-MintMarket-RPC-Provider': upstream.provider,
      ...guard.corsHeaders,
    },
  });
};
