import { z } from 'zod';
import type { Env } from '../health';
import {
  parseEdgeEncryptedOrJsonBody,
  resolveEdgeMasterSecret,
  runEdgeSecurityGuards,
  verifyEdgeActorOrChallenge,
} from '../security/_helpers';
import { gzipDecompressBytes } from '../../../src/lib/compression';
import { base64ToBytes } from '../../../src/lib/e2eeCrypto';
import { issueCosignPermitToken } from '../../../src/lib/e2eeServer';
import {
  CANONICAL_SITE_ORIGIN,
  archivePreMintIpfsBundleToR2,
  normalizeCanonicalSiteOrigin,
} from '../../../src/lib/ipfsR2Archive';
import {
  LazyMintMetadataSchema,
  LazyMintVoucherSchema,
  verifyCreatorVoucherSignature,
} from '../../../src/lib/lazyMintVoucher';
import { extractR2KeyFromUrl } from '../../../src/lib/optionBHandoff';
import {
  checkFirestoreSha256Exists,
  checkMarkersAvailableOnChain,
  deriveDeterministicMarkerKeypair,
  derivePlatformCosignerKeypair,
  resolveCanonicalCosignerSecret,
  resolveEffectiveClusterEnv,
  resolveServerRpcEndpoints,
} from '../../../src/lib/protocolSettlement';
import { getR2Object, resolveR2Target } from '../../../src/lib/r2Storage';
import { buildCorsHeaders } from '../../../src/lib/securityEdge';
import {
  NATIVE_MARKER_RENT_LAMPORTS,
  isValidSolanaAddress,
} from '../../../src/lib/solanaConfig';

