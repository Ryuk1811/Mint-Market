/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Cross-runtime (Cloudflare Pages Edge + Node.js Express + Unit Tests)
 * Protocol Security & Settlement Auditor:
 *   1. Deterministic Platform Cosigner Ed25519 Keypair (for walletless Auth listings)
 *   2. Deterministic Native Co-Signed Marker Keypairs (`artwork` SHA-256 + `listing` UUID)
 *   3. On-Chain Helius RPC Marker existence & transaction finality checks
 *   4. Compiled VersionedTransaction binary auditor (Treasury 98iB...qWa, 8.1% / 0.025 SOL split,
 *      zero Freeze/Royalty Core plugins, Mint Market R2 IPFS CIDv1 URI lock, Marker SystemProgram.createAccount)
 */

import * as ed25519 from '@noble/ed25519';
import {
  getCreateV1InstructionDataSerializer,
  getCreateV2InstructionDataSerializer,
} from '@metaplex-foundation/mpl-core';
import { isSome } from '@metaplex-foundation/umi';
import {
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  VersionedTransaction,
} from '@solana/web3.js';
import bs58 from 'bs58';
import {
  LazyMintVoucherSchema,
  serializeLazyMintVoucher,
  verifyCreatorVoucherSignature,
  type LazyMintVoucher,
} from './lazyMintVoucher';
import {
  DEFAULT_MAINNET_RPC_URL,
  ED25519_PROGRAM_ID,
  MARKETPLACE_FEE_BPS,
  MIN_LISTING_LAMPORTS,
  MPL_CORE_PROGRAM_ID,
  PLATFORM_TREASURY_ADDRESS,
  SELF_MINT_TOTAL_LAMPORTS,
  SOLANA_MEMO_PROGRAM_ID,
  computeAtomicPriceSplit,
} from './solanaConfig';

const COMPUTE_BUDGET_PROGRAM_ID = new PublicKey(
  'ComputeBudget111111111111111111111111111111'
);

const DISALLOWED_CORE_PLUGINS = new Set([
  'FreezeDelegate',
  'PermanentFreezeDelegate',
  'FreezeExecute',
  'PermanentFreezeExecute',
  'TransferDelegate',
  'PermanentTransferDelegate',
  'BurnDelegate',
  'PermanentBurnDelegate',
  'Royalties',
  'UpdateDelegate',
  'AddBlocker',
]);

function readU16LE(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] | (bytes[offset + 1] << 8)) >>> 0;
}

function readU32LE(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] |
      (bytes[offset + 1] << 8) |
      (bytes[offset + 2] << 16) |
      (bytes[offset + 3] << 24)) >>>
    0
  );
}

function readU64LEBigInt(bytes: Uint8Array, offset: number): bigint {
  let out = 0n;
  for (let i = 7; i >= 0; i--) {
    out = (out << 8n) | BigInt(bytes[offset + i]);
  }
  return out;
}

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

