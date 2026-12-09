/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as ed25519 from '@noble/ed25519';
import {
  generateMnemonic,
  mnemonicToSeed,
  validateMnemonic,
} from '@scure/bip39';
import { wordlist as englishWordlist } from '@scure/bip39/wordlists/english.js';
import {
  Keypair,
  PublicKey,
  Transaction,
  VersionedTransaction,
} from '@solana/web3.js';
import bs58 from 'bs58';

const IDB_DB_NAME = 'mintmarket-local-vault';
const IDB_STORE_NAME = 'keystores';
const IDB_RECORD_KEY = 'primary-ed25519-v1';
const PBKDF2_ITERATIONS = 310_000;
const SLIP0010_ED25519_KEY = 'ed25519 seed';
const HARDENED_OFFSET = 0x80000000;

export interface StoredLocalVaultRecord {
  version: 1;
  publicKeyBase58: string;
  derivationPath?: string;
  sourceKind: 'mnemonic' | 'secret-key';
  createdAtIso: string;
  saltBase64: string;
  ivBase64: string;
  ciphertextBase64: string;
  pbkdf2Iterations: number;
  passkeyCredentialIdBase64?: string;
}

export interface LocalVaultSummary {
  exists: boolean;
  publicKeyBase58: string | null;
  derivationPath?: string;
  sourceKind?: 'mnemonic' | 'secret-key';
  createdAtIso?: string;
  passkeyProtected: boolean;
}

interface DecryptedVaultSecrets {
  secretKey64Base64: string;
  mnemonic?: string;
}

let unlockedKeypair: Keypair | null = null;
let unlockedSecretBytes: Uint8Array | null = null;
let unlockedMnemonic: string | null = null;
let unlockedDerivationPath: string | undefined;

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function getWebCrypto(): Crypto {
  if (typeof globalThis.crypto === 'undefined' || !globalThis.crypto.subtle) {
    throw new Error('WebCrypto API is unavailable in this environment.');
  }
  return globalThis.crypto;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

async function hmacSha512(keyBytes: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const subtle = getWebCrypto().subtle;
  const cryptoKey = await subtle.importKey(
    'raw',
    toArrayBuffer(keyBytes),
    { name: 'HMAC', hash: 'SHA-512' },
    false,
    ['sign']
  );
  const sig = await subtle.sign('HMAC', cryptoKey, toArrayBuffer(data));
  return new Uint8Array(sig);
}

/**
 * SLIP-0010 Ed25519 hardened key derivation (m/44'/501'/accountIndex'/0').
 */
export async function deriveSolanaKeypairFromMnemonic(
  mnemonic: string,
  accountIndex = 0
): Promise<{
  keypair: Keypair;
  derivationPath: string;
  normalizedMnemonic: string;
}> {
  const normalizedMnemonic = mnemonic.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!validateMnemonic(normalizedMnemonic, englishWordlist)) {
    throw new Error('Invalid 12-word or 24-word recovery phrase.');
  }

  const seed = await mnemonicToSeed(normalizedMnemonic);
  try {
    const encoder = new TextEncoder();
    let I = await hmacSha512(encoder.encode(SLIP0010_ED25519_KEY), seed);
    let key = I.slice(0, 32);
    let chainCode = I.slice(32, 64);

    const segments = [44, 501, accountIndex, 0];
    for (const seg of segments) {
      const index = (seg | HARDENED_OFFSET) >>> 0;
      const data = new Uint8Array(37);
      data[0] = 0x00;
      data.set(key, 1);
      data[33] = (index >>> 24) & 0xff;
      data[34] = (index >>> 16) & 0xff;
      data[35] = (index >>> 8) & 0xff;
      data[36] = index & 0xff;

      I = await hmacSha512(chainCode, data);
      key.fill(0);
      chainCode.fill(0);
      data.fill(0);
      key = I.slice(0, 32);
      chainCode = I.slice(32, 64);
    }

    const keypair = Keypair.fromSeed(key);
    key.fill(0);
    chainCode.fill(0);
    I.fill(0);

    return {
      keypair,
      derivationPath: `m/44'/501'/${accountIndex}'/0'`,
      normalizedMnemonic,
    };
  } finally {
    seed.fill(0);
  }
}

