/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { Keypair } from '@solana/web3.js';
import bs58 from 'bs58';
import { deriveSolanaBip44Path } from './solanaHardwareSigners';
import {
  decryptVaultSecrets,
  deriveSolanaKeypairFromMnemonic,
  encryptVaultSecrets,
  generateFreshBip39Mnemonic,
  parseImportedSolanaSecret,
} from './solanaLocalVault';
import {
  classifyConnectedWallet,
  resolveLedgerProductName,
  resolveTrezorProductName,
} from './solanaWalletDiscovery';

const STANDARD_BIP39_MNEMONIC =
  'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';

describe('Solana Wallet Discovery & Type Tagging', () => {
  test('classifies web extension wallets accurately', () => {
    const info = classifyConnectedWallet({
      kind: 'extension',
      adapterName: 'Phantom',
    });
    assert.equal(info.category, 'web-extension');
    assert.equal(info.channel, 'wallet-standard-extension');
    assert.equal(info.tagLabel, 'Web Extension Wallet');
    assert.equal(info.isHardware, false);
  });

  test('classifies browser built-in soft wallets accurately', () => {
    const info = classifyConnectedWallet({
      kind: 'extension',
      adapterName: 'Brave Wallet',
      capabilities: {
        webHidSupported: true,
        webHidBlockedByPolicy: false,
        webUsbSupported: true,
        webAuthnSupported: true,
        indexedDbSupported: true,
        isEmbeddedIframe: false,
        isMobileBrowser: false,
        isSecureContext: true,
        browserBuiltinName: 'Brave Wallet',
      },
    });
    assert.equal(info.category, 'on-device-soft');
    assert.equal(info.channel, 'browser-built-in');
    assert.equal(info.tagLabel, 'On-Device · Browser Built-in');
    assert.equal(info.isHardware, false);
  });

  test('classifies Mobile Wallet Adapter (MWA) as on-device soft wallet', () => {
    const info = classifyConnectedWallet({
      kind: 'extension',
      adapterName: 'Mobile Wallet Adapter',
    });
    assert.equal(info.category, 'on-device-soft');
    assert.equal(info.channel, 'mobile-wallet-adapter');
    assert.equal(info.tagLabel, 'On-Device · Mobile Wallet (MWA)');
    assert.equal(info.isHardware, false);
  });

  test('classifies encrypted local vault accurately', () => {
    const info = classifyConnectedWallet({
      kind: 'local-vault',
      derivationPath: "m/44'/501'/0'/0'",
      passkeyProtected: true,
    });
    assert.equal(info.category, 'on-device-soft');
    assert.equal(info.channel, 'local-encrypted-vault');
    assert.equal(info.tagLabel, 'On-Device · Encrypted Local Vault');
    assert.ok(info.providerName.includes('Passkey'));
    assert.equal(info.isHardware, false);
  });

  test('classifies direct USB WebHID Ledger and Trezor Connect hardware wallets', () => {
    const ledger = classifyConnectedWallet({
      kind: 'hardware-ledger',
      deviceModel: 'Ledger Nano X',
      derivationPath: "m/44'/501'/0'/0'",
    });
    assert.equal(ledger.category, 'hardware-device');
    assert.equal(ledger.channel, 'webhid-ledger');
    assert.equal(ledger.tagLabel, 'Hardware Wallet · USB WebHID');
    assert.equal(ledger.isHardware, true);

    const trezor = classifyConnectedWallet({
      kind: 'hardware-trezor',
      deviceModel: 'Trezor Safe 3',
      derivationPath: "m/44'/501'/1'/0'",
    });
    assert.equal(trezor.category, 'hardware-device');
    assert.equal(trezor.channel, 'trezor-connect');
    assert.equal(trezor.tagLabel, 'Hardware Wallet · Trezor Connect');
    assert.equal(trezor.isHardware, true);
  });

  test('classifies extension-bridged hardware wallets with USB correlation', () => {
    const info = classifyConnectedWallet({
      kind: 'extension',
      adapterName: 'Solflare',
      hardwareBridgeVendor: 'ledger',
      usbHardwareDevices: [
        {
          kind: 'ledger',
          vendorId: 0x2c97,
          productId: 0x5011,
          productName: 'Ledger Nano S Plus',
          authorized: true,
        },
      ],
    });
    assert.equal(info.category, 'hardware-bridge');
    assert.equal(info.channel, 'hardware-extension-bridge');
    assert.equal(info.tagLabel, 'Hardware via Extension Bridge');
    assert.equal(info.bridgeBackedBy, 'Solflare');
    assert.equal(info.deviceModel, 'Ledger Nano S Plus');
    assert.equal(info.isHardware, true);
  });

  test('resolves known Ledger and Trezor product IDs cleanly', () => {
    assert.equal(resolveLedgerProductName(0x4011), 'Ledger Nano X');
    assert.equal(resolveLedgerProductName(0x5011), 'Ledger Nano S Plus');
    assert.equal(resolveTrezorProductName(0x53c1), 'Trezor Model T / Safe');
  });

  test('derives BIP-44 paths within bounded index limits', () => {
    assert.deepEqual(deriveSolanaBip44Path(0), {
      ledgerPath: "44'/501'/0'/0'",
      trezorPath: "m/44'/501'/0'/0'",
    });
    assert.equal(deriveSolanaBip44Path(-5).ledgerPath, "44'/501'/0'/0'");
    assert.equal(deriveSolanaBip44Path(99).trezorPath, "m/44'/501'/20'/0'");
  });
});

