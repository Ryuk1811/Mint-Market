import * as ed25519 from '@noble/ed25519';
import { AwsClient } from 'aws4fetch';
import bs58 from 'bs58';
import { z } from 'zod';
import type { Env } from './health';
import { MAX_MEDIA_BYTES } from '../../src/lib/mediaBinary';

const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/svg+xml',
  'application/json',
]);

const UploadRequestSchema = z.object({
  creatorPubkey: z.string().min(32).max(44),
  fileName: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .regex(/^[a-zA-Z0-9._-]+$/, 'Filename may only contain safe alphanumeric characters'),
  contentType: z.string().refine((t) => ALLOWED_MIME_TYPES.has(t), 'Only PNG, JPG, SVG, or JSON allowed'),
  byteSize: z.number().int().positive().max(MAX_MEDIA_BYTES, 'Max media size is 2 MB').optional(),
  authMessage: z.string().min(16).max(512),
  authSignatureBase58: z.string().min(64).max(128),
});

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Invalid JSON request' }, { status: 400 });
  }

  const parsed = UploadRequestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: 'Validation failed', issues: parsed.error.issues },
      { status: 400 }
    );
  }

  const { creatorPubkey, fileName, contentType, authMessage, authSignatureBase58 } = parsed.data;

  try {
    const pubBytes = bs58.decode(creatorPubkey);
    const sigBytes = bs58.decode(authSignatureBase58);
    if (pubBytes.length !== 32 || sigBytes.length !== 64) {
      return Response.json({ error: 'Malformed wallet signature' }, { status: 401 });
    }
    const msgBytes = new TextEncoder().encode(authMessage);
    const ok = await ed25519.verifyAsync(sigBytes, msgBytes, pubBytes);
    if (!ok || !authMessage.includes(creatorPubkey)) {
      return Response.json({ error: 'Wallet authentication mismatch' }, { status: 401 });
    }
  } catch {
    return Response.json({ error: 'Wallet verification error' }, { status: 401 });
  }

  if (!env.R2_ACCESS_KEY_ID || !env.R2_SECRET_ACCESS_KEY || !env.R2_S3_ENDPOINT) {
    return Response.json(
      { error: 'R2 S3 credentials are not configured in Cloudflare environment secrets.' },
      { status: 503 }
    );
  }

  const bucket = env.R2_BUCKET_NAME ?? 'mint-market-assets';
  const safeKey = `lazy-metadata/${creatorPubkey}/${crypto.randomUUID()}-${fileName}`;

  const r2 = new AwsClient({
    accessKeyId: env.R2_ACCESS_KEY_ID,
    secretAccessKey: env.R2_SECRET_ACCESS_KEY,
    service: 's3',
    region: 'auto',
  });

  const targetEndpoint = new URL(
    `${env.R2_S3_ENDPOINT.replace(/\/$/, '')}/${bucket}/${safeKey}`
  );
  targetEndpoint.searchParams.set('X-Amz-Expires', '300');

  const signedRequest = await r2.sign(
    new Request(targetEndpoint.toString(), {
      method: 'PUT',
      headers: { 'Content-Type': contentType },
    }),
    { aws: { signQuery: true } }
  );

  const publicBase = env.R2_PUBLIC_BASE_URL?.replace(/\/$/, '') ?? '';
  return Response.json({
    uploadUrl: signedRequest.url,
    objectKey: safeKey,
    publicUri: publicBase ? `${publicBase}/${safeKey}` : null,
    expiresInSeconds: 300,
  });
};
