/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import SolanaLedgerApp from '@ledgerhq/hw-app-solana';
import TransportWebHID from '@ledgerhq/hw-transport-webhid';
import TrezorConnect from '@trezor/connect-web';
import { PublicKey, Transaction, VersionedTransaction } from '@solana/web3.js';
import bs58 from 'bs58';
import { resolveLedgerProductName } from './solanaWalletDiscovery';

export interface HardwareConnectionResult {
  publicKey: PublicKey;
  derivationPath: string;
  deviceModel: string;
  accountIndex: number;
}

export function deriveSolanaBip44Path(accountIndex = 0): {
  ledgerPath: string;
  trezorPath: string;
} {
  const safeIndex = Math.max(0, Math.min(20, Math.floor(accountIndex)));
  const ledgerPath = `44'/501'/${safeIndex}'/0'`;
  return {
    ledgerPath,
    trezorPath: `m/${ledgerPath}`,
  };
}

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.startsWith('0x') ? hex.slice(2) : hex;
  if (clean.length % 2 !== 0) {
    throw new Error('Invalid hex payload from hardware device.');
  }
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function toNodeBuffer(bytes: Uint8Array): Buffer {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes);
  }
  return bytes as unknown as Buffer;
}

function extractTxMessageBytes(tx: Transaction | VersionedTransaction): Uint8Array {
  if (tx instanceof VersionedTransaction) {
    return tx.message.serialize();
  }
  return tx.serializeMessage();
}

function normalizeLedgerError(err: unknown): Error {
  const msg = err instanceof Error ? err.message : String(err || '');
  const lower = msg.toLowerCase();
  if (
    lower.includes('0x6808') ||
    lower.includes('blind signature') ||
    lower.includes('missing a parameter')
  ) {
    return new Error(
      'Ledger requires Blind Signing enabled inside the Solana app Settings on your device.'
    );
  }
  if (lower.includes('0x6e00') || lower.includes('0x6d00') || lower.includes('cla_not_supported')) {
    return new Error(
      'Open the Solana app on your Ledger device and ensure your PIN is unlocked.'
    );
  }
  if (lower.includes('0x6985') || lower.includes('denied') || lower.includes('rejected')) {
    return new Error('Signature was declined on your Ledger device.');
  }
  if (lower.includes('locked') || lower.includes('0x5515') || lower.includes('0x6b0c')) {
    return new Error('Unlock your Ledger PIN and open the Solana app, then retry.');
  }
  if (lower.includes('already open') || lower.includes('unable to open')) {
    return new Error(
      'Another tab or Ledger Live is holding the USB device. Close Ledger Live and try again.'
    );
  }
  if (lower.includes('no device selected') || lower.includes('notfounderror')) {
    return new Error('No Ledger USB device was selected in the browser prompt.');
  }
  return err instanceof Error ? err : new Error(msg || 'Ledger hardware communication failed.');
}

async function withLedgerSolanaApp<T>(
  preferExistingOnly: boolean,
  fn: (app: SolanaLedgerApp, deviceModel: string) => Promise<T>
): Promise<T> {
  if (typeof navigator === 'undefined' || !('hid' in navigator)) {
    throw new Error(
      'Direct USB WebHID is unsupported in this browser. Use Chrome/Edge or select a Hardware Extension Bridge.'
    );
  }

  let transport: TransportWebHID | null = null;
  try {
    transport = preferExistingOnly
      ? await TransportWebHID.openConnected()
      : null;

    if (!transport) {
      transport = await TransportWebHID.request();
    }
    if (!transport) {
      throw new Error('No Ledger USB device selected.');
    }

    const deviceInfo = transport as unknown as {
      deviceModel?: { productName?: string };
      device?: { productId?: number; productName?: string };
    };
    const deviceModel = resolveLedgerProductName(
      deviceInfo.device?.productId,
      deviceInfo.deviceModel?.productName || deviceInfo.device?.productName
    );
    const app = new SolanaLedgerApp(transport);
    return await fn(app, deviceModel);
  } catch (err) {
    throw normalizeLedgerError(err);
  } finally {
    if (transport) {
      await transport.close().catch(() => undefined);
    }
  }
}

export async function connectLedgerSolana(
  accountIndex = 0
): Promise<HardwareConnectionResult> {
  const { ledgerPath } = deriveSolanaBip44Path(accountIndex);
  return await withLedgerSolanaApp(false, async (app, deviceModel) => {
    const res = await app.getAddress(ledgerPath, false);
    const pubkey = new PublicKey(new Uint8Array(res.address));
    return {
      publicKey: pubkey,
      derivationPath: `m/${ledgerPath}`,
      deviceModel,
      accountIndex,
    };
  });
}

