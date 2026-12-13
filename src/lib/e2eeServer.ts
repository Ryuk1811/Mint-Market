/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Server-Side E2EE Key Derivation, Envelope Decryption/Encryption,
 * Single-Use Challenge Token Signing, Cosign Permit Tokens, and R2 AES-256-GCM Staging Encryption.
 * Pure WebCrypto + pure-TypeScript NIST P-256 arithmetic: 100% compatible with
 * Cloudflare Workers / Pages Functions (even without node:crypto ECDH) AND Node.js 22+.
 */

import {
  E2EE_ALG_LABEL,
  E2EE_HKDF_INFO_REQUEST,
  E2EE_HKDF_INFO_RESPONSE,
  E2EE_HKDF_INFO_STAGE,
  E2EE_MAX_CLOCK_SKEW_MS,
  base64ToBytes,
  buildE2eeRequestAad,
  buildE2eeResponseAad,
  bytesToBase64,
  decryptAes256GcmBytes,
  deriveAes256KeyViaHkdf,
  deriveEcdhSharedAes256Key,
  encryptAes256GcmBytes,
  importEcdhPublicKeyJwk,
  randomBytes,
  toArrayBuffer,
  type E2eeEncryptedRequestEnvelope,
  type E2eeEncryptedResponseEnvelope,
} from './e2eeCrypto';

export interface ServerE2eePublicBundle {
  keyId: string;
  alg: typeof E2EE_ALG_LABEL;
  serverPublicKeyJwk: JsonWebKey;
  serverTimestampMs: number;
  attestation: string;
}

export interface DecryptedE2eeSessionContext<T = unknown> {
  payload: T;
  keyId: string;
  responseKey: CryptoKey;
  responseAad: Uint8Array;
  encryptResponse: (responseBody: unknown) => Promise<E2eeEncryptedResponseEnvelope>;
}

const serverKeyCache = new Map<
  string,
  {
    keyId: string;
    privateKey: CryptoKey;
    publicKeyJwk: JsonWebKey;
  }
>();

let cachedEphemeralFallbackSeed: Uint8Array | null = null;
function getDevEphemeralFallbackSeed(): Uint8Array {
  if (!cachedEphemeralFallbackSeed) {
    cachedEphemeralFallbackSeed = randomBytes(32);
  }
  return cachedEphemeralFallbackSeed;
}

export function resolveServerMasterSecret(env: {
  E2EE_MASTER_SECRET?: string;
  MARKETPLACE_COSIGNER_SECRET?: string;
  R2_STAGE_ENCRYPTION_KEY?: string;
  NODE_ENV?: string;
  IS_CLOUDFLARE_EDGE?: boolean;
}): string | null {
  const explicit = env.E2EE_MASTER_SECRET?.trim();
  if (explicit) return explicit;
  const cosigner = env.MARKETPLACE_COSIGNER_SECRET?.trim();
  if (cosigner) return cosigner;
  const stageKey = env.R2_STAGE_ENCRYPTION_KEY?.trim();
  if (stageKey) return stageKey;
  // Never invent random per-isolate secrets on Cloudflare Workers or in production:
  // two edge isolates wouldn't share the same ephemeral key!
  if (env.NODE_ENV === 'production' || env.IS_CLOUDFLARE_EDGE) {
    return null;
  }
  return bytesToBase64(getDevEphemeralFallbackSeed());
}

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function toBase64Url(buf: Uint8Array): string {
  return bytesToBase64(buf)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function fromBase64Url(b64u: string): Uint8Array {
  const normalized = b64u.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  return base64ToBytes(normalized + '='.repeat(padLen));
}

function constantTimeEqualStrings(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function sha256Bytes(input: string | Uint8Array): Promise<Uint8Array> {
  const data = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  const digest = await crypto.subtle.digest('SHA-256', toArrayBuffer(data));
  return new Uint8Array(digest);
}

async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(enc.encode(secret)),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, toArrayBuffer(enc.encode(message)));
  return bytesToHex(new Uint8Array(sig));
}

// ---------------------------------------------------------------------------
// Pure-TypeScript NIST P-256 (secp256r1) Scalar Multiplication
// Allows deterministic P-256 public key derivation inside Cloudflare Workers
// without relying on `node:crypto` createECDH (which crashes Workers with 1101).
// ---------------------------------------------------------------------------
const P256_P = 0xffffffff00000001000000000000000000000000ffffffffffffffffffffffffn;
const P256_A = P256_P - 3n;
const P256_GX = 0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296n;
const P256_GY = 0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5n;

