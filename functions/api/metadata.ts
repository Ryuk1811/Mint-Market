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

  // Prevent overwriting existing metadata belonging to another user or minted in D1
  if (env.MINT_MARKET_DB) {
    const existingRow = await env.MINT_MARKET_DB.prepare(
      'SELECT status, creator_pubkey FROM lazy_listings WHERE listing_id = ? LIMIT 1'
    )
      .bind(id)
      .first<{ status?: string; creator_pubkey?: string }>();
    if (existingRow?.status === 'minted') {
      return bodyState.respondJson(
        { ok: false, error: 'Sold artwork metadata cannot be edited.' },
        409
      );
    }
    if (existingRow?.creator_pubkey && actor.pubkey && existingRow.creator_pubkey !== actor.pubkey) {
      return bodyState.respondJson(
        { ok: false, error: 'Only the listing creator may update artwork details.' },
        403
      );
    }
  }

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

  if (!id || !/^[a-zA-Z0-9_-]+$/.test(id)) {
    return Response.json(
      { ok: false, error: 'Invalid or missing artwork metadata id.' },
      {
        status: 400,
        headers: {
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
          'Access-Control-Allow-Origin': '*',
        },
      }
    );
  }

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

  if (env.MINT_MARKET_DB) {
    const row = await env.MINT_MARKET_DB.prepare(
      `SELECT status, name, creator_pubkey, collection_address, metadata_json,
              minted_asset_address, mint_tx_signature
       FROM lazy_listings
       WHERE listing_id = ?
       LIMIT 1`
    )
      .bind(id)
      .first<{
        status: string;
        name: string;
        creator_pubkey?: string;
        collection_address?: string;
        metadata_json: string;
        minted_asset_address?: string;
        mint_tx_signature?: string;
      }>();

    if (row?.status === 'listed' && row.metadata_json) {
      return new Response(row.metadata_json, {
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'public, max-age=31536000, immutable',
          'Access-Control-Allow-Origin': '*',
        },
      });
    }

    if (row && (row.status === 'minted' || row.status === 'cancelled')) {
      let parsedMeta: z.infer<typeof LazyMintMetadataSchema> | undefined;
      try {
        parsedMeta = JSON.parse(row.metadata_json) as z.infer<typeof LazyMintMetadataSchema>;
      } catch {
        parsedMeta = undefined;
      }
      const craftedByAttr = parsedMeta?.attributes?.find((a) => a.trait_type === 'Crafted By')?.value;
      const nftTypeAttr = parsedMeta?.attributes?.find((a) => a.trait_type === 'Type')?.value;
      const beneficiary =
        row.collection_address?.trim() ||
        parsedMeta?.properties?.creators?.[0]?.address ||
        row.creator_pubkey?.trim() ||
        '';

      return Response.json(
        buildPurgedOriginPointerMetadata({
          listingId: id,
          name: parsedMeta?.name || row.name,
          symbol: parsedMeta?.symbol || 'MM1',
          craftedBy: typeof craftedByAttr === 'string' && craftedByAttr.trim() ? craftedByAttr : 'Independent Artist',
          nftType: typeof nftTypeAttr === 'string' && nftTypeAttr.trim() ? nftTypeAttr : 'Art',
          beneficiaryAddress: beneficiary,
          originSite: parsedMeta?.origin_provenance?.site || pinnedSite,
          sha256: parsedMeta?.origin_provenance?.sha256,
          storageState: row.status === 'minted' ? 'purged_sold' : 'purged_cancelled',
          txSignature: row.mint_tx_signature,
          mintedAssetAddress: row.minted_asset_address,
          permanentImageUri: parsedMeta?.origin_provenance?.permanent_image_uri,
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
