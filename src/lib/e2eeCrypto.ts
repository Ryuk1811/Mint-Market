/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Cross-Runtime End-to-End Encryption (E2EE) Engine (Web Crypto API)
 * Works identically in Browser (Vite/React), Node.js 22+, and Cloudflare Workers.
 *
 * Algorithms:
 *   - Key Agreement: ECDH (NIST P-256 / secp256r1)
 *   - Key Derivation: HKDF-SHA256 (256-bit derived symmetric key)
 *   - Authenticated Cipher: AES-256-GCM (256-bit key, 96-bit unique IV, 128-bit GCM tag, AAD binding)
 */

export const E2EE_VERSION = 1 as const;
export const E2EE_HEADER_NAME = 'X-MM-E2EE';
export const E2EE_ALG_LABEL = 'ECDH-P256+HKDF-SHA256+AES-256-GCM';
export const E2EE_MAX_CLOCK_SKEW_MS = 5 * 60 * 1000; // 5 minutes
export const E2EE_HKDF_INFO_REQUEST = 'MINT_MARKET_E2EE_REQ_V1';
export const E2EE_HKDF_INFO_RESPONSE = 'MINT_MARKET_E2EE_RES_V1';
export const E2EE_HKDF_INFO_VAULT = 'MINT_MARKET_AES256_VAULT_V1';
export const E2EE_HKDF_INFO_STAGE = 'MINT_MARKET_R2_STAGE_AES256_V1';

export interface E2eeEncryptedRequestEnvelope {
  v: 1;
  alg: typeof E2EE_ALG_LABEL;
  keyId: string;
  clientPublicKeyJwk: JsonWebKey;
  saltB64: string;
  ivB64: string;
  nonce: string;
  ts: number;
  ciphertextB64: string;
}

export interface E2eeEncryptedResponseEnvelope {
  v: 1;
  encrypted: true;
  alg: typeof E2EE_ALG_LABEL;
  keyId: string;
  ivB64: string;
  ciphertextB64: string;
}

export interface Aes256GcmCipherEnvelope {
  v: 1;
  alg: 'AES-256-GCM';
  ivB64: string;
  saltB64?: string;
  ciphertextB64: string;
}

export function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    const slice = bytes.subarray(i, Math.min(bytes.length, i + chunk));
    bin += String.fromCharCode(...slice);
  }
  return btoa(bin);
}

export function base64ToBytes(b64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(b64, 'base64'));
  }
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

export function randomBytes(length: number): Uint8Array {
  const out = new Uint8Array(length);
  crypto.getRandomValues(out);
  return out;
}

export function buildE2eeRequestAad(params: {
  method: string;
  pathname: string;
  keyId: string;
  nonce: string;
  ts: number;
}): Uint8Array {
  return new TextEncoder().encode(
    `REQ:${params.method.toUpperCase()}:${params.pathname}:${params.keyId}:${params.nonce}:${params.ts}`
  );
}

export function buildE2eeResponseAad(params: {
  method: string;
  pathname: string;
  keyId: string;
  nonce: string;
  ts: number;
}): Uint8Array {
  return new TextEncoder().encode(
    `RES:${params.method.toUpperCase()}:${params.pathname}:${params.keyId}:${params.nonce}:${params.ts}`
  );
}

export async function generateEphemeralEcdhKeyPair(): Promise<{
  publicKey: CryptoKey;
  privateKey: CryptoKey;
  publicKeyJwk: JsonWebKey;
}> {
  const kp = (await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  )) as CryptoKeyPair;
  const publicKeyJwk = (await crypto.subtle.exportKey('jwk', kp.publicKey)) as JsonWebKey;
  return {
    publicKey: kp.publicKey,
    privateKey: kp.privateKey,
    publicKeyJwk,
  };
}

