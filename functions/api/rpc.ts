import type { Env } from './health';

const ALLOWED_RPC_METHODS = new Set([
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
  // Helius Priority Fee & Digital Asset Standard (DAS) methods
  'getPriorityFeeEstimate',
  'getAssetsByOwner',
  'getAsset',
]);

function resolveUpstreamRpc(env: Env): { url: string; provider: 'helius' | 'fallback' } {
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
      throw new Error('Non-mainnet RPC URL rejected by server proxy.');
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
    return 'Batch size must be between 1 and 10 RPC calls.';
  }
  for (const item of items) {
    if (!item || typeof item !== 'object') {
      return 'Invalid JSON-RPC request item.';
    }
    const method = (item as Record<string, unknown>).method;
    if (typeof method !== 'string' || !ALLOWED_RPC_METHODS.has(method)) {
      return `RPC method "${String(method)}" is not permitted through proxy.`;
    }
  }
  return null;
}

export const onRequestOptions: PagesFunction<Env> = async ({ request }) => {
  const origin = request.headers.get('Origin') ?? '';
  return new Response(null, {
    status: 204,
    headers: {
      ...(origin ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : {}),
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    },
  });
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return Response.json(
      { jsonrpc: '2.0', error: { code: -32700, message: 'Invalid JSON body' }, id: null },
      { status: 400 }
    );
  }

  const validationError = validateJsonRpcPayload(payload);
  if (validationError) {
    return Response.json(
      { jsonrpc: '2.0', error: { code: -32601, message: validationError }, id: null },
      { status: 403 }
    );
  }

  let upstream: { url: string; provider: 'helius' | 'fallback' };
  try {
    upstream = resolveUpstreamRpc(env);
  } catch (err) {
    return Response.json(
      {
        jsonrpc: '2.0',
        error: {
          code: -32000,
          message: err instanceof Error ? err.message : 'Invalid upstream RPC config',
        },
        id: null,
      },
      { status: 500 }
    );
  }

  const upstreamResp = await fetch(upstream.url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const bodyText = await upstreamResp.text();
  const origin = request.headers.get('Origin') ?? '';

  return new Response(bodyText, {
    status: upstreamResp.status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'X-MintMarket-RPC-Provider': upstream.provider,
      ...(origin ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : {}),
    },
  });
};
