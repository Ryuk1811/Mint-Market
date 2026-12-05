import { Keypair, VersionedTransaction } from '@solana/web3.js';
import { z } from 'zod';
import type { Env } from '../health';
import { isMintMarketIpfsUri } from '../../../src/lib/ipfsR2Archive';
import { LazyMintVoucherSchema } from '../../../src/lib/lazyMintVoucher';
import {
  checkMarkersAvailableOnChain,
  deriveDeterministicMarkerKeypair,
  derivePlatformCosignerKeypair,
  inspectAndAuditAtomicTransaction,
  resolveServerRpcEndpoint,
} from '../../../src/lib/protocolSettlement';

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

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const cosignerSecret = env.MARKETPLACE_COSIGNER_SECRET?.trim();
  if (!cosignerSecret) {
    return Response.json(
      { ok: false, error: 'MARKETPLACE_COSIGNER_SECRET is not configured on the server.' },
      { status: 503 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const parsed = CosignMintSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { ok: false, error: 'Invalid cosign request.', issues: parsed.error.issues },
      { status: 400 }
    );
  }

  const data = parsed.data;
  if (!isMintMarketIpfsUri(data.expectedMetadataUri, env.SITE_ORIGIN)) {
    return Response.json(
      {
        ok: false,
        error: 'Expected canonical Mint Market IPFS CID URI (https://mintmarket.org/ipfs/<cid>).',
      },
      { status: 400 }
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
    return Response.json(
      {
        ok: false,
        error: `Transaction aborted: Marker ${markerCheck.alreadyClaimedPubkey} is already claimed on-chain.`,
      },
      { status: 409 }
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
    return Response.json(
      { ok: false, error: audit.reason ?? 'Transaction failed protocol security audit.' },
      { status: 403 }
    );
  }

  const tx = VersionedTransaction.deserialize(txBytes);
  tx.sign(markerKeypairs);

  return Response.json({
    ok: true,
    coSignedTransactionBase64: toBase64(tx.serialize()),
    treasuryLamports: audit.treasuryLamports,
    beneficiaryLamports: audit.beneficiaryLamports,
    coreAssetPubkey: audit.coreAssetPubkey,
  });
};