export async function importEcdhPublicKeyJwk(jwk: JsonWebKey): Promise<CryptoKey> {
  if (jwk.kty !== 'EC' || jwk.crv !== 'P-256' || !jwk.x || !jwk.y) {
    throw new Error('Invalid ECDH P-256 public JWK.');
  }
  return crypto.subtle.importKey(
    'jwk',
    {
      kty: 'EC',
      crv: 'P-256',
      x: jwk.x,
      y: jwk.y,
      ext: true,
    },
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    []
  );
}

export async function deriveAes256KeyViaHkdf(
  rawSecretBytes: Uint8Array,
  saltBytes: Uint8Array,
  infoText: string,
  usages: Array<'encrypt' | 'decrypt' | 'deriveKey' | 'deriveBits'> = ['encrypt', 'decrypt']
): Promise<CryptoKey> {
  const baseKey = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(rawSecretBytes),
    'HKDF',
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: toArrayBuffer(saltBytes),
      info: toArrayBuffer(new TextEncoder().encode(infoText)),
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    usages
  );
}

export async function deriveEcdhSharedAes256Key(params: {
  ownPrivateKey: CryptoKey;
  peerPublicKey: CryptoKey;
  saltBytes: Uint8Array;
  infoText: string;
}): Promise<CryptoKey> {
  const sharedBits = await crypto.subtle.deriveBits(
    {
      name: 'ECDH',
      public: params.peerPublicKey,
    } as unknown as Parameters<typeof crypto.subtle.deriveBits>[0],
    params.ownPrivateKey,
    256
  );
  return deriveAes256KeyViaHkdf(
    new Uint8Array(sharedBits),
    params.saltBytes,
    params.infoText,
    ['encrypt', 'decrypt']
  );
}

export async function importRawAes256Key(keyBytes32: Uint8Array): Promise<CryptoKey> {
  if (keyBytes32.byteLength !== 32) {
    throw new Error('AES-256-GCM requires a 32-byte (256-bit) key.');
  }
  return crypto.subtle.importKey(
    'raw',
    toArrayBuffer(keyBytes32),
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptAes256GcmBytes(
  key: CryptoKey,
  plaintext: Uint8Array,
  aad?: Uint8Array
): Promise<{ ivB64: string; ciphertextB64: string }> {
  const iv = randomBytes(12);
  const cipherBuffer = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(iv),
      ...(aad ? { additionalData: toArrayBuffer(aad) } : {}),
      tagLength: 128,
    },
    key,
    toArrayBuffer(plaintext)
  );
  return {
    ivB64: bytesToBase64(iv),
    ciphertextB64: bytesToBase64(new Uint8Array(cipherBuffer)),
  };
}

export async function decryptAes256GcmBytes(
  key: CryptoKey,
  ivB64: string,
  ciphertextB64: string,
  aad?: Uint8Array
): Promise<Uint8Array> {
  const iv = base64ToBytes(ivB64);
  if (iv.byteLength !== 12) {
    throw new Error('Invalid AES-256-GCM IV length (expected 96 bits).');
  }
  const ciphertext = base64ToBytes(ciphertextB64);
  const plainBuffer = await crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(iv),
      ...(aad ? { additionalData: toArrayBuffer(aad) } : {}),
      tagLength: 128,
    },
    key,
    toArrayBuffer(ciphertext)
  );
  return new Uint8Array(plainBuffer);
}

/**
 * Client-side helper: creates an E2EE request envelope encrypted end-to-end with
 * ephemeral ECDH P-256 + HKDF-SHA256 + AES-256-GCM, and returns the matching
 * response decryption key so the server can encrypt the JSON response too.
 */
