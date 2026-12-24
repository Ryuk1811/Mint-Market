import type { Env } from '../health';
import { verifyFirebaseAppCheckToken } from '../../../src/lib/appCheckServer';
import { verifyFirebaseBearerToken } from '../../../src/lib/firebaseAuthServer';
import { E2EE_HEADER_NAME } from '../../../src/lib/e2eeCrypto';
import {
  isE2eeRequestEnvelope,
  openE2eeJsonRequest,
  resolveServerMasterSecret,
  verifySignedChallengeToken,
  type DecryptedE2eeSessionContext,
} from '../../../src/lib/e2eeServer';
import {
  verifyCreatorVoucherSignature,
  verifyUnifiedWalletMessageSignature,
  type LazyMintVoucher,
} from '../../../src/lib/lazyMintVoucher';
import {
  buildCorsHeaders,
  checkEdgeRateLimit,
  consumeSingleUseReplayKey,
  extractClientIp,
  timingSafeEqualStrings,
} from '../../../src/lib/securityEdge';

export function resolveEdgeMasterSecret(env: Env): string | null {
  return resolveServerMasterSecret({
    E2EE_MASTER_SECRET: env.E2EE_MASTER_SECRET,
    MARKETPLACE_COSIGNER_SECRET: env.MARKETPLACE_COSIGNER_SECRET,
    R2_STAGE_ENCRYPTION_KEY: env.R2_STAGE_ENCRYPTION_KEY,
    NODE_ENV: env.NODE_ENV,
    IS_CLOUDFLARE_EDGE: true,
  });
}

export async function runEdgeSecurityGuards(params: {
  request: Request;
  env: Env;
  routeKey: string;
  rateLimitPerMin: number;
  requireAppCheck?: boolean;
}): Promise<{ ok: true; corsHeaders: Record<string, string> } | { ok: false; response: Response }> {
  const origin = params.request.headers.get('Origin');
  const corsHeaders = buildCorsHeaders(origin, params.env);
  const ip = extractClientIp(params.request);

  const rl = await checkEdgeRateLimit({
    bucketKey: `${params.routeKey}:${ip}`,
    limit: params.rateLimitPerMin,
    windowMs: 60_000,
    d1Db: params.env.MINT_MARKET_DB,
  });

  if (!rl.allowed) {
    return {
      ok: false,
      response: Response.json(
        { ok: false, error: 'Rate limit exceeded. Please wait briefly before retrying.' },
        {
          status: 429,
          headers: {
            'Retry-After': String(rl.retryAfterSeconds),
            'X-RateLimit-Remaining': '0',
            'Cache-Control': 'no-store',
            ...corsHeaders,
          },
        }
      ),
    };
  }

  if (params.requireAppCheck !== false) {
    const appCheckEnforced = params.env.APP_CHECK_ENFORCED === 'true';
    const appCheckRes = await verifyFirebaseAppCheckToken({
      tokenHeader: params.request.headers.get('X-Firebase-AppCheck'),
      projectNumber: params.env.FIREBASE_PROJECT_NUMBER || '235083914014',
      enforced: appCheckEnforced,
    });
    if (!appCheckRes.verified) {
      return {
        ok: false,
        response: Response.json(
          { ok: false, error: appCheckRes.error || 'App attestation verification failed.' },
          {
            status: 403,
            headers: {
              'Cache-Control': 'no-store',
              ...corsHeaders,
            },
          }
        ),
      };
    }
  }

  // CSRF double-submit token for state-changing methods (POST/PATCH/DELETE).
  // Requires X-CSRF-Token header to equal the csrf-token cookie value.
  const isStateChanging = ['POST', 'PATCH', 'PUT', 'DELETE'].includes(params.request.method);
  if (isStateChanging) {
    const csrfHeader = params.request.headers.get('X-CSRF-Token')?.trim();
    const csrfCookie = params.request.headers.get('Cookie')?.split('; ')
      .map((c) => c.split('='))
      .find(([k]) => k === 'csrf-token')?.[1]?.trim();
    if (!csrfHeader || !csrfCookie || !timingSafeEqualStrings(csrfHeader, csrfCookie)) {
      return {
        ok: false,
        response: Response.json(
          { ok: false, error: 'CSRF token missing or invalid.' },
          { status: 403, headers: { 'Cache-Control': 'no-store', ...corsHeaders } }
        ),
      };
    }
  }

  return { ok: true, corsHeaders };
}

export async function parseEdgeEncryptedOrJsonBody<T = unknown>(params: {
  request: Request;
  env: Env;
  pathname: string;
  corsHeaders: Record<string, string>;
  maxBodyBytes?: number;
}): Promise<
  | {
      ok: true;
      body: T;
      e2eeSession: DecryptedE2eeSessionContext<T> | null;
      respondJson: (data: unknown, status?: number) => Promise<Response>;
    }
  | { ok: false; response: Response }
