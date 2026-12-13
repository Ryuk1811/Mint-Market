import type { Env } from '../health';
import { issueSignedChallenge } from '../../../src/lib/e2eeServer';
import { buildCorsHeaders } from '../../../src/lib/securityEdge';
import { resolveEdgeMasterSecret, runEdgeSecurityGuards } from './_helpers';

const ALLOWED_PURPOSES = new Set([
  'upload',
  'prepare-mint',
  'cosign',
  'upload-url',
  'cancel',
  'metadata',
]);

export const onRequestOptions: PagesFunction<Env> = async ({ request, env }) => {
  return new Response(null, {
    status: 204,
    headers: buildCorsHeaders(request.headers.get('Origin'), env, 'GET, OPTIONS'),
  });
};

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const guard = await runEdgeSecurityGuards({
    request,
    env,
    routeKey: 'security-challenge',
    rateLimitPerMin: 60,
  });
  if (!guard.ok) return guard.response;

  const masterSecret = resolveEdgeMasterSecret(env);
  if (!masterSecret) {
    return Response.json(
      { ok: false, error: 'Security challenge signer is not configured.' },
      { status: 503, headers: { 'Cache-Control': 'no-store', ...guard.corsHeaders } }
    );
  }

  const url = new URL(request.url);
  const purpose = (url.searchParams.get('purpose') || 'upload').trim();
  if (!ALLOWED_PURPOSES.has(purpose)) {
    return Response.json(
      { ok: false, error: 'Invalid challenge purpose.' },
      { status: 400, headers: { 'Cache-Control': 'no-store', ...guard.corsHeaders } }
    );
  }

  const bundle = await issueSignedChallenge({
    secret: masterSecret,
    purpose,
    domain: url.host || 'mintmarket.org',
    ttlMs: 5 * 60 * 1000,
  });

  return Response.json(
    { ok: true, ...bundle },
    {
      headers: {
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        ...guard.corsHeaders,
      },
    }
  );
};