export async function sealE2eeJsonRequest(params: {
  serverPublicKeyJwk: JsonWebKey;
  keyId: string;
  method: string;
  pathname: string;
  payload: unknown;
}): Promise<{
  envelope: E2eeEncryptedRequestEnvelope;
  responseKey: CryptoKey;
  responseAad: Uint8Array;
}> {
  const serverPublicKey = await importEcdhPublicKeyJwk(params.serverPublicKeyJwk);
  const clientKp = await generateEphemeralEcdhKeyPair();
  const saltBytes = randomBytes(16);
  const nonce = bytesToHex(randomBytes(16));
  const ts = Date.now();

  const requestKey = await deriveEcdhSharedAes256Key({
    ownPrivateKey: clientKp.privateKey,
    peerPublicKey: serverPublicKey,
    saltBytes,
    infoText: E2EE_HKDF_INFO_REQUEST,
  });
  const responseKey = await deriveEcdhSharedAes256Key({
    ownPrivateKey: clientKp.privateKey,
    peerPublicKey: serverPublicKey,
    saltBytes,
    infoText: E2EE_HKDF_INFO_RESPONSE,
  });

  const reqAad = buildE2eeRequestAad({
    method: params.method,
    pathname: params.pathname,
    keyId: params.keyId,
    nonce,
    ts,
  });
  const responseAad = buildE2eeResponseAad({
    method: params.method,
    pathname: params.pathname,
    keyId: params.keyId,
    nonce,
    ts,
  });

  const plaintext = new TextEncoder().encode(JSON.stringify(params.payload));
  const encrypted = await encryptAes256GcmBytes(requestKey, plaintext, reqAad);

  return {
    envelope: {
      v: 1,
      alg: E2EE_ALG_LABEL,
      keyId: params.keyId,
      clientPublicKeyJwk: clientKp.publicKeyJwk,
      saltB64: bytesToBase64(saltBytes),
      ivB64: encrypted.ivB64,
      nonce,
      ts,
      ciphertextB64: encrypted.ciphertextB64,
    },
    responseKey,
    responseAad,
  };
}

export async function openE2eeJsonResponse<T = unknown>(params: {
  envelope: E2eeEncryptedResponseEnvelope;
  responseKey: CryptoKey;
  responseAad: Uint8Array;
}): Promise<T> {
  const plainBytes = await decryptAes256GcmBytes(
    params.responseKey,
    params.envelope.ivB64,
    params.envelope.ciphertextB64,
    params.responseAad
  );
  return JSON.parse(new TextDecoder().decode(plainBytes)) as T;
}

/**
 * Client/Vault AES-256-GCM helper for encrypting sensitive PII/wallet-proof JSON
 * at rest inside Firestore user profiles or local persistent vaults.
 */
export async function encryptVaultJson(params: {
  secretMaterial: string;
  contextId: string;
  data: unknown;
}): Promise<Aes256GcmCipherEnvelope> {
  const saltBytes = randomBytes(16);
  const key = await deriveAes256KeyViaHkdf(
    new TextEncoder().encode(params.secretMaterial),
    saltBytes,
    `${E2EE_HKDF_INFO_VAULT}:${params.contextId}`,
    ['encrypt', 'decrypt']
  );
  const aad = new TextEncoder().encode(`VAULT:${params.contextId}`);
  const plain = new TextEncoder().encode(JSON.stringify(params.data));
  const enc = await encryptAes256GcmBytes(key, plain, aad);
  return {
    v: 1,
    alg: 'AES-256-GCM',
    ivB64: enc.ivB64,
    saltB64: bytesToBase64(saltBytes),
    ciphertextB64: enc.ciphertextB64,
  };
}

export async function decryptVaultJson<T = unknown>(params: {
  secretMaterial: string;
  contextId: string;
  envelope: Aes256GcmCipherEnvelope;
}): Promise<T> {
  if (!params.envelope.saltB64) {
    throw new Error('Encrypted vault envelope missing salt.');
  }
  const saltBytes = base64ToBytes(params.envelope.saltB64);
  const key = await deriveAes256KeyViaHkdf(
    new TextEncoder().encode(params.secretMaterial),
    saltBytes,
    `${E2EE_HKDF_INFO_VAULT}:${params.contextId}`,
    ['encrypt', 'decrypt']
  );
  const aad = new TextEncoder().encode(`VAULT:${params.contextId}`);
  const plainBytes = await decryptAes256GcmBytes(
    key,
    params.envelope.ivB64,
    params.envelope.ciphertextB64,
    aad
  );
  return JSON.parse(new TextDecoder().decode(plainBytes)) as T;
}
