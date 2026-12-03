import * as ed25519 from '@noble/ed25519';
import bs58 from 'bs58';
import { z } from 'zod';
import type { Env } from './health';

const ListingSubmitSchema = z.object({
  voucher: z.object({
    version: z.literal(1),
    network: z.literal('mainnet-beta'),
    listingId: z.string().uuid(),
    creator: z.string().min(32).max(44),
    metadataUri: z
      .string()
      .url()
      .refine((u) => u.startsWith('https://'), 'Metadata URI must use https://'),
    name: z.string().trim().min(1).max(32),
    priceLamports: z.number().int().positive(),
    royaltyBps: z.number().int().min(0).max(2500),
    collectionAddress: z.string().min(32).max(44).optional(),
    nonce: z.string().trim().min(12).max(64),
    expiresAtUnix: z.number().int().positive(),
  }),
  metadata: z.object({
    name: z.string().trim().min(1).max(32),
    symbol: z.string().trim().min(1).max(10).default('MINT'),
    description: z.string().trim().min(1).max(1000),
    image: z
      .string()
      .url()
      .refine((u) => u.startsWith('https://'), 'Image URL must use https://'),
  }),
  creatorSignatureBase58: z.string().min(64).max(128),
});

const SettlePatchSchema = z.object({
  listingId: z.string().uuid(),
  status: z.enum(['minted', 'cancelled']),
  mintedAssetAddress: z.string().min(32).max(44).optional(),
  mintTxSignature: z.string().min(64).max(128).optional(),
  buyerPubkey: z.string().min(32).max(44).optional(),
});

function canonicalizeVoucher(v: z.infer<typeof ListingSubmitSchema>['voucher']): Uint8Array {
  const canonical = [
    'MINT_MARKET_LAZY_MINT_V1',
    `network:${v.network}`,
    `listing:${v.listingId}`,
    `creator:${v.creator}`,
    `name:${v.name}`,
    `uri:${v.metadataUri}`,
    `price_lamports:${v.priceLamports}`,
    `royalty_bps:${v.royaltyBps}`,
    `collection:${v.collectionAddress ?? 'none'}`,
    `nonce:${v.nonce}`,
    `expires_at:${v.expiresAtUnix}`,
  ].join('\n');
  return new TextEncoder().encode(canonical);
}

export const onRequestGet: PagesFunction<Env> = async ({ env }) => {
  if (!env.MINT_MARKET_DB) {
    return Response.json(
      {
        listings: [],
        configured: false,
        message: 'Bind [[d1_databases]] MINT_MARKET_DB in wrangler.toml to persist off-chain listings.',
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
  const nowUnix = Math.floor(Date.now() / 1000);
  if (voucher.expiresAtUnix <= nowUnix) {
    return Response.json({ error: 'Listing voucher is already expired' }, { status: 400 });
  }

  try {
    const pubBytes = bs58.decode(voucher.creator);
    const sigBytes = bs58.decode(creatorSignatureBase58);
    if (pubBytes.length !== 32 || sigBytes.length !== 64) {
      return Response.json({ error: 'Malformed Ed25519 key or signature' }, { status: 400 });
    }
    const valid = await ed25519.verifyAsync(sigBytes, canonicalizeVoucher(voucher), pubBytes);
    if (!valid) {
      return Response.json({ error: 'Creator signature verification failed' }, { status: 401 });
    }
  } catch {
    return Response.json({ error: 'Signature verification error' }, { status: 400 });
  }

  if (!env.MINT_MARKET_DB) {
    return Response.json(
      {
        verified: true,
        persisted: false,
        listingId: voucher.listingId,
        message: 'Voucher signature verified; using client Firestore ledger when D1 is unbound.',
      },
      { status: 202 }
    );
  }

  await env.MINT_MARKET_DB.prepare(
    `INSERT INTO lazy_listings (
      listing_id, creator_pubkey, name, metadata_uri, metadata_json,
      price_lamports, royalty_bps, collection_address, nonce,
      expires_at_unix, creator_signature, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'listed')`
  )
    .bind(
      voucher.listingId,
      voucher.creator,
      voucher.name,
      voucher.metadataUri,
      JSON.stringify(metadata),
      voucher.priceLamports,
      voucher.royaltyBps,
      voucher.collectionAddress ?? null,
      voucher.nonce,
      voucher.expiresAtUnix,
      creatorSignatureBase58
    )
    .run();

  return Response.json(
    { verified: true, persisted: true, listingId: voucher.listingId },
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

  if (!env.MINT_MARKET_DB) {
    return Response.json({ updated: false, message: 'D1 not bound; synced via Firestore.' });
  }

  const { listingId, status, mintedAssetAddress, mintTxSignature, buyerPubkey } = parsed.data;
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

  return Response.json({ updated: true, listingId, status });
};