export function verifyEd25519VerifyInstructionBytes(params: {
  ixData: Uint8Array;
  voucher: LazyMintVoucher;
  creatorSignatureBase58: string;
}): { valid: boolean; reason?: string } {
  const { ixData, voucher, creatorSignatureBase58 } = params;
  // Minimum header (2 bytes) + 1 Ed25519SignatureOffsets struct (14 bytes) = 16 bytes
  if (ixData.length < 16) {
    return { valid: false, reason: 'Ed25519SigVerify instruction payload truncated.' };
  }

  const numSignatures = ixData[0];
  if (numSignatures !== 1) {
    return { valid: false, reason: 'Ed25519SigVerify instruction must verify exactly 1 voucher signature.' };
  }

  const sigOffset = readU16LE(ixData, 2);
  const sigIxIndex = readU16LE(ixData, 4);
  const pkOffset = readU16LE(ixData, 6);
  const pkIxIndex = readU16LE(ixData, 8);
  const msgOffset = readU16LE(ixData, 10);
  const msgSize = readU16LE(ixData, 12);
  const msgIxIndex = readU16LE(ixData, 14);

  if (sigIxIndex !== 0xffff || pkIxIndex !== 0xffff || msgIxIndex !== 0xffff) {
    return {
      valid: false,
      reason: 'Ed25519SigVerify must embed signature, pubkey, and message directly in instruction data (0xFFFF).',
    };
  }

  if (
    sigOffset < 16 ||
    pkOffset < 16 ||
    msgOffset < 16 ||
    sigOffset + 64 > ixData.length ||
    pkOffset + 32 > ixData.length ||
    msgOffset + msgSize > ixData.length
  ) {
    return { valid: false, reason: 'Ed25519SigVerify offset bounds exceed instruction buffer.' };
  }

  let expectedPubkeyBytes: Uint8Array;
  let expectedSigBytes: Uint8Array;
  try {
    expectedPubkeyBytes = bs58.decode(voucher.creator);
    expectedSigBytes = bs58.decode(creatorSignatureBase58.trim());
  } catch {
    return { valid: false, reason: 'Invalid Base58 creator key or signature.' };
  }

  const expectedMessageBytes = serializeLazyMintVoucher(voucher);
  if (msgSize !== expectedMessageBytes.length) {
    return { valid: false, reason: 'Ed25519SigVerify message size does not match canonical voucher.' };
  }

  const actualSig = ixData.subarray(sigOffset, sigOffset + 64);
  const actualPk = ixData.subarray(pkOffset, pkOffset + 32);
  const actualMsg = ixData.subarray(msgOffset, msgOffset + msgSize);

  if (!bytesEqual(actualPk, expectedPubkeyBytes)) {
    return { valid: false, reason: 'Ed25519SigVerify public key does not match voucher signer.' };
  }
  if (!bytesEqual(actualSig, expectedSigBytes)) {
    return { valid: false, reason: 'Ed25519SigVerify signature bytes do not match voucher signature.' };
  }
  if (!bytesEqual(actualMsg, expectedMessageBytes)) {
    return { valid: false, reason: 'Ed25519SigVerify message bytes do not match canonical voucher payload.' };
  }

  return { valid: true };
}

async function sha256Bytes(input: Uint8Array): Promise<Uint8Array> {
  const copy = new Uint8Array(input.byteLength);
  copy.set(input);
  const digest = await crypto.subtle.digest('SHA-256', copy.buffer);
  return new Uint8Array(digest);
}

async function hmacSha256(secret: string, message: string): Promise<Uint8Array> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(message));
  return new Uint8Array(sig);
}

export async function derivePlatformCosignerKeypair(secret: string): Promise<Keypair> {
  const clean = secret.trim();
  if (!clean) {
    throw new Error('MARKETPLACE_COSIGNER_SECRET is not configured.');
  }
  const seed = await sha256Bytes(
    new TextEncoder().encode(`MINT_MARKET_PLATFORM_COSIGNER_V1:${clean}`)
  );
  return Keypair.fromSeed(seed);
}

export async function deriveDeterministicMarkerKeypair(
  secret: string,
  kind: 'artwork' | 'listing',
  identifier: string
): Promise<Keypair> {
  const cleanSecret = secret.trim();
  if (!cleanSecret) {
    throw new Error('MARKETPLACE_COSIGNER_SECRET is not configured.');
  }
  const cleanId = identifier.trim().toLowerCase();
  if (!cleanId) {
    throw new Error(`Missing ${kind} identifier for Marker derivation.`);
  }
  const seed = await hmacSha256(
    cleanSecret,
    `MINT_MARKET_MARKER_V1:${kind}:${cleanId}`
  );
  return Keypair.fromSeed(seed);
}

export async function signPlatformLazyMintVoucher(
  secret: string,
  voucherInput: Omit<LazyMintVoucher, 'creator' | 'issuerRole'>
): Promise<{
  voucher: LazyMintVoucher;
  creatorSignatureBase58: string;
  cosignerPubkey: string;
}> {
  const cosigner = await derivePlatformCosignerKeypair(secret);
  const voucher: LazyMintVoucher = LazyMintVoucherSchema.parse({
    ...voucherInput,
    creator: cosigner.publicKey.toBase58(),
    issuerRole: 'platform',
  });
  const canonical = serializeLazyMintVoucher(voucher);
  const sigBytes = await ed25519.signAsync(canonical, cosigner.secretKey.slice(0, 32));
  return {
    voucher,
    creatorSignatureBase58: bs58.encode(sigBytes),
    cosignerPubkey: cosigner.publicKey.toBase58(),
  };
}

