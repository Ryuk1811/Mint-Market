import { z } from 'zod';
import type { Env } from './health';
import {
  parseEdgeEncryptedOrJsonBody,
  runEdgeSecurityGuards,
  verifyEdgeActorOrChallenge,
} from './security/_helpers';
import { compressPayloadForStorage } from '../../src/lib/compression';
import { base64ToBytes } from '../../src/lib/e2eeCrypto';
import { verifyFirebaseBearerToken } from '../../src/lib/firebaseAuthServer';
import {
  fetchEdgeCancelledListingIds,
  fetchEdgeListingBySlug,
  fetchEdgeListings,
  upsertEdgeListingSnapshotToR2,
} from '../../src/lib/firestoreRestEdge';
import {
  buildIpfsPublicUri,
  buildMetadataObjectKey,
} from '../../src/lib/networkNamespace';
import { submitIndexNowBatch } from '../../src/lib/indexNow';
import type { MarketplaceEdition } from '../../src/types/marketplace';
import {
  CANONICAL_SITE_ORIGIN,
  finalizePermanentIpfsArchiveInR2,
  normalizeCanonicalSiteOrigin,
  purgeUnmintedIpfsObjectsForListing,
  verifyPermanentIpfsArchive,
} from '../../src/lib/ipfsR2Archive';
import { getListingSlug } from '../../src/lib/slugs';
import { resolveCredentials, type CredentialEnv } from '../../src/lib/credentials.server';
import { purgeListingCache, purgeCatalogCache, getCloudflareCachePurgeOptions } from '../../src/lib/cloudflareCachePurge';
import {
  LazyMintMetadataSchema,
  LazyMintVoucherSchema,
  NFT_TYPE_VALUES,
  verifyCreatorVoucherSignature,
} from '../../src/lib/lazyMintVoucher';
import { extractR2KeyFromUrl } from '../../src/lib/optionBHandoff';
import {
  checkFirestoreSha256Exists,
  checkMarkersAvailableOnChain,
  deriveDeterministicMarkerKeypair,
  resolveCanonicalCosignerSecret,
  resolveEffectiveClusterEnv,
  resolveServerRpcEndpoints,
  signPlatformLazyMintVoucher,
  verifyTransactionSettlementOnChain,
} from '../../src/lib/protocolSettlement';
import {
  deleteAndVerifyPurgeR2,
  headR2Object,
  putCompressedR2Object,
} from '../../src/lib/r2Storage';
import { buildCorsHeaders, consumeSingleUseReplayKey } from '../../src/lib/securityEdge';
import {
  MIN_LISTING_PRICE_SOL,
  isValidSolanaAddress,
} from '../../src/lib/solanaConfig';

const AllowedImageMimeSchema = z.enum([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/svg+xml',
  'model/gltf-binary',
]);

const SignedVoucherSubmitSchema = z.object({
  mode: z.literal('signed-voucher').optional(),
  voucher: LazyMintVoucherSchema,
  metadata: LazyMintMetadataSchema,
  creatorSignatureBase58: z.string().min(64).max(256),
  mediaObjectKey: z.string().max(180).optional(),
  imageWidth: z.number().int().positive().optional(),
  imageHeight: z.number().int().positive().optional(),
  imageMimeType: AllowedImageMimeSchema.optional(),
  aspect: z.enum(['4:3', '3:4', '1:1']).optional(),
  creatorSlug: z.string().max(100).optional(),
  rawBytes: z.number().int().nonnegative().optional(),
  storedBytes: z.number().int().nonnegative().optional(),
  compressionCodec: z.enum(['gzip', 'none']).optional(),
  savingsPercent: z.number().min(0).max(100).optional(),
  sha256: z.string().max(128).optional(),
});

const AuthOnlyListingSubmitSchema = z.object({
  mode: z.literal('auth-listing'),
  listingId: z.string().uuid(),
  name: z.string().trim().min(1).max(32),
  craftedBy: z.string().trim().min(1).max(64),
  nftType: z.enum(NFT_TYPE_VALUES),
  beneficiaryAddress: z
    .string()
    .refine(isValidSolanaAddress, 'Enter a valid Solana wallet address.'),
  priceSol: z
    .number()
    .finite()
    .min(0, 'Minimum listing price is 1.00 SOL on mainnet (0 SOL allowed in devnet test mode).'),
  metadataUri: z.string().url().refine((u) => u.startsWith('https://')),
  metadata: LazyMintMetadataSchema,
  mediaObjectKey: z.string().max(180).optional(),
  imageWidth: z.number().int().positive().optional(),
  imageHeight: z.number().int().positive().optional(),
  imageMimeType: AllowedImageMimeSchema.optional(),
  aspect: z.enum(['4:3', '3:4', '1:1']).optional(),
  creatorSlug: z.string().max(100).optional(),
  rawBytes: z.number().int().nonnegative().optional(),
  storedBytes: z.number().int().nonnegative().optional(),
  compressionCodec: z.enum(['gzip', 'none']).optional(),
  savingsPercent: z.number().min(0).max(100).optional(),
  sha256: z.string().max(128).optional(),
});

