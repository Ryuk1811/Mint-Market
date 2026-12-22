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
import { decryptR2StagingBytes, encryptR2StagingBytes } from './e2eeServer';
import { resolveCredentials, type CredentialEnv } from './credentials.server';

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
  R2_STAGE_ENCRYPTION_KEY?: string;
  E2EE_MASTER_SECRET?: string;
  MARKETPLACE_COSIGNER_SECRET?: string;
}

export interface ResolvedR2Target {
  mode: 'binding' | 's3' | 'unconfigured';
  bucketName: string;
  endpointBase?: string;
  publicBaseUrl?: string;
  binding?: R2BindingMinimal;
  s3Client?: AwsClient;
}

function resolveStagingEncryptionSecret(env: R2RuntimeEnv): string | null {
  const creds = resolveCredentials(env as CredentialEnv);
  const s =
    creds.r2.stageEncryptionKey ||
    creds.e2ee.masterSecret ||
    creds.marketplace.cosignerSecret;
  return s || null;
}

function isStagingObjectKey(cleanKey: string): boolean {
  return cleanKey.startsWith('media/') || cleanKey.startsWith('metadata/');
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
  // Unified credentials — single source of truth for dev + production
  const creds = resolveCredentials(env as CredentialEnv);
  const bucketName = creds.r2.bucketName || 'mintmarket';
  const publicBaseUrl = creds.r2.publicBaseUrl || undefined;

  if (env.MINT_MARKET_R2) {
    return {
      mode: 'binding',
      bucketName,
      publicBaseUrl,
      binding: env.MINT_MARKET_R2,
    };
  }

  const accessKeyId = creds.r2.accessKeyId;
  const secretAccessKey = creds.r2.secretAccessKey;
  const endpointBase = normalizeR2Endpoint(
    creds.r2.s3Endpoint,
    creds.r2.accountId,
    bucketName
  );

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
  const meta: Record<string, string> = { ...(params.customMetadata ?? {}) };

  let bytesToStore = params.bytes;
  let storedContentType = params.contentType;
  let storedCodec: CompressionCodec = params.codec;

  const stageSecret = resolveStagingEncryptionSecret(params.env);
  if (stageSecret && isStagingObjectKey(cleanKey) && meta['x-mm-enc'] !== 'aes-256-gcm') {
    const encrypted = await encryptR2StagingBytes({
      masterSecret: stageSecret,
      objectKey: cleanKey,
      bytes: params.bytes,
    });
    bytesToStore = encrypted.cipherBytes;
    storedContentType = 'application/octet-stream';
    storedCodec = 'none';
    meta['x-mm-enc'] = 'aes-256-gcm';
    meta['x-mm-iv'] = encrypted.ivB64;
    meta['x-mm-salt'] = encrypted.saltB64;
    meta['x-mm-orig-ct'] = params.contentType;
    meta['x-mm-orig-codec'] = params.codec;
  }

  if (target.mode === 'binding' && target.binding) {
    const copy = new Uint8Array(bytesToStore.byteLength);
    copy.set(bytesToStore);
    await target.binding.put(cleanKey, copy.buffer, {
      httpMetadata: {
        contentType: storedContentType,
        ...(storedCodec === 'gzip' ? { contentEncoding: 'gzip' } : {}),
        cacheControl: 'public, max-age=31536000, immutable',
      },
      customMetadata: meta,
    });
    return { stored: true, bucket: target.bucketName, mode: 'binding', key: cleanKey };
  }

  if (target.mode === 's3' && target.s3Client && target.endpointBase) {
    const headers: Record<string, string> = {
      'Content-Type': storedContentType,
      'Cache-Control': 'public, max-age=31536000, immutable',
    };
    if (storedCodec === 'gzip') {
      headers['Content-Encoding'] = 'gzip';
    }
    for (const [k, v] of Object.entries(meta)) {
      if (v) {
        headers[`x-amz-meta-${k.toLowerCase()}`] = v;
      }
    }

    const copy = new Uint8Array(bytesToStore.byteLength);
    copy.set(bytesToStore);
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

async function maybeDecryptStagingObject(
  env: R2RuntimeEnv,
  cleanKey: string,
  bytes: Uint8Array,
  rawContentType: string,
  rawContentEncoding: string | undefined,
  customMetadata: Record<string, string>,
  etag?: string
): Promise<FetchedR2Object> {
  if (
    customMetadata['x-mm-enc'] === 'aes-256-gcm' &&
    customMetadata['x-mm-iv'] &&
    customMetadata['x-mm-salt']
  ) {
    const stageSecret = resolveStagingEncryptionSecret(env);
    if (!stageSecret) {
      throw new Error('Encrypted staging object requires staging decryption key.');
    }
    const decrypted = await decryptR2StagingBytes({
      masterSecret: stageSecret,
      objectKey: cleanKey,
      cipherBytes: bytes,
      ivB64: customMetadata['x-mm-iv'],
      saltB64: customMetadata['x-mm-salt'],
    });
    const origCt = customMetadata['x-mm-orig-ct'] || 'application/octet-stream';
    const origCodec = customMetadata['x-mm-orig-codec'];
    const contentEncoding =
      origCodec === 'gzip' && isGzipMagicBytes(decrypted) ? 'gzip' : undefined;
    return {
      bytes: decrypted,
      contentType: origCt,
      contentEncoding,
      etag,
      customMetadata,
    };
  }

  return {
    bytes,
    contentType: rawContentType,
    contentEncoding: rawContentEncoding,
    etag,
    customMetadata,
  };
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
    const meta = obj.customMetadata ?? {};
    const contentEncoding =
      obj.httpMetadata?.contentEncoding === 'gzip' && isGzipMagicBytes(buf)
        ? 'gzip'
        : undefined;
    return maybeDecryptStagingObject(
      env,
      cleanKey,
      buf,
      obj.httpMetadata?.contentType || 'application/octet-stream',
      contentEncoding,
      meta,
      obj.httpEtag
    );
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
    const contentEncoding = isGzipMagicBytes(buf) ? 'gzip' : undefined;
    return maybeDecryptStagingObject(
      env,
      cleanKey,
      buf,
      resp.headers.get('content-type') || 'application/octet-stream',
      contentEncoding,
      customMetadata,
      resp.headers.get('etag') || undefined
    );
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