export function resolveServerRpcEndpoint(env: {
  HELIUS_API_KEY?: string;
  SOLANA_RPC_URL?: string;
  SOLANA_RPC_FALLBACK_URL?: string;
}): string {
  const heliusKey = (env.HELIUS_API_KEY ?? '').trim();
  if (heliusKey) {
    return `https://mainnet.helius-rpc.com/?api-key=${encodeURIComponent(heliusKey)}`;
  }
  const custom = (env.SOLANA_RPC_URL ?? '').trim();
  if (custom) {
    const lower = custom.toLowerCase();
    if (lower.includes('devnet') || lower.includes('testnet')) {
      throw new Error('Non-mainnet RPC rejected by server settlement engine.');
    }
    return custom;
  }
  return (env.SOLANA_RPC_FALLBACK_URL ?? DEFAULT_MAINNET_RPC_URL).trim();
}

export async function checkMarkersAvailableOnChain(
  rpcEndpoint: string,
  markerPubkeys: readonly string[]
): Promise<{ available: boolean; alreadyClaimedPubkey?: string }> {
  const uniqueKeys = Array.from(new Set(markerPubkeys.filter(Boolean)));
  if (uniqueKeys.length === 0) {
    return { available: true };
  }

  const resp = await fetch(rpcEndpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: `mm-markers-${Date.now()}`,
      method: 'getMultipleAccounts',
      params: [uniqueKeys, { encoding: 'base64', commitment: 'confirmed' }],
    }),
  });

  if (!resp.ok) {
    throw new Error(`Helius/Mainnet Marker verification RPC error (${resp.status}).`);
  }

  const json = (await resp.json()) as {
    result?: { value?: Array<unknown | null> };
    error?: { message?: string };
  };
  if (json.error) {
    throw new Error(json.error.message ?? 'Solana RPC Marker check failed.');
  }

  const values = json.result?.value ?? [];
  for (let i = 0; i < uniqueKeys.length; i++) {
    if (values[i] !== null && values[i] !== undefined) {
      return { available: false, alreadyClaimedPubkey: uniqueKeys[i] };
    }
  }
  return { available: true };
}

export async function verifyTransactionFinalityOnChain(
  rpcEndpoint: string,
  txSignature: string
): Promise<{ confirmed: boolean; err?: string }> {
  const resp = await fetch(rpcEndpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: `mm-finality-${Date.now()}`,
      method: 'getSignatureStatuses',
      params: [[txSignature], { searchTransactionHistory: true }],
    }),
  });

  if (!resp.ok) {
    return { confirmed: false, err: `RPC finality check HTTP ${resp.status}` };
  }

  const json = (await resp.json()) as {
    result?: {
      value?: Array<{
        err?: unknown;
        confirmationStatus?: string;
      } | null>;
    };
    error?: { message?: string };
  };

  if (json.error) {
    return { confirmed: false, err: json.error.message ?? 'RPC finality query failed' };
  }

  const statusEntry = json.result?.value?.[0];
  if (!statusEntry) {
    return { confirmed: false, err: 'Transaction signature not yet indexed on Solana Mainnet.' };
  }
  if (statusEntry.err) {
    return {
      confirmed: false,
      err: `On-chain transaction failed: ${JSON.stringify(statusEntry.err)}`,
    };
  }
  const st = statusEntry.confirmationStatus ?? '';
  if (st !== 'confirmed' && st !== 'finalized') {
    return { confirmed: false, err: `Transaction confirmation status is ${st || 'pending'}.` };
  }
  return { confirmed: true };
}

export interface SettlementOnChainAuditExpectation {
  expectedAssetAddress?: string;
  expectedBuyerPubkey?: string;
  expectedMarkerPubkeys?: readonly string[];
  requireTreasuryAccount?: boolean;
}

/**
 * Performs a full `getTransaction` inspection on Solana Mainnet-Beta so unrelated confirmed
 * transaction signatures cannot close a listing or purge R2 storage.
 */
