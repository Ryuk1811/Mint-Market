import { AwsClient } from 'aws4fetch';
import { z } from 'zod';
import type { Env } from './health';
import {
  parseEdgeEncryptedOrJsonBody,
  runEdgeSecurityGuards,
  verifyEdgeActorOrChallenge,
} from './security/_helpers';
import { MAX_MEDIA_BYTES } from '../../src/lib/mediaBinary';
import { buildCorsHeaders } from '../../src/lib/securityEdge';

const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/svg+xml',
  'model/gltf-binary',
  'application/json',
]);

const UploadRequestSchema = z.object({
  creatorPubkey: z.string().min(32).max(44),
  fileName: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .regex(/^[a-zA-Z0-9._-]+$/, 'File name may only contain letters, numbers, dots, underscores, or hyphens.'),
  contentType: z.string().refine((t) => ALLOWED_MIME_TYPES.has(t), 'Only PNG, JPG, SVG, or artwork info files are allowed.'),
  byteSize: z.number().int().positive().max(MAX_MEDIA_BYTES, 'Maximum file size is 5 MB.'),
  challengeToken: z.string().min(16).max(512),
  authMessage: z.string().min(16).max(512),
  authSignatureBase58: z.string().min(64).max(128),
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
    routeKey: 'upload-url-post',
    rateLimitPerMin: 15,
  });
  if (!guard.ok) return guard.response;

  const bodyState = await parseEdgeEncryptedOrJsonBody({
    request,
    env,
    pathname: '/api/upload-url',
    corsHeaders: guard.corsHeaders,
  });
  if (!bodyState.ok) return bodyState.response;

  const parsed = UploadRequestSchema.safeParse(bodyState.body);
  if (!parsed.success) {
    return bodyState.respondJson(
      { ok: false, error: 'Please check the file details and try again.', issues: parsed.error.issues },
      400
    );
  }

  const {
    creatorPubkey,
    fileName,
    contentType,
    byteSize,
    challengeToken,
    authMessage,
    authSignatureBase58,
  } = parsed.data;

  const actor = await verifyEdgeActorOrChallenge({
    request,
    env,
    purpose: 'upload-url',
    expectedPubkey: creatorPubkey,
    challengeToken,
    authMessage,
    authSignatureBase58,
  });
  if (!actor.authorized) {
    return bodyState.respondJson({ ok: false, error: actor.error }, 401);
  }

  if (!env.R2_ACCESS_KEY_ID || !env.R2_SECRET_ACCESS_KEY || !env.R2_S3_ENDPOINT) {
    return bodyState.respondJson(
      { ok: false, error: 'File storage service is temporarily unavailable.' },
      503
    );
  }

  const bucket = env.R2_BUCKET_NAME ?? 'mintmarket';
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
      headers: {
        'Content-Type': contentType,
        'Content-Length': String(byteSize),
      },
    }),
    { aws: { signQuery: true } }
  );

  const publicBase = env.R2_PUBLIC_BASE_URL?.replace(/\/$/, '') ?? '';
  return bodyState.respondJson({
    ok: true,
    uploadUrl: signedRequest.url,
    objectKey: safeKey,
    publicUri: publicBase ? `${publicBase}/${safeKey}` : null,
    expiresInSeconds: 300,
    signedContentLength: byteSize,
  });
};
