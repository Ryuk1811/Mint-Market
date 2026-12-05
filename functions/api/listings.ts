import { z } from 'zod';
import type { Env } from './health';
import { compressPayloadForStorage } from '../../src/lib/compression';
import { verifyFirebaseBearerToken } from '../../src/lib/firebaseAuthServer';
import {
  CANONICAL_SITE_ORIGIN,
  finalizePermanentIpfsArchiveInR2,
  purgeUnmintedIpfsObjectsForListing,
} from '../../src/lib/ipfsR2Archive';
import {
  LazyMintMetadataSchema,
  LazyMintVoucherSchema,
  NFT_TYPE_VALUES,
  verifyCreatorVoucherSignature,
  verifyWalletMessageSignature,
} from '../../src/lib/lazyMintVoucher';
import { extractR2KeyFromUrl } from '../../src/lib/optionBHandoff';
import {
  checkFirestoreSha256Exists,
  checkMarkersAvailableOnChain,
  deriveDeterministicMarkerKeypair,
  resolveServerRpcEndpoint,
  signPlatformLazyMintVoucher,
  verifyTransactionFinalityOnChain,
} from '../../src/lib/protocolSettlement';
import {
  deleteAndVerifyPurgeR2,
  headR2Object,
  putCompressedR2Object,
} from '../../src/lib/r2Storage';
import {
  MIN_LISTING_LAMPORTS,
  MIN_LISTING_PRICE_SOL,
  SOLANA_CLUSTER_ID,
  isValidSolanaAddress,
} from '../../src/lib/solanaConfig';

const SignedVoucherSubmitSchema = z.object({
  mode: z.literal('signed-voucher').optional(),
  voucher: LazyMintVoucherSchema,
  metadata: LazyMintMetadataSchema,
  creatorSignatureBase58: z.string().min(64).max(128),
  mediaObjectKey: z.string().max(180).optional(),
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
    .refine(isValidSolanaAddress, 'Beneficiary address must be a valid on-curve Solana address.'),
  priceSol: z
    .number()
    .finite()
    .min(MIN_LISTING_PRICE_SOL, 'Minimum listing price is strictly 1.00 SOL.'),
  metadataUri: z.string().url().refine((u) => u.startsWith('https://')),
  metadata: LazyMintMetadataSchema,
  mediaObjectKey: z.string().max(180).optional(),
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
  mintedAssetAddress: z.string().min(32).max(44).optional(),
  mintTxSignature: z.string().min(64).max(128).optional(),
  buyerPubkey: z.string().min(32).max(44).optional(),
  originSite: z.string().url().optional(),
  permanentMetadataUri: z.string().url().optional(),
  permanentImageUri: z.string().url().optional(),
  sha256: z.string().max(128).optional(),
  cancelMessage: z.string().max(512).optional(),
  cancelSignatureBase58: z.string().max(128).optional(),
  mediaObjectKey: z.string().max(180).optional(),
});

