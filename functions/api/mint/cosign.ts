import { Keypair, VersionedTransaction } from '@solana/web3.js';
import { z } from 'zod';
import type { Env } from '../health';
import {
  parseEdgeEncryptedOrJsonBody,
  resolveEdgeMasterSecret,
  runEdgeSecurityGuards,
  verifyEdgeActorOrChallenge,
} from '../security/_helpers';
import { verifyCosignPermitToken } from '../../../src/lib/e2eeServer';
import { isMintMarketIpfsUri } from '../../../src/lib/ipfsR2Archive';
import { LazyMintVoucherSchema } from '../../../src/lib/lazyMintVoucher';
import {
  checkMarkersAvailableOnChain,
  deriveDeterministicMarkerKeypair,
  derivePlatformCosignerKeypair,
  inspectAndAuditAtomicTransaction,
  resolveCanonicalCosignerSecret,
  resolveEffectiveClusterEnv,
  resolveServerRpcEndpoints,
} from '../../../src/lib/protocolSettlement';
import { buildCorsHeaders, consumeSingleUseReplayKey } from '../../../src/lib/securityEdge';

const CosignMintSchema = z.object({
  mode: z.enum(['market-buy', 'self-mint']),
  transactionBase64: z.string().min(64).max(32_000),
  listingId: z.string().uuid(),
  sha256: z.string().max(128).optional(),
  buyerOrCreatorPubkey: z.string().min(32).max(44),
  expectedMetadataUri: z.string().url(),
  voucher: LazyMintVoucherSchema.optional(),
  creatorSignatureBase58: z.string().min(64).max(256).optional(),
  selfMintOverheadLamports: z.number().int().positive().optional(),
  cosignPermitToken: z.string().max(1024).optional(),
  challengeToken: z.string().max(512).optional(),
  authMessage: z.string().max(512).optional(),
  authSignatureBase58: z.string().max(256).optional(),
  /** Optional verified collection pubkey the asset must be minted into. */
  collectionPubkey: z.string().min(32).max(44).optional(),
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

  const cosignerSecret = resolveCanonicalCosignerSecret(env);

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

  let actorAuthorized = false;
  if (data.cosignPermitToken) {
    const permitSecret = resolveEdgeMasterSecret(env) || cosignerSecret;
    const permitCheck = await verifyCosignPermitToken({
      secret: permitSecret,
      token: data.cosignPermitToken,
      expectedListingId: data.listingId,
      expectedActorPubkey: data.buyerOrCreatorPubkey,
      expectedMetadataUri: data.expectedMetadataUri,
    });
    if (permitCheck.valid) {
      const fresh = await consumeSingleUseReplayKey(
        `cosign-permit:${permitCheck.nonce}`,
        5 * 60_000
      );
      if (fresh) {
        actorAuthorized = true;
      }
    }
  }

  if (!actorAuthorized) {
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
  }

  const cluster = resolveEffectiveClusterEnv(env, request.headers.get('X-MM-Network'));
  if (!isMintMarketIpfsUri(data.expectedMetadataUri, env.SITE_ORIGIN, cluster.network)) {
    return bodyState.respondJson(
      {
        ok: false,
        error: 'Artwork metadata record link does not match the active Solana network.',
      },
      400
    );
  }

  const sha = data.sha256?.trim().toLowerCase() || data.voucher?.sha256?.trim().toLowerCase() || '';

  const markerKeypairs: Keypair[] = [];
  if (sha) {
    markerKeypairs.push(
      await deriveDeterministicMarkerKeypair(cosignerSecret, 'artwork', sha, cluster.network)
    );
  } else {
    markerKeypairs.push(
      await deriveDeterministicMarkerKeypair(
        cosignerSecret,
        'listing',
        data.listingId,
        cluster.network
      )
    );
  }

  const expectedMarkerPubkeys = Array.from(
    new Set(markerKeypairs.map((k) => k.publicKey.toBase58()))
  );
  const rpcEndpoints = resolveServerRpcEndpoints(cluster.env);
  if (data.mode === 'market-buy' && data.voucher && data.voucher.network !== cluster.network) {
    return bodyState.respondJson(
      {
        ok: false,
        error: `Network mismatch: voucher is for ${data.voucher.network}, while this server is operating on ${cluster.network}.`,
      },
      409
    );
  }
  const markerCheck = await checkMarkersAvailableOnChain(rpcEndpoints, expectedMarkerPubkeys);
  if (!markerCheck.available) {
    return bodyState.respondJson(
      {
        ok: false,
        error: 'This 1-of-1 artwork has already been collected on Solana.',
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
            return { valid: false, reason: 'Listing verification details are missing.' };
          }
          return inspectAndAuditAtomicTransaction({
            mode: 'market-buy',
            txBytes,
            expectedBuyerPubkey: data.buyerOrCreatorPubkey,
            expectedMetadataUri: data.expectedMetadataUri,
            expectedMarkerPubkeys,
            expectedNetwork: cluster.network,
            voucher: data.voucher,
            creatorSignatureBase58: data.creatorSignatureBase58,
            platformCosignerPubkey: cosignerKp.publicKey.toBase58(),
            ...(data.collectionPubkey
              ? { expectedCollectionPubkey: data.collectionPubkey }
              : {}),
          });
        })()
      : await (async () => {
          if (typeof data.selfMintOverheadLamports !== 'number') {
            return {
              valid: false,
              reason: 'Minting fee details are missing.',
            };
          }
          return inspectAndAuditAtomicTransaction({
            mode: 'self-mint',
            txBytes,
            expectedCreatorPubkey: data.buyerOrCreatorPubkey,
            expectedMetadataUri: data.expectedMetadataUri,
            expectedMarkerPubkeys,
            expectedNetwork: cluster.network,
            expectedOverheadLamports: data.selfMintOverheadLamports,
            ...(data.collectionPubkey
              ? { expectedCollectionPubkey: data.collectionPubkey }
              : {}),
          });
        })();

  if (!audit.valid) {
    return bodyState.respondJson(
      { ok: false, error: audit.reason ?? 'Transaction check failed. Please try again.' },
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