describe('On-Device Encrypted Local Vault Crypto & Derivation', () => {
  test('derives deterministic SLIP-0010 Solana keypairs across accounts', async () => {
    const a0 = await deriveSolanaKeypairFromMnemonic(STANDARD_BIP39_MNEMONIC, 0);
    const a0Repeat = await deriveSolanaKeypairFromMnemonic(STANDARD_BIP39_MNEMONIC, 0);
    const a1 = await deriveSolanaKeypairFromMnemonic(STANDARD_BIP39_MNEMONIC, 1);

    assert.equal(
      a0.keypair.publicKey.toBase58(),
      'HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk'
    );
    assert.equal(a0Repeat.keypair.publicKey.toBase58(), a0.keypair.publicKey.toBase58());
    assert.notEqual(a1.keypair.publicKey.toBase58(), a0.keypair.publicKey.toBase58());
    assert.equal(a0.derivationPath, "m/44'/501'/0'/0'");
  });

  test('rejects invalid BIP-39 mnemonic phrases', async () => {
    await assert.rejects(
      () => deriveSolanaKeypairFromMnemonic('not a valid solana mnemonic phrase')
    );
  });

  test('encrypts with AES-256-GCM + PBKDF2-SHA256 and rejects wrong passphrase or tampered ciphertext', async () => {
    const mnemonic = generateFreshBip39Mnemonic(128);
    const { keypair, derivationPath } = await deriveSolanaKeypairFromMnemonic(mnemonic, 0);
    const pubBase58 = keypair.publicKey.toBase58();
    const secretB64 = Buffer.from(keypair.secretKey).toString('base64');

    const record = await encryptVaultSecrets(
      { secretKey64Base64: secretB64, mnemonic },
      'mint-market-strong-passphrase',
      {
        publicKeyBase58: pubBase58,
        derivationPath,
        sourceKind: 'mnemonic',
      }
    );

    const unlocked = await decryptVaultSecrets(record, 'mint-market-strong-passphrase');
    assert.equal(unlocked.secretKey64Base64, secretB64);
    assert.equal(unlocked.mnemonic, mnemonic);

    await assert.rejects(() => decryptVaultSecrets(record, 'wrong-passphrase'));

    const tampered = {
      ...record,
      publicKeyBase58: Keypair.generate().publicKey.toBase58(),
    };
    await assert.rejects(
      () => decryptVaultSecrets(tampered, 'mint-market-strong-passphrase')
    );
  });

  test('parses Base58 and JSON secret keys safely and rejects invalid formats', () => {
    const kp = Keypair.generate();
    const b58 = bs58.encode(kp.secretKey);
    const jsonArr = JSON.stringify(Array.from(kp.secretKey));

    assert.equal(parseImportedSolanaSecret(b58).publicKey.toBase58(), kp.publicKey.toBase58());
    assert.equal(parseImportedSolanaSecret(jsonArr).publicKey.toBase58(), kp.publicKey.toBase58());
    assert.throws(() => parseImportedSolanaSecret('[1, 2, 3]'));
    assert.throws(() => parseImportedSolanaSecret('not-valid-base58!'));
  });
});
