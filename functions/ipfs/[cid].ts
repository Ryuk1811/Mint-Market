import type { Env } from '../api/health';
import { gzipDecompressBytes } from '../../src/lib/compression';
import { isValidIpfsCid } from '../../src/lib/ipfsR2Archive';
import { getR2Object } from '../../src/lib/r2Storage';

const SAFE_CID_CONTENT_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/svg+xml',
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
      { ok: false, error: 'Invalid IPFS CIDv1/CIDv0 identifier.' },
      { status: 400 }
    );
  }

  const r2Key = `ipfs/${cid}`;
  try {
    const obj = await getR2Object(env, r2Key);
    if (!obj) {
      return Response.json(
        { ok: false, error: 'IPFS object not found or unminted listing was purged.' },
        { status: 404 }
      );
    }

    const acceptEncoding = request.headers.get('accept-encoding') || '';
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
      headers['Content-Security-Policy'] =
        "default-src 'none'; script-src 'none'; object-src 'none'; style-src 'unsafe-inline'; sandbox";
    }

    if (obj.contentEncoding === 'gzip' && acceptEncoding.includes('gzip')) {
      headers['Content-Encoding'] = 'gzip';
      const copy = new Uint8Array(obj.bytes.byteLength);
      copy.set(obj.bytes);
      return new Response(copy.buffer, { status: 200, headers });
    }

    const outBytes =
      obj.contentEncoding === 'gzip' ? await gzipDecompressBytes(obj.bytes) : obj.bytes;
    const copy = new Uint8Array(outBytes.byteLength);
    copy.set(outBytes);
    return new Response(copy.buffer, { status: 200, headers });
  } catch (err) {
    return Response.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed reading IPFS archive from R2.',
      },
      { status: 502 }
    );
  }
};
