import { z } from 'zod';
import type { Env } from './health';
import {
  parseEdgeEncryptedOrJsonBody,
  runEdgeSecurityGuards,
  verifyEdgeActorOrChallenge,
} from './security/_helpers';
import { compressPayloadForStorage } from '../../src/lib/compression';
import { base64ToBytes } from '../../src/lib/e2eeCrypto';
import {
  MAX_MEDIA_BYTES,
  MIN_MEDIA_DIMENSION_PX,
  detectDangerousSvgPatterns,
  deriveAspectHint,
  extractSvgDimensions,
  formatAspectRatioLabel,
  parseBinaryRasterDimensions,
} from '../../src/lib/mediaBinary';
import {
  checkFirestoreSha256Exists,
  checkMarkersAvailableOnChain,
  deriveDeterministicMarkerKeypair,
  resolveCanonicalCosignerSecret,
  resolveEffectiveClusterEnv,
  resolveServerRpcEndpoints,
} from '../../src/lib/protocolSettlement';
import { buildMediaObjectKey } from '../../src/lib/networkNamespace';
import { putCompressedR2Object, resolveR2Target, headR2Object } from '../../src/lib/r2Storage';
import { buildCorsHeaders, sanitizeAndValidateSvg } from '../../src/lib/securityEdge';