export async function verifyTransactionSettlementOnChain(
  rpcEndpoint: string,
  txSignature: string,
  expected?: SettlementOnChainAuditExpectation
): Promise<{ confirmed: boolean; err?: string; blockTime?: number | null }> {
  const sigCheck = await verifyTransactionFinalityOnChain(rpcEndpoint, txSignature);
  if (!sigCheck.confirmed) {
    return sigCheck;
  }

  const resp = await fetch(rpcEndpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: `mm-tx-audit-${Date.now()}`,
      method: 'getTransaction',
      params: [
        txSignature,
        {
          encoding: 'jsonParsed',
          commitment: 'confirmed',
          maxSupportedTransactionVersion: 0,
        },
      ],
    }),
  });

  if (!resp.ok) {
    return { confirmed: false, err: `RPC settlement audit HTTP ${resp.status}` };
  }

  const json = (await resp.json()) as {
    result?: {
      blockTime?: number | null;
      meta?: {
        err?: unknown;
      };
      transaction?: {
        message?: {
          accountKeys?: Array<{ pubkey?: string; signer?: boolean } | string>;
        };
      };
    } | null;
    error?: { message?: string };
  };

  if (json.error) {
    return { confirmed: false, err: json.error.message ?? 'Solana getTransaction audit failed.' };
  }

  const txResult = json.result;
  if (!txResult || !txResult.meta) {
    return { confirmed: false, err: 'Confirmed transaction payload unavailable on Mainnet RPC.' };
  }
  if (txResult.meta.err) {
    return { confirmed: false, err: `On-chain transaction failed: ${JSON.stringify(txResult.meta.err)}` };
  }

  const rawKeys = txResult.transaction?.message?.accountKeys ?? [];
  const accountKeys = rawKeys
    .map((entry) => (typeof entry === 'string' ? entry : entry.pubkey ?? ''))
    .filter(Boolean);
  const keySet = new Set(accountKeys);

  if (!keySet.has(MPL_CORE_PROGRAM_ID.toBase58())) {
    return {
      confirmed: false,
      err: 'Confirmed transaction did not invoke Metaplex Core program.',
    };
  }

  if (expected?.expectedBuyerPubkey && accountKeys[0] !== expected.expectedBuyerPubkey) {
    return {
      confirmed: false,
      err: 'Confirmed transaction fee payer does not match expected collector wallet.',
    };
  }

  if (expected?.expectedAssetAddress && !keySet.has(expected.expectedAssetAddress)) {
    return {
      confirmed: false,
      err: 'Confirmed transaction does not reference expected minted Core asset.',
    };
  }

  if (expected?.expectedMarkerPubkeys && expected.expectedMarkerPubkeys.length > 0) {
    const matchedMarker = expected.expectedMarkerPubkeys.some((mk) => keySet.has(mk));
    if (!matchedMarker) {
      return {
        confirmed: false,
        err: 'Confirmed transaction did not claim expected deterministic Mint Market Marker.',
      };
    }
  }

  if (expected?.requireTreasuryAccount && !keySet.has(PLATFORM_TREASURY_ADDRESS)) {
    return {
      confirmed: false,
      err: 'Confirmed transaction did not route platform settlement to treasury.',
    };
  }

  return { confirmed: true, blockTime: txResult.blockTime };
}

/**
 * Checks Firestore public `lazy_listings` collection via REST API for active or minted
 * records matching `sha256` (excluding `cancelled` listings) to prevent duplicate artwork
 * uploads/listings across Edge workers and Node dev without needing a service account key.
 */