export function generateFreshBip39Mnemonic(strength: 128 | 256 = 128): string {
  return generateMnemonic(englishWordlist, strength);
}

export function parseImportedSolanaSecret(rawSecret: string): Keypair {
  const trimmed = rawSecret.trim();
  if (!trimmed) {
    throw new Error('Paste a recovery phrase, Base58 private key, or 64-byte JSON array.');
  }

  if (trimmed.startsWith('[')) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new Error('Invalid JSON secret key array.');
    }
    if (
      !Array.isArray(parsed) ||
      parsed.some((n) => typeof n !== 'number' || !Number.isInteger(n) || n < 0 || n > 255)
    ) {
      throw new Error('Secret key JSON array must contain byte integers (0–255).');
    }
    const bytes = Uint8Array.from(parsed as number[]);
    try {
      if (bytes.length === 64) return Keypair.fromSecretKey(bytes);
      if (bytes.length === 32) return Keypair.fromSeed(bytes);
    } finally {
      bytes.fill(0);
    }
    throw new Error('Secret key JSON array must be 64 or 32 bytes.');
  }

  let decoded: Uint8Array;
  try {
    decoded = bs58.decode(trimmed);
  } catch {
    throw new Error('Unrecognized Base58 secret key.');
  }

  try {
    if (decoded.length === 64) {
      return Keypair.fromSecretKey(decoded);
    }
    if (decoded.length === 32) {
      return Keypair.fromSeed(decoded);
    }
    throw new Error('Private key must decode to 64 or 32 bytes.');
  } finally {
    decoded.fill(0);
  }
}

async function deriveAesKeyFromPassphrase(
  passphrase: string,
  salt: Uint8Array,
  iterations = PBKDF2_ITERATIONS
): Promise<CryptoKey> {
  const subtle = getWebCrypto().subtle;
  const rawMaterial = await subtle.importKey(
    'raw',
    toArrayBuffer(new TextEncoder().encode(passphrase)),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  return await subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(salt),
      iterations,
      hash: 'SHA-256',
    },
    rawMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptVaultSecrets(
  secrets: DecryptedVaultSecrets,
  passphrase: string,
  meta: {
    publicKeyBase58: string;
    derivationPath?: string;
    sourceKind: 'mnemonic' | 'secret-key';
    passkeyCredentialIdBase64?: string;
  }
): Promise<StoredLocalVaultRecord> {
  if (passphrase.length < 8) {
    throw new Error('Passphrase must be at least 8 characters.');
  }

  const cryptoApi = getWebCrypto();
  const salt = new Uint8Array(16);
  const iv = new Uint8Array(12);
  cryptoApi.getRandomValues(salt);
  cryptoApi.getRandomValues(iv);

  const aesKey = await deriveAesKeyFromPassphrase(passphrase, salt, PBKDF2_ITERATIONS);
  const plaintext = new TextEncoder().encode(JSON.stringify(secrets));

  try {
    const ciphertextBuf = await cryptoApi.subtle.encrypt(
      {
        name: 'AES-GCM',
        iv: toArrayBuffer(iv),
        additionalData: toArrayBuffer(new TextEncoder().encode(meta.publicKeyBase58)),
      },
      aesKey,
      toArrayBuffer(plaintext)
    );

    return {
      version: 1,
      publicKeyBase58: meta.publicKeyBase58,
      derivationPath: meta.derivationPath,
      sourceKind: meta.sourceKind,
      createdAtIso: new Date().toISOString(),
      saltBase64: bytesToBase64(salt),
      ivBase64: bytesToBase64(iv),
      ciphertextBase64: bytesToBase64(new Uint8Array(ciphertextBuf)),
      pbkdf2Iterations: PBKDF2_ITERATIONS,
      passkeyCredentialIdBase64: meta.passkeyCredentialIdBase64,
    };
  } finally {
    plaintext.fill(0);
  }
}

export async function decryptVaultSecrets(
  record: StoredLocalVaultRecord,
  passphrase: string
): Promise<DecryptedVaultSecrets> {
  if (!passphrase) {
    throw new Error('Enter your vault passphrase.');
  }

  const cryptoApi = getWebCrypto();
  const salt = base64ToBytes(record.saltBase64);
  const iv = base64ToBytes(record.ivBase64);
  const ciphertext = base64ToBytes(record.ciphertextBase64);

  const aesKey = await deriveAesKeyFromPassphrase(
    passphrase,
    salt,
    record.pbkdf2Iterations || PBKDF2_ITERATIONS
  );

  let plaintextBuf: ArrayBuffer;
  try {
    plaintextBuf = await cryptoApi.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: toArrayBuffer(iv),
        additionalData: toArrayBuffer(new TextEncoder().encode(record.publicKeyBase58)),
      },
      aesKey,
      toArrayBuffer(ciphertext)
    );
  } catch {
    throw new Error('Incorrect passphrase for encrypted local vault.');
  }

  const plainBytes = new Uint8Array(plaintextBuf);
  try {
    const decoded = new TextDecoder().decode(plainBytes);
    const parsed = JSON.parse(decoded) as DecryptedVaultSecrets;
    if (!parsed.secretKey64Base64) {
      throw new Error('Corrupted vault keystore payload.');
    }
    return parsed;
  } finally {
    plainBytes.fill(0);
  }
}

function openVaultDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    throw new Error('IndexedDB storage is unavailable in this browser.');
  }
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE_NAME)) {
        db.createObjectStore(IDB_STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Could not open local keystore database.'));
  });
}

async function readVaultRecord(): Promise<StoredLocalVaultRecord | null> {
  if (typeof indexedDB === 'undefined') return null;
  const db = await openVaultDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE_NAME, 'readonly');
      const store = tx.objectStore(IDB_STORE_NAME);
      const req = store.get(IDB_RECORD_KEY);
      req.onsuccess = () => resolve((req.result as StoredLocalVaultRecord | undefined) ?? null);
      req.onerror = () => reject(req.error ?? new Error('Failed to read local vault.'));
    });
  } finally {
    db.close();
  }
}

async function writeVaultRecord(record: StoredLocalVaultRecord): Promise<void> {
  const db = await openVaultDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
      const store = tx.objectStore(IDB_STORE_NAME);
      const req = store.put(record, IDB_RECORD_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error ?? new Error('Failed to write local vault.'));
    });
  } finally {
    db.close();
  }
}

async function removeVaultRecord(): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await openVaultDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
      const store = tx.objectStore(IDB_STORE_NAME);
      const req = store.delete(IDB_RECORD_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error ?? new Error('Failed to delete local vault.'));
    });
  } finally {
    db.close();
  }
}

function setUnlockedSession(
  keypair: Keypair,
  mnemonic?: string,
  derivationPath?: string
): void {
  lockLocalVault();
  unlockedSecretBytes = new Uint8Array(keypair.secretKey);
  unlockedKeypair = Keypair.fromSecretKey(unlockedSecretBytes);
  unlockedMnemonic = mnemonic ?? null;
  unlockedDerivationPath = derivationPath;
}

export function lockLocalVault(): void {
  if (unlockedSecretBytes) {
    unlockedSecretBytes.fill(0);
    unlockedSecretBytes = null;
  }
  if (unlockedKeypair) {
    try {
      unlockedKeypair.secretKey.fill(0);
    } catch {
      // Ignore if frozen
    }
    unlockedKeypair = null;
  }
  unlockedMnemonic = null;
  unlockedDerivationPath = undefined;
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', () => lockLocalVault());
  window.addEventListener('pagehide', () => lockLocalVault());
}

export function isLocalVaultUnlocked(): boolean {
  return Boolean(unlockedKeypair && unlockedSecretBytes);
}

export function getUnlockedLocalVaultIdentity(): {
  publicKey: PublicKey;
  derivationPath?: string;
} | null {
  if (!unlockedKeypair) return null;
  return {
    publicKey: unlockedKeypair.publicKey,
    derivationPath: unlockedDerivationPath,
  };
}

export async function getStoredVaultSummary(): Promise<LocalVaultSummary> {
  try {
    const record = await readVaultRecord();
    if (!record) {
      return {
        exists: false,
        publicKeyBase58: null,
        passkeyProtected: false,
      };
    }
    return {
      exists: true,
      publicKeyBase58: record.publicKeyBase58,
      derivationPath: record.derivationPath,
      sourceKind: record.sourceKind,
      createdAtIso: record.createdAtIso,
      passkeyProtected: Boolean(record.passkeyCredentialIdBase64),
    };
  } catch {
    return {
      exists: false,
      publicKeyBase58: null,
      passkeyProtected: false,
    };
  }
}