function randomNonceBase58(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export const onRequestGet: PagesFunction<Env> = async ({ env }) => {
  if (!env.MINT_MARKET_DB) {
    return Response.json(
      {
        listings: [],
        configured: false,
        message: 'Using Firestore ledger + Cloudflare R2 bucket mintmarket.',
      },
      { status: 200 }
    );
  }

  const { results } = await env.MINT_MARKET_DB.prepare(
    `SELECT listing_id, creator_pubkey, name, metadata_uri, metadata_json,
            price_lamports, royalty_bps, collection_address, nonce,
            expires_at_unix, creator_signature, status, created_at
     FROM lazy_listings
     WHERE status = 'listed' AND expires_at_unix > unixepoch()
     ORDER BY created_at DESC
     LIMIT 100`
  ).all();

  return Response.json({ listings: results, configured: true });
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, error: 'Invalid JSON payload' }, { status: 400 });
  }

  const parsed = ListingSubmitSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { ok: false, error: 'Invalid listing payload', issues: parsed.error.issues },
      { status: 400 }
    );
  }

  const projectId = env.FIREBASE_PROJECT_ID || 'mintmarket1';
  const authRes = await verifyFirebaseBearerToken(
    request.headers.get('Authorization'),
    projectId
  );

  // Strict platform gate: Listing on Mint Market ALWAYS requires Firebase Authentication (no wallet needed)
  if (!authRes.verified) {
    return Response.json(
      { ok: false, error: 'Account sign-in is required before publishing to Mint Market.' },
      { status: 401 }
    );
  }

  const creatorUid = authRes.user.uid;
  const cosignerSecret = env.MARKETPLACE_COSIGNER_SECRET?.trim();
  const rpcUrl = resolveServerRpcEndpoint(env);

  let voucher: z.infer<typeof LazyMintVoucherSchema>;
  let creatorSignatureBase58: string;
  let metadata: z.infer<typeof LazyMintMetadataSchema>;
  let sha256 = parsed.data.sha256?.trim().toLowerCase();

  if (parsed.data.mode === 'auth-listing') {
    if (!cosignerSecret) {
      return Response.json(
        {
          ok: false,
          error: 'MARKETPLACE_COSIGNER_SECRET is required to seal walletless Mint Market listings.',
        },
        { status: 503 }
      );
    }

    const priceLamports = Math.max(
      MIN_LISTING_LAMPORTS,
      Math.round(parsed.data.priceSol * 1_000_000_000)
    );
    const signed = await signPlatformLazyMintVoucher(cosignerSecret, {
      version: 1,
      network: SOLANA_CLUSTER_ID,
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
    const verified = await verifyCreatorVoucherSignature(voucher, creatorSignatureBase58);
    if (!verified.valid) {
      return Response.json(
        { ok: false, error: verified.reason ?? 'Creator signature verification failed' },
        { status: 401 }
      );
    }
  }

  // Anti-duplication check (Firestore active/minted + On-chain Marker accounts)
  if (sha256) {
    const dup = await checkFirestoreSha256Exists(projectId, sha256, voucher.listingId);
    if (dup.duplicate) {
      return Response.json(
        {
          ok: false,
          error:
            dup.status === 'minted'
              ? 'This 1-of-1 artwork has already been minted on-chain and cannot be listed again.'
              : 'This 1-of-1 artwork already has an active Mint Market listing.',
        },
        { status: 409 }
      );
    }
  }

  let artworkMarkerPubkey: string | undefined;
  let listingMarkerPubkey: string | undefined;
  if (cosignerSecret) {
    const markers: string[] = [];
    if (sha256) {
      const artKp = await deriveDeterministicMarkerKeypair(cosignerSecret, 'artwork', sha256);
      artworkMarkerPubkey = artKp.publicKey.toBase58();
      markers.push(artworkMarkerPubkey);
    }
    const listKp = await deriveDeterministicMarkerKeypair(
      cosignerSecret,
      'listing',
      voucher.listingId
    );
    listingMarkerPubkey = listKp.publicKey.toBase58();
    markers.push(listingMarkerPubkey);

    const markerAvail = await checkMarkersAvailableOnChain(rpcUrl, markers);
    if (!markerAvail.available) {
      return Response.json(
        {
          ok: false,
          error: `On-chain Marker (${markerAvail.alreadyClaimedPubkey}) already claimed; refusing duplicate listing.`,
        },
        { status: 409 }
      );
    }
  }

  const metadataKey = `metadata/${voucher.listingId}.json`;
  const mediaObjectKey = parsed.data.mediaObjectKey || extractR2KeyFromUrl(metadata.image);
  const compressedMeta = await compressPayloadForStorage(
    new TextEncoder().encode(JSON.stringify(metadata)),
    'application/json'
  );

  await putCompressedR2Object({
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

  if (env.MINT_MARKET_DB) {
    await env.MINT_MARKET_DB.prepare(
      `INSERT INTO lazy_listings (
        listing_id, creator_pubkey, name, metadata_uri, metadata_json,
        price_lamports, royalty_bps, collection_address, nonce,
        expires_at_unix, creator_signature, status
      ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, 'listed')`
    )
      .bind(
        voucher.listingId,
        voucher.creator,
        voucher.name,
        voucher.metadataUri,
        JSON.stringify(metadata),
        voucher.priceLamports,
        voucher.beneficiary,
        voucher.nonce,
        voucher.expiresAtUnix,
        creatorSignatureBase58
      )
      .run();
  }

  return Response.json(
    {
      ok: true,
      verified: true,
      listingId: voucher.listingId,
      voucher,
      metadata,
      creatorSignatureBase58,
      storageBucket: env.R2_BUCKET_NAME || 'mintmarket',
      mediaObjectKey,
      metadataObjectKey: metadataKey,
      storageState: 'active_r2',
      sha256: sha256 || compressedMeta.sha256,
      artworkMarkerPubkey,
      listingMarkerPubkey,
    },
    { status: 201 }
  );
};

export const onRequestPatch: PagesFunction<Env> = async ({ request, env }) => {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, error: 'Invalid JSON payload' }, { status: 400 });
  }

  const parsed = SettlePatchSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { ok: false, error: 'Invalid settlement payload', issues: parsed.error.issues },
      { status: 400 }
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
    cancelMessage,
    cancelSignatureBase58,
    mediaObjectKey: explicitMediaKey,
  } = parsed.data;

  let mediaKey = explicitMediaKey || null;
  let storedCreatorPubkey: string | undefined;
  let storedMetaJson: string | undefined;

  if (env.MINT_MARKET_DB) {
    const row = await env.MINT_MARKET_DB.prepare(
      'SELECT creator_pubkey, metadata_json FROM lazy_listings WHERE listing_id = ? LIMIT 1'
    )
      .bind(listingId)
      .first<{ creator_pubkey?: string; metadata_json?: string }>();
    storedCreatorPubkey = row?.creator_pubkey;
    storedMetaJson = row?.metadata_json;
    if (!mediaKey && storedMetaJson) {
      try {
        const parsedMeta = JSON.parse(storedMetaJson) as { image?: string };
        mediaKey = extractR2KeyFromUrl(parsedMeta.image);
      } catch {
        // ignore
      }
    }
  }

  if (status === 'minted') {
    if (!mintTxSignature) {
      return Response.json(
        { ok: false, error: 'mintTxSignature is required to commit finality & purge staging R2.' },
        { status: 400 }
      );
    }
    const rpcUrl = resolveServerRpcEndpoint(env);
    const finality = await verifyTransactionFinalityOnChain(rpcUrl, mintTxSignature);
    if (!finality.confirmed) {
      return Response.json(
        {
          ok: false,
          error: finality.err ?? 'Solana Mainnet transaction finality could not be verified.',
        },
        { status: 409 }
      );
    }
  }

  if (status === 'cancelled') {
    const authRes = await verifyFirebaseBearerToken(
      request.headers.get('Authorization'),
      env.FIREBASE_PROJECT_ID || 'mintmarket1'
    );
    let walletAuthorized = false;
    if (storedCreatorPubkey && cancelMessage && cancelSignatureBase58) {
      walletAuthorized = await verifyWalletMessageSignature(
        storedCreatorPubkey,
        cancelMessage,
        cancelSignatureBase58
      );
    }
    if (!authRes.verified && !walletAuthorized) {
      return Response.json(
        { ok: false, error: 'Authentication required to cancel and purge listing.' },
        { status: 401 }
      );
    }
  }

  const metaKey = `metadata/${listingId}.json`;
  let archived: { permanentImageUri?: string; permanentMetadataUri?: string } = {
    permanentImageUri,
    permanentMetadataUri,
  };
  let extraPurgeKeys: string[] = [];

  if (status === 'minted') {
    let parsedMeta: z.infer<typeof LazyMintMetadataSchema> | undefined;
    if (storedMetaJson) {
      try {
        parsedMeta = LazyMintMetadataSchema.parse(JSON.parse(storedMetaJson));
      } catch {
        parsedMeta = undefined;
      }
    }
    archived = await finalizePermanentIpfsArchiveInR2({
      env,
      listingId,
      permanentImageUri,
      permanentMetadataUri,
      mediaKey,
      fallbackMetadata: parsedMeta,
      originSite: originSite || env.SITE_ORIGIN || CANONICAL_SITE_ORIGIN,
    });
  } else {
    // Cancelled listing -> verify if an aborted checkout staged pending ipfs/{cid} keys and purge them too
    const stagedMetaHead = await headR2Object(env, metaKey).catch(() => ({
      exists: false,
      size: 0,
      customMetadata: {} as Record<string, string>,
    }));
    const stagedImgCid = stagedMetaHead.customMetadata['staged-image-cid'];
    const stagedMetaCid = stagedMetaHead.customMetadata['staged-metadata-cid'];
    extraPurgeKeys = await purgeUnmintedIpfsObjectsForListing({
      env,
      listingId,
      candidateUris: [
        permanentImageUri,
        permanentMetadataUri,
        stagedImgCid ? `${CANONICAL_SITE_ORIGIN}/ipfs/${stagedImgCid}` : undefined,
        stagedMetaCid ? `${CANONICAL_SITE_ORIGIN}/ipfs/${stagedMetaCid}` : undefined,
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
       WHERE listing_id = ? AND status = 'listed'`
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

  return Response.json({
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
