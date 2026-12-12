import type { Env } from '../health';
import {
  fetchEdgeListings,
  upsertEdgeListingSnapshotToR2,
} from '../../../src/lib/firestoreRestEdge';
import {
  CANONICAL_SITE_ORIGIN,
  finalizePermanentIpfsArchiveInR2,
  normalizeCanonicalSiteOrigin,
} from '../../../src/lib/ipfsR2Archive';
import { LazyMintMetadataSchema } from '../../../src/lib/lazyMintVoucher';
import { extractR2KeyFromUrl } from '../../../src/lib/optionBHandoff';
import {
  filterConfirmedWebhookTransactions,
  resolveServerRpcEndpoints,
  verifyTransactionSettlementOnChain,
  type HeliusWebhookTxLike,
} from '../../../src/lib/protocolSettlement';
import { deleteAndVerifyPurgeR2 } from '../../../src/lib/r2Storage';
import { timingSafeEqualStrings } from '../../../src/lib/securityEdge';
import { MPL_CORE_PROGRAM_ID, PLATFORM_TREASURY_ADDRESS } from '../../../src/lib/solanaConfig';

const processedSignatures = new Set<string>();

export const onRequestGet: PagesFunction<Env> = async ({ env }) => {
  const pinnedSite = normalizeCanonicalSiteOrigin(
    env.SITE_ORIGIN || CANONICAL_SITE_ORIGIN
  );
  return Response.json(
    {
      ok: true,
      webhookId: env.HELIUS_WEBHOOK_ID?.trim() || '0a5b1bb0-6a78-41a4-9a36-f0346d819801',
      endpoint: `${pinnedSite}/api/webhook/solana`,
      aliases: [`${pinnedSite}/api/webhook/solana`, `${pinnedSite}/api/webhook`],
      authConfigured: Boolean(env.HELIUS_WEBHOOK_SECRET?.trim()),
      authMethods: ['Authorization: <secret>', 'Authorization: Bearer <secret>', 'x-helius-auth'],
      monitoredAddresses: [PLATFORM_TREASURY_ADDRESS, MPL_CORE_PROGRAM_ID.toBase58()],
      network: env.SOLANA_NETWORK ?? 'mainnet-beta',
    },
    {
      status: 200,
      headers: {
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    }
  );
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const webhookSecret = (env.HELIUS_WEBHOOK_SECRET ?? '').trim();
  if (!webhookSecret && env.NODE_ENV === 'production') {
    return new Response(
      JSON.stringify({ ok: false, error: 'Webhook secret is not configured.' }),
      { status: 503, headers: { 'Content-Type': 'application/json' } }
    );
  }
  if (webhookSecret) {
    const authHeader =
      request.headers.get('authorization') ||
      request.headers.get('x-helius-auth') ||
      new URL(request.url).searchParams.get('auth');
    const token =
      typeof authHeader === 'string'
        ? authHeader.replace(/^Bearer\s+/i, '').trim()
        : '';
    if (!token || !timingSafeEqualStrings(token, webhookSecret)) {
      return new Response(
        JSON.stringify({ ok: false, error: 'Unauthorized webhook caller.' }),
        {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        }
      );
    }
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return new Response(
      JSON.stringify({ ok: false, error: 'Malformed JSON payload.' }),
      { status: 400, headers: { 'Content-Type': 'application/json' } }
    );
  }

  const candidateTxs = filterConfirmedWebhookTransactions<HeliusWebhookTxLike>(
    rawBody,
    processedSignatures
  );

  if (candidateTxs.length === 0) {
    return new Response(
      JSON.stringify({ ok: true, processed: 0, message: 'Acknowledged.' }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }

  const rpcEndpoints = resolveServerRpcEndpoints(env);
  const pinnedSite = normalizeCanonicalSiteOrigin(
    env.SITE_ORIGIN || CANONICAL_SITE_ORIGIN
  );
  const projectId = env.FIREBASE_PROJECT_ID || 'mintmarket1';
  let processedCount = 0;

  for (const { signature, accountKeys } of candidateTxs) {
    try {
      const settlement = await verifyTransactionSettlementOnChain(rpcEndpoints, signature, {
        requireTreasuryAccount: true,
      });
      if (!settlement.confirmed) {
        continue;
      }

      const touchesTreasury = accountKeys.includes(PLATFORM_TREASURY_ADDRESS);
      if (!touchesTreasury && accountKeys.length > 0) {
        continue;
      }

      if (env.MINT_MARKET_DB && accountKeys.length > 0) {
        const keySet = new Set(accountKeys);
        const activeRows = await env.MINT_MARKET_DB.prepare(
          `SELECT listing_id, creator_pubkey, collection_address, metadata_json
           FROM lazy_listings
           WHERE status IN ('listed', 'settling')
           LIMIT 100`
        ).all<{
          listing_id: string;
          creator_pubkey: string;
          collection_address?: string;
          metadata_json?: string;
        }>();

        for (const row of activeRows.results ?? []) {
          const matchesParty =
            keySet.has(row.creator_pubkey) ||
            (row.collection_address ? keySet.has(row.collection_address) : false);
          if (!matchesParty) continue;

          let parsedMeta;
          let mediaKey: string | null = null;
          if (row.metadata_json) {
            try {
              parsedMeta = LazyMintMetadataSchema.parse(JSON.parse(row.metadata_json));
              mediaKey = extractR2KeyFromUrl(parsedMeta.image);
            } catch {
              parsedMeta = undefined;
            }
          }

          await finalizePermanentIpfsArchiveInR2({
            env,
            listingId: row.listing_id,
            mediaKey,
            fallbackMetadata: parsedMeta,
            originSite: pinnedSite,
          }).catch(() => undefined);

          const purgeKeys = [mediaKey, `metadata/${row.listing_id}.json`].filter(
            (k): k is string => Boolean(k)
          );
          if (purgeKeys.length > 0) {
            await deleteAndVerifyPurgeR2(env, purgeKeys).catch(() => undefined);
          }

          const updateRes = await env.MINT_MARKET_DB.prepare(
            `UPDATE lazy_listings
             SET status = 'minted',
                 mint_tx_signature = ?,
                 minted_at = datetime('now')
             WHERE listing_id = ? AND status IN ('listed', 'settling')`
          )
            .bind(signature, row.listing_id)
            .run();

          if (updateRes.meta.changes > 0) {
            processedCount += updateRes.meta.changes;
          }
        }
      } else if (accountKeys.length > 0) {
        const keySet = new Set(accountKeys);
        const edgeListings = await fetchEdgeListings(projectId, 120, env);
        for (const item of edgeListings) {
          if (item.status === 'minted' || item.status === 'cancelled') continue;
          const matchesParty =
            keySet.has(item.beneficiaryAddress) ||
            (item.creatorPubkey ? keySet.has(item.creatorPubkey) : false) ||
            (item.artworkMarkerPubkey ? keySet.has(item.artworkMarkerPubkey) : false) ||
            item.mintTxSignature === signature;
          if (!matchesParty) continue;

          const mediaKey = item.mediaObjectKey || extractR2KeyFromUrl(item.imageUrl);
          const archived = await finalizePermanentIpfsArchiveInR2({
            env,
            listingId: item.id,
            mediaKey,
            fallbackMetadata: item.metadataPayload,
            originSite: pinnedSite,
          }).catch(() => ({
            permanentImageUri: item.permanentImageUri,
            permanentMetadataUri: item.permanentMetadataUri,
          }));

          const purgeKeys = [mediaKey, `metadata/${item.id}.json`].filter(
            (k): k is string => Boolean(k)
          );
          if (purgeKeys.length > 0) {
            await deleteAndVerifyPurgeR2(env, purgeKeys).catch(() => undefined);
          }

          await upsertEdgeListingSnapshotToR2(env, {
            ...item,
            status: 'minted',
            storageState: 'purged_sold',
            mintTxSignature: signature,
            permanentImageUri: archived.permanentImageUri ?? item.permanentImageUri,
            permanentMetadataUri: archived.permanentMetadataUri ?? item.permanentMetadataUri,
            purgedAtIso: new Date().toISOString(),
          });
          processedCount++;
        }
      }
    } catch (err) {
      console.warn(`[Functions Webhook] Error verifying signature ${signature}:`, err);
    }
  }

  return new Response(
    JSON.stringify({
      ok: true,
      processed: processedCount,
      totalReceived: candidateTxs.length,
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } }
  );
};

