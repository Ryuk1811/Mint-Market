import type { Env } from './health';
import { gzipDecompressBytes } from '../../src/lib/compression';
import { getR2Object, listR2UsageSummary } from '../../src/lib/r2Storage';

function isSafeObjectKey(key: string): boolean {
  return (
    key.length > 0 &&
    key.length <= 200 &&
    /^(media|metadata)\/[a-zA-Z0-9_-]+\.(png|jpg|svg|json)$/.test(key) &&
    !key.includes('..')
  );
}

export const onRequestGet: PagesFunction<Env> = async ({ env, request }) => {
  const url = new URL(request.url);
  const key = (url.searchParams.get('key') ?? '').trim();

  if (!key) {
    try {
      const summary = await listR2UsageSummary(env);
      return Response.json(summary);
    } catch (err) {
      return Response.json(
        { ok: false, error: err instanceof Error ? err.message : 'Unable to read Cloudflare R2 bucket.' },
        { status: 502 }
      );
    }
  }

  if (!isSafeObjectKey(key)) {
    return Response.json({ ok: false, error: 'Invalid object key.' }, { status: 400 });
  }

  const obj = await getR2Object(env, key);
  if (!obj) {
    return Response.json({ ok: false, error: 'Object purged or not found.' }, { status: 404 });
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
    headers.set(
      'Content-Security-Policy',
      "default-src 'none'; script-src 'none'; object-src 'none'; style-src 'unsafe-inline'; sandbox"
    );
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
