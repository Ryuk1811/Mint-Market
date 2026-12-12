import type { Env } from './health';
import { runEdgeSecurityGuards } from './security/_helpers';
import { gzipDecompressBytes } from '../../src/lib/compression';
import { verifyFirebaseBearerToken } from '../../src/lib/firebaseAuthServer';
import { getR2Object, listR2UsageSummary } from '../../src/lib/r2Storage';
import { buildCorsHeaders, STRICT_SVG_CSP } from '../../src/lib/securityEdge';

function isSafeObjectKey(key: string): boolean {
  return (
    key.length > 0 &&
    key.length <= 200 &&
    /^(media|metadata)\/[a-zA-Z0-9_-]+\.(png|jpg|svg|json)$/.test(key) &&
    !key.includes('..')
  );
}

export const onRequestOptions: PagesFunction<Env> = async ({ request, env }) => {
  return new Response(null, {
    status: 204,
    headers: buildCorsHeaders(request.headers.get('Origin'), env, 'GET, OPTIONS'),
  });
};

export const onRequestGet: PagesFunction<Env> = async ({ env, request }) => {
  const url = new URL(request.url);
  const key = (url.searchParams.get('key') ?? '').trim();

  if (!key) {
    const guard = await runEdgeSecurityGuards({
      request,
      env,
      routeKey: 'storage-summary',
      rateLimitPerMin: 30,
    });
    if (!guard.ok) return guard.response;

    const authRes = await verifyFirebaseBearerToken(
      request.headers.get('Authorization'),
      env.FIREBASE_PROJECT_ID || 'mintmarket1'
    );
    if (!authRes.verified) {
      return Response.json(
        { ok: false, error: 'Please sign in to inspect storage usage.' },
        { status: 401, headers: { 'Cache-Control': 'no-store', ...guard.corsHeaders } }
      );
    }

    try {
      const summary = await listR2UsageSummary(env);
      return Response.json(
        {
          ok: true,
          objectCount: summary.objectCount,
          totalStoredBytes: summary.totalStoredBytes,
          truncated: summary.truncated,
        },
        {
          headers: {
            'Cache-Control': 'no-store',
            'X-Content-Type-Options': 'nosniff',
            ...guard.corsHeaders,
          },
        }
      );
    } catch {
      return Response.json(
        { ok: false, error: 'Unable to read storage summary right now.' },
        { status: 502, headers: { 'Cache-Control': 'no-store', ...guard.corsHeaders } }
      );
    }
  }

  if (!isSafeObjectKey(key)) {
    return Response.json({ ok: false, error: 'Invalid file reference.' }, { status: 400 });
  }

  const obj = await getR2Object(env, key);
  if (!obj) {
    return Response.json({ ok: false, error: 'File removed or not found.' }, { status: 404 });
  }

  const acceptEncoding = request.headers.get('Accept-Encoding') || '';
  const isSvg = obj.contentType.includes('svg') || key.endsWith('.svg');

  const headers = new Headers();
  headers.set('Content-Type', isSvg ? 'image/svg+xml; charset=utf-8' : obj.contentType);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Cache-Control', 'public, max-age=31536000, immutable');
  headers.set('Access-Control-Allow-Origin', '*');
  headers.set('Vary', 'Accept-Encoding');
  if (obj.etag) headers.set('ETag', obj.etag);
  if (isSvg) {
    headers.set('Content-Security-Policy', STRICT_SVG_CSP);
  }

  if (obj.contentEncoding === 'gzip' && acceptEncoding.includes('gzip')) {
    headers.set('Content-Encoding', 'gzip');
    const copy = new Uint8Array(obj.bytes.byteLength);
    copy.set(obj.bytes);
    return new Response(copy.buffer, { headers });
  }

  const outBytes =
    obj.contentEncoding === 'gzip' ? await gzipDecompressBytes(obj.bytes) : obj.bytes;
  const copy = new Uint8Array(outBytes.byteLength);
  copy.set(outBytes);
  return new Response(copy.buffer, { headers });
};
