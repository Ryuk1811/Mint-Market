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
  resolveCredentials,
  resolveRpcUrl,
  type CredentialEnv,
  type RpcTier,
} from './credentials.server';
import {
  DEFAULT_MAINNET_RPC_URL,
  ED25519_PROGRAM_ID,
  MARKETPLACE_FEE_BPS,
  MPL_CORE_PROGRAM_ID,
  PLATFORM_TREASURY_ADDRESS,
  SELF_MINT_TOTAL_LAMPORTS,
  SOLANA_MEMO_PROGRAM_ID,
  computeAtomicPriceSplit,
} from './solanaConfig';
import {
  getFirestoreCollections,
  getMinLamportsForNetwork,
  getMinPriceSolForNetwork,
  normalizeSolanaNetwork,
  type SolanaNetworkId,
} from './networkNamespace';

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

export function validateCosignerSecretSeed32Bytes(secret: string): {
  valid32ByteSeed: boolean;
  byteLength: number;
  format: 'hex' | 'base64' | 'passphrase';
} {
  const clean = secret.trim();
  if (/^[0-9a-f]{64}$/i.test(clean)) {
    return { valid32ByteSeed: true, byteLength: 32, format: 'hex' };
  }
  if (/^[A-Za-z0-9+/]{43}=$/.test(clean)) {
    return { valid32ByteSeed: true, byteLength: 32, format: 'base64' };
  }
  return {
    valid32ByteSeed: false,
    byteLength: new TextEncoder().encode(clean).byteLength,
    format: 'passphrase',
  };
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
  identifier: string,
  network: SolanaNetworkId = 'mainnet-beta'
): Promise<Keypair> {
  const cleanSecret = secret.trim();
  if (!cleanSecret) {
    throw new Error('MARKETPLACE_COSIGNER_SECRET is not configured.');
  }
  const cleanId = identifier.trim().toLowerCase();
  if (!cleanId) {
    throw new Error(`Missing ${kind} identifier for Marker derivation.`);
  }
  // Keep V1 unchanged for Mainnet backward-compatibility; domain-separate Devnet
  // with V2 so test mints can never collide with or block Mainnet artworks.
  const seedInput =
    network === 'devnet'
      ? `MINT_MARKET_MARKER_V2:devnet:${kind}:${cleanId}`
      : `MINT_MARKET_MARKER_V1:${kind}:${cleanId}`;
  const seed = await hmacSha256(cleanSecret, seedInput);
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

export const CANONICAL_HELIUS_RPC_URL =
  'https://solana-mainnet.publicnode.com';
export const CANONICAL_EXTRNODE_RPC_URL = 'https://solana-mainnet.rpc.extrnode.com';
export const CANONICAL_PUBLICNODE_RPC_URL = 'https://solana-mainnet.publicnode.com';
export const CANONICAL_HELIUS_WEBHOOK_ID = '0a5b1bb0-6a78-41a4-9a36-f0346d819801';

export function resolveCanonicalCosignerSecret(env?: {
  MARKETPLACE_COSIGNER_SECRET?: string;
}): string {
  const creds = resolveCredentials(env as CredentialEnv);
  const configured = env?.MARKETPLACE_COSIGNER_SECRET?.trim() || creds.marketplace.cosignerSecret;
  return configured || '';
}

export function resolveCanonicalHeliusWebhookSecret(env?: {
  HELIUS_WEBHOOK_SECRET?: string;
}): string {
  const creds = resolveCredentials(env as CredentialEnv);
  const configured = env?.HELIUS_WEBHOOK_SECRET?.trim() || creds.helius.webhookSecret;
  return configured || '';
}

export interface ServerRpcEndpoint {
  url: string;
  provider: 'helius' | 'custom' | 'fallback' | 'public';
  supportsDas: boolean;
}

const HELIUS_ONLY_RPC_METHODS = new Set([
  'getAssetsByOwner',
  'getAsset',
  'getPriorityFeeEstimate',
]);

const rpcCooldownUntilMs = new Map<string, number>();

function assertMainnetRpcUrl(url: string): string {
  const clean = url.trim();
  const lower = clean.toLowerCase();
  if (lower.includes('devnet') || lower.includes('testnet')) {
    throw new Error('Non-mainnet RPC rejected by server settlement engine.');
  }
  return clean;
}

export function resolveServerRpcEndpoints(env: {
  HELIUS_API_KEY?: string;
  SOLANA_RPC_URL?: string;
  SOLANA_RPC_FALLBACK_URL?: string;
  SOLANA_NETWORK?: string;
  SOLANA_RPC_TIER?: string;
}): ServerRpcEndpoint[] {
  const candidates: ServerRpcEndpoint[] = [];
  const seen = new Set<string>();

  const pushUnique = (entry: ServerRpcEndpoint | null) => {
    if (!entry || !entry.url || seen.has(entry.url)) return;
    seen.add(entry.url);
    candidates.push(entry);
  };

  // Unified credentials — single source of truth for dev + production
  const creds = resolveCredentials(env as CredentialEnv);
  const network = creds.solana.network;
  const tier = creds.solana.tier;

  // Tier ordering is defined ONCE in credentials.ts: Alchemy -> PublicNode -> Official Solana.
  // `env.SOLANA_RPC_URL` may override tier 1; `env.SOLANA_RPC_FALLBACK_URL` may override tier 2.
  const tierUrls: Array<{ url: string; tier: RpcTier }> = [
    { url: creds.solana.rpcUrl, tier },
    { url: creds.solana.rpcFallbackUrl, tier: 2 },
    { url: resolveRpcUrl(3, network), tier: 3 },
  ];

  for (const entry of tierUrls) {
    const clean = entry.url?.trim();
    if (!clean) continue;
    const lower = clean.toLowerCase();
    pushUnique({
      url: clean,
      provider: lower.includes('alchemy') ? 'custom' : lower.includes('helius') ? 'helius' : 'fallback',
      supportsDas: lower.includes('helius') || lower.includes('alchemy'),
    });
  }

  return candidates;
}

export function resolveServerRpcEndpoint(env: {
  HELIUS_API_KEY?: string;
  SOLANA_RPC_URL?: string;
  SOLANA_RPC_FALLBACK_URL?: string;
}): string {
  const list = resolveServerRpcEndpoints(env);
  return list[0]?.url ?? DEFAULT_MAINNET_RPC_URL;
}

function isRpcMethodDasOnly(payload: unknown): boolean {
  const items = Array.isArray(payload) ? payload : [payload];
  return items.some(
    (item) =>
      item &&
      typeof item === 'object' &&
      typeof (item as Record<string, unknown>).method === 'string' &&
      HELIUS_ONLY_RPC_METHODS.has((item as Record<string, unknown>).method as string)
  );
}

function isRetryableJsonRpcErrorBody(bodyText: string): {
  retryable: boolean;
  cooldownMs: number;
} {
  try {
    const parsed = JSON.parse(bodyText) as
      | { error?: { code?: number; message?: string } }
      | Array<{ error?: { code?: number; message?: string } }>;
    const entries = Array.isArray(parsed) ? parsed : [parsed];
    for (const entry of entries) {
      if (!entry || typeof entry !== 'object' || !entry.error) continue;
      const code = Number(entry.error.code);
      const msg = String(entry.error.message ?? '').toLowerCase();
      if (
        code === -32429 ||
        code === -32005 ||
        code === -32603 ||
        msg.includes('rate limit') ||
        msg.includes('too many requests') ||
        msg.includes('credit') ||
        msg.includes('quota') ||
        msg.includes('max usage') ||
        msg.includes('limit exceeded') ||
        msg.includes('api key')
      ) {
        return {
          retryable: true,
          cooldownMs: msg.includes('credit') || msg.includes('quota') || msg.includes('max usage') ? 60_000 : 15_000,
        };
      }
    }
  } catch {
    // Non-JSON upstream error body; HTTP status check handles failover
  }
  return { retryable: false, cooldownMs: 0 };
}

export async function fetchJsonRpcWithFailover(
  rpcOrEndpoints: string | readonly ServerRpcEndpoint[],
  payload: unknown,
  options?: { timeoutMs?: number }
): Promise<{
  status: number;
  ok: boolean;
  bodyText: string;
  provider: string;
  failoverCount: number;
}> {
  const rawEndpoints: ServerRpcEndpoint[] =
    typeof rpcOrEndpoints === 'string'
      ? [
          {
            url: assertMainnetRpcUrl(rpcOrEndpoints),
            provider: rpcOrEndpoints.toLowerCase().includes('helius') ? 'helius' : 'custom',
            supportsDas: rpcOrEndpoints.toLowerCase().includes('helius'),
          },
        ]
      : [...rpcOrEndpoints];

  const dasRequired = isRpcMethodDasOnly(payload);
  const prioritized = dasRequired
    ? [
        ...rawEndpoints.filter((e) => e.supportsDas),
        ...rawEndpoints.filter((e) => !e.supportsDas),
      ]
    : rawEndpoints;

  const now = Date.now();
  const active = prioritized.filter((e) => (rpcCooldownUntilMs.get(e.url) ?? 0) <= now);
  const ordered = active.length > 0 ? [...active, ...prioritized.filter((e) => !active.includes(e))] : prioritized;

  const timeoutMs = options?.timeoutMs ?? 8000;
  let lastStatus = 502;
  let lastBody = '';
  let lastProvider = ordered[0]?.provider ?? 'fallback';
  let lastError: unknown = null;

  for (let i = 0; i < ordered.length; i++) {
    const target = ordered[i];
    const hasMoreEndpoints = i < ordered.length - 1;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const resp = await fetch(target.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      clearTimeout(timer);
      const bodyText = await resp.text();
      lastStatus = resp.status;
      lastBody = bodyText;
      lastProvider = target.provider;

      // Fail over on HTTP 401/402/403 (quota/tier exhausted), 429 rate limits, or 5xx outages
      if (
        hasMoreEndpoints &&
        (resp.status === 401 ||
          resp.status === 402 ||
          resp.status === 403 ||
          resp.status === 429 ||
          resp.status >= 500)
      ) {
        const cooldownMs =
          resp.status === 401 || resp.status === 402 || resp.status === 403 ? 60_000 : 15_000;
        rpcCooldownUntilMs.set(target.url, Date.now() + cooldownMs);
        continue;
      }

      if (hasMoreEndpoints) {
        const jsonErrCheck = isRetryableJsonRpcErrorBody(bodyText);
        if (jsonErrCheck.retryable) {
          rpcCooldownUntilMs.set(target.url, Date.now() + jsonErrCheck.cooldownMs);
          continue;
        }
      }

      return {
        status: resp.status,
        ok: resp.ok,
        bodyText,
        provider: target.provider,
        failoverCount: i,
      };
    } catch (err) {
      clearTimeout(timer);
      lastError = err;
      rpcCooldownUntilMs.set(target.url, Date.now() + 30_000);
    }
  }

  if (lastBody) {
    return {
      status: lastStatus,
      ok: false,
      bodyText: lastBody,
      provider: lastProvider,
      failoverCount: Math.max(0, ordered.length - 1),
    };
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Unable to reach Solana RPC network.');
}

export async function checkMarkersAvailableOnChain(
  rpcEndpoint: string | readonly ServerRpcEndpoint[],
  markerPubkeys: readonly string[]
): Promise<{ available: boolean; alreadyClaimedPubkey?: string }> {
  const uniqueKeys = Array.from(new Set(markerPubkeys.filter(Boolean)));
  if (uniqueKeys.length === 0) {
    return { available: true };
  }

  const rpcRes = await fetchJsonRpcWithFailover(rpcEndpoint, {
    jsonrpc: '2.0',
    id: `mm-markers-${Date.now()}`,
    method: 'getMultipleAccounts',
    params: [uniqueKeys, { encoding: 'base64', commitment: 'confirmed' }],
  });

  if (!rpcRes.ok) {
    throw new Error(`Network verification request failed (${rpcRes.status}).`);
  }

  const json = JSON.parse(rpcRes.bodyText) as {
    result?: { value?: Array<unknown | null> };
    error?: { message?: string };
  };
  if (json.error) {
    throw new Error(json.error.message ?? 'Solana uniqueness check failed.');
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
  rpcEndpoint: string | readonly ServerRpcEndpoint[],
  txSignature: string
): Promise<{ confirmed: boolean; err?: string }> {
  const rpcRes = await fetchJsonRpcWithFailover(rpcEndpoint, {
    jsonrpc: '2.0',
    id: `mm-finality-${Date.now()}`,
    method: 'getSignatureStatuses',
    params: [[txSignature], { searchTransactionHistory: true }],
  });

  if (!rpcRes.ok) {
    return { confirmed: false, err: `Network confirmation check failed (${rpcRes.status}).` };
  }

  const json = JSON.parse(rpcRes.bodyText) as {
    result?: {
      value?: Array<{
        err?: unknown;
        confirmationStatus?: string;
      } | null>;
    };
    error?: { message?: string };
  };

  if (json.error) {
    return { confirmed: false, err: json.error.message ?? 'Transaction confirmation check failed.' };
  }

  const statusEntry = json.result?.value?.[0];
  if (!statusEntry) {
    return { confirmed: false, err: 'Transaction is not yet confirmed on Solana.' };
  }
  if (statusEntry.err) {
    return {
      confirmed: false,
      err: 'Transaction did not succeed on Solana.',
    };
  }
  const st = statusEntry.confirmationStatus ?? '';
  if (st !== 'confirmed' && st !== 'finalized') {
    return { confirmed: false, err: `Transaction status is ${st || 'pending'}.` };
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
 * Verifies confirmed Solana transactions before completing sale settlement.
 */
export async function verifyTransactionSettlementOnChain(
  rpcEndpoint: string | readonly ServerRpcEndpoint[],
  txSignature: string,
  expected?: SettlementOnChainAuditExpectation
): Promise<{ confirmed: boolean; err?: string; blockTime?: number | null }> {
  const sigCheck = await verifyTransactionFinalityOnChain(rpcEndpoint, txSignature);
  if (!sigCheck.confirmed) {
    return sigCheck;
  }

  let json: {
    result?: {
      blockTime?: number | null;
      meta?: {
        err?: unknown;
        preBalances?: number[];
        postBalances?: number[];
      };
      transaction?: {
        message?: {
          accountKeys?: Array<{ pubkey?: string; signer?: boolean } | string>;
        };
      };
    } | null;
    error?: { message?: string };
  } = {};

  const retryDelaysMs = [0, 450, 750, 1100, 1500];
  for (let attempt = 0; attempt < retryDelaysMs.length; attempt++) {
    if (retryDelaysMs[attempt] > 0) {
      await new Promise((r) => setTimeout(r, retryDelaysMs[attempt]));
    }
    const rpcRes = await fetchJsonRpcWithFailover(rpcEndpoint, {
      jsonrpc: '2.0',
      id: `mm-tx-audit-${Date.now()}-${attempt}`,
      method: 'getTransaction',
      params: [
        txSignature,
        {
          encoding: 'jsonParsed',
          commitment: 'confirmed',
          maxSupportedTransactionVersion: 0,
        },
      ],
    });

    if (!rpcRes.ok) {
      if (attempt === retryDelaysMs.length - 1) {
        return { confirmed: false, err: `Transaction verification failed (${rpcRes.status}).` };
      }
      continue;
    }

    json = JSON.parse(rpcRes.bodyText) as typeof json;
    if (json.error) {
      if (attempt === retryDelaysMs.length - 1) {
        return { confirmed: false, err: json.error.message ?? 'Solana transaction check failed.' };
      }
      continue;
    }
    if (json.result && json.result.meta) {
      break;
    }
  }

  const txResult = json.result;
  if (!txResult || !txResult.meta) {
    return { confirmed: false, err: 'Confirmed transaction details unavailable on Solana.' };
  }
  if (txResult.meta.err) {
    return { confirmed: false, err: 'Transaction did not succeed on Solana.' };
  }

  const rawKeys = txResult.transaction?.message?.accountKeys ?? [];
  const accountKeys = rawKeys
    .map((entry) => (typeof entry === 'string' ? entry : entry.pubkey ?? ''))
    .filter(Boolean);
  const keySet = new Set(accountKeys);

  if (!keySet.has(MPL_CORE_PROGRAM_ID.toBase58())) {
    return {
      confirmed: false,
      err: 'Confirmed transaction did not create an artwork collectible.',
    };
  }

  if (expected?.expectedBuyerPubkey && accountKeys[0] !== expected.expectedBuyerPubkey) {
    return {
      confirmed: false,
      err: 'Transaction wallet does not match the buyer wallet.',
    };
  }

  if (expected?.expectedAssetAddress && !keySet.has(expected.expectedAssetAddress)) {
    return {
      confirmed: false,
      err: 'Confirmed transaction does not match the minted artwork.',
    };
  }

  if (expected?.expectedMarkerPubkeys && expected.expectedMarkerPubkeys.length > 0) {
    const matchedMarker = expected.expectedMarkerPubkeys.some((mk) => keySet.has(mk));
    if (!matchedMarker) {
      return {
        confirmed: false,
        err: 'Confirmed transaction does not include the required uniqueness record.',
      };
    }
  }

  if (expected?.requireTreasuryAccount) {
    const treasuryIdx = accountKeys.indexOf(PLATFORM_TREASURY_ADDRESS);
    if (treasuryIdx === -1) {
      return {
        confirmed: false,
        err: 'Confirmed transaction did not include the Mint Market fee.',
      };
    }
    const preBal = txResult.meta.preBalances?.[treasuryIdx];
    const postBal = txResult.meta.postBalances?.[treasuryIdx];
    if (
      treasuryIdx > 0 &&
      typeof preBal === 'number' &&
      typeof postBal === 'number' &&
      postBal <= preBal
    ) {
      return {
        confirmed: false,
        err: 'Confirmed transaction did not transfer the Mint Market fee to treasury.',
      };
    }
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
  excludeListingId?: string,
  network: SolanaNetworkId = 'mainnet-beta'
): Promise<{ duplicate: boolean; status?: string; listingId?: string }> {
  const cleanHash = sha256.trim().toLowerCase();
  if (!cleanHash || !/^[a-f0-9]{64}$/.test(cleanHash)) {
    return { duplicate: false };
  }

  try {
    const endpoint = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      projectId || 'mintmarket1'
    )}/databases/(default)/documents:runQuery`;
    const collectionId = getFirestoreCollections(network).listings;

    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId }],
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

export type EffectiveCluster = SolanaNetworkId;

/**
 * Resolves the active Solana cluster for a request on the unified `mintmarket.org`
 * domain.
 *
 * Security guarantee: Devnet requests (`X-MM-Network: devnet`) are ALWAYS bound
 * strictly to isolated Devnet resources (`devnet_lazy_listings`, `devnet/` R2 prefix,
 * `MINT_MARKET_MARKER_V2:devnet:` markers, Devnet RPC). Mainnet listings are bound
 * inside their signed Ed25519 voucher (`network: 'mainnet-beta'`) and stored in
 * `lazy_listings`, so a client header can NEVER settle, prepare, or downgrade a
 * Mainnet listing on Devnet.
 */
export function resolveEffectiveClusterEnv<
  T extends {
    SOLANA_NETWORK?: string;
    ALLOW_DEVNET_HEADER?: string;
    NODE_ENV?: string;
  },
>(
  env: T,
  requestedNetworkHeader?: string | string[] | null,
  _options?: { isLocalDevServer?: boolean }
): {
  network: EffectiveCluster;
  env: T & { SOLANA_NETWORK: EffectiveCluster };
  minListingPriceSol: number;
  minListingLamports: number;
  headerOverrideAccepted: boolean;
} {
  const baseNetwork: EffectiveCluster = normalizeSolanaNetwork(env.SOLANA_NETWORK);
  const rawHeader = Array.isArray(requestedNetworkHeader)
    ? requestedNetworkHeader[0]
    : requestedNetworkHeader;
  const req = typeof rawHeader === 'string' ? rawHeader.trim().toLowerCase() : '';
  const hasExplicitHeader = req === 'devnet' || req === 'mainnet-beta';
  const effectiveNetwork: EffectiveCluster = hasExplicitHeader
    ? (req as EffectiveCluster)
    : baseNetwork;

  return {
    network: effectiveNetwork,
    env: { ...env, SOLANA_NETWORK: effectiveNetwork },
    minListingPriceSol: getMinPriceSolForNetwork(effectiveNetwork),
    minListingLamports: getMinLamportsForNetwork(effectiveNetwork),
    headerOverrideAccepted: hasExplicitHeader && effectiveNetwork !== baseNetwork,
  };
}

export type AuditTransactionInput =
  | {
      mode: 'market-buy';
      txBytes: Uint8Array;
      expectedBuyerPubkey: string;
      expectedMetadataUri: string;
      expectedMarkerPubkeys: readonly string[];
      expectedNetwork?: EffectiveCluster;
      voucher: LazyMintVoucher;
      creatorSignatureBase58: string;
      platformCosignerPubkey?: string;
      /** Optional expected collection pubkey the asset must be minted into. */
      expectedCollectionPubkey?: string;
    }
  | {
      mode: 'self-mint';
      txBytes: Uint8Array;
      expectedCreatorPubkey: string;
      expectedMetadataUri: string;
      expectedMarkerPubkeys: readonly string[];
      expectedNetwork?: EffectiveCluster;
      expectedOverheadLamports: number;
      /** Optional expected collection pubkey the asset must be minted into. */
      expectedCollectionPubkey?: string;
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
    return { valid: false, reason: 'Invalid transaction format.' };
  }

  const msg = tx.message;
  if (msg.addressTableLookups && msg.addressTableLookups.length > 0) {
    return {
      valid: false,
      reason: 'Unsupported transaction format for Mint Market checkout.',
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
    return { valid: false, reason: 'Transaction wallet mismatch or missing approval requirement.' };
  }

  const expectedMarkers = new Set(input.expectedMarkerPubkeys.filter(Boolean));
  if (expectedMarkers.size === 0) {
    return { valid: false, reason: 'Uniqueness record is required.' };
  }
  for (const mk of expectedMarkers) {
    if (!requiredSignerKeys.has(mk)) {
      return { valid: false, reason: 'Missing required uniqueness verification.' };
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
      return { valid: false, reason: 'Transaction contains an unrecognized instruction.' };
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
        return { valid: false, reason: 'Invalid payment instruction.' };
      }
      const sysIxType = readU32LE(ix.data, 0);

      if (sysIxType === 0) {
        if (ix.data.length < 4 + 8 + 8 + 32 || ix.accountKeyIndexes.length < 2) {
          return { valid: false, reason: 'Invalid uniqueness registration instruction.' };
        }
        const newAcc = accountKeys[ix.accountKeyIndexes[1]]?.toBase58();
        const space = readU64LEBigInt(ix.data, 12);
        const ownerPubkey = new PublicKey(ix.data.slice(20, 52)).toBase58();
        if (!newAcc || !expectedMarkers.has(newAcc)) {
          return {
            valid: false,
            reason: 'Unauthorized account creation inside transaction.',
          };
        }
        if (space !== 0n || ownerPubkey !== SOLANA_MEMO_PROGRAM_ID.toBase58()) {
          return {
            valid: false,
            reason: 'Invalid uniqueness registration parameters.',
          };
        }
        foundMarkers.add(newAcc);
        continue;
      }

      if (sysIxType === 2) {
        if (ix.data.length < 12 || ix.accountKeyIndexes.length < 2) {
          return { valid: false, reason: 'Invalid SOL transfer instruction.' };
        }
        const fromAcc = accountKeys[ix.accountKeyIndexes[0]]?.toBase58();
        const toAcc = accountKeys[ix.accountKeyIndexes[1]]?.toBase58();
        const lamports = readU64LEBigInt(ix.data, 4);
        if (fromAcc !== expectedPayer) {
          return { valid: false, reason: 'Payment source must match connected wallet.' };
        }
        if (toAcc === PLATFORM_TREASURY_ADDRESS) {
          treasuryTransferLamports += lamports;
        } else if (expectedBeneficiary && toAcc === expectedBeneficiary) {
          beneficiaryTransferLamports += lamports;
        } else {
          return {
            valid: false,
            reason: 'Unexpected payment recipient in transaction.',
          };
        }
        continue;
      }

      return {
        valid: false,
        reason: 'Unsupported payment step in transaction.',
      };
    }

    if (programStr === MPL_CORE_PROGRAM_ID.toBase58()) {
      if (ix.data.length < 1) {
        return { valid: false, reason: 'Invalid collectible creation step.' };
      }
      const disc = ix.data[0];
      if (disc !== 20 && disc !== 0) {
        return {
          valid: false,
          reason: 'Only artwork collectible creation is allowed.',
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
        return { valid: false, reason: 'Could not verify artwork creation details.' };
      }

      if (!decodedName.trim()) {
        return { valid: false, reason: 'Artwork title cannot be empty.' };
      }
      if (decodedUri !== input.expectedMetadataUri) {
        return {
          valid: false,
          reason: 'Artwork metadata link does not match prepared record.',
        };
      }

      for (const pair of pluginsList) {
        if (DISALLOWED_CORE_PLUGINS.has(pair.plugin.__kind)) {
          return {
            valid: false,
            reason: 'Artwork must remain unfrozen with 0% secondary royalty.',
          };
        }
      }

      const assetAcc = accountKeys[ix.accountKeyIndexes[0]]?.toBase58();
      const ownerAcc = accountKeys[ix.accountKeyIndexes[4]]?.toBase58();
      if (!assetAcc || !requiredSignerKeys.has(assetAcc) || ownerAcc !== expectedPayer) {
        return {
          valid: false,
          reason: 'Collectible owner must match your connected wallet.',
        };
      }

      // When an expected collection is set, the create instruction must
      // reference it. Metaplex Core CreateV1/V2 account order is:
      //   0 asset, 1 collection, 2 authority, 3 payer, 4 owner,
      //   5 updateAuthority, 6 systemProgram, 7 logWrapper.
      if (input.expectedCollectionPubkey) {
        const collectionAcc = accountKeys[ix.accountKeyIndexes[1]]?.toBase58();
        if (!collectionAcc || collectionAcc !== input.expectedCollectionPubkey) {
          return {
            valid: false,
            reason: 'Asset must be minted into the expected verified collection.',
          };
        }
      }

      hasCoreCreate = true;
      coreAssetPubkey = assetAcc;
      continue;
    }

    return {
      valid: false,
      reason: 'Transaction includes an unauthorized step.',
    };
  }

  for (const m of expectedMarkers) {
    if (!foundMarkers.has(m)) {
      return { valid: false, reason: 'Missing required uniqueness verification.' };
    }
  }
  if (!hasCoreCreate) {
    return { valid: false, reason: 'Missing 1-of-1 artwork creation step.' };
  }
  if (!hasMemo) {
    return { valid: false, reason: 'Missing provenance record step.' };
  }

  if (input.mode === 'market-buy') {
    if (ed25519AuditError) {
      return { valid: false, reason: 'Listing verification failed.' };
    }
    if (input.expectedNetwork && input.voucher.network !== input.expectedNetwork) {
      return {
        valid: false,
        reason: `Network mismatch: voucher is for ${input.voucher.network}, server expects ${input.expectedNetwork}.`,
      };
    }
    const voucherCheck = await verifyCreatorVoucherSignature(
      input.voucher,
      input.creatorSignatureBase58
    );
    if (!voucherCheck.valid) {
      return { valid: false, reason: 'Invalid listing verification.' };
    }
    const requiredMinLamports = getMinLamportsForNetwork(input.voucher.network);
    if (input.voucher.priceLamports < requiredMinLamports) {
      return { valid: false, reason: 'Minimum listing price is 1.00 SOL.' };
    }
    if (hasEd25519Verify && ed25519AuditError) {
      return { valid: false, reason: ed25519AuditError };
    }

    const split =
      input.voucher.priceLamports > 0
        ? computeAtomicPriceSplit(
            input.voucher.priceLamports / LAMPORTS_PER_SOL,
            MARKETPLACE_FEE_BPS,
            true
          )
        : { totalLamports: 0, marketplaceFeeLamports: 0, creatorPayoutLamports: 0 };

    const beneficiaryIsBuyer = input.voucher.beneficiary === expectedPayer;
    const treasuryIsBuyer = PLATFORM_TREASURY_ADDRESS === expectedPayer;

    if (
      split.creatorPayoutLamports > 0 &&
      !beneficiaryIsBuyer &&
      beneficiaryTransferLamports < BigInt(split.creatorPayoutLamports)
    ) {
      return {
        valid: false,
        reason: 'Creator payout amount does not match listing price.',
      };
    }
    if (
      split.marketplaceFeeLamports > 0 &&
      !treasuryIsBuyer &&
      treasuryTransferLamports < BigInt(split.marketplaceFeeLamports)
    ) {
      return {
        valid: false,
        reason: 'Platform fee amount does not match listing price.',
      };
    }

    return {
      valid: true,
      treasuryLamports: Number(treasuryTransferLamports),
      beneficiaryLamports: Number(beneficiaryTransferLamports),
      coreAssetPubkey,
    };
  }

  // Self Mint Mode: 0.025 SOL fee -> Treasury
  const overhead = Math.round(input.expectedOverheadLamports);
  if (!Number.isFinite(overhead) || overhead <= 0 || overhead >= SELF_MINT_TOTAL_LAMPORTS) {
    return {
      valid: false,
      reason: 'Invalid minting fee calculation.',
    };
  }
  if (overhead > 15_000_000) {
    return {
      valid: false,
      reason: 'Estimated network fees are currently too high. Please try again.',
    };
  }

  const expectedNetFee = BigInt(SELF_MINT_TOTAL_LAMPORTS - overhead);
  const treasuryIsPayer = PLATFORM_TREASURY_ADDRESS === expectedPayer;
  if (!treasuryIsPayer && treasuryTransferLamports < expectedNetFee) {
    return {
      valid: false,
      reason: 'Minting fee does not cover the 0.025 SOL total.',
    };
  }

  return {
    valid: true,
    treasuryLamports: Number(treasuryTransferLamports),
    coreAssetPubkey,
  };
}

export interface HeliusWebhookTxLike {
  signature?: string;
  type?: string;
  meta?: { err?: unknown };
  transactionError?: unknown;
  err?: unknown;
  accountData?: Array<{ account?: string }>;
  instructions?: Array<{ accounts?: string[]; programId?: string }>;
  nativeTransfers?: Array<{ fromUserAccount?: string; toUserAccount?: string; amount?: number }>;
}

export function extractHeliusAccountKeys(tx: HeliusWebhookTxLike): string[] {
  const keys = new Set<string>();
  if (Array.isArray(tx.accountData)) {
    for (const item of tx.accountData) {
      if (item && typeof item.account === 'string' && item.account.trim()) {
        keys.add(item.account.trim());
      }
    }
  }
  if (Array.isArray(tx.instructions)) {
    for (const ix of tx.instructions) {
      if (ix && Array.isArray(ix.accounts)) {
        for (const acc of ix.accounts) {
          if (typeof acc === 'string' && acc.trim()) {
            keys.add(acc.trim());
          }
        }
      }
    }
  }
  if (Array.isArray(tx.nativeTransfers)) {
    for (const tr of tx.nativeTransfers) {
      if (tr?.fromUserAccount) keys.add(tr.fromUserAccount.trim());
      if (tr?.toUserAccount) keys.add(tr.toUserAccount.trim());
    }
  }
  return Array.from(keys);
}

/**
 * Normalizes incoming Helius/Solana webhook payloads and strictly omits
 * errored, cancelled, reverted, malformed, or duplicate transaction signatures.
 */
export function filterConfirmedWebhookTransactions<T extends HeliusWebhookTxLike>(
  payload: unknown,
  seenSignatures?: Set<string>
): Array<{ signature: string; tx: T; accountKeys: string[] }> {
  const rawList: unknown[] = Array.isArray(payload)
    ? payload
    : payload && typeof payload === 'object'
      ? [payload]
      : [];

  const accepted: Array<{ signature: string; tx: T; accountKeys: string[] }> = [];

  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const tx = item as T;

    // Strictly omit any errored, reverted, simulation-dropped, or cancelled transaction
    if (tx.meta?.err || tx.transactionError || tx.err) {
      continue;
    }

    const signature = typeof tx.signature === 'string' ? tx.signature.trim() : '';
    if (!signature || signature.length < 32) {
      continue;
    }

    if (seenSignatures) {
      if (seenSignatures.has(signature)) continue;
      seenSignatures.add(signature);
      if (seenSignatures.size > 2000) {
        const oldest = Array.from(seenSignatures).slice(0, 500);
        for (const old of oldest) seenSignatures.delete(old);
      }
    }

    accepted.push({
      signature,
      tx,
      accountKeys: extractHeliusAccountKeys(tx),
    });
  }

  return accepted;
}