const ListingSubmitSchema = z.union([AuthOnlyListingSubmitSchema, SignedVoucherSubmitSchema]);

const SettlePatchSchema = z.object({
  listingId: z.string().uuid(),
  status: z.enum(['minted', 'cancelled']),
  mintedAssetAddress: z.string().min(16).max(64).optional(),
  mintTxSignature: z.string().min(64).max(128).optional(),
  buyerPubkey: z.string().min(16).max(64).optional(),
  originSite: z.string().url().optional(),
  permanentMetadataUri: z.string().url().optional(),
  permanentImageUri: z.string().url().optional(),
  sha256: z.string().max(128).optional(),
  cancelChallengeToken: z.string().max(512).optional(),
  cancelMessage: z.string().max(512).optional(),
  cancelSignatureBase58: z.string().max(256).optional(),
  mediaObjectKey: z.string().max(180).optional(),
  imageDataBase64: z.string().min(8).max(8_000_000).optional(),
  imageMimeType: AllowedImageMimeSchema.optional(),
  metadata: LazyMintMetadataSchema.optional(),
});

function resolveEdgeCosignerSecret(env: Env): string {
  return resolveCanonicalCosignerSecret(env);
}

function randomNonceBase58(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export const onRequestOptions: PagesFunction<Env> = async ({ request, env }) => {
  return new Response(null, {
    status: 204,
    headers: buildCorsHeaders(request.headers.get('Origin'), env, 'GET, POST, PATCH, OPTIONS'),
  });
};

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const guard = await runEdgeSecurityGuards({
    request,
    env,
    routeKey: 'listings-get',
    rateLimitPerMin: 120,
    requireAppCheck: false,
  });
  if (!guard.ok) return guard.response;

  const projectId = env.FIREBASE_PROJECT_ID || 'mintmarket1';
  const cluster = resolveEffectiveClusterEnv(env, request.headers.get('X-MM-Network'));
  const [edgeEditions, cancelledIds] = await Promise.all([
    fetchEdgeListings(projectId, 100, env, cluster.network).catch((err) => {
      console.warn(`[Listings GET:${cluster.network}] edge listing fetch failed:`, err);
      return [];
    }),
    fetchEdgeCancelledListingIds(projectId, env, cluster.network).catch((err) => {
      console.warn(`[Listings GET:${cluster.network}] cancelled tombstones fetch failed:`, err);
      return [];
    }),
  ]);
  const cancelledSet = new Set(cancelledIds);

  return Response.json(
    {
      ok: true,
      network: cluster.network,
      listings: edgeEditions.filter((item) => !cancelledSet.has(item.id)),
      cancelledIds,
      configured: true,
    },
    {
      status: 200,
      headers: {
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'X-MintMarket-Network': cluster.network,
        ...guard.corsHeaders,
      },
    }
  );
};