async function enrollOptionalPasskey(publicKeyBase58: string): Promise<string | undefined> {
  if (
    typeof window === 'undefined' ||
    typeof PublicKeyCredential === 'undefined' ||
    !navigator.credentials?.create
  ) {
    return undefined;
  }
  const challenge = new Uint8Array(32);
  getWebCrypto().getRandomValues(challenge);
  const userId = new TextEncoder().encode(publicKeyBase58.slice(0, 32));
  const cred = (await navigator.credentials.create({
    publicKey: {
      challenge,
      rp: { name: 'Mint Market On-Device Vault', id: window.location.hostname },
      user: {
        id: userId,
        name: `vault-${publicKeyBase58.slice(0, 8)}`,
        displayName: `Mint Market Vault (${publicKeyBase58.slice(0, 6)})`,
      },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },
        { type: 'public-key', alg: -257 },
      ],
      authenticatorSelection: {
        userVerification: 'preferred',
      },
      timeout: 60_000,
    },
  })) as PublicKeyCredential | null;

  if (!cred) return undefined;
  return bytesToBase64(new Uint8Array(cred.rawId));
}

async function verifyEnrolledPasskey(credentialIdBase64: string): Promise<void> {
  if (
    typeof window === 'undefined' ||
    typeof PublicKeyCredential === 'undefined' ||
    !navigator.credentials?.get
  ) {
    return;
  }
  const challenge = new Uint8Array(32);
  getWebCrypto().getRandomValues(challenge);
  const credId = base64ToBytes(credentialIdBase64);
  const assertion = await navigator.credentials.get({
    publicKey: {
      challenge,
      rpId: window.location.hostname,
      allowCredentials: [{ type: 'public-key', id: toArrayBuffer(credId) }],
      userVerification: 'preferred',
      timeout: 60_000,
    },
  });
  if (!assertion) {
    throw new Error('Passkey verification was cancelled.');
  }
}

export async function createEncryptedLocalVault(params: {
  passphrase: string;
  mnemonic?: string;
  enablePasskey?: boolean;
}): Promise<{
  publicKey: PublicKey;
  derivationPath: string;
  mnemonic: string;
  passkeyProtected: boolean;
}> {
  const mnemonic = params.mnemonic?.trim() || generateFreshBip39Mnemonic(128);
  const { keypair, derivationPath, normalizedMnemonic } =
    await deriveSolanaKeypairFromMnemonic(mnemonic, 0);
  const publicKeyBase58 = keypair.publicKey.toBase58();

  let passkeyCredentialIdBase64: string | undefined;
  if (params.enablePasskey) {
    try {
      passkeyCredentialIdBase64 = await enrollOptionalPasskey(publicKeyBase58);
    } catch {
      passkeyCredentialIdBase64 = undefined;
    }
  }

  const secretKeyB64 = bytesToBase64(keypair.secretKey);
  const record = await encryptVaultSecrets(
    {
      secretKey64Base64: secretKeyB64,
      mnemonic: normalizedMnemonic,
    },
    params.passphrase,
    {
      publicKeyBase58,
      derivationPath,
      sourceKind: 'mnemonic',
      passkeyCredentialIdBase64,
    }
  );

  await writeVaultRecord(record);
  setUnlockedSession(keypair, normalizedMnemonic, derivationPath);

  return {
    publicKey: keypair.publicKey,
    derivationPath,
    mnemonic: normalizedMnemonic,
    passkeyProtected: Boolean(passkeyCredentialIdBase64),
  };
}