function modP(a: bigint): bigint {
  const r = a % P256_P;
  return r >= 0n ? r : r + P256_P;
}

function modInvP(a: bigint): bigint {
  let t = 0n;
  let newT = 1n;
  let r = P256_P;
  let newR = modP(a);
  while (newR !== 0n) {
    const q = r / newR;
    [t, newT] = [newT, t - q * newT];
    [r, newR] = [newR, r - q * newR];
  }
  return t < 0n ? t + P256_P : t;
}

type AffinePoint = { x: bigint; y: bigint } | null;

function p256Double(pt: AffinePoint): AffinePoint {
  if (!pt || pt.y === 0n) return null;
  const lam = modP((3n * pt.x * pt.x + P256_A) * modInvP(2n * pt.y));
  const x3 = modP(lam * lam - 2n * pt.x);
  const y3 = modP(lam * (pt.x - x3) - pt.y);
  return { x: x3, y: y3 };
}

function p256Add(p1: AffinePoint, p2: AffinePoint): AffinePoint {
  if (!p1) return p2;
  if (!p2) return p1;
  if (p1.x === p2.x) {
    if (p1.y === p2.y) return p256Double(p1);
    return null;
  }
  const lam = modP((p2.y - p1.y) * modInvP(p2.x - p1.x));
  const x3 = modP(lam * lam - p1.x - p2.x);
  const y3 = modP(lam * (p1.x - x3) - p1.y);
  return { x: x3, y: y3 };
}

function p256ScalarMultBase(scalarBytes: Uint8Array): { xBytes: Uint8Array; yBytes: Uint8Array } {
  let k = 0n;
  for (let i = 0; i < scalarBytes.length; i++) {
    k = (k << 8n) | BigInt(scalarBytes[i]);
  }
  let acc: AffinePoint = null;
  let base: AffinePoint = { x: P256_GX, y: P256_GY };
  while (k > 0n) {
    if (k & 1n) {
      acc = p256Add(acc, base);
    }
    base = p256Double(base);
    k >>= 1n;
  }
  if (!acc) {
    throw new Error('Derived invalid P-256 point at infinity.');
  }
  return {
    xBytes: bigintToFixed32Bytes(acc.x),
    yBytes: bigintToFixed32Bytes(acc.y),
  };
}

