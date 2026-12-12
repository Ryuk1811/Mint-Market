import type { Env } from '../health';
import {
  CANONICAL_SITE_ORIGIN,
  finalizePermanentIpfsArchiveInR2,
  normalizeCanonicalSiteOrigin,
} from '../../../src/lib/ipfsR2Archive';
import { LazyMintMetadataSchema } from '../../../src/lib/lazyMintVoucher';
import { extractR2KeyFromUrl } from '../../../src/lib/optionBHandoff';
import {
  filterConfirmedWebhookTransactions,
  resolveServerRpcEndpoint,
  verifyTransactionSettlementOnChain,
  type HeliusWebhookTxLike,
} from '../../../src/lib/protocolSettlement';
import { PLATFORM_TREASURY_ADDRESS } from '../../../src/lib/solanaConfig';
import { deleteAndVerifyPurgeR2 } from '../../../src/lib/r2Storage';

const processedSignatures = new Set<string>();

function constantTimeEqualStrings(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i += 1) {
    diff |= ab[i]! ^ bb[i]!;
  }
  return diff === 0;
}

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const webhookSecret = env.HELIUS_WEBHOOK_SECRET?.trim();
  if (!webhookSecret) {
    return new Response(
      JSON.stringify({ ok: false, error: 'Webhook endpoint is not active.' }),
      {
        status: 503,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      }
    );
  }

  const authHeader =
    request.headers.get('authorization') || request.headers.get('x-helius-auth') || '';
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!token || !constantTimeEqualStrings(token, webhookSecret)) {
    return new Response(
      JSON.stringify({ ok: false, error: 'Unauthorized caller.' }),
      {
        status: 401,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      }
    );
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

  const rpcUrl = resolveServerRpcEndpoint(env);
  const pinnedSite = normalizeCanonicalSiteOrigin(
    env.SITE_ORIGIN || CANONICAL_SITE_ORIGIN
  );
  let processedCount = 0;

  for (const { signature, accountKeys } of candidateTxs) {
    try {
      const settlement = await verifyTransactionSettlementOnChain(rpcUrl, signature, {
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
