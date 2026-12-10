import { z } from 'zod';
import type { Env } from './health';
import { runEdgeSecurityGuards } from './security/_helpers';
import { verifyFirebaseBearerToken } from '../../src/lib/firebaseAuthServer';
import { submitIndexNowBatch } from '../../src/lib/indexNow';
import { CANONICAL_SITE_ORIGIN, normalizeCanonicalSiteOrigin } from '../../src/lib/ipfsR2Archive';
import { buildCorsHeaders } from '../../src/lib/securityEdge';

const IndexNowRequestSchema = z.object({
  urls: z.array(z.string().min(1).max(300)).min(1).max(50),
});

export const onRequestOptions: PagesFunction<Env> = async ({ request, env }) => {
  return new Response(null, {
    status: 204,
    headers: buildCorsHeaders(request.headers.get('Origin'), env, 'POST, OPTIONS'),
  });
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const guard = await runEdgeSecurityGuards({
    request,
    env,
    routeKey: 'indexnow-post',
    rateLimitPerMin: 20,
    requireAppCheck: false,
  });
  if (!guard.ok) return guard.response;

  const projectId = env.FIREBASE_PROJECT_ID || 'mintmarket1';
  const authRes = await verifyFirebaseBearerToken(
    request.headers.get('Authorization'),
    projectId
  );
  if (!authRes.verified) {
    return Response.json(
      { ok: false, error: 'Authentication required to submit IndexNow URL updates.' },
      { status: 401, headers: { 'Cache-Control': 'no-store', ...guard.corsHeaders } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json(
      { ok: false, error: 'Malformed JSON body.' },
      { status: 400, headers: { 'Cache-Control': 'no-store', ...guard.corsHeaders } }
    );
  }

  const parsed = IndexNowRequestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { ok: false, error: 'Invalid IndexNow URL list.' },
      { status: 400, headers: { 'Cache-Control': 'no-store', ...guard.corsHeaders } }
    );
  }

  const origin = normalizeCanonicalSiteOrigin(env.SITE_ORIGIN || CANONICAL_SITE_ORIGIN);
  const result = await submitIndexNowBatch({
    hostOrigin: origin,
    key: env.INDEXNOW_KEY,
    urls: parsed.data.urls,
  });

  return Response.json(
    { ok: true, ...result },
    {
      headers: {
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        ...guard.corsHeaders,
      },
    }
  );
};
