/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Server-Side E2EE Key Derivation, Envelope Decryption/Encryption,
 * Single-Use Challenge Token Signing, and R2 AES-256-GCM Staging Encryption at Rest.
 * Compatible with Node.js 22+ and Cloudflare Workers (`nodejs_compat`).
 */

import { createECDH, createHash, createHmac, timingSafeEqual } from 'node:crypto';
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
  NODE_ENV?: string;
}): string | null {
  const explicit = env.E2EE_MASTER_SECRET?.trim();
  if (explicit) return explicit;
  const cosigner = env.MARKETPLACE_COSIGNER_SECRET?.trim();
  if (cosigner) return cosigner;
  if (env.NODE_ENV === 'production') {
    return null;
  }
  return bytesToBase64(getDevEphemeralFallbackSeed());
}

function toBase64Url(buf: Uint8Array): string {
  return Buffer.from(buf)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

/**
 * Deterministically derives the server's ECDH P-256 identity keypair from `masterSecret`
 * so stateless Cloudflare Workers isolates & Node server instances share the same P-256 key.
 */
async function getOrDeriveServerEcdhIdentity(masterSecret: string): Promise<{
  keyId: string;
  privateKey: CryptoKey;
  publicKeyJwk: JsonWebKey;
}> {
  const hashHex = createHash('sha256')
    .update(`MINT_MARKET_E2EE_IDENTITY_V1:${masterSecret}`)
    .digest('hex');
  const cached = serverKeyCache.get(hashHex);
  if (cached) return cached;

  const scalarSeed = createHash('sha256')
    .update(`MINT_MARKET_P256_SCALAR_V1:${masterSecret}`)
    .digest();
  // Guarantee scalar is strictly within [1, n-1] for NIST P-256 (order high byte 0xFF)
  scalarSeed[0] &= 0x7f;
  if (scalarSeed.every((b: number) => b === 0)) {
    scalarSeed[31] = 1;
  }

  const ecdh = createECDH('prime256v1');
  ecdh.setPrivateKey(scalarSeed);
  const uncompressedPub = ecdh.getPublicKey(); // 65 bytes: 0x04 || X(32) || Y(32)
  const xBytes = uncompressedPub.subarray(1, 33);
  const yBytes = uncompressedPub.subarray(33, 65);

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
  const attestation = createHmac('sha256', masterSecret)
    .update(`E2EE_KEY:${identity.keyId}:${identity.publicKeyJwk.x}:${identity.publicKeyJwk.y}:${ts}`)
    .digest('hex');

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

export function issueSignedChallenge(params: {
  secret: string;
  purpose: string;
  domain: string;
  ttlMs?: number;
}): IssuedChallengeBundle {
  const nonce = Buffer.from(randomBytes(16)).toString('hex');
  const expiresAtMs = Date.now() + (params.ttlMs ?? 5 * 60 * 1000);
  const data = JSON.stringify({
    nonce,
    purpose: params.purpose,
    domain: params.domain,
    exp: expiresAtMs,
  });
  const b64 = Buffer.from(data, 'utf8').toString('base64url');
  const sig = createHmac('sha256', params.secret).update(b64).digest('hex');
  return {
    nonce,
    purpose: params.purpose,
    domain: params.domain,
    expiresAtMs,
    challengeToken: `${b64}.${sig}`,
  };
}

export function verifySignedChallengeToken(params: {
  secret: string;
  challengeToken: string;
  expectedPurpose?: string;
}): { valid: true; nonce: string; purpose: string; domain: string; expiresAtMs: number } | { valid: false; reason: string } {
  const parts = params.challengeToken.trim().split('.');
  if (parts.length !== 2) {
    return { valid: false, reason: 'Malformed challenge token.' };
  }
  const [b64, sigHex] = parts;
  const expectedSig = createHmac('sha256', params.secret).update(b64).digest('hex');
  const a = Buffer.from(sigHex, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return { valid: false, reason: 'Challenge token signature mismatch.' };
  }

  let obj: { nonce?: string; purpose?: string; domain?: string; exp?: number };
  try {
    obj = JSON.parse(Buffer.from(b64, 'base64url').toString('utf8'));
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