export const onRequestPost: PagesFunction<Env> = async ({
  request,
  env,
  waitUntil,
}) => {
  const guard = await runEdgeSecurityGuards({
    request,
    env,
    routeKey: 'listings-post',
    rateLimitPerMin: 20,
  });
  if (!guard.ok) return guard.response;

  const projectId = env.FIREBASE_PROJECT_ID || 'mintmarket1';
  const authRes = await verifyFirebaseBearerToken(
    request.headers.get('Authorization'),
    projectId
  );

  if (!authRes.verified) {
    return Response.json(
      { ok: false, error: 'Account sign-in is required before publishing to Mint Market.' },
      { status: 401, headers: { 'Cache-Control': 'no-store', ...guard.corsHeaders } }
    );
  }

  const bodyState = await parseEdgeEncryptedOrJsonBody({
    request,
    env,
    pathname: '/api/listings',
    corsHeaders: guard.corsHeaders,
  });
  if (!bodyState.ok) return bodyState.response;

  const parsed = ListingSubmitSchema.safeParse(bodyState.body);
  if (!parsed.success) {
    return bodyState.respondJson(
      { ok: false, error: 'Invalid listing payload', issues: parsed.error.issues },
      400
    );
  }

  const creatorUid = authRes.user.uid;
  const cosignerSecret = resolveEdgeCosignerSecret(env);
  const cluster = resolveEffectiveClusterEnv(env, request.headers.get('X-MM-Network'));
  const rpcEndpoints = resolveServerRpcEndpoints(cluster.env);

  let voucher: z.infer<typeof LazyMintVoucherSchema>;
  let creatorSignatureBase58: string;
  let metadata: z.infer<typeof LazyMintMetadataSchema>;
  let sha256 = parsed.data.sha256?.trim().toLowerCase();

  if (parsed.data.mode === 'auth-listing') {
    if (!cosignerSecret) {
      return bodyState.respondJson(
        {
          ok: false,
          error: 'Listing service is temporarily unavailable. Please try again later.',
        },
        503
      );
    }

    // Enforce floor strictly against authoritative server cluster (`1.00 SOL` mainnet, `0 SOL` devnet).
    const minListingLamports = cluster.minListingLamports;
    const requestedLamports = Math.round(parsed.data.priceSol * 1_000_000_000);
    if (requestedLamports < minListingLamports) {
      return bodyState.respondJson(
        { ok: false, error: `Minimum listing price is ${cluster.minListingPriceSol.toFixed(2)} SOL.` },
        400
      );
    }

    const priceLamports = Math.max(minListingLamports, requestedLamports);
    const signed = await signPlatformLazyMintVoucher(cosignerSecret, {
      version: 1,
      network: cluster.network,
      protocol: 'solana',
      listingId: parsed.data.listingId,
      beneficiary: parsed.data.beneficiaryAddress.trim(),
      nftType: parsed.data.nftType,
      craftedBy: parsed.data.craftedBy,
      metadataUri: parsed.data.metadataUri,
      name: parsed.data.name,
      priceLamports,
      royaltyBps: 0,
      supplyCap: 1,
      nonce: randomNonceBase58(),
      expiresAtUnix: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 30,
      sha256,
    });
    voucher = signed.voucher;
    creatorSignatureBase58 = signed.creatorSignatureBase58;
    metadata = parsed.data.metadata;
  } else {
    voucher = parsed.data.voucher;
    creatorSignatureBase58 = parsed.data.creatorSignatureBase58;
    metadata = parsed.data.metadata;
    sha256 = sha256 || voucher.sha256?.trim().toLowerCase();
    if (voucher.network !== cluster.network) {
      return bodyState.respondJson(
        {
          ok: false,
          error: `Network mismatch: voucher is for ${voucher.network}, while server expects ${cluster.network}.`,
        },
        409
      );
    }
    const verified = await verifyCreatorVoucherSignature(voucher, creatorSignatureBase58);
    if (!verified.valid) {
      return bodyState.respondJson(
        { ok: false, error: verified.reason ?? 'Creator signature verification failed' },
        401
      );
    }
  }

  if (sha256) {
    const dup = await checkFirestoreSha256Exists(projectId, sha256, voucher.listingId, cluster.network);
    if (dup.duplicate) {
      return bodyState.respondJson(
        {
          ok: false,
          error:
            dup.status === 'minted'
              ? 'This 1-of-1 artwork has already been minted on-chain and cannot be listed again.'
              : 'This 1-of-1 artwork already has an active Mint Market listing.',
        },
        409
      );
    }
  }

  let artworkMarkerPubkey: string | undefined;
  let listingMarkerPubkey: string | undefined;
  if (cosignerSecret) {
    const markers: string[] = [];
    if (sha256) {
      const artKp = await deriveDeterministicMarkerKeypair(
        cosignerSecret,
        'artwork',
        sha256,
        cluster.network
      );
      artworkMarkerPubkey = artKp.publicKey.toBase58();
      markers.push(artworkMarkerPubkey);
    }
    const listKp = await deriveDeterministicMarkerKeypair(
      cosignerSecret,
      'listing',
      voucher.listingId,
      cluster.network
    );
    listingMarkerPubkey = listKp.publicKey.toBase58();
    markers.push(listingMarkerPubkey);

    const markerAvail = await checkMarkersAvailableOnChain(rpcEndpoints, markers);
    if (!markerAvail.available) {
      return bodyState.respondJson(
        {
          ok: false,
          error: 'This 1-of-1 artwork has already been collected on Solana.',
        },
        409
      );
    }
  }

  const metadataKey = buildMetadataObjectKey(voucher.listingId, cluster.network);
  const mediaObjectKey = parsed.data.mediaObjectKey || extractR2KeyFromUrl(metadata.image);

  // GUARD: never persist a listing that points at a media object which is not
  // actually in R2. Such a listing renders a broken preview everywhere and is
  // reported by the parity check as "Status update pending" (drift).
  if (mediaObjectKey) {
    const mediaHead = await headR2Object(env, mediaObjectKey).catch(() => ({
      exists: false,
      size: 0,
      customMetadata: {} as Record<string, string>,
    }));
    if (!mediaHead.exists) {
      return bodyState.respondJson(
        {
          ok: false,
          error:
            'The uploaded artwork could not be found in storage. Please re-upload the file and try again.',
        },
        409
      );
    }
  }
  const compressedMeta = await compressPayloadForStorage(
    new TextEncoder().encode(JSON.stringify(metadata)),
    'application/json'
  );

  const metaPut = await putCompressedR2Object({
    env,
    key: metadataKey,
    bytes: compressedMeta.payload,
    contentType: 'application/json',
    codec: compressedMeta.codec,
    customMetadata: {
      'listing-id': voucher.listingId,
      'creator-uid': creatorUid,
      sha256: sha256 || compressedMeta.sha256,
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

  const effectiveSha256 = sha256 || compressedMeta.sha256;
  const cleanCreatorSlug = parsed.data.creatorSlug?.trim() || undefined;
  const resolvedAspect = parsed.data.aspect ?? '1:1';

  if (env.MINT_MARKET_DB) {
    await env.MINT_MARKET_DB.prepare(
      `INSERT INTO lazy_listings (
        listing_id, creator_pubkey, creator_uid, creator_slug, name, metadata_uri, metadata_json,
        price_lamports, royalty_bps, collection_address, nonce,
        expires_at_unix, creator_signature, status,
        sha256, image_width, image_height, aspect,
        artwork_marker_pubkey, listing_marker_pubkey
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, 'listed', ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        voucher.listingId,
        voucher.creator,
        creatorUid,
        cleanCreatorSlug ?? null,
        voucher.name,
        voucher.metadataUri,
        JSON.stringify(metadata),
        voucher.priceLamports,
        voucher.beneficiary,
        voucher.nonce,
        voucher.expiresAtUnix,
        creatorSignatureBase58,
        effectiveSha256 ?? null,
        parsed.data.imageWidth ?? null,
        parsed.data.imageHeight ?? null,
        resolvedAspect,
        artworkMarkerPubkey ?? null,
        listingMarkerPubkey ?? null
      )
      .run();
  }

  const publishedAtIso = new Date().toISOString();
  const listingSlug = getListingSlug({ id: voucher.listingId, title: voucher.name });
  const storageBucket = env.R2_BUCKET_NAME || 'mintmarket';
  const resolvedImageUrl = mediaObjectKey
    ? `/api/storage?key=${encodeURIComponent(mediaObjectKey)}`
    : metadata.image;
  const seoSnapshot: MarketplaceEdition = {
    id: voucher.listingId,
    slug: listingSlug,
    code: `MM-${voucher.listingId.slice(0, 6).toUpperCase()}`,
    title: voucher.name,
    craftedBy: voucher.craftedBy,
    creatorUid,
    ...(cleanCreatorSlug ? { creatorSlug: cleanCreatorSlug } : {}),
    nftType: voucher.nftType,
    sidenote: metadata.description || '',
    priceSol: voucher.priceLamports / 1_000_000_000,
    imageUrl: resolvedImageUrl,
    imageWidth: parsed.data.imageWidth,
    imageHeight: parsed.data.imageHeight,
    imageMimeType: parsed.data.imageMimeType ?? metadata.properties?.files?.[0]?.type,
    aspect: parsed.data.aspect ?? '1:1',
    publishedAtIso,
    publishedAtLabel: publishedAtIso.slice(0, 10),
    protocol: 'solana',
    beneficiaryAddress: voucher.beneficiary,
    listingMode: 'lazy-voucher',
    status: 'listed',
    royaltyBps: 0,
    supplyCap: 1,
    creatorPubkey: voucher.creator,
    metadataUri: voucher.metadataUri,
    voucher,
    creatorSignatureBase58,
    storageBucket,
    mediaObjectKey: mediaObjectKey ?? undefined,
    metadataObjectKey: metadataKey,
    storageState: 'active_r2',
    sha256: sha256 || compressedMeta.sha256,
    artworkMarkerPubkey,
    listingMarkerPubkey,
    updatedAtIso: publishedAtIso,
  };

  await upsertEdgeListingSnapshotToR2(env, seoSnapshot, cluster.network);

  const pinnedOrigin = normalizeCanonicalSiteOrigin(
    env.SITE_ORIGIN || CANONICAL_SITE_ORIGIN
  );
  const listingPath = `/market/${encodeURIComponent(listingSlug)}`;
  // Only submit IndexNow for Mainnet listings — Devnet stays invisible to search engines.
  if (cluster.network === 'mainnet-beta') {
    waitUntil(
      submitIndexNowBatch({
        hostOrigin: pinnedOrigin,
        key: env.INDEXNOW_KEY,
        urls: ['/market', listingPath, '/sitemap-listings.xml', '/feed.xml'],
      }).catch(() => undefined)
    );
  }

  return bodyState.respondJson(
    {
      ok: true,
      verified: true,
      listingId: voucher.listingId,
      slug: listingSlug,
      edition: seoSnapshot,
      voucher,
      metadata,
      creatorSignatureBase58,
      storageBucket,
      mediaObjectKey,
      metadataObjectKey: metadataKey,
      storageState: 'active_r2',
      sha256: sha256 || compressedMeta.sha256,
      artworkMarkerPubkey,
      listingMarkerPubkey,
    },
    201
  );
};

export const onRequestPatch: PagesFunction<Env> = async ({
  request,
  env,
  waitUntil,
}) => {
  const guard = await runEdgeSecurityGuards({
    request,
    env,
    routeKey: 'listings-patch',
    rateLimitPerMin: 20,
  });
  if (!guard.ok) return guard.response;

  const bodyState = await parseEdgeEncryptedOrJsonBody({
    request,
    env,
    pathname: '/api/listings',
    corsHeaders: guard.corsHeaders,
    maxBodyBytes: 10 * 1024 * 1024,
  });
  if (!bodyState.ok) return bodyState.response;

  const parsed = SettlePatchSchema.safeParse(bodyState.body);
  if (!parsed.success) {
    return bodyState.respondJson(
      { ok: false, error: 'Invalid settlement payload', issues: parsed.error.issues },
      400
    );
  }

  const {
    listingId,
    status,
    mintedAssetAddress,
    mintTxSignature,
    buyerPubkey,
    originSite,
    permanentImageUri,
    permanentMetadataUri,
    sha256,
    cancelChallengeToken,
    cancelMessage,
    cancelSignatureBase58,
    mediaObjectKey: explicitMediaKey,
    imageDataBase64,
    imageMimeType,
    metadata: submittedMetadata,
  } = parsed.data;

  const patchCluster = resolveEffectiveClusterEnv(env, request.headers.get('X-MM-Network'));
  const targetNetwork = patchCluster.network;
  const metaKey = buildMetadataObjectKey(listingId, targetNetwork);
  let mediaKey = explicitMediaKey || null;
  let storedCreatorPubkey: string | undefined;
  let storedCreatorUidFromDb: string | undefined;
  let storedCreatorSlug: string | undefined;
  let storedMetaJson: string | undefined;
  let storedStatus: string | undefined;
  let storedPriceLamports: number | undefined;
  let storedAspect: MarketplaceEdition['aspect'] | undefined;
  let storedWidth: number | undefined;
  let storedHeight: number | undefined;
  let storedSha256: string | undefined;
  let storedArtworkMarkerPubkey: string | undefined;
  let storedListingMarkerPubkey: string | undefined;
  let storedCreatedAtIso: string | undefined;

  if (env.MINT_MARKET_DB) {
    const row = await env.MINT_MARKET_DB.prepare(
      `SELECT status, creator_pubkey, creator_uid, creator_slug, metadata_json, price_lamports,
              sha256, image_width, image_height, aspect, artwork_marker_pubkey, listing_marker_pubkey,
              created_at
       FROM lazy_listings WHERE listing_id = ? LIMIT 1`
    )
      .bind(listingId)
      .first<{
        status?: string;
        creator_pubkey?: string;
        creator_uid?: string;
        creator_slug?: string;
        metadata_json?: string;
        price_lamports?: number;
        sha256?: string;
        image_width?: number;
        image_height?: number;
        aspect?: string;
        artwork_marker_pubkey?: string;
        listing_marker_pubkey?: string;
        created_at?: string;
      }>();
    storedStatus = row?.status;
    storedCreatorPubkey = row?.creator_pubkey;
    storedCreatorUidFromDb = row?.creator_uid || undefined;
    storedCreatorSlug = row?.creator_slug || undefined;
    storedMetaJson = row?.metadata_json;
    storedPriceLamports =
      typeof row?.price_lamports === 'number' && row.price_lamports > 0
        ? row.price_lamports
        : undefined;
    storedAspect =
      row?.aspect === '4:3' || row?.aspect === '3:4' || row?.aspect === '1:1'
        ? row.aspect
        : undefined;
    storedWidth = typeof row?.image_width === 'number' ? row.image_width : undefined;
    storedHeight = typeof row?.image_height === 'number' ? row.image_height : undefined;
    storedSha256 = row?.sha256 || undefined;
    storedArtworkMarkerPubkey = row?.artwork_marker_pubkey || undefined;
    storedListingMarkerPubkey = row?.listing_marker_pubkey || undefined;
    if (row?.created_at) {
      const parsedCreatedMs = Date.parse(row.created_at);
      storedCreatedAtIso = Number.isFinite(parsedCreatedMs)
        ? new Date(parsedCreatedMs).toISOString()
        : undefined;
    }
    if (!mediaKey && storedMetaJson) {
      try {
        const parsedMeta = JSON.parse(storedMetaJson) as { image?: string };
        mediaKey = extractR2KeyFromUrl(parsedMeta.image);
      } catch {
        // ignore
      }
    }
  }

  let remoteEdition: MarketplaceEdition | null = null;
  if (!storedStatus || !storedMetaJson) {
    remoteEdition = await fetchEdgeListingBySlug(
      env.FIREBASE_PROJECT_ID || 'mintmarket1',
      listingId,
      env,
      targetNetwork
    ).catch(() => null);
    // Cross-cluster spoof guard: reject if a Devnet request targets a Mainnet listing UUID
    if (!remoteEdition && targetNetwork === 'devnet') {
      const mainnetCollision = await fetchEdgeListingBySlug(
        env.FIREBASE_PROJECT_ID || 'mintmarket1',
        listingId,
        env,
        'mainnet-beta'
      ).catch(() => null);
      if (mainnetCollision) {
        return bodyState.respondJson(
          { ok: false, error: 'Cannot settle or modify a Mainnet listing in Devnet mode.' },
          409
        );
      }
    }
    if (remoteEdition) {
      storedStatus = storedStatus ?? remoteEdition.status;
      storedCreatorPubkey = storedCreatorPubkey ?? remoteEdition.creatorPubkey;
      storedCreatorUidFromDb = storedCreatorUidFromDb ?? remoteEdition.creatorUid;
      storedCreatorSlug = storedCreatorSlug ?? remoteEdition.creatorSlug;
      storedPriceLamports =
        storedPriceLamports ?? Math.round(remoteEdition.priceSol * 1_000_000_000);
      storedAspect = storedAspect ?? remoteEdition.aspect;
      storedWidth = storedWidth ?? remoteEdition.imageWidth;
      storedHeight = storedHeight ?? remoteEdition.imageHeight;
      storedSha256 = storedSha256 ?? remoteEdition.sha256;
      storedArtworkMarkerPubkey =
        storedArtworkMarkerPubkey ?? remoteEdition.artworkMarkerPubkey;
      storedListingMarkerPubkey =
        storedListingMarkerPubkey ?? remoteEdition.listingMarkerPubkey;
      storedCreatedAtIso = storedCreatedAtIso ?? remoteEdition.publishedAtIso;
      if (!mediaKey) {
        mediaKey =
          remoteEdition.mediaObjectKey ??
          extractR2KeyFromUrl(remoteEdition.imageUrl);
      }
    }
  }

  if (storedStatus === 'minted' || storedStatus === 'cancelled') {
    return bodyState.respondJson(
      { ok: false, error: `Listing is already finalized (${storedStatus}).` },
      409
    );
  }

  const stagedMetaHead = await headR2Object(env, metaKey).catch(() => ({
    exists: false,
    size: 0,
    customMetadata: {} as Record<string, string>,
  }));
  const storedCreatorUid = storedCreatorUidFromDb || stagedMetaHead.customMetadata['creator-uid'];
  const effectiveSha =
    sha256?.trim().toLowerCase() || storedSha256 || stagedMetaHead.customMetadata['sha256'];

  if (status === 'minted') {
    if (!mintTxSignature) {
      return bodyState.respondJson(
        { ok: false, error: 'A transaction signature is required to complete this purchase.' },
        400
      );
    }

    const cosignerSecret = resolveEdgeCosignerSecret(env);
    const expectedMarkerPubkeys: string[] = [];
    if (cosignerSecret) {
      if (effectiveSha) {
        const artKp = await deriveDeterministicMarkerKeypair(
          cosignerSecret,
          'artwork',
          effectiveSha,
          targetNetwork
        );
        expectedMarkerPubkeys.push(artKp.publicKey.toBase58());
      } else {
        const listKp = await deriveDeterministicMarkerKeypair(
          cosignerSecret,
          'listing',
          listingId,
          targetNetwork
        );
        expectedMarkerPubkeys.push(listKp.publicKey.toBase58());
      }
    }

    const rpcEndpoints = resolveServerRpcEndpoints(patchCluster.env);
    const settlement = await verifyTransactionSettlementOnChain(rpcEndpoints, mintTxSignature, {
      expectedAssetAddress: mintedAssetAddress,
      expectedBuyerPubkey: buyerPubkey,
      expectedMarkerPubkeys: expectedMarkerPubkeys.length > 0 ? expectedMarkerPubkeys : undefined,
      requireTreasuryAccount: true,
    });
    if (!settlement.confirmed) {
      return bodyState.respondJson(
        {
          ok: false,
          error: settlement.err ?? 'Solana transaction could not be verified yet.',
        },
        409
      );
    }

    const txFresh = await consumeSingleUseReplayKey(
      `tx:${mintTxSignature}`,
      365 * 24 * 60 * 60 * 1000,
      env.MINT_MARKET_DB
    );
    if (!txFresh) {
      return bodyState.respondJson(
        { ok: false, error: 'This transaction has already been used for a purchase.' },
        409
      );
    }
  }

  if (status === 'cancelled') {
    const authRes = await verifyFirebaseBearerToken(
      request.headers.get('Authorization'),
      env.FIREBASE_PROJECT_ID || 'mintmarket1'
    );

    const uidMatchesCreator =
      authRes.verified &&
      (!storedCreatorUid || storedCreatorUid === 'anon' || authRes.user.uid === storedCreatorUid);

    let walletChallengeAuthorized = false;
    if (!uidMatchesCreator && storedCreatorPubkey && cancelChallengeToken && cancelMessage && cancelSignatureBase58) {
      const challengeActor = await verifyEdgeActorOrChallenge({
        request,
        env,
        purpose: 'cancel',
        expectedPubkey: storedCreatorPubkey,
        challengeToken: cancelChallengeToken,
        authMessage: cancelMessage,
        authSignatureBase58: cancelSignatureBase58,
      });
      walletChallengeAuthorized = challengeActor.authorized;
    }

    if (!uidMatchesCreator && !walletChallengeAuthorized) {
      return bodyState.respondJson(
        {
          ok: false,
          error:
            storedCreatorUid && authRes.verified
              ? 'Only the creator who published this listing may cancel it.'
              : 'Sign in or verify your wallet to cancel this listing.',
        },
        authRes.verified ? 403 : 401
      );
    }
  }

  let archived: { permanentImageUri?: string; permanentMetadataUri?: string } = {
    permanentImageUri,
    permanentMetadataUri,
  };
  let extraPurgeKeys: string[] = [];
  const pinnedSite = normalizeCanonicalSiteOrigin(
    originSite || env.SITE_ORIGIN || CANONICAL_SITE_ORIGIN
  );

  if (status === 'minted') {
    let parsedMeta: z.infer<typeof LazyMintMetadataSchema> | undefined = submittedMetadata;
    if (!parsedMeta && storedMetaJson) {
      try {
        parsedMeta = LazyMintMetadataSchema.parse(JSON.parse(storedMetaJson));
      } catch {
        parsedMeta = undefined;
      }
    }
    let inlineBytes: Uint8Array | undefined;
    if (imageDataBase64) {
      try {
        inlineBytes = base64ToBytes(imageDataBase64);
      } catch {
        inlineBytes = undefined;
      }
    }
    archived = await finalizePermanentIpfsArchiveInR2({
      env,
      listingId,
      permanentImageUri,
      permanentMetadataUri,
      mediaKey,
      inlineImageBytes: inlineBytes,
      inlineImageMimeType: imageMimeType,
      fallbackMetadata: parsedMeta,
      originSite: pinnedSite,
      network: targetNetwork,
    });

    // VERIFY the permanent archive is actually retrievable before we record the
    // sale as complete and purge the staging copies.
    const archiveVerification = await verifyPermanentIpfsArchive(env, {
      permanentImageUri: archived.permanentImageUri,
      permanentMetadataUri: archived.permanentMetadataUri,
      network: targetNetwork,
    });
    if (!archiveVerification.ok) {
      return bodyState.respondJson(
        {
          ok: false,
          error:
            archiveVerification.reason ??
            'The permanent archive could not be verified. The purchase is confirmed on-chain but storage is still reconciling; it will be retried automatically.',
          archiveVerification: {
            imageOk: archiveVerification.imageOk,
            metadataOk: archiveVerification.metadataOk,
          },
        },
        409
      );
    }
  } else {
    const stagedImgCid = stagedMetaHead.customMetadata['staged-image-cid'];
    const stagedMetaCid = stagedMetaHead.customMetadata['staged-metadata-cid'];
    extraPurgeKeys = await purgeUnmintedIpfsObjectsForListing({
      env,
      listingId,
      network: targetNetwork,
      candidateUris: [
        permanentImageUri,
        permanentMetadataUri,
        stagedImgCid ? buildIpfsPublicUri(CANONICAL_SITE_ORIGIN, stagedImgCid, targetNetwork) : undefined,
        stagedMetaCid ? buildIpfsPublicUri(CANONICAL_SITE_ORIGIN, stagedMetaCid, targetNetwork) : undefined,
      ],
    });
  }

  const purgeKeys = [mediaKey, metaKey].filter((k): k is string => Boolean(k));
  const purgeResult = await deleteAndVerifyPurgeR2(env, purgeKeys);
  const storageState = status === 'minted' ? 'purged_sold' : 'purged_cancelled';
  const purgedAtIso = new Date().toISOString();

  if (env.MINT_MARKET_DB) {
    await env.MINT_MARKET_DB.prepare(
      `UPDATE lazy_listings
       SET status = ?,
           minted_asset_address = COALESCE(?, minted_asset_address),
           mint_tx_signature = COALESCE(?, mint_tx_signature),
           buyer_pubkey = COALESCE(?, buyer_pubkey),
           minted_at = CASE WHEN ? = 'minted' THEN datetime('now') ELSE minted_at END
       WHERE listing_id = ? AND status IN ('listed', 'settling')`
    )
      .bind(
        status,
        mintedAssetAddress ?? null,
        mintTxSignature ?? null,
        buyerPubkey ?? null,
        status,
        listingId
      )
      .run();
  }

  const resolvedTitle =
    parsedMetaNameFallback(storedMetaJson) ?? remoteEdition?.title ?? listingId;
  const updatedSlug = `/market/${encodeURIComponent(
    getListingSlug({
      id: listingId,
      title: resolvedTitle,
    })
  )}`;
  let parsedStoredMeta: Partial<z.infer<typeof LazyMintMetadataSchema>> | undefined;
  if (storedMetaJson) {
    try {
      parsedStoredMeta = JSON.parse(storedMetaJson) as Partial<z.infer<typeof LazyMintMetadataSchema>>;
    } catch {
      parsedStoredMeta = undefined;
    }
  }
  const patchedMeta = submittedMetadata ?? parsedStoredMeta;
  const nftTypeAttr = patchedMeta?.attributes?.find((a) => a.trait_type === 'Type')?.value;
  const craftedByAttr = patchedMeta?.attributes?.find((a) => a.trait_type === 'Crafted By')?.value;
  const preservedPublishedIso = storedCreatedAtIso || purgedAtIso;
  const seoPatchSnapshot: MarketplaceEdition = {
    id: listingId,
    slug: getListingSlug({ id: listingId, title: resolvedTitle }),
    code: remoteEdition?.code || `MM-${listingId.slice(0, 6).toUpperCase()}`,
    title: patchedMeta?.name || resolvedTitle,
    craftedBy:
      typeof craftedByAttr === 'string'
        ? craftedByAttr
        : remoteEdition?.craftedBy || 'Independent Artist',
    creatorUid: storedCreatorUid,
    ...(storedCreatorSlug ? { creatorSlug: storedCreatorSlug } : {}),
    nftType:
      typeof nftTypeAttr === 'string' && (NFT_TYPE_VALUES as readonly string[]).includes(nftTypeAttr)
        ? (nftTypeAttr as MarketplaceEdition['nftType'])
        : remoteEdition?.nftType || 'Art',
    sidenote: patchedMeta?.description || remoteEdition?.sidenote || '',
    priceSol:
      storedPriceLamports && storedPriceLamports > 0
        ? storedPriceLamports / 1_000_000_000
        : MIN_LISTING_PRICE_SOL,
    imageUrl: archived.permanentImageUri || patchedMeta?.image || remoteEdition?.imageUrl || '',
    permanentImageUri: archived.permanentImageUri,
    permanentMetadataUri: archived.permanentMetadataUri,
    ...(storedWidth ? { imageWidth: storedWidth } : {}),
    ...(storedHeight ? { imageHeight: storedHeight } : {}),
    aspect: storedAspect ?? '1:1',
    publishedAtIso: preservedPublishedIso,
    publishedAtLabel: preservedPublishedIso.slice(0, 10),
    protocol: 'solana',
    beneficiaryAddress:
      remoteEdition?.beneficiaryAddress || storedCreatorPubkey || buyerPubkey || '',
    listingMode: remoteEdition?.listingMode || 'lazy-voucher',
    status,
    royaltyBps: 0,
    supplyCap: 1,
    ...(effectiveSha ? { sha256: effectiveSha } : {}),
    ...(storedArtworkMarkerPubkey ? { artworkMarkerPubkey: storedArtworkMarkerPubkey } : {}),
    ...(storedListingMarkerPubkey ? { listingMarkerPubkey: storedListingMarkerPubkey } : {}),
    mintedAssetAddress,
    mintTxSignature,
    buyerPubkey,
    purgedAtIso,
    updatedAtIso: purgedAtIso,
  };

  await upsertEdgeListingSnapshotToR2(env, seoPatchSnapshot, targetNetwork);

  // Invalidate Cloudflare edge cache & notify IndexNow for Mainnet listings only
  if (targetNetwork === 'mainnet-beta') {
    const purgeOptions = getCloudflareCachePurgeOptions(env as unknown as Record<string, unknown>);
    if (purgeOptions) {
      const origin = pinnedSite;
      const listingSlug = getListingSlug({ id: listingId, title: resolvedTitle });
      waitUntil(
        Promise.all([
          purgeListingCache(purgeOptions, listingSlug, origin),
          purgeCatalogCache(purgeOptions, origin),
        ]).catch((err) => {
          console.error('[Cache Purge] Failed to invalidate edge cache:', err);
        })
      );
    }

    waitUntil(
      submitIndexNowBatch({
        hostOrigin: pinnedSite,
        key: env.INDEXNOW_KEY,
        urls: ['/market', updatedSlug, '/sitemap-listings.xml', '/feed.xml'],
      }).catch(() => undefined)
    );
  }

  return bodyState.respondJson({
    ok: true,
    listingId,
    status,
    storageState,
    purgedAtIso,
    purgedKeys: [...purgeResult.purgedKeys, ...extraPurgeKeys],
    verifiedGone: purgeResult.verifiedGone,
    permanentImageUri: archived.permanentImageUri,
    permanentMetadataUri: archived.permanentMetadataUri,
  });
};

function parsedMetaNameFallback(rawMetaJson?: string): string | undefined {
  if (!rawMetaJson) return undefined;
  try {
    const obj = JSON.parse(rawMetaJson) as { name?: string };
    return typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : undefined;
  } catch {
    return undefined;
  }
}
