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
  CANONICAL_HELIUS_WEBHOOK_ID,
  filterConfirmedWebhookTransactions,
  resolveCanonicalHeliusWebhookSecret,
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
  const webhookSecret = resolveCanonicalHeliusWebhookSecret(env);
  return Response.json(
    {
      ok: true,
      webhookId: env.HELIUS_WEBHOOK_ID?.trim() || CANONICAL_HELIUS_WEBHOOK_ID,
      endpoint: `${pinnedSite}/api/webhook/solana`,
      aliases: [`${pinnedSite}/api/webhook/solana`, `${pinnedSite}/api/webhook`],
      authConfigured: Boolean(webhookSecret),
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
  const webhookSecret = resolveCanonicalHeliusWebhookSecret(env);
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

      if (accountKeys.length > 0) {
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

