import { Keypair, VersionedTransaction } from '@solana/web3.js';
import { z } from 'zod';
import type { Env } from '../health';
import {
  parseEdgeEncryptedOrJsonBody,
  runEdgeSecurityGuards,
  verifyEdgeActorOrChallenge,
} from '../security/_helpers';
import { isMintMarketIpfsUri } from '../../../src/lib/ipfsR2Archive';
import { LazyMintVoucherSchema } from '../../../src/lib/lazyMintVoucher';
import {
  checkMarkersAvailableOnChain,
  deriveDeterministicMarkerKeypair,
  derivePlatformCosignerKeypair,
  inspectAndAuditAtomicTransaction,
  resolveServerRpcEndpoint,
} from '../../../src/lib/protocolSettlement';
import { buildCorsHeaders } from '../../../src/lib/securityEdge';

const CosignMintSchema = z.object({
  mode: z.enum(['market-buy', 'self-mint']),
  transactionBase64: z.string().min(64).max(32_000),
  listingId: z.string().uuid(),
  sha256: z.string().max(128).optional(),
  buyerOrCreatorPubkey: z.string().min(32).max(44),
  expectedMetadataUri: z.string().url(),
  voucher: LazyMintVoucherSchema.optional(),
  creatorSignatureBase58: z.string().min(64).max(128).optional(),
  selfMintOverheadLamports: z.number().int().positive().optional(),
  challengeToken: z.string().max(512).optional(),
  authMessage: z.string().max(512).optional(),
  authSignatureBase58: z.string().max(128).optional(),
});

function fromBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function toBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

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
    routeKey: 'mint-cosign',
    rateLimitPerMin: 20,
  });
  if (!guard.ok) return guard.response;

  const cosignerSecret = env.MARKETPLACE_COSIGNER_SECRET?.trim();
  if (!cosignerSecret) {
    return Response.json(
      { ok: false, error: 'MARKETPLACE_COSIGNER_SECRET is not configured on the server.' },
      { status: 503, headers: { 'Cache-Control': 'no-store', ...guard.corsHeaders } }
    );
  }

  const bodyState = await parseEdgeEncryptedOrJsonBody({
    request,
    env,
    pathname: '/api/mint/cosign',
    corsHeaders: guard.corsHeaders,
  });
  if (!bodyState.ok) return bodyState.response;

  const parsed = CosignMintSchema.safeParse(bodyState.body);
  if (!parsed.success) {
    return bodyState.respondJson(
      { ok: false, error: 'Invalid cosign request.', issues: parsed.error.issues },
      400
    );
  }

  const data = parsed.data;

  const actor = await verifyEdgeActorOrChallenge({
    request,
    env,
    purpose: 'cosign',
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

  if (!isMintMarketIpfsUri(data.expectedMetadataUri, env.SITE_ORIGIN)) {
    return bodyState.respondJson(
      {
        ok: false,
        error: 'Expected canonical Mint Market IPFS CID URI (https://mintmarket.org/ipfs/<cid>).',
      },
      400
    );
  }

  const sha = data.sha256?.trim().toLowerCase() || data.voucher?.sha256?.trim().toLowerCase() || '';

  const markerKeypairs: Keypair[] = [];
  if (sha) {
    markerKeypairs.push(await deriveDeterministicMarkerKeypair(cosignerSecret, 'artwork', sha));
  } else {
    markerKeypairs.push(
      await deriveDeterministicMarkerKeypair(cosignerSecret, 'listing', data.listingId)
    );
  }

  const expectedMarkerPubkeys = Array.from(
    new Set(markerKeypairs.map((k) => k.publicKey.toBase58()))
  );
  const rpcUrl = resolveServerRpcEndpoint(env);
  const markerCheck = await checkMarkersAvailableOnChain(rpcUrl, expectedMarkerPubkeys);
  if (!markerCheck.available) {
    return bodyState.respondJson(
      {
        ok: false,
        error: `Transaction aborted: Marker ${markerCheck.alreadyClaimedPubkey} is already claimed on-chain.`,
      },
      409
    );
  }

  const txBytes = fromBase64(data.transactionBase64);
  const cosignerKp = await derivePlatformCosignerKeypair(cosignerSecret);

  const audit =
    data.mode === 'market-buy'
      ? await (async () => {
          if (!data.voucher || !data.creatorSignatureBase58) {
            return { valid: false, reason: 'Voucher and signature missing for market-buy audit.' };
          }
          return inspectAndAuditAtomicTransaction({
            mode: 'market-buy',
            txBytes,
            expectedBuyerPubkey: data.buyerOrCreatorPubkey,
            expectedMetadataUri: data.expectedMetadataUri,
            expectedMarkerPubkeys,
            voucher: data.voucher,
            creatorSignatureBase58: data.creatorSignatureBase58,
            platformCosignerPubkey: cosignerKp.publicKey.toBase58(),
          });
        })()
      : await (async () => {
          if (typeof data.selfMintOverheadLamports !== 'number') {
            return {
              valid: false,
              reason: 'Missing selfMintOverheadLamports for 0.025 SOL Self Mint audit.',
            };
          }
          return inspectAndAuditAtomicTransaction({
            mode: 'self-mint',
            txBytes,
            expectedCreatorPubkey: data.buyerOrCreatorPubkey,
            expectedMetadataUri: data.expectedMetadataUri,
            expectedMarkerPubkeys,
            expectedOverheadLamports: data.selfMintOverheadLamports,
          });
        })();

  if (!audit.valid) {
    return bodyState.respondJson(
      { ok: false, error: audit.reason ?? 'Transaction failed protocol security audit.' },
      403
    );
  }

  const tx = VersionedTransaction.deserialize(txBytes);
  tx.sign(markerKeypairs);

  return bodyState.respondJson({
    ok: true,
    coSignedTransactionBase64: toBase64(tx.serialize()),
    treasuryLamports: audit.treasuryLamports,
    beneficiaryLamports: audit.beneficiaryLamports,
    coreAssetPubkey: audit.coreAssetPubkey,
  });
};
