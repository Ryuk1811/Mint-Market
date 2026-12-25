import { z } from 'zod';
import type { Env } from './health';
import {
  parseEdgeEncryptedOrJsonBody,
  runEdgeSecurityGuards,
  verifyEdgeActorOrChallenge,
} from './security/_helpers';
import { compressPayloadForStorage, gzipDecompressBytes } from '../../src/lib/compression';
import { CANONICAL_SITE_ORIGIN, normalizeCanonicalSiteOrigin } from '../../src/lib/ipfsR2Archive';
import { LazyMintMetadataSchema } from '../../src/lib/lazyMintVoucher';
import { buildPurgedOriginPointerMetadata } from '../../src/lib/optionBHandoff';
import {
  buildMetadataObjectKey,
  normalizeSolanaNetwork,
} from '../../src/lib/networkNamespace';
import { fetchEdgeListingBySlug } from '../../src/lib/firestoreRestEdge';
import { getR2Object, headR2Object, putCompressedR2Object } from '../../src/lib/r2Storage';
import { buildCorsHeaders } from '../../src/lib/securityEdge';

const MetadataPostSchema = z.object({
  id: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  metadata: LazyMintMetadataSchema,
  creatorPubkey: z.string().min(32).max(44).optional(),
  challengeToken: z.string().max(512).optional(),
  authMessage: z.string().max(512).optional(),
  authSignatureBase58: z.string().max(128).optional(),
});

export const onRequestOptions: PagesFunction<Env> = async ({ request, env }) => {
  return new Response(null, {
    status: 204,
    headers: buildCorsHeaders(request.headers.get('Origin'), env, 'GET, POST, OPTIONS'),
  });
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const guard = await runEdgeSecurityGuards({
    request,
    env,
    routeKey: 'metadata-post',
    rateLimitPerMin: 20,
  });
  if (!guard.ok) return guard.response;

  const bodyState = await parseEdgeEncryptedOrJsonBody({
    request,
    env,
    pathname: '/api/metadata',
    corsHeaders: guard.corsHeaders,
  });
  if (!bodyState.ok) return bodyState.response;

  const parsed = MetadataPostSchema.safeParse(bodyState.body);
  if (!parsed.success) {
    return bodyState.respondJson(
      { ok: false, error: 'Invalid artwork details.', issues: parsed.error.issues },
      400
    );
  }

  const { id, metadata, creatorPubkey, challengeToken, authMessage, authSignatureBase58 } =
    parsed.data;

  const actor = await verifyEdgeActorOrChallenge({
    request,
    env,
    purpose: 'metadata',
    expectedPubkey: creatorPubkey,
    challengeToken,
    authMessage,
    authSignatureBase58,
  });
  if (!actor.authorized) {
    return bodyState.respondJson({ ok: false, error: actor.error }, 401);
  }

  const network = normalizeSolanaNetwork(request.headers.get('X-MM-Network'));
  const metadataKey = buildMetadataObjectKey(id, network);

  const existingMeta = await headR2Object(env, metadataKey).catch(() => ({
    exists: false,
    size: 0,
    customMetadata: {} as Record<string, string>,
  }));
  const existingUid = existingMeta.customMetadata['creator-uid'];
  if (existingMeta.exists && existingUid && actor.uid && existingUid !== actor.uid) {
    return bodyState.respondJson(
      { ok: false, error: 'You do not have permission to update this listing.' },
      403
    );
  }

  const compressed = await compressPayloadForStorage(
    new TextEncoder().encode(JSON.stringify(metadata)),
    'application/json'
  );

  const metaPut = await putCompressedR2Object({
    env,
    key: metadataKey,
    bytes: compressed.payload,
    contentType: 'application/json',
    codec: compressed.codec,
    customMetadata: {
      'listing-id': id,
      'creator-uid': actor.uid ?? existingUid ?? 'wallet',
      sha256: compressed.sha256,
      'raw-bytes': String(compressed.rawBytes),
      'stored-bytes': String(compressed.storedBytes),
    },
  });

  if (!metaPut.stored) {
    return bodyState.respondJson(
      {
        ok: false,
        error: 'Artwork storage is temporarily unavailable. Please try again.',
      },
      503
    );
  }

  return bodyState.respondJson(
    {
      ok: true,
      id,
      metadataObjectKey: metadataKey,
      rawBytes: compressed.rawBytes,
      storedBytes: compressed.storedBytes,
      compressionCodec: compressed.codec,
      savingsPercent: compressed.savingsPercent,
      sha256: compressed.sha256,
    },
    201
  );
};

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  const id = (url.searchParams.get('id') ?? '').trim();
  const pinnedSite = normalizeCanonicalSiteOrigin(env.SITE_ORIGIN || CANONICAL_SITE_ORIGIN);
  const requestedNetwork =
    url.searchParams.get('network') ?? request.headers.get('X-MM-Network');
  const network = normalizeSolanaNetwork(requestedNetwork);
  const obj =
    (await getR2Object(env, buildMetadataObjectKey(id, network))) ??
    (requestedNetwork ? null : await getR2Object(env, buildMetadataObjectKey(id, 'devnet')));
  if (obj) {
    const decoded =
      obj.contentEncoding === 'gzip' ? await gzipDecompressBytes(obj.bytes) : obj.bytes;
    const copy = new Uint8Array(decoded.byteLength);
    copy.set(decoded);
    return new Response(copy.buffer, {
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'public, max-age=31536000, immutable',
        'Access-Control-Allow-Origin': '*',
      },
    });
  }

  const edgeListing = await fetchEdgeListingBySlug(
    env.FIREBASE_PROJECT_ID || 'mintmarket1',
    id,
    env,
    network
  ).catch(() => null);
  if (edgeListing && (edgeListing.status === 'minted' || edgeListing.status === 'cancelled')) {
    return Response.json(
      buildPurgedOriginPointerMetadata({
        listingId: id,
        name: edgeListing.title,
        symbol: edgeListing.metadataPayload?.symbol || 'MM1',
        craftedBy: edgeListing.craftedBy || 'Independent Artist',
        nftType: edgeListing.nftType,
        beneficiaryAddress: edgeListing.beneficiaryAddress || '',
        originSite: edgeListing.metadataPayload?.origin_provenance?.site || pinnedSite,
        sha256: edgeListing.sha256,
        storageState: edgeListing.status === 'minted' ? 'purged_sold' : 'purged_cancelled',
        txSignature: edgeListing.mintTxSignature,
        mintedAssetAddress: edgeListing.mintedAssetAddress,
        permanentImageUri: edgeListing.permanentImageUri,
        imageMimeType:
          edgeListing.imageMimeType ||
          edgeListing.metadataPayload?.properties?.files?.[0]?.type,
      }),
      {
        headers: {
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'public, max-age=31536000, immutable',
          'Access-Control-Allow-Origin': '*',
        },
      }
    );
  }

  return Response.json(
    { ok: false, error: 'Artwork metadata not found.' },
    {
      status: 404,
      headers: {
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Access-Control-Allow-Origin': '*',
      },
    }
  );
};