function bigintToFixed32Bytes(val: bigint): Uint8Array {
  const hex = val.toString(16).padStart(64, '0');
  const out = new Uint8Array(32);
  for (let i = 0; i < 32; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

/**
 * Deterministically derives the server's ECDH P-256 identity keypair from `masterSecret`
 * so stateless Cloudflare Workers isolates & Node server instances share the exact same P-256 key.
 */
async function getOrDeriveServerEcdhIdentity(masterSecret: string): Promise<{
  keyId: string;
  privateKey: CryptoKey;
  publicKeyJwk: JsonWebKey;
}> {
  const hashHex = bytesToHex(await sha256Bytes(`MINT_MARKET_E2EE_IDENTITY_V1:${masterSecret}`));
  const cached = serverKeyCache.get(hashHex);
  if (cached) return cached;

  const scalarSeed = await sha256Bytes(`MINT_MARKET_P256_SCALAR_V1:${masterSecret}`);
  // Guarantee scalar is strictly within [1, n-1] for NIST P-256 (order high byte 0xFF)
  scalarSeed[0] &= 0x7f;
  if (scalarSeed.every((b) => b === 0)) {
    scalarSeed[31] = 1;
  }

  const { xBytes, yBytes } = p256ScalarMultBase(scalarSeed);

  const publicKeyJwk: JsonWebKey = {
    kty: 'EC',
    crv: 'P-256',
    x: toBase64Url(xBytes),
    y: toBase64Url(yBytes),
    ext: true,
  };

  const privateKeyJwk: JsonWebKey = {
    ...publicKeyJwk,
    d: toBase64Url(scalarSeed),
  };

  const privateKey = await crypto.subtle.importKey(
    'jwk',
    privateKeyJwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    ['deriveBits']
  );

  const keyId = `mmk-${hashHex.slice(0, 12)}`;
  const entry = { keyId, privateKey, publicKeyJwk };
  if (serverKeyCache.size > 16) {
    serverKeyCache.clear();
  }
  serverKeyCache.set(hashHex, entry);
  return entry;
}

export async function getServerE2eePublicBundle(masterSecret: string): Promise<ServerE2eePublicBundle> {
  const identity = await getOrDeriveServerEcdhIdentity(masterSecret);
  const ts = Date.now();
  const attestation = await hmacSha256Hex(
    masterSecret,
    `E2EE_KEY:${identity.keyId}:${identity.publicKeyJwk.x}:${identity.publicKeyJwk.y}:${ts}`
  );

  return {
    keyId: identity.keyId,
    alg: E2EE_ALG_LABEL,
    serverPublicKeyJwk: identity.publicKeyJwk,
    serverTimestampMs: ts,
    attestation,
  };
}

export function isE2eeRequestEnvelope(body: unknown): body is E2eeEncryptedRequestEnvelope {
  if (!body || typeof body !== 'object') return false;
  const r = body as Record<string, unknown>;
  return (
    r.v === 1 &&
    typeof r.keyId === 'string' &&
    typeof r.saltB64 === 'string' &&
    typeof r.ivB64 === 'string' &&
    typeof r.nonce === 'string' &&
    typeof r.ts === 'number' &&
    typeof r.ciphertextB64 === 'string' &&
    Boolean(r.clientPublicKeyJwk && typeof r.clientPublicKeyJwk === 'object')
  );
}

export async function openE2eeJsonRequest<T = unknown>(params: {
  masterSecret: string;
  envelope: E2eeEncryptedRequestEnvelope;
  method: string;
  pathname: string;
  consumeNonce: (nonceKey: string, ttlMs: number) => Promise<boolean> | boolean;
}): Promise<DecryptedE2eeSessionContext<T>> {
  const { envelope } = params;
  if (!Number.isFinite(envelope.ts)) {
    throw new Error('E2EE envelope missing valid timestamp.');
  }
  if (Math.abs(Date.now() - envelope.ts) > E2EE_MAX_CLOCK_SKEW_MS) {
    throw new Error('E2EE envelope expired or clock skew exceeded 5 minutes.');
  }
  if (!/^[a-zA-Z0-9_-]{16,128}$/.test(envelope.nonce)) {
    throw new Error('E2EE envelope nonce format invalid.');
  }

  const fresh = await params.consumeNonce(
    `e2ee:${envelope.nonce}`,
    E2EE_MAX_CLOCK_SKEW_MS
  );
  if (!fresh) {
    throw new Error('E2EE replay rejected: nonce has already been used.');
  }

  const identity = await getOrDeriveServerEcdhIdentity(params.masterSecret);
  if (envelope.keyId !== identity.keyId) {
    throw new Error('E2EE keyId mismatch; refresh server E2EE public key.');
  }

  const saltBytes = base64ToBytes(envelope.saltB64);
  if (saltBytes.byteLength < 16) {
    throw new Error('E2EE envelope salt too short.');
  }

  const clientPubKey = await importEcdhPublicKeyJwk(envelope.clientPublicKeyJwk);
  const requestKey = await deriveEcdhSharedAes256Key({
    ownPrivateKey: identity.privateKey,
    peerPublicKey: clientPubKey,
    saltBytes,
    infoText: E2EE_HKDF_INFO_REQUEST,
  });
  const responseKey = await deriveEcdhSharedAes256Key({
    ownPrivateKey: identity.privateKey,
    peerPublicKey: clientPubKey,
    saltBytes,
    infoText: E2EE_HKDF_INFO_RESPONSE,
  });

  const reqAad = buildE2eeRequestAad({
    method: params.method,
    pathname: params.pathname,
    keyId: identity.keyId,
    nonce: envelope.nonce,
    ts: envelope.ts,
  });
  const responseAad = buildE2eeResponseAad({
    method: params.method,
    pathname: params.pathname,
    keyId: identity.keyId,
    nonce: envelope.nonce,
    ts: envelope.ts,
  });

  const decryptedBytes = await decryptAes256GcmBytes(
    requestKey,
    envelope.ivB64,
    envelope.ciphertextB64,
    reqAad
  );
  const payload = JSON.parse(new TextDecoder().decode(decryptedBytes)) as T;

  return {
    payload,
    keyId: identity.keyId,
    responseKey,
    responseAad,
    encryptResponse: async (responseBody: unknown) => {
      const encoded = new TextEncoder().encode(JSON.stringify(responseBody));
      const enc = await encryptAes256GcmBytes(responseKey, encoded, responseAad);
      return {
        v: 1,
        encrypted: true,
        alg: E2EE_ALG_LABEL,
        keyId: identity.keyId,
        ivB64: enc.ivB64,
        ciphertextB64: enc.ciphertextB64,
      };
    },
  };
}

/**
 * Signed single-use challenge issuer/verifier so stateless serverless edge workers
 * can authenticate wallet-only flows (Self Mint, Upload URL, Wallet Cancel) without DB roundtrips
 * until consumption.
 */
export interface IssuedChallengeBundle {
  nonce: string;
  purpose: string;
  domain: string;
  expiresAtMs: number;
  challengeToken: string;
}

export async function issueSignedChallenge(params: {
  secret: string;
  purpose: string;
  domain: string;
  ttlMs?: number;
}): Promise<IssuedChallengeBundle> {
  const nonce = bytesToHex(randomBytes(16));
  const expiresAtMs = Date.now() + (params.ttlMs ?? 5 * 60 * 1000);
  const data = JSON.stringify({
    nonce,
    purpose: params.purpose,
    domain: params.domain,
    exp: expiresAtMs,
  });
  const b64 = toBase64Url(new TextEncoder().encode(data));
  const sig = await hmacSha256Hex(params.secret, b64);
  return {
    nonce,
    purpose: params.purpose,
    domain: params.domain,
    expiresAtMs,
    challengeToken: `${b64}.${sig}`,
  };
}

export async function verifySignedChallengeToken(params: {
  secret: string;
  challengeToken: string;
  expectedPurpose?: string;
}): Promise<
  | { valid: true; nonce: string; purpose: string; domain: string; expiresAtMs: number }
  | { valid: false; reason: string }
> {
  const parts = params.challengeToken.trim().split('.');
  if (parts.length !== 2) {
    return { valid: false, reason: 'Malformed challenge token.' };
  }
  const [b64, sigHex] = parts;
  const expectedSig = await hmacSha256Hex(params.secret, b64);
  if (!constantTimeEqualStrings(sigHex, expectedSig)) {
    return { valid: false, reason: 'Challenge token signature mismatch.' };
  }

  let obj: { nonce?: string; purpose?: string; domain?: string; exp?: number };
  try {
    obj = JSON.parse(new TextDecoder().decode(fromBase64Url(b64)));
  } catch {
    return { valid: false, reason: 'Malformed challenge token payload.' };
  }

  if (!obj.nonce || !/^[a-f0-9]{32}$/i.test(obj.nonce)) {
    return { valid: false, reason: 'Invalid challenge nonce.' };
  }
  if (!Number.isFinite(obj.exp) || (obj.exp ?? 0) <= Date.now()) {
    return { valid: false, reason: 'Challenge nonce expired; request a fresh challenge.' };
  }
  if (params.expectedPurpose && obj.purpose !== params.expectedPurpose) {
    return { valid: false, reason: 'Challenge purpose mismatch.' };
  }

  return {
    valid: true,
    nonce: obj.nonce,
    purpose: obj.purpose || '',
    domain: obj.domain || '',
    expiresAtMs: obj.exp!,
  };
}

/**
 * Issues a single-use HMAC-signed permit token returned by `/api/mint/prepare` and consumed
 * by `/api/mint/cosign`, proving the actor already passed prepare-mint authentication for the
 * exact `listingId` + `actorPubkey` + `metadataUri` without prompting a duplicate wallet signMessage.
 */
export async function issueCosignPermitToken(params: {
  secret: string;
  listingId: string;
  actorPubkey: string;
  metadataUri: string;
  ttlMs?: number;
}): Promise<string> {
  const nonce = bytesToHex(randomBytes(16));
  const exp = Date.now() + (params.ttlMs ?? 5 * 60 * 1000);
  const payload = JSON.stringify({
    nonce,
    listingId: params.listingId,
    actorPubkey: params.actorPubkey,
    metadataUri: params.metadataUri,
    exp,
  });
  const b64 = toBase64Url(new TextEncoder().encode(payload));
  const sig = await hmacSha256Hex(params.secret, `COSIGN_PERMIT:${b64}`);
  return `${b64}.${sig}`;
}

export async function verifyCosignPermitToken(params: {
  secret: string;
  token: string;
  expectedListingId: string;
  expectedActorPubkey: string;
  expectedMetadataUri: string;
}): Promise<{ valid: true; nonce: string } | { valid: false; reason: string }> {
  const parts = params.token.trim().split('.');
  if (parts.length !== 2) {
    return { valid: false, reason: 'Malformed cosign permit token.' };
  }
  const [b64, sigHex] = parts;
  const expectedSig = await hmacSha256Hex(params.secret, `COSIGN_PERMIT:${b64}`);
  if (!constantTimeEqualStrings(sigHex, expectedSig)) {
    return { valid: false, reason: 'Cosign permit signature mismatch.' };
  }

  let obj: {
    nonce?: string;
    listingId?: string;
    actorPubkey?: string;
    metadataUri?: string;
    exp?: number;
  };
  try {
    obj = JSON.parse(new TextDecoder().decode(fromBase64Url(b64)));
  } catch {
    return { valid: false, reason: 'Malformed cosign permit payload.' };
  }

  if (!obj.nonce || !/^[a-f0-9]{32}$/i.test(obj.nonce)) {
    return { valid: false, reason: 'Invalid cosign permit nonce.' };
  }
  if (!Number.isFinite(obj.exp) || (obj.exp ?? 0) <= Date.now()) {
    return { valid: false, reason: 'Cosign permit expired; please retry minting.' };
  }
  if (
    obj.listingId !== params.expectedListingId ||
    obj.actorPubkey !== params.expectedActorPubkey ||
    obj.metadataUri !== params.expectedMetadataUri
  ) {
    return { valid: false, reason: 'Cosign permit does not match this mint request.' };
  }
  return { valid: true, nonce: obj.nonce };
}

/**
 * AES-256-GCM Encryption at Rest for Cloudflare R2 Staging Objects (`media/*`, `metadata/*`).
 * Finalized public IPFS CIDv1 payloads (`ipfs/*`) remain readable so Solana wallets & explorers
 * index them cleanly, while unminted staging objects stay encrypted with AAD tied to objectKey.
 */
export async function encryptR2StagingBytes(params: {
  masterSecret: string;
  objectKey: string;
  bytes: Uint8Array;
}): Promise<{ cipherBytes: Uint8Array; ivB64: string; saltB64: string }> {
  const saltBytes = randomBytes(16);
  const key = await deriveAes256KeyViaHkdf(
    new TextEncoder().encode(params.masterSecret),
    saltBytes,
    E2EE_HKDF_INFO_STAGE,
    ['encrypt', 'decrypt']
  );
  const aad = new TextEncoder().encode(`R2_STAGE:${params.objectKey}`);
  const iv = randomBytes(12);
  const encrypted = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(iv),
      additionalData: toArrayBuffer(aad),
      tagLength: 128,
    },
    key,
    toArrayBuffer(params.bytes)
  );
  return {
    cipherBytes: new Uint8Array(encrypted),
    ivB64: bytesToBase64(iv),
    saltB64: bytesToBase64(saltBytes),
  };
}

export async function decryptR2StagingBytes(params: {
  masterSecret: string;
  objectKey: string;
  cipherBytes: Uint8Array;
  ivB64: string;
  saltB64: string;
}): Promise<Uint8Array> {
  const saltBytes = base64ToBytes(params.saltB64);
  const key = await deriveAes256KeyViaHkdf(
    new TextEncoder().encode(params.masterSecret),
    saltBytes,
    E2EE_HKDF_INFO_STAGE,
    ['encrypt', 'decrypt']
  );
  const aad = new TextEncoder().encode(`R2_STAGE:${params.objectKey}`);
  const iv = base64ToBytes(params.ivB64);
  const plain = await crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(iv),
      additionalData: toArrayBuffer(aad),
      tagLength: 128,
    },
    key,
    toArrayBuffer(params.cipherBytes)
  );
  return new Uint8Array(plain);
}