> {
  const maxBytes = params.maxBodyBytes ?? 64 * 1024;
  const rawText = await params.request.text();
  if (new TextEncoder().encode(rawText).byteLength > maxBytes) {
    return {
      ok: false,
      response: Response.json(
        { ok: false, error: 'Request payload exceeds size ceiling.' },
        { status: 413, headers: { 'Cache-Control': 'no-store', ...params.corsHeaders } }
      ),
    };
  }

  let parsedRaw: unknown;
  try {
    parsedRaw = JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      response: Response.json(
        { ok: false, error: 'Invalid JSON request body.' },
        { status: 400, headers: { 'Cache-Control': 'no-store', ...params.corsHeaders } }
      ),
    };
  }

  const wantsE2ee =
    params.request.headers.get(E2EE_HEADER_NAME) === '1' || isE2eeRequestEnvelope(parsedRaw);

  if (wantsE2ee) {
    if (!isE2eeRequestEnvelope(parsedRaw)) {
      return {
        ok: false,
        response: Response.json(
          { ok: false, error: 'Invalid secure request format.' },
          { status: 400, headers: { 'Cache-Control': 'no-store', ...params.corsHeaders } }
        ),
      };
    }
    const masterSecret = resolveEdgeMasterSecret(params.env);
    if (!masterSecret) {
      return {
        ok: false,
        response: Response.json(
          { ok: false, error: 'Secure messaging service is temporarily unavailable.' },
          { status: 503, headers: { 'Cache-Control': 'no-store', ...params.corsHeaders } }
        ),
      };
    }
    try {
      const session = await openE2eeJsonRequest<T>({
        masterSecret,
        envelope: parsedRaw,
        method: params.request.method,
        pathname: params.pathname,
        consumeNonce: (nonceKey, ttlMs) =>
          consumeSingleUseReplayKey(nonceKey, ttlMs, params.env.MINT_MARKET_DB),
      });
      return {
        ok: true,
        body: session.payload,
        e2eeSession: session,
        respondJson: async (data: unknown, status = 200) => {
          const encryptedEnvelope = await session.encryptResponse(data);
          return Response.json(encryptedEnvelope, {
            status,
            headers: {
              [E2EE_HEADER_NAME]: '1',
              'Cache-Control': 'no-store',
              'X-Content-Type-Options': 'nosniff',
              ...params.corsHeaders,
            },
          });
        },
      };
    } catch (err) {
      return {
        ok: false,
        response: Response.json(
          {
            ok: false,
            error: err instanceof Error ? err.message : 'Unable to process secure request.',
          },
          { status: 400, headers: { 'Cache-Control': 'no-store', ...params.corsHeaders } }
        ),
      };
    }
  }

  return {
    ok: true,
    body: parsedRaw as T,
    e2eeSession: null,
    respondJson: async (data: unknown, status = 200) =>
      Response.json(data, {
        status,
        headers: {
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
          ...params.corsHeaders,
        },
      }),
  };
}

export async function verifyEdgeActorOrChallenge(params: {
  request: Request;
  env: Env;
  purpose: 'upload' | 'prepare-mint' | 'cosign' | 'upload-url' | 'cancel' | 'metadata';
  expectedPubkey?: string;
  challengeToken?: string;
  authMessage?: string;
  authSignatureBase58?: string;
  voucher?: LazyMintVoucher;
  creatorSignatureBase58?: string;
}): Promise<{ authorized: true; uid?: string; pubkey?: string } | { authorized: false; error: string }> {
  const authRes = await verifyFirebaseBearerToken(
    params.request.headers.get('Authorization'),
    params.env.FIREBASE_PROJECT_ID || 'mintmarket1'
  );
  if (authRes.verified) {
    return { authorized: true, uid: authRes.user.uid };
  }

  if (
    params.voucher &&
    params.creatorSignatureBase58 &&
    (params.purpose === 'prepare-mint' || params.purpose === 'cosign')
  ) {
    const sigCheck = await verifyCreatorVoucherSignature(
      params.voucher,
      params.creatorSignatureBase58
    );
    if (sigCheck.valid) {
      return { authorized: true, pubkey: params.voucher.creator };
    }
  }

  if (
    params.challengeToken &&
    params.authMessage &&
    params.authSignatureBase58 &&
    params.expectedPubkey
  ) {
    const masterSecret = resolveEdgeMasterSecret(params.env);
    if (!masterSecret) {
      return { authorized: false, error: 'Verification service is temporarily unavailable.' };
    }
    const tokenCheck = await verifySignedChallengeToken({
      secret: masterSecret,
      challengeToken: params.challengeToken,
      expectedPurpose: params.purpose,
    });
    if (!tokenCheck.valid) {
      return { authorized: false, error: tokenCheck.reason };
    }
    if (!params.authMessage.includes(tokenCheck.nonce) || !params.authMessage.includes(params.expectedPubkey)) {
      return { authorized: false, error: 'Wallet verification does not match this request.' };
    }
    const fresh = await consumeSingleUseReplayKey(
      `challenge:${tokenCheck.nonce}`,
      5 * 60_000,
      params.env.MINT_MARKET_DB
    );
    if (!fresh) {
      return { authorized: false, error: 'This verification has already been used. Please try again.' };
    }
    const sigValid = await verifyUnifiedWalletMessageSignature(
      params.expectedPubkey,
      params.authMessage,
      params.authSignatureBase58
    );
    if (!sigValid) {
      return { authorized: false, error: 'Wallet signature verification failed.' };
    }
    return { authorized: true, pubkey: params.expectedPubkey };
  }

  return {
    authorized: false,
    error: 'Please sign in or connect your wallet to continue.',
  };
}