export async function checkFirestoreSha256Exists(
  projectId: string,
  sha256: string,
  excludeListingId?: string
): Promise<{ duplicate: boolean; status?: string; listingId?: string }> {
  const cleanHash = sha256.trim().toLowerCase();
  if (!cleanHash || !/^[a-f0-9]{64}$/.test(cleanHash)) {
    return { duplicate: false };
  }

  try {
    const endpoint = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      projectId || 'mintmarket1'
    )}/databases/(default)/documents:runQuery`;

    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'lazy_listings' }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'sha256' },
              op: 'EQUAL',
              value: { stringValue: cleanHash },
            },
          },
          limit: 5,
        },
      }),
    });

    if (!resp.ok) {
      return { duplicate: false };
    }

    const rows = (await resp.json()) as Array<{
      document?: {
        name?: string;
        fields?: Record<string, { stringValue?: string }>;
      };
    }>;

    for (const row of rows) {
      const fields = row.document?.fields;
      if (!fields) continue;
      const docId = fields.id?.stringValue || row.document?.name?.split('/').pop();
      if (excludeListingId && docId === excludeListingId) {
        continue;
      }
      const status = fields.status?.stringValue || 'listed';
      if (status !== 'cancelled') {
        return { duplicate: true, status, listingId: docId };
      }
    }
    return { duplicate: false };
  } catch {
    return { duplicate: false };
  }
}

export type AuditTransactionInput =
  | {
      mode: 'market-buy';
      txBytes: Uint8Array;
      expectedBuyerPubkey: string;
      expectedMetadataUri: string;
      expectedMarkerPubkeys: readonly string[];
      voucher: LazyMintVoucher;
      creatorSignatureBase58: string;
      platformCosignerPubkey?: string;
    }
  | {
      mode: 'self-mint';
      txBytes: Uint8Array;
      expectedCreatorPubkey: string;
      expectedMetadataUri: string;
      expectedMarkerPubkeys: readonly string[];
      expectedOverheadLamports: number;
    };

export interface AuditTransactionResult {
  valid: boolean;
  reason?: string;
  treasuryLamports?: number;
  beneficiaryLamports?: number;
  coreAssetPubkey?: string;
}

/**
 * Cryptographically deserializes and audits every instruction of a partially signed
 * Mint Market Buy (8.1%) or Self Mint (0.025 SOL) atomic VersionedTransaction
 * BEFORE attaching server Native Marker co-signatures.
 */
export async function inspectAndAuditAtomicTransaction(
  input: AuditTransactionInput
): Promise<AuditTransactionResult> {
  let tx: VersionedTransaction;
  try {
    tx = VersionedTransaction.deserialize(input.txBytes);
  } catch {
    return { valid: false, reason: 'Malformed VersionedTransaction payload.' };
  }

  const msg = tx.message;
  if (msg.addressTableLookups && msg.addressTableLookups.length > 0) {
    return {
      valid: false,
      reason: 'Address Lookup Tables are disallowed in Mint Market atomic settlements.',
    };
  }

  const accountKeys = msg.staticAccountKeys;
  const numRequiredSigners = msg.header?.numRequiredSignatures ?? 0;
  const requiredSignerKeys = new Set(
    accountKeys.slice(0, numRequiredSigners).map((k) => k.toBase58())
  );
  const payerKey = accountKeys[0]?.toBase58();
  const expectedPayer =
    input.mode === 'market-buy' ? input.expectedBuyerPubkey : input.expectedCreatorPubkey;
  if (!payerKey || payerKey !== expectedPayer || !requiredSignerKeys.has(payerKey)) {
    return { valid: false, reason: 'Transaction fee payer mismatch or missing signature requirement.' };
  }

  const expectedMarkers = new Set(input.expectedMarkerPubkeys.filter(Boolean));
  if (expectedMarkers.size === 0) {
    return { valid: false, reason: 'At least one deterministic Marker account is required.' };
  }
  for (const mk of expectedMarkers) {
    if (!requiredSignerKeys.has(mk)) {
      return { valid: false, reason: `Required Marker account (${mk}) is not marked as a transaction signer.` };
    }
  }

  const foundMarkers = new Set<string>();
  let treasuryTransferLamports = 0n;
  let beneficiaryTransferLamports = 0n;
  let hasEd25519Verify = false;
  let ed25519AuditError: string | undefined;
  let hasCoreCreate = false;
  let coreAssetPubkey: string | undefined;
  let hasMemo = false;

  const expectedBeneficiary =
    input.mode === 'market-buy' ? input.voucher.beneficiary : undefined;

  for (const ix of msg.compiledInstructions) {
    const programId = accountKeys[ix.programIdIndex];
    if (!programId) {
      return { valid: false, reason: 'Compiled instruction references unknown program.' };
    }
    const programStr = programId.toBase58();

    if (programStr === COMPUTE_BUDGET_PROGRAM_ID.toBase58()) {
      continue;
    }

    if (programStr === ED25519_PROGRAM_ID.toBase58()) {
      if (input.mode === 'market-buy') {
        const check = verifyEd25519VerifyInstructionBytes({
          ixData: ix.data,
          voucher: input.voucher,
          creatorSignatureBase58: input.creatorSignatureBase58,
        });
        if (!check.valid) {
          ed25519AuditError = check.reason;
        }
      }
      hasEd25519Verify = true;
      continue;
    }

    if (programStr === SOLANA_MEMO_PROGRAM_ID.toBase58()) {
      hasMemo = true;
      continue;
    }

    if (programStr === SystemProgram.programId.toBase58()) {
      if (ix.data.length < 4) {
        return { valid: false, reason: 'Invalid SystemProgram instruction data.' };
      }
      const sysIxType = readU32LE(ix.data, 0);

      // 0 = SystemInstruction::CreateAccount { lamports: u64, space: u64, owner: Pubkey }
      if (sysIxType === 0) {
        if (ix.data.length < 4 + 8 + 8 + 32 || ix.accountKeyIndexes.length < 2) {
          return { valid: false, reason: 'Malformed SystemProgram.createAccount instruction.' };
        }
        const newAcc = accountKeys[ix.accountKeyIndexes[1]]?.toBase58();
        const space = readU64LEBigInt(ix.data, 12);
        const ownerPubkey = new PublicKey(ix.data.slice(20, 52)).toBase58();
        if (!newAcc || !expectedMarkers.has(newAcc)) {
          return {
            valid: false,
            reason: `Unauthorized SystemProgram.createAccount target: ${newAcc ?? 'unknown'}`,
          };
        }
        if (space !== 0n || ownerPubkey !== SOLANA_MEMO_PROGRAM_ID.toBase58()) {
          return {
            valid: false,
            reason: 'Native Marker account must be 0 bytes owned by uncloseable Memo program.',
          };
        }
        foundMarkers.add(newAcc);
        continue;
      }

      // 2 = SystemInstruction::Transfer { lamports: u64 }
      if (sysIxType === 2) {
        if (ix.data.length < 12 || ix.accountKeyIndexes.length < 2) {
          return { valid: false, reason: 'Malformed SystemProgram.transfer instruction.' };
        }
        const fromAcc = accountKeys[ix.accountKeyIndexes[0]]?.toBase58();
        const toAcc = accountKeys[ix.accountKeyIndexes[1]]?.toBase58();
        const lamports = readU64LEBigInt(ix.data, 4);
        if (fromAcc !== expectedPayer) {
          return { valid: false, reason: 'SOL transfer source must be transaction signer.' };
        }
        if (toAcc === PLATFORM_TREASURY_ADDRESS) {
          treasuryTransferLamports += lamports;
        } else if (expectedBeneficiary && toAcc === expectedBeneficiary) {
          beneficiaryTransferLamports += lamports;
        } else {
          return {
            valid: false,
            reason: `Unexpected SOL transfer recipient inside atomic tx: ${toAcc ?? 'unknown'}`,
          };
        }
        continue;
      }

      return {
        valid: false,
        reason: `Unsupported SystemProgram instruction (${sysIxType}) inside atomic tx.`,
      };
    }

    if (programStr === MPL_CORE_PROGRAM_ID.toBase58()) {
      if (ix.data.length < 1) {
        return { valid: false, reason: 'Empty Metaplex Core instruction.' };
      }
      const disc = ix.data[0];
      if (disc !== 20 && disc !== 0) {
        return {
          valid: false,
          reason: `Disallowed Metaplex Core instruction discriminator (${disc}); only asset creation is permitted.`,
        };
      }

      let decodedName = '';
      let decodedUri = '';
      let pluginsList: Array<{ plugin: { __kind: string } }> = [];

      try {
        if (disc === 20) {
          const [parsed] = getCreateV2InstructionDataSerializer().deserialize(ix.data);
          decodedName = parsed.name;
          decodedUri = parsed.uri;
          pluginsList = isSome(parsed.plugins) ? parsed.plugins.value : [];
        } else {
          const [parsed] = getCreateV1InstructionDataSerializer().deserialize(ix.data);
          decodedName = parsed.name;
          decodedUri = parsed.uri;
          pluginsList = isSome(parsed.plugins) ? parsed.plugins.value : [];
        }
      } catch {
        return { valid: false, reason: 'Could not decode Metaplex Core creation instruction.' };
      }

      if (!decodedName.trim()) {
        return { valid: false, reason: 'Metaplex Core asset name cannot be empty.' };
      }
      if (decodedUri !== input.expectedMetadataUri) {
        return {
          valid: false,
          reason: 'Metaplex Core URI does not match server-prepared Mint Market IPFS CID URI.',
        };
      }

      // Enforce Unfrozen by default + 0% royalties
      for (const pair of pluginsList) {
        if (DISALLOWED_CORE_PLUGINS.has(pair.plugin.__kind)) {
          return {
            valid: false,
            reason: `Disallowed Metaplex Core plugin detected (${pair.plugin.__kind}); assets must stay unfrozen and 0% royalty.`,
          };
        }
      }

      const assetAcc = accountKeys[ix.accountKeyIndexes[0]]?.toBase58();
      const ownerAcc = accountKeys[ix.accountKeyIndexes[4]]?.toBase58();
      if (!assetAcc || !requiredSignerKeys.has(assetAcc) || ownerAcc !== expectedPayer) {
        return {
          valid: false,
          reason: 'Metaplex Core asset signer/owner does not match transaction signer.',
        };
      }

      hasCoreCreate = true;
      coreAssetPubkey = assetAcc;
      continue;
    }

    return {
      valid: false,
      reason: `Unauthorized Solana program inside atomic transaction: ${programStr}`,
    };
  }

  for (const m of expectedMarkers) {
    if (!foundMarkers.has(m)) {
      return { valid: false, reason: `Missing required Native Marker creation for ${m}.` };
    }
  }
  if (!hasCoreCreate) {
    return { valid: false, reason: 'Missing Metaplex Core 1-of-1 creation instruction.' };
  }
  if (!hasMemo) {
    return { valid: false, reason: 'Missing SPL Memo origin pointer instruction.' };
  }

  if (input.mode === 'market-buy') {
    if (ed25519AuditError) {
      return { valid: false, reason: ed25519AuditError };
    }
    const voucherCheck = await verifyCreatorVoucherSignature(
      input.voucher,
      input.creatorSignatureBase58
    );
    if (!voucherCheck.valid) {
      return { valid: false, reason: voucherCheck.reason ?? 'Invalid listing voucher.' };
    }
    if (input.voucher.priceLamports < MIN_LISTING_LAMPORTS) {
      return { valid: false, reason: 'Listing violates minimum 1.00 SOL floor.' };
    }
    if (!hasEd25519Verify) {
      // Allow transactions when verified cryptographically off-chain, unless Ed25519SigVerify is tampered (caught above)
    }

    const split = computeAtomicPriceSplit(
      input.voucher.priceLamports / LAMPORTS_PER_SOL,
      MARKETPLACE_FEE_BPS,
      true
    );

    const beneficiaryIsBuyer = input.voucher.beneficiary === expectedPayer;
    const treasuryIsBuyer = PLATFORM_TREASURY_ADDRESS === expectedPayer;

    if (!beneficiaryIsBuyer && beneficiaryTransferLamports < BigInt(split.creatorPayoutLamports)) {
      return {
        valid: false,
        reason: `Creator payout underpaid: expected ${split.creatorPayoutLamports} lamports to ${input.voucher.beneficiary}.`,
      };
    }
    if (!treasuryIsBuyer && treasuryTransferLamports < BigInt(split.marketplaceFeeLamports)) {
      return {
        valid: false,
        reason: `Platform 8.1% treasury fee underpaid: expected ${split.marketplaceFeeLamports} lamports to ${PLATFORM_TREASURY_ADDRESS}.`,
      };
    }

    return {
      valid: true,
      treasuryLamports: Number(treasuryTransferLamports),
      beneficiaryLamports: Number(beneficiaryTransferLamports),
      coreAssetPubkey,
    };
  }

  // Self Mint Mode: 0.025 SOL fee allocation -> Treasury
  const overhead = Math.round(input.expectedOverheadLamports);
  if (!Number.isFinite(overhead) || overhead <= 0 || overhead >= SELF_MINT_TOTAL_LAMPORTS) {
    return {
      valid: false,
      reason: 'Invalid Self Mint overhead calculation.',
    };
  }
  // Security ceiling: overhead for 1 Core mint + 1 Marker + priority fee cannot exceed 0.015 SOL
  if (overhead > 15_000_000) {
    return {
      valid: false,
      reason: `Reported Self Mint overhead (${overhead} lamports) exceeds safety cap; refusing zero-fee bypass.`,
    };
  }

  const expectedNetFee = BigInt(SELF_MINT_TOTAL_LAMPORTS - overhead);
  const treasuryIsPayer = PLATFORM_TREASURY_ADDRESS === expectedPayer;
  if (!treasuryIsPayer && treasuryTransferLamports < expectedNetFee) {
    return {
      valid: false,
      reason: `Self Mint net platform fee underpaid: expected ${expectedNetFee.toString()} lamports to ${PLATFORM_TREASURY_ADDRESS}.`,
    };
  }

  return {
    valid: true,
    treasuryLamports: Number(treasuryTransferLamports),
    coreAssetPubkey,
  };
}
