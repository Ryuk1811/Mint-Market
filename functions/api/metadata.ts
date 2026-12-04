import { z } from 'zod';
import type { Env } from './health';
import { compressPayloadForStorage, gzipDecompressBytes } from '../../src/lib/compression';
import { LazyMintMetadataSchema } from '../../src/lib/lazyMintVoucher';
import { buildPurgedOriginPointerMetadata } from '../../src/lib/optionBHandoff';
import { getR2Object, putCompressedR2Object } from '../../src/lib/r2Storage';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Invalid JSON payload' }, { status: 400 });
  }

  const parsed = z
    .object({
      id: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
      metadata: LazyMintMetadataSchema,
    })
    .safeParse(body);

  if (!parsed.success) {
    return Response.json({ error: 'Invalid metadata payload', issues: parsed.error.issues }, { status: 400 });
  }

  const { id, metadata } = parsed.data;
  const compressed = await compressPayloadForStorage(
    new TextEncoder().encode(JSON.stringify(metadata)),
    'application/json'
  );
  const metadataKey = `metadata/${id}.json`;

  await putCompressedR2Object({
    env,
    key: metadataKey,
    bytes: compressed.payload,
    contentType: 'application/json',
    codec: compressed.codec,
    customMetadata: {
      'listing-id': id,
      sha256: compressed.sha256,
      'raw-bytes': String(compressed.rawBytes),
      'stored-bytes': String(compressed.storedBytes),
    },
  });

  return Response.json(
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
    { status: 201 }
  );
};

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  const id = (url.searchParams.get('id') ?? 'mm-001').trim();

  if (id && /^[a-zA-Z0-9_-]+$/.test(id)) {
    const obj = await getR2Object(env, `metadata/${id}.json`);
    if (obj) {
      const decoded =
        obj.contentEncoding === 'gzip' ? await gzipDecompressBytes(obj.bytes) : obj.bytes;
      const copy = new Uint8Array(decoded.byteLength);
      copy.set(decoded);
      return new Response(copy.buffer, {
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'public, max-age=31536000, immutable',
          'Access-Control-Allow-Origin': '*',
        },
      });
    }
  }

  if (id && env.MINT_MARKET_DB) {
    const row = await env.MINT_MARKET_DB.prepare(
      'SELECT status, name, metadata_json, minted_asset_address, mint_tx_signature FROM lazy_listings WHERE listing_id = ? LIMIT 1'
    )
      .bind(id)
      .first<{
        status: string;
        name: string;
        metadata_json: string;
        minted_asset_address?: string;
        mint_tx_signature?: string;
      }>();

    if (row?.status === 'listed' && row.metadata_json) {
      return new Response(row.metadata_json, {
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'public, max-age=31536000, immutable',
          'Access-Control-Allow-Origin': '*',
        },
      });
    }

    if (row && (row.status === 'minted' || row.status === 'cancelled')) {
      return Response.json(
        buildPurgedOriginPointerMetadata({
          listingId: id,
          name: row.name,
          symbol: 'MM1',
          craftedBy: 'Mint Market Creator',
          nftType: 'Art',
          beneficiaryAddress: 'So11111111111111111111111111111111111111112',
          originSite: url.origin,
          storageState: row.status === 'minted' ? 'purged_sold' : 'purged_cancelled',
          txSignature: row.mint_tx_signature,
          mintedAssetAddress: row.minted_asset_address,
        }),
        {
          headers: {
            'Cache-Control': 'public, max-age=31536000, immutable',
            'Access-Control-Allow-Origin': '*',
          },
        }
      );
    }
  }

  const name = url.searchParams.get('n')?.slice(0, 32) ?? 'Mint Market 1-of-1';
  const nftType = url.searchParams.get('t')?.slice(0, 24) ?? 'Art';
  const craftedBy = url.searchParams.get('c')?.slice(0, 48) ?? 'Mint Market Studio';

  return Response.json(
    buildPurgedOriginPointerMetadata({
      listingId: id,
      name,
      symbol: 'MM1',
      craftedBy,
      nftType,
      beneficiaryAddress: 'So11111111111111111111111111111111111111112',
      originSite: url.origin,
      storageState: 'purged_sold',
    }),
    {
      headers: {
        'Cache-Control': 'public, max-age=3600',
        'Access-Control-Allow-Origin': '*',
      },
    }
  );
};
