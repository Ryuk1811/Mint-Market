/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Unified Cloudflare R2 Storage Adapter (Exclusive Mint Market Bucket: `mintmarket`)
 * Supports native Workers R2Bucket binding OR S3-compatible SigV4 via `aws4fetch`
 * across both Node.js Express and Cloudflare Pages Functions.
 */

import { AwsClient } from 'aws4fetch';
import type { CompressionCodec } from './compression';

export const R2_FREE_TIER_BYTES = 10 * 1024 * 1024 * 1024; // 10 GB

export interface R2BindingMinimal {
  put(
    key: string,
    value: ArrayBuffer | ArrayBufferView | string | ReadableStream | null,
    options?: {
      httpMetadata?: {
        contentType?: string;
        contentEncoding?: string;
        cacheControl?: string;
      };
      customMetadata?: Record<string, string>;
    }
  ): Promise<unknown>;
  get(key: string): Promise<{
    arrayBuffer(): Promise<ArrayBuffer>;
    body: ReadableStream;
    size: number;
    httpEtag: string;
    httpMetadata?: {
      contentType?: string;
      contentEncoding?: string;
      cacheControl?: string;
    };
    customMetadata?: Record<string, string>;
  } | null>;
  head(key: string): Promise<{
    size: number;
    httpEtag: string;
    httpMetadata?: {
      contentType?: string;
      contentEncoding?: string;
    };
    customMetadata?: Record<string, string>;
  } | null>;
  delete(keys: string | string[]): Promise<void>;
  list(options?: { prefix?: string; limit?: number }): Promise<{
    objects: Array<{ key: string; size: number; uploaded: Date }>;
    truncated: boolean;
  }>;
}

export interface R2RuntimeEnv {
  MINT_MARKET_R2?: R2BindingMinimal;
  CLOUDFLARE_ACCOUNT_ID?: string;
  R2_ACCESS_KEY_ID?: string;
  R2_SECRET_ACCESS_KEY?: string;
  R2_S3_ENDPOINT?: string;
  R2_BUCKET_NAME?: string;
  R2_PUBLIC_BASE_URL?: string;
}

export interface ResolvedR2Target {
  mode: 'binding' | 's3' | 'unconfigured';
  bucketName: string;
  endpointBase?: string;
  publicBaseUrl?: string;
  binding?: R2BindingMinimal;
  s3Client?: AwsClient;
}

export function normalizeR2Endpoint(rawEndpoint: string | undefined, accountId: string | undefined, bucketName: string): string | undefined {
  const cleanBucket = bucketName.trim();
  const raw = rawEndpoint?.trim().replace(/\/+$/, '');
  if (raw) {
    if (cleanBucket && raw.endsWith(`/${cleanBucket}`)) {
      return raw.slice(0, -(`/${cleanBucket}`.length));
    }
    return raw;
  }
  if (accountId?.trim()) {
    return `https://${accountId.trim()}.r2.cloudflarestorage.com`;
  }
  return undefined;
}

export function resolveR2Target(env: R2RuntimeEnv): ResolvedR2Target {
  const bucketName = (env.R2_BUCKET_NAME || 'mintmarket').trim();
  const publicBaseUrl = env.R2_PUBLIC_BASE_URL?.trim().replace(/\/+$/, '') || undefined;

  if (env.MINT_MARKET_R2) {
    return {
      mode: 'binding',
      bucketName,
      publicBaseUrl,
      binding: env.MINT_MARKET_R2,
    };
  }

  const accessKeyId = env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = env.R2_SECRET_ACCESS_KEY?.trim();
  const endpointBase = normalizeR2Endpoint(env.R2_S3_ENDPOINT, env.CLOUDFLARE_ACCOUNT_ID, bucketName);

  if (accessKeyId && secretAccessKey && endpointBase) {
    return {
      mode: 's3',
      bucketName,
      endpointBase,
      publicBaseUrl,
      s3Client: new AwsClient({
        accessKeyId,
        secretAccessKey,
        region: 'auto',
        service: 's3',
      }),
    };
  }

  return {
    mode: 'unconfigured',
    bucketName,
    publicBaseUrl,
  };
}

function buildS3ObjectUrl(target: ResolvedR2Target, key: string): string {
  const cleanKey = key.replace(/^\/+/, '');
  return `${target.endpointBase}/${target.bucketName}/${cleanKey}`;
}