export async function importEncryptedLocalVault(params: {
  secretInput: string;
  passphrase: string;
  enablePasskey?: boolean;
}): Promise<{
  publicKey: PublicKey;
  derivationPath?: string;
  passkeyProtected: boolean;
}> {
  const clean = params.secretInput.trim();
  const wordCount = clean.split(/\s+/).length;

  let keypair: Keypair;
  let derivationPath: string | undefined;
  let mnemonicToStore: string | undefined;
  let sourceKind: 'mnemonic' | 'secret-key' = 'secret-key';

  if (wordCount === 12 || wordCount === 24) {
    const derived = await deriveSolanaKeypairFromMnemonic(clean, 0);
    keypair = derived.keypair;
    derivationPath = derived.derivationPath;
    mnemonicToStore = derived.normalizedMnemonic;
    sourceKind = 'mnemonic';
  } else {
    keypair = parseImportedSolanaSecret(clean);
  }

  const publicKeyBase58 = keypair.publicKey.toBase58();
  let passkeyCredentialIdBase64: string | undefined;
  if (params.enablePasskey) {
    try {
      passkeyCredentialIdBase64 = await enrollOptionalPasskey(publicKeyBase58);
    } catch {
      passkeyCredentialIdBase64 = undefined;
    }
  }

  const secretKeyB64 = bytesToBase64(keypair.secretKey);
  const record = await encryptVaultSecrets(
    {
      secretKey64Base64: secretKeyB64,
      ...(mnemonicToStore ? { mnemonic: mnemonicToStore } : {}),
    },
    params.passphrase,
    {
      publicKeyBase58,
      derivationPath,
      sourceKind,
      passkeyCredentialIdBase64,
    }
  );

  await writeVaultRecord(record);
  setUnlockedSession(keypair, mnemonicToStore, derivationPath);

  return {
    publicKey: keypair.publicKey,
    derivationPath,
    passkeyProtected: Boolean(passkeyCredentialIdBase64),
  };
}

export async function unlockEncryptedLocalVault(passphrase: string): Promise<{
  publicKey: PublicKey;
  derivationPath?: string;
  passkeyProtected: boolean;
}> {
  const record = await readVaultRecord();
  if (!record) {
    throw new Error('No encrypted local vault found on this device.');
  }

  if (record.passkeyCredentialIdBase64) {
    await verifyEnrolledPasskey(record.passkeyCredentialIdBase64);
  }

  const decrypted = await decryptVaultSecrets(record, passphrase);
  const secretBytes = base64ToBytes(decrypted.secretKey64Base64);
  try {
    const keypair = Keypair.fromSecretKey(secretBytes);
    setUnlockedSession(keypair, decrypted.mnemonic, record.derivationPath);
    return {
      publicKey: keypair.publicKey,
      derivationPath: record.derivationPath,
      passkeyProtected: Boolean(record.passkeyCredentialIdBase64),
    };
  } finally {
    secretBytes.fill(0);
  }
}

export async function exportUnlockedVaultBackup(passphrase: string): Promise<{
  mnemonic: string | null;
  secretKeyBase58: string;
}> {
  const record = await readVaultRecord();
  if (!record) {
    throw new Error('No encrypted local vault found on this device.');
  }
  const decrypted = await decryptVaultSecrets(record, passphrase);
  const secretBytes = base64ToBytes(decrypted.secretKey64Base64);
  try {
    return {
      mnemonic: decrypted.mnemonic ?? unlockedMnemonic ?? null,
      secretKeyBase58: bs58.encode(secretBytes),
    };
  } finally {
    secretBytes.fill(0);
  }
}

export async function deleteEncryptedLocalVault(): Promise<void> {
  lockLocalVault();
  await removeVaultRecord();
}

export async function signTransactionWithLocalVault<
  T extends Transaction | VersionedTransaction,
>(tx: T): Promise<T> {
  if (!unlockedKeypair) {
    throw new Error('Local vault is locked. Unlock it inside Connect Wallet before signing.');
  }
  if (tx instanceof VersionedTransaction) {
    tx.sign([unlockedKeypair]);
  } else {
    tx.partialSign(unlockedKeypair);
  }
  return tx;
}

export async function signMessageWithLocalVault(message: Uint8Array): Promise<Uint8Array> {
  if (!unlockedSecretBytes) {
    throw new Error('Local vault is locked. Unlock it inside Connect Wallet before signing.');
  }
  const seed32 = unlockedSecretBytes.slice(0, 32);
  try {
    const sig = await ed25519.signAsync(message, seed32);
    return new Uint8Array(sig);
  } finally {
    seed32.fill(0);
  }
}
