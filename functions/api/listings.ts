import { z } from 'zod';
import type { Env } from './health';
import { compressPayloadForStorage } from '../../src/lib/compression';
import { verifyFirebaseBearerToken } from '../../src/lib/firebaseAuthServer';
import {
  LazyMintMetadataSchema,
  LazyMintVoucherSchema,
  verifyCreatorVoucherSignature,
  verifyWalletMessageSignature,
} from '../../src/lib/lazyMintVoucher';
import {
  attemptPinataHandoffBeforePurge,
  extractR2KeyFromUrl,
} from '../../src/lib/optionBHandoff';
import {
  deleteAndVerifyPurgeR2,
  putCompressedR2Object,
} from '../../src/lib/r2Storage';

const ListingSubmitSchema = z.object({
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

const SettlePatchSchema = z.object({
  listingId: z.string().uuid(),
  status: z.enum(['minted', 'cancelled']),
  mintedAssetAddress: z.string().min(32).max(44).optional(),
  mintTxSignature: z.string().min(64).max(128).optional(),
  buyerPubkey: z.string().min(32).max(44).optional(),
  cancelMessage: z.string().max(512).optional(),
  cancelSignatureBase58: z.string().max(128).optional(),
  mediaObjectKey: z.string().max(180).optional(),
});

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
    return Response.json({ error: 'Invalid JSON payload' }, { status: 400 });
  }

  const parsed = ListingSubmitSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: 'Invalid listing payload', issues: parsed.error.issues },
      { status: 400 }
    );
  }

  const { voucher, metadata, creatorSignatureBase58 } = parsed.data;
  const verified = await verifyCreatorVoucherSignature(voucher, creatorSignatureBase58);
  if (!verified.valid) {
    return Response.json({ error: verified.reason ?? 'Creator signature verification failed' }, { status: 401 });
  }

  const authRes = await verifyFirebaseBearerToken(
    request.headers.get('Authorization'),
    env.FIREBASE_PROJECT_ID || 'mintmarket1'
  );
  const creatorUid = authRes.verified ? authRes.user.uid : 'wallet-only';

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
      sha256: parsed.data.sha256 || compressedMeta.sha256,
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
      storageBucket: env.R2_BUCKET_NAME || 'mintmarket',
      mediaObjectKey,
      metadataObjectKey: metadataKey,
      storageState: 'active_r2',
    },
    { status: 201 }
  );
};

export const onRequestPatch: PagesFunction<Env> = async ({ request, env }) => {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Invalid JSON payload' }, { status: 400 });
  }

  const parsed = SettlePatchSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: 'Invalid settlement payload', issues: parsed.error.issues },
      { status: 400 }
    );
  }

  const {
    listingId,
    status,
    mintedAssetAddress,
    mintTxSignature,
    buyerPubkey,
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

  let handoff: { permanentImageUri?: string; permanentMetadataUri?: string } = {};
  if (status === 'minted' && storedMetaJson) {
    try {
      const parsedMeta = LazyMintMetadataSchema.parse(JSON.parse(storedMetaJson));
      handoff = await attemptPinataHandoffBeforePurge({
        env,
        listingId,
        mediaKey,
        metadata: parsedMeta,
      });
    } catch {
      // ignore optional handoff failure
    }
  }

  const metaKey = `metadata/${listingId}.json`;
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
    purgedKeys: purgeResult.purgedKeys,
    verifiedGone: purgeResult.verifiedGone,
    permanentImageUri: handoff.permanentImageUri,
    permanentMetadataUri: handoff.permanentMetadataUri,
  });
};