export async function putCompressedR2Object(params: {
  env: R2RuntimeEnv;
  key: string;
  bytes: Uint8Array;
  contentType: string;
  codec: CompressionCodec;
  customMetadata?: Record<string, string>;
}): Promise<{ stored: boolean; bucket: string; mode: ResolvedR2Target['mode']; key: string }> {
  const target = resolveR2Target(params.env);
  const cleanKey = params.key.replace(/^\/+/, '');
  const meta = params.customMetadata ?? {};

  if (target.mode === 'binding' && target.binding) {
    const copy = new Uint8Array(params.bytes.byteLength);
    copy.set(params.bytes);
    await target.binding.put(cleanKey, copy.buffer, {
      httpMetadata: {
        contentType: params.contentType,
        ...(params.codec === 'gzip' ? { contentEncoding: 'gzip' } : {}),
        cacheControl: 'public, max-age=31536000, immutable',
      },
      customMetadata: meta,
    });
    return { stored: true, bucket: target.bucketName, mode: 'binding', key: cleanKey };
  }

  if (target.mode === 's3' && target.s3Client && target.endpointBase) {
    const headers: Record<string, string> = {
      'Content-Type': params.contentType,
      'Cache-Control': 'public, max-age=31536000, immutable',
    };
    if (params.codec === 'gzip') {
      headers['Content-Encoding'] = 'gzip';
    }
    for (const [k, v] of Object.entries(meta)) {
      if (v) {
        headers[`x-amz-meta-${k.toLowerCase()}`] = v;
      }
    }

    const copy = new Uint8Array(params.bytes.byteLength);
    copy.set(params.bytes);
    const resp = await target.s3Client.fetch(buildS3ObjectUrl(target, cleanKey), {
      method: 'PUT',
      headers,
      body: copy.buffer,
    });
    if (!resp.ok) {
      const errBody = await resp.text().catch(() => '');
      throw new Error(`Cloudflare R2 PUT failed (${resp.status}): ${errBody.slice(0, 240)}`);
    }
    return { stored: true, bucket: target.bucketName, mode: 's3', key: cleanKey };
  }

  return { stored: false, bucket: target.bucketName, mode: 'unconfigured', key: cleanKey };
}

export interface FetchedR2Object {
  bytes: Uint8Array;
  contentType: string;
  contentEncoding?: string;
  etag?: string;
  customMetadata: Record<string, string>;
}

function isGzipMagicBytes(bytes: Uint8Array): boolean {
  return bytes.length >= 3 && bytes[0] === 0x1f && bytes[1] === 0x8b && bytes[2] === 0x08;
}

export async function getR2Object(
  env: R2RuntimeEnv,
  key: string
): Promise<FetchedR2Object | null> {
  const target = resolveR2Target(env);
  const cleanKey = key.replace(/^\/+/, '');

  if (target.mode === 'binding' && target.binding) {
    const obj = await target.binding.get(cleanKey);
    if (!obj) return null;
    const buf = new Uint8Array(await obj.arrayBuffer());
    const contentEncoding =
      obj.httpMetadata?.contentEncoding === 'gzip' && isGzipMagicBytes(buf)
        ? 'gzip'
        : undefined;
    return {
      bytes: buf,
      contentType: obj.httpMetadata?.contentType || 'application/octet-stream',
      contentEncoding,
      etag: obj.httpEtag,
      customMetadata: obj.customMetadata ?? {},
    };
  }

  if (target.mode === 's3' && target.s3Client && target.endpointBase) {
    const resp = await target.s3Client.fetch(buildS3ObjectUrl(target, cleanKey), {
      method: 'GET',
    });
    if (resp.status === 404) return null;
    if (!resp.ok) {
      throw new Error(`Cloudflare R2 GET failed (${resp.status})`);
    }
    const buf = new Uint8Array(await resp.arrayBuffer());
    const customMetadata: Record<string, string> = {};
    resp.headers.forEach((value, name) => {
      if (name.toLowerCase().startsWith('x-amz-meta-')) {
        customMetadata[name.slice('x-amz-meta-'.length)] = value;
      }
    });
    // Node/undici fetch auto-decompresses Content-Encoding: gzip while preserving the header;
    // inspect actual magic bytes so downstream routes never mislabel uncompressed bytes as gzip.
    const contentEncoding = isGzipMagicBytes(buf) ? 'gzip' : undefined;
    return {
      bytes: buf,
      contentType: resp.headers.get('content-type') || 'application/octet-stream',
      contentEncoding,
      etag: resp.headers.get('etag') || undefined,
      customMetadata,
    };
  }

  return null;
}

export async function headR2Object(
  env: R2RuntimeEnv,
  key: string
): Promise<{
  exists: boolean;
  size: number;
  etag?: string;
  contentEncoding?: string;
  customMetadata: Record<string, string>;
}> {
  const target = resolveR2Target(env);
  const cleanKey = key.replace(/^\/+/, '');

  if (target.mode === 'binding' && target.binding) {
    const head = await target.binding.head(cleanKey);
    if (!head) {
      return { exists: false, size: 0, customMetadata: {} };
    }
    return {
      exists: true,
      size: head.size,
      etag: head.httpEtag,
      contentEncoding: head.httpMetadata?.contentEncoding,
      customMetadata: head.customMetadata ?? {},
    };
  }

  if (target.mode === 's3' && target.s3Client && target.endpointBase) {
    const resp = await target.s3Client.fetch(buildS3ObjectUrl(target, cleanKey), {
      method: 'HEAD',
    });
    if (resp.status === 404) {
      return { exists: false, size: 0, customMetadata: {} };
    }
    if (!resp.ok) {
      throw new Error(`Cloudflare R2 HEAD failed (${resp.status})`);
    }
    const customMetadata: Record<string, string> = {};
    resp.headers.forEach((value, name) => {
      if (name.toLowerCase().startsWith('x-amz-meta-')) {
        customMetadata[name.slice('x-amz-meta-'.length)] = value;
      }
    });
    return {
      exists: true,
      size: Number(resp.headers.get('content-length') || 0),
      etag: resp.headers.get('etag') || undefined,
      contentEncoding: resp.headers.get('content-encoding') || undefined,
      customMetadata,
    };
  }

  return { exists: false, size: 0, customMetadata: {} };
}