const EncryptedUploadBodySchema = z.object({
  fileName: z.string().trim().min(1).max(160).optional(),
  mimeType: z.string().max(64).optional(),
  // MAX_MEDIA_BYTES is 25 MB of raw media; base64 inflates by ~4/3, plus JSON
  // envelope overhead. 40 MB gives ample headroom for a 25 MB file.
  dataBase64: z.string().min(8).max(40_000_000),
  creatorPubkey: z.string().min(32).max(128).optional(),
  challengeToken: z.string().max(512).optional(),
  authMessage: z.string().max(512).optional(),
  authSignatureBase58: z.string().max(256).optional(),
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
    routeKey: 'upload-post',
    rateLimitPerMin: 15,
  });
  if (!guard.ok) return guard.response;

  const r2Target = resolveR2Target(env);
  if (r2Target.mode === 'unconfigured') {
    return Response.json(
      { ok: false, error: 'Media storage is temporarily unavailable. Please try again.' },
      { status: 503, headers: { 'Cache-Control': 'no-store', ...guard.corsHeaders } }
    );
  }

  const contentType = (request.headers.get('Content-Type') ?? '').toLowerCase();

  let buffer: Uint8Array;
  let creatorPubkey: string | undefined;
  let challengeToken: string | undefined;
  let authMessage: string | undefined;
  let authSignatureBase58: string | undefined;
  let respondJson: (data: unknown, status?: number) => Promise<Response> = async (
    data,
    status = 200
  ) =>
    Response.json(data, {
      status,
      headers: {
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        ...guard.corsHeaders,
      },
    });

  if (contentType.includes('application/json')) {
    const bodyState = await parseEdgeEncryptedOrJsonBody({
      request,
      env,
      pathname: '/api/upload',
      corsHeaders: guard.corsHeaders,
      maxBodyBytes: 40 * 1024 * 1024,
    });
    if (!bodyState.ok) return bodyState.response;
    respondJson = bodyState.respondJson;

    const parsed = EncryptedUploadBodySchema.safeParse(bodyState.body);
    if (!parsed.success) {
      return respondJson(
        { ok: false, error: 'Invalid upload payload.', issues: parsed.error.issues },
        400
      );
    }

    try {
      buffer = base64ToBytes(parsed.data.dataBase64);
    } catch {
      return respondJson({ ok: false, error: 'Could not read uploaded image data.' }, 400);
    }
    creatorPubkey = parsed.data.creatorPubkey;
    challengeToken = parsed.data.challengeToken;
    authMessage = parsed.data.authMessage;
    authSignatureBase58 = parsed.data.authSignatureBase58;
  } else {
    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return respondJson(
        { ok: false, error: 'Unsupported upload format.' },
        400
      );
    }

    const fileEntry = formData.get('file');
    if (!fileEntry || typeof fileEntry === 'string') {
      return respondJson({ ok: false, error: 'Missing image file field.' }, 400);
    }

    const file = fileEntry as File;
    if (file.size <= 0) {
      return respondJson({ ok: false, error: 'Uploaded file is empty.' }, 400);
    }
    if (file.size > MAX_MEDIA_BYTES) {
      return respondJson({ ok: false, error: 'Image exceeds the 25.00 MB limit.' }, 413);
    }

    buffer = new Uint8Array(await file.arrayBuffer());
    const pk = formData.get('creatorPubkey');
    const tok = formData.get('challengeToken');
    const msg = formData.get('authMessage');
    const sig = formData.get('authSignatureBase58');
    creatorPubkey = typeof pk === 'string' ? pk : undefined;
    challengeToken = typeof tok === 'string' ? tok : undefined;
    authMessage = typeof msg === 'string' ? msg : undefined;
    authSignatureBase58 = typeof sig === 'string' ? sig : undefined;
  }

  if (buffer.byteLength <= 0) {
    return respondJson({ ok: false, error: 'Uploaded image file is empty.' }, 400);
  }
  if (buffer.byteLength > MAX_MEDIA_BYTES) {
    return respondJson({ ok: false, error: 'Image exceeds the 25.00 MB limit.' }, 413);
  }

  const actor = await verifyEdgeActorOrChallenge({
    request,
    env,
    purpose: 'upload',
    expectedPubkey: creatorPubkey,
    challengeToken,
    authMessage,
    authSignatureBase58,
  });
  if (!actor.authorized) {
    return respondJson({ ok: false, error: actor.error }, 401);
  }

  const creatorUid = actor.uid ?? `wallet:${actor.pubkey ?? 'verified'}`;

  let mimeType: 'image/png' | 'image/jpeg' | 'image/svg+xml' | 'image/webp' | 'image/gif' | 'model/gltf-binary';
  let ext: 'png' | 'jpg' | 'svg' | 'webp' | 'gif' | 'glb';
  let width: number;
  let height: number;
  let storedBytesInput: Uint8Array;

  const isPng =
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47;
  const isJpg = buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isWebp = buffer.length >= 12 && buffer[0] === 0x52 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x46 && buffer[8] === 0x57 && buffer[9] === 0x45 && buffer[10] === 0x42 && buffer[11] === 0x50;
  const isGif = buffer.length >= 6 && buffer[0] === 0x47 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x38 && (buffer[4] === 0x37 || buffer[4] === 0x39) && buffer[5] === 0x61;
  const isGlb = buffer.length >= 4 && buffer[0] === 0x67 && buffer[1] === 0x6c && buffer[2] === 0x54 && buffer[3] === 0x46;

  if (isPng || isJpg) {
    mimeType = isPng ? 'image/png' : 'image/jpeg';
    ext = isPng ? 'png' : 'jpg';
    const dims = parseBinaryRasterDimensions(buffer, mimeType);
    if (!dims || Math.min(dims.width, dims.height) < MIN_MEDIA_DIMENSION_PX) {
      return respondJson(
        { ok: false, error: 'Image resolution must be at least 720px on the shortest side.' },
        400
      );
    }
    width = dims.width;
    height = dims.height;
    storedBytesInput = buffer;
  } else if (isWebp || isGif) {
    mimeType = isWebp ? 'image/webp' : 'image/gif';
    ext = isWebp ? 'webp' : 'gif';
    width = 0;
    height = 0;
    storedBytesInput = buffer;
  } else if (isGlb) {
    mimeType = 'model/gltf-binary';
    ext = 'glb';
    width = 0;
    height = 0;
    storedBytesInput = buffer;
  } else {
    const rawSvg = new TextDecoder().decode(buffer);
    const danger = detectDangerousSvgPatterns(rawSvg);
    if (danger) {
      return respondJson({ ok: false, error: danger }, 400);
    }
    const cleanSvgRes = sanitizeAndValidateSvg(rawSvg);
    if (!cleanSvgRes.valid) {
      return respondJson(
        { ok: false, error: 'Only PNG, JPG, WEBP, GIF, SVG, or GLB artwork files are accepted.' },
        415
      );
    }
    const dims = extractSvgDimensions(cleanSvgRes.svg);
    mimeType = 'image/svg+xml';
    ext = 'svg';
    width = dims.width;
    height = dims.height;
    storedBytesInput = new TextEncoder().encode(cleanSvgRes.svg);
  }

  const compressed = await compressPayloadForStorage(storedBytesInput, mimeType);

  const cluster = resolveEffectiveClusterEnv(env, request.headers.get('X-MM-Network'));
  const projectId = env.FIREBASE_PROJECT_ID || 'mintmarket1';
  const dup = await checkFirestoreSha256Exists(
    projectId,
    compressed.sha256,
    undefined,
    cluster.network
  );
  if (dup.duplicate) {
    return respondJson(
      {
        ok: false,
        error:
          dup.status === 'minted'
            ? 'This 1-of-1 artwork has already been minted on Mint Market.'
            : 'This 1-of-1 artwork already has an active listing on Mint Market.',
      },
      409
    );
  }

  const cosignerSecret = resolveCanonicalCosignerSecret(env);
  if (cosignerSecret) {
    const markerKp = await deriveDeterministicMarkerKeypair(
      cosignerSecret,
      'artwork',
      compressed.sha256,
      cluster.network
    );
    const rpcEndpoints = resolveServerRpcEndpoints(cluster.env);
    try {
      const markerCheck = await checkMarkersAvailableOnChain(rpcEndpoints, [
        markerKp.publicKey.toBase58(),
      ]);
      if (!markerCheck.available) {
        return respondJson(
          {
            ok: false,
            error:
              'This 1-of-1 artwork has already been minted on Solana.',
          },
          409
        );
      }
    } catch {
      // Non-fatal if check is unavailable during upload; verified strictly before mint
    }
  }

  const key = buildMediaObjectKey(crypto.randomUUID(), ext, cluster.network);

  const putRes = await putCompressedR2Object({
    env,
    key,
    bytes: compressed.payload,
    contentType: mimeType,
    codec: compressed.codec,
    customMetadata: {
      'creator-uid': creatorUid,
      sha256: compressed.sha256,
      'raw-bytes': String(compressed.rawBytes),
      'stored-bytes': String(compressed.storedBytes),
      codec: compressed.codec,
    },
  });

  if (!putRes.stored) {
    return respondJson(
      { ok: false, error: 'Media storage is temporarily unavailable. Please try again.' },
      503
    );
  }

  // VERIFY the object actually landed in the bucket before reporting success.
  // Without this, a listing can be published pointing at a media key that was
  // never persisted (broken preview + "status update pending" parity drift).
  const mediaHead = await headR2Object(env, key).catch(() => ({
    exists: false,
    size: 0,
    customMetadata: {} as Record<string, string>,
  }));
  if (!mediaHead.exists) {
    return respondJson(
      {
        ok: false,
        error: 'Artwork media could not be verified in storage. Please try again.',
      },
      503
    );
  }

  const url = `/api/storage?key=${encodeURIComponent(key)}`;
  return respondJson(
    {
      ok: true,
      url,
      objectKey: key,
      storageBucket: putRes.bucket,
      mimeType,
      byteSize: compressed.rawBytes,
      rawBytes: compressed.rawBytes,
      storedBytes: compressed.storedBytes,
      compressionCodec: compressed.codec,
      savingsPercent: compressed.savingsPercent,
      sha256: compressed.sha256,
      width,
      height,
      aspectRatioLabel: formatAspectRatioLabel(width, height),
      aspectHint: deriveAspectHint(width, height),
    },
    201
  );
};
