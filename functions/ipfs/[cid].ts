import type { Env } from '../api/health';
import { gzipDecompressBytes } from '../../src/lib/compression';
import { isValidIpfsCid } from '../../src/lib/ipfsR2Archive';
import { getR2Object } from '../../src/lib/r2Storage';
import { STRICT_SVG_CSP } from '../../src/lib/securityEdge';

const SAFE_CID_CONTENT_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/svg+xml',
  'model/gltf-binary',
  'application/json',
  'application/octet-stream',
]);

function resolveSafeIpfsContentType(rawType: string): string {
  const base = rawType.split(';')[0].trim().toLowerCase();
  if (SAFE_CID_CONTENT_TYPES.has(base)) {
    return base === 'image/svg+xml'
      ? 'image/svg+xml; charset=utf-8'
      : base === 'application/json'
        ? 'application/json; charset=utf-8'
        : base;
  }
  return 'application/octet-stream';
}

export const onRequestGet: PagesFunction<Env> = async ({ params, request, env }) => {
  const rawCid = Array.isArray(params.cid) ? params.cid[0] : params.cid;
  const cid = (rawCid ?? '').trim();

  if (!cid || !isValidIpfsCid(cid)) {
    return Response.json(
      { ok: false, error: 'Invalid artwork record identifier.' },
      { status: 400 }
    );
  }

  const r2Key = `ipfs/${cid}`;
  try {
    const obj = await getR2Object(env, r2Key);
    if (!obj) {
      return Response.json(
        { ok: false, error: 'Artwork file is unavailable or was cancelled.' },
        { status: 404 }
      );
    }

    const safeContentType = resolveSafeIpfsContentType(obj.contentType || '');
    const isSvg = safeContentType.startsWith('image/svg+xml');

    const headers: Record<string, string> = {
      'Content-Type': safeContentType,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'public, max-age=31536000, immutable',
      'Access-Control-Allow-Origin': '*',
      Vary: 'Accept-Encoding',
      'X-Ipfs-Cid': cid,
    };
    if (obj.etag) {
      headers['ETag'] = obj.etag;
    }
    if (isSvg) {
      headers['Content-Security-Policy'] = STRICT_SVG_CSP;
    }

    // Archive payloads are stored gzip-compressed INSIDE the R2 object for
    // storage efficiency. We always decompress here and serve plain bytes.
    // Re-serving the stored gzip bytes with a `Content-Encoding: gzip` header
    // lets a CDN edge gzip them AGAIN, producing a double-compressed body that
    // wallets and browsers cannot decode — which would make a sold artwork's
    // permanent metadata unreachable.
    const outBytes =
      obj.contentEncoding === 'gzip' ? await gzipDecompressBytes(obj.bytes) : obj.bytes;
    const copy = new Uint8Array(outBytes.byteLength);
    copy.set(outBytes);
    headers['Content-Length'] = String(copy.byteLength);
    return new Response(copy.buffer, { status: 200, headers });
  } catch {
    return Response.json(
      {
        ok: false,
        error: 'Unable to load artwork archive.',
      },
      { status: 502 }
    );
  }
};