export async function deleteAndVerifyPurgeR2(
  env: R2RuntimeEnv,
  keys: readonly string[]
): Promise<{ purgedKeys: string[]; verifiedGone: boolean; mode: ResolvedR2Target['mode'] }> {
  const target = resolveR2Target(env);
  const cleanKeys = Array.from(new Set(keys.map((k) => k.replace(/^\/+/, '')).filter(Boolean)));
  if (cleanKeys.length === 0 || target.mode === 'unconfigured') {
    return { purgedKeys: [], verifiedGone: target.mode === 'unconfigured', mode: target.mode };
  }

  if (target.mode === 'binding' && target.binding) {
    await target.binding.delete(cleanKeys);
    for (const k of cleanKeys) {
      const check = await target.binding.head(k);
      if (check) {
        return { purgedKeys: cleanKeys, verifiedGone: false, mode: 'binding' };
      }
    }
    return { purgedKeys: cleanKeys, verifiedGone: true, mode: 'binding' };
  }

  if (target.mode === 's3' && target.s3Client && target.endpointBase) {
    for (const k of cleanKeys) {
      const delResp = await target.s3Client.fetch(buildS3ObjectUrl(target, k), {
        method: 'DELETE',
      });
      if (!delResp.ok && delResp.status !== 404) {
        throw new Error(`Cloudflare R2 DELETE failed (${delResp.status}) for ${k}`);
      }
      const head = await headR2Object(env, k);
      if (head.exists) {
        return { purgedKeys: cleanKeys, verifiedGone: false, mode: 's3' };
      }
    }
    return { purgedKeys: cleanKeys, verifiedGone: true, mode: 's3' };
  }

  return { purgedKeys: [], verifiedGone: false, mode: 'unconfigured' };
}

export interface R2ListedObjectSummary {
  key: string;
  size: number;
  uploadedIso: string;
}

export async function listR2UsageSummary(
  env: R2RuntimeEnv,
  prefix = ''
): Promise<{
  mode: ResolvedR2Target['mode'];
  bucket: string;
  objectCount: number;
  usedBytes: number;
  capacityBytes: number;
  objects: R2ListedObjectSummary[];
}> {
  const target = resolveR2Target(env);

  if (target.mode === 'binding' && target.binding) {
    const listed = await target.binding.list({ prefix, limit: 200 });
    const objects = listed.objects.map((o) => ({
      key: o.key,
      size: o.size,
      uploadedIso: o.uploaded.toISOString(),
    }));
    const usedBytes = objects.reduce((acc, o) => acc + o.size, 0);
    return {
      mode: 'binding',
      bucket: target.bucketName,
      objectCount: objects.length,
      usedBytes,
      capacityBytes: R2_FREE_TIER_BYTES,
      objects,
    };
  }

  if (target.mode === 's3' && target.s3Client && target.endpointBase) {
    const listUrl = new URL(`${target.endpointBase}/${target.bucketName}`);
    listUrl.searchParams.set('list-type', '2');
    listUrl.searchParams.set('max-keys', '200');
    if (prefix) listUrl.searchParams.set('prefix', prefix);

    const resp = await target.s3Client.fetch(listUrl.toString(), { method: 'GET' });
    if (!resp.ok) {
      throw new Error(`Cloudflare R2 ListObjectsV2 failed (${resp.status})`);
    }
    const xml = await resp.text();
    const objects: R2ListedObjectSummary[] = [];
    const contentBlocks = xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g);
    for (const block of contentBlocks) {
      const inner = block[1] ?? '';
      const key = inner.match(/<Key>([^<]+)<\/Key>/)?.[1] ?? '';
      const size = Number(inner.match(/<Size>(\d+)<\/Size>/)?.[1] ?? 0);
      const uploadedIso =
        inner.match(/<LastModified>([^<]+)<\/LastModified>/)?.[1] ?? new Date().toISOString();
      if (key) {
        objects.push({ key, size, uploadedIso });
      }
    }
    const usedBytes = objects.reduce((acc, o) => acc + o.size, 0);
    return {
      mode: 's3',
      bucket: target.bucketName,
      objectCount: objects.length,
      usedBytes,
      capacityBytes: R2_FREE_TIER_BYTES,
      objects,
    };
  }

  return {
    mode: 'unconfigured',
    bucket: target.bucketName,
    objectCount: 0,
    usedBytes: 0,
    capacityBytes: R2_FREE_TIER_BYTES,
    objects: [],
  };
}