export async function signTransactionWithLedger<
  T extends Transaction | VersionedTransaction,
>(tx: T, accountIndex: number, expectedPubkey: PublicKey): Promise<T> {
  const { ledgerPath } = deriveSolanaBip44Path(accountIndex);
  const msgBytes = extractTxMessageBytes(tx);

  const signatureBytes = await withLedgerSolanaApp(true, async (app) => {
    const signed = await app.signTransaction(ledgerPath, toNodeBuffer(msgBytes));
    return new Uint8Array(signed.signature);
  });

  if (signatureBytes.length !== 64) {
    throw new Error('Ledger returned an invalid Solana signature length.');
  }

  tx.addSignature(expectedPubkey, toNodeBuffer(signatureBytes));
  return tx;
}

export async function signMessageWithLedger(
  msgBytes: Uint8Array,
  accountIndex: number
): Promise<Uint8Array> {
  const { ledgerPath } = deriveSolanaBip44Path(accountIndex);
  return await withLedgerSolanaApp(true, async (app) => {
    const signed = await app.signOffchainMessage(ledgerPath, toNodeBuffer(msgBytes));
    return new Uint8Array(signed.signature);
  });
}

let trezorInitialized = false;

export async function ensureTrezorInitialized(): Promise<void> {
  if (trezorInitialized) return;
  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://mintmarket.org';
  await TrezorConnect.init({
    coreMode: 'auto',
    manifest: {
      email: 'support@mintmarket.org',
      appName: 'Mint Market',
      appUrl: origin,
    },
  });
  trezorInitialized = true;
}

export async function connectTrezorSolana(
  accountIndex = 0
): Promise<HardwareConnectionResult> {
  await ensureTrezorInitialized();
  const { trezorPath } = deriveSolanaBip44Path(accountIndex);

  const response = await TrezorConnect.solanaGetPublicKey({
    path: trezorPath,
    showOnTrezor: false,
  });

  if (!response.success) {
    const reason =
      response.error?.message ||
      'Could not read Solana public key from Trezor.';
    throw new Error(reason);
  }

  const payload = response.payload;
  const pubkey = payload.publicKeyBase58
    ? new PublicKey(payload.publicKeyBase58)
    : new PublicKey(hexToBytes(payload.publicKey));

  return {
    publicKey: pubkey,
    derivationPath: payload.serializedPath || trezorPath,
    deviceModel: 'Trezor Hardware Wallet',
    accountIndex,
  };
}

function decodeHardwareSignatureString(sigStr: string): Uint8Array {
  const clean = sigStr.trim();
  if (/^(0x)?[0-9a-fA-F]{128}$/.test(clean)) {
    return hexToBytes(clean);
  }
  const decoded = bs58.decode(clean);
  if (decoded.length === 64) {
    return decoded;
  }
  throw new Error('Unexpected Solana signature format returned by Trezor.');
}

export async function signTransactionWithTrezor<
  T extends Transaction | VersionedTransaction,
>(tx: T, accountIndex: number, expectedPubkey: PublicKey): Promise<T> {
  await ensureTrezorInitialized();
  const { trezorPath } = deriveSolanaBip44Path(accountIndex);
  const msgBytes = extractTxMessageBytes(tx);

  const response = await TrezorConnect.solanaSignTransaction({
    path: trezorPath,
    serializedTx: bytesToHex(msgBytes),
    serialize: false,
  });

  if (!response.success) {
    const reason =
      response.error?.message ||
      'Trezor transaction signing was cancelled.';
    throw new Error(reason);
  }

  const sigBytes = decodeHardwareSignatureString(response.payload.signature);
  tx.addSignature(expectedPubkey, toNodeBuffer(sigBytes));
  return tx;
}

export async function signMessageWithTrezor(
  msgBytes: Uint8Array,
  accountIndex: number
): Promise<Uint8Array> {
  await ensureTrezorInitialized();
  const { trezorPath } = deriveSolanaBip44Path(accountIndex);

  const response = await TrezorConnect.solanaSignMessage({
    path: trezorPath,
    message: bytesToHex(msgBytes),
  });

  if (!response.success) {
    const reason =
      response.error?.message ||
      'Trezor message signing was cancelled.';
    throw new Error(reason);
  }

  return decodeHardwareSignatureString(response.payload.signature);
}