const PrepareMintSchema = z.object({
  mode: z.enum(['market-buy', 'self-mint']),
  listingId: z.string().uuid(),
  buyerOrCreatorPubkey: z
    .string()
    .refine(isValidSolanaAddress, 'Enter a valid Solana wallet address.'),
  sha256: z.string().max(128).optional(),
  mediaObjectKey: z.string().max(200).optional(),
  imageDataBase64: z.string().min(8).max(8_000_000).optional(),
  imageMimeType: z
    .enum([
      'image/png',
      'image/jpeg',
      'image/webp',
      'image/gif',
      'image/svg+xml',
      'model/gltf-binary',
    ])
    .optional(),
  originSite: z.string().url().optional(),
  metadata: LazyMintMetadataSchema,
  voucher: LazyMintVoucherSchema.optional(),
  creatorSignatureBase58: z.string().min(64).max(256).optional(),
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
    routeKey: 'mint-prepare',
    rateLimitPerMin: 20,
  });
  if (!guard.ok) return guard.response;

  const cosignerSecret = resolveCanonicalCosignerSecret(env);

  const r2Target = resolveR2Target(env);
  if (r2Target.mode === 'unconfigured') {
    return Response.json(
      {
        ok: false,
        error: 'Artwork storage is temporarily unavailable. Please try again later.',
      },
      { status: 503, headers: { 'Cache-Control': 'no-store', ...guard.corsHeaders } }
    );
  }

  const bodyState = await parseEdgeEncryptedOrJsonBody({
    request,
    env,
    pathname: '/api/mint/prepare',
    corsHeaders: guard.corsHeaders,
    maxBodyBytes: 10 * 1024 * 1024,
  });
  if (!bodyState.ok) return bodyState.response;

  const parsed = PrepareMintSchema.safeParse(bodyState.body);
  if (!parsed.success) {
    return bodyState.respondJson(
      { ok: false, error: 'Invalid prepare-mint payload.', issues: parsed.error.issues },
      400
    );
  }

  const data = parsed.data;

  const actor = await verifyEdgeActorOrChallenge({
    request,
    env,
    purpose: 'prepare-mint',
    expectedPubkey: data.buyerOrCreatorPubkey,
    challengeToken: data.challengeToken,
    authMessage: data.authMessage,
    authSignatureBase58: data.authSignatureBase58,
    voucher: data.voucher,
    creatorSignatureBase58: data.creatorSignatureBase58,
  });
  if (!actor.authorized) {
    return bodyState.respondJson({ ok: false, error: actor.error }, 401);
  }

  const projectId = env.FIREBASE_PROJECT_ID || 'mintmarket1';
  const cluster = resolveEffectiveClusterEnv(env, request.headers.get('X-MM-Network'));
  const rpcEndpoints = resolveServerRpcEndpoints(cluster.env);
  const sha = data.sha256?.trim().toLowerCase() || data.voucher?.sha256?.trim().toLowerCase() || '';

  if (data.mode === 'market-buy') {
    if (!data.voucher || !data.creatorSignatureBase58) {
      return bodyState.respondJson(
        { ok: false, error: 'Signed voucher and signature are required for Mint Market purchase.' },
        400
      );
    }
    if (data.voucher.network !== cluster.network) {
      return bodyState.respondJson(
        {
          ok: false,
          error: `Network mismatch: this listing is on ${data.voucher.network}, while this server is operating on ${cluster.network}.`,
        },
        409
      );
    }
    const sigCheck = await verifyCreatorVoucherSignature(
      data.voucher,
      data.creatorSignatureBase58
    );
    if (!sigCheck.valid) {
      return bodyState.respondJson(
        { ok: false, error: sigCheck.reason ?? 'Invalid listing voucher signature.' },
        401
      );
    }
    if (data.voucher.priceLamports < cluster.minListingLamports) {
      return bodyState.respondJson(
        { ok: false, error: 'Listing violates minimum 1.00 SOL floor.' },
        400
      );
    }

    if (env.MINT_MARKET_DB) {
      const row = await env.MINT_MARKET_DB.prepare(
        'SELECT status FROM lazy_listings WHERE listing_id = ? LIMIT 1'
      )
        .bind(data.listingId)
        .first<{ status?: string }>();
      if (row && (row.status === 'minted' || row.status === 'cancelled')) {
        return bodyState.respondJson(
          { ok: false, error: `This 1-of-1 listing is already ${row.status}.` },
          409
        );
      }
    }
  } else if (!sha) {
    return bodyState.respondJson(
      { ok: false, error: 'Artwork SHA-256 digest is required for Self Mint anti-duplication.' },
      400
    );
  }

  // 1. Network-scoped Firestore 1-of-1 deduplication guard
  if (sha) {
    const dupCheck = await checkFirestoreSha256Exists(
      projectId,
      sha,
      data.mode === 'market-buy' ? data.listingId : undefined,
      cluster.network
    );
    if (dupCheck.duplicate) {
      return bodyState.respondJson(
        {
          ok: false,
          error:
            dupCheck.status === 'minted'
              ? 'This 1-of-1 artwork has already been minted and permanently locked.'
              : 'This artwork is already active in another Mint Market listing.',
        },
        409
      );
    }
  }

  // 2. Verify network-scoped Native Co-Signed Marker availability on active Solana cluster
  const markerPubkeys: string[] = [];
  let artworkMarkerPubkey: string | undefined;
  let listingMarkerPubkey: string | undefined;

  if (sha) {
    const artKp = await deriveDeterministicMarkerKeypair(
      cosignerSecret,
      'artwork',
      sha,
      cluster.network
    );
    artworkMarkerPubkey = artKp.publicKey.toBase58();
    markerPubkeys.push(artworkMarkerPubkey);
  } else {
    const listKp = await deriveDeterministicMarkerKeypair(
      cosignerSecret,
      'listing',
      data.listingId,
      cluster.network
    );
    listingMarkerPubkey = listKp.publicKey.toBase58();
    markerPubkeys.push(listingMarkerPubkey);
  }

  const markerCheck = await checkMarkersAvailableOnChain(rpcEndpoints, markerPubkeys);
  if (!markerCheck.available) {
    return bodyState.respondJson(
      {
        ok: false,
        error: 'This 1-of-1 artwork has already been collected on Solana.',
      },
      409
    );
  }

  let rawMediaBytes: Uint8Array | null = null;
  let mediaMimeType: string = data.imageMimeType || 'image/png';

  if (data.imageDataBase64) {
    try {
      rawMediaBytes = base64ToBytes(data.imageDataBase64);
    } catch {
      return bodyState.respondJson(
        { ok: false, error: 'Artwork file data could not be read.' },
        400
      );
    }
  } else {
    const mediaKey =
      data.mediaObjectKey ||
      extractR2KeyFromUrl(data.metadata.image) ||
      extractR2KeyFromUrl(data.metadata.properties?.files?.[0]?.uri);

    if (!mediaKey) {
      return bodyState.respondJson(
        { ok: false, error: 'Artwork file is unavailable. Please re-upload and try again.' },
        400
      );
    }

    const r2Media = await getR2Object(env, mediaKey);
    if (!r2Media) {
      return bodyState.respondJson(
        { ok: false, error: 'Artwork file is unavailable. Please re-upload and try again.' },
        404
      );
    }

    rawMediaBytes =
      r2Media.contentEncoding === 'gzip'
        ? await gzipDecompressBytes(r2Media.bytes)
        : r2Media.bytes;
    mediaMimeType = r2Media.contentType || mediaMimeType;
  }

  const originSite = normalizeCanonicalSiteOrigin(
    data.originSite || env.SITE_ORIGIN || CANONICAL_SITE_ORIGIN
  );

  const archived = await archivePreMintIpfsBundleToR2({
    env,
    listingId: data.listingId,
    imageBytes: rawMediaBytes,
    imageMimeType: mediaMimeType,
    metadata: data.metadata,
    originSite,
    lifecycleStatus: 'pending_finality',
    dryRun: true,
    network: cluster.network,
  });

  const cosignerKp = await derivePlatformCosignerKeypair(cosignerSecret);
  const permitSecret = resolveEdgeMasterSecret(env) || cosignerSecret;
  const cosignPermitToken = await issueCosignPermitToken({
    secret: permitSecret,
    listingId: data.listingId,
    actorPubkey: data.buyerOrCreatorPubkey,
    metadataUri: archived.permanentMetadataUri,
  });

  return bodyState.respondJson({
    ok: true,
    chain: 'solana',
    listingId: data.listingId,
    imageCid: archived.imageCid,
    metadataCid: archived.metadataCid,
    permanentImageUri: archived.permanentImageUri,
    permanentMetadataUri: archived.permanentMetadataUri,
    pinnedMetadata: archived.pinnedMetadata,
    compressionStats: {
      rawBytes: archived.totalRawBytes,
      storedBytes: archived.totalStoredBytes,
      savingsPercent: archived.savingsPercent,
      imageCodec: archived.imageCodec,
      metadataCodec: archived.metadataCodec,
    },
    artworkMarkerPubkey,
    listingMarkerPubkey,
    platformCosignerPubkey: cosignerKp.publicKey.toBase58(),
    markerRentLamports: NATIVE_MARKER_RENT_LAMPORTS,
    cosignPermitToken,
  });
};
