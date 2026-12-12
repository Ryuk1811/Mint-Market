import type { Env } from '../health';
import { getServerE2eePublicBundle } from '../../../src/lib/e2eeServer';
import { buildCorsHeaders } from '../../../src/lib/securityEdge';
import { resolveEdgeMasterSecret, runEdgeSecurityGuards } from './_helpers';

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
    routeKey: 'security-e2ee-key',
    rateLimitPerMin: 90,
    requireAppCheck: false,
  });
  if (!guard.ok) return guard.response;

  const masterSecret = resolveEdgeMasterSecret(env);
  if (!masterSecret) {
    return Response.json(
      { ok: false, error: 'Secure session service is temporarily unavailable.' },
      { status: 503, headers: { 'Cache-Control': 'no-store', ...guard.corsHeaders } }
    );
  }

  const bundle = await getServerE2eePublicBundle(masterSecret);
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
