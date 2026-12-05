import * as ed25519 from '@noble/ed25519';
import bs58 from 'bs58';
import type { Env } from './health';
import { compressPayloadForStorage } from '../../src/lib/compression';
import { verifyFirebaseBearerToken } from '../../src/lib/firebaseAuthServer';
import {
  MAX_MEDIA_BYTES,
  MIN_MEDIA_DIMENSION_PX,
  detectDangerousSvgPatterns,
  deriveAspectHint,
  extractSvgDimensions,
  formatAspectRatioLabel,
  parseBinaryRasterDimensions,
} from '../../src/lib/mediaBinary';
import { putCompressedR2Object } from '../../src/lib/r2Storage';
import {
  checkFirestoreSha256Exists,
  checkMarkersAvailableOnChain,
  deriveDeterministicMarkerKeypair,
  resolveServerRpcEndpoint,
} from '../../src/lib/protocolSettlement';

function sanitizeEdgeSvg(rawSvg: string): string {
  return rawSvg
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject\b[^>]*>[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<(iframe|object|embed)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(?:xlink:)?href\s*=\s*(?:"\s*javascript:[^"]*"|'\s*javascript:[^']*')/gi, '');
}

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return Response.json({ ok: false, error: 'Expected multipart/form-data upload.' }, { status: 400 });
  }

  const fileEntry = formData.get('file');
  if (!fileEntry || typeof fileEntry === 'string') {
    return Response.json({ ok: false, error: 'Missing image file field.' }, { status: 400 });
  }

  const file = fileEntry as File;
  if (file.size <= 0) {
    return Response.json({ ok: false, error: 'Uploaded file is empty.' }, { status: 400 });
  }
  if (file.size > MAX_MEDIA_BYTES) {
    return Response.json({ ok: false, error: 'Image exceeds the 2.00 MB limit.' }, { status: 413 });
  }

  const authRes = await verifyFirebaseBearerToken(
    request.headers.get('Authorization'),
    env.FIREBASE_PROJECT_ID || 'mintmarket1'
  );
  const creatorUid = authRes.verified ? authRes.user.uid : 'anon';

  const creatorPubkey = formData.get('creatorPubkey');
  const authMessage = formData.get('authMessage');
  const authSignature = formData.get('authSignatureBase58');
  if (
    typeof creatorPubkey === 'string' &&
    typeof authMessage === 'string' &&
    typeof authSignature === 'string'
  ) {
    try {
      const ok = await ed25519.verifyAsync(
        bs58.decode(authSignature),
        new TextEncoder().encode(authMessage),
        bs58.decode(creatorPubkey)
      );
      if (!ok || !authMessage.includes(creatorPubkey)) {
        return Response.json({ ok: false, error: 'Wallet verification mismatch.' }, { status: 401 });
      }
    } catch {
      return Response.json({ ok: false, error: 'Malformed wallet signature.' }, { status: 401 });
    }
  }

  const buffer = new Uint8Array(await file.arrayBuffer());
  const isPng =
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47;
  const isJpg = buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;

  let mimeType: 'image/png' | 'image/jpeg' | 'image/svg+xml';
  let ext: 'png' | 'jpg' | 'svg';
  let width: number;
  let height: number;
  let storedBytesInput: Uint8Array;

  if (isPng || isJpg) {
    mimeType = isPng ? 'image/png' : 'image/jpeg';
    ext = isPng ? 'png' : 'jpg';
    const dims = parseBinaryRasterDimensions(buffer, mimeType);
    if (!dims || Math.min(dims.width, dims.height) < MIN_MEDIA_DIMENSION_PX) {
      return Response.json(
        { ok: false, error: 'Image resolution must meet the 720p minimum baseline on the shortest side.' },
        { status: 400 }
      );
    }
    width = dims.width;
    height = dims.height;
    storedBytesInput = buffer;
  } else {
    const rawSvg = new TextDecoder().decode(buffer);
    const danger = detectDangerousSvgPatterns(rawSvg);
    if (danger) {
      return Response.json({ ok: false, error: danger }, { status: 400 });
    }
    const cleanSvg = sanitizeEdgeSvg(rawSvg);
    if (!cleanSvg.toLowerCase().includes('<svg')) {
      return Response.json({ ok: false, error: 'Unsupported file format. Only PNG, JPG, or SVG allowed.' }, { status: 415 });
    }
    const dims = extractSvgDimensions(cleanSvg);
    mimeType = 'image/svg+xml';
    ext = 'svg';
    width = dims.width;
    height = dims.height;
    storedBytesInput = new TextEncoder().encode(cleanSvg);
  }

  const compressed = await compressPayloadForStorage(storedBytesInput, mimeType);

  const projectId = env.FIREBASE_PROJECT_ID || 'mintmarket1';
  const dup = await checkFirestoreSha256Exists(projectId, compressed.sha256);
  if (dup.duplicate) {
    return Response.json(
      {
        ok: false,
        error:
          dup.status === 'minted'
            ? 'Duplicate 1-of-1 artwork rejected: this media has already been minted on-chain.'
            : 'Duplicate 1-of-1 artwork rejected: this media is already active in Mint Market.',
      },
      { status: 409 }
    );
  }

  const cosignerSecret = env.MARKETPLACE_COSIGNER_SECRET?.trim();
  if (cosignerSecret) {
    const markerKp = await deriveDeterministicMarkerKeypair(
      cosignerSecret,
      'artwork',
      compressed.sha256
    );
    const rpcUrl = resolveServerRpcEndpoint(env);
    try {
      const markerCheck = await checkMarkersAvailableOnChain(rpcUrl, [
        markerKp.publicKey.toBase58(),
      ]);
      if (!markerCheck.available) {
        return Response.json(
          {
            ok: false,
            error:
              'Duplicate 1-of-1 artwork rejected: an on-chain Marker already exists for this media on Solana Mainnet-Beta.',
          },
          { status: 409 }
        );
      }
    } catch {
      // Non-fatal if fallback RPC rate-limits during upload; prepare/cosign enforces strictly
    }
  }

  const key = `media/${crypto.randomUUID()}.${ext}`;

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
    return Response.json(
      { ok: false, error: 'Cloudflare R2 is not configured for Mint Market uploads.' },
      { status: 503 }
    );
  }

  const url = `/api/storage?key=${encodeURIComponent(key)}`;
  return Response.json(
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
    { status: 201 }
  );
};
