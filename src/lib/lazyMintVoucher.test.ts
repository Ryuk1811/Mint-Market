import test from 'node:test';
import assert from 'node:assert/strict';
import * as ed25519 from '@noble/ed25519';
import { Keypair, LAMPORTS_PER_SOL } from '@solana/web3.js';
import bs58 from 'bs58';
import {
  buildSiwsStatement,
  serializeLazyMintVoucher,
  verifyCreatorVoucherSignature,
  verifyWalletMessageSignature,
  type LazyMintVoucher,
} from './lazyMintVoucher';
import { computeAtomicPriceSplit, resolveMainnetRpcUrl } from './solanaConfig';

test('resolveMainnetRpcUrl rejects devnet/testnet and enforces mainnet HTTPS', () => {
  assert.equal(resolveMainnetRpcUrl(), 'https://api.mainnet-beta.solana.com');
  assert.equal(
    resolveMainnetRpcUrl('https://mainnet.helius-rpc.com/?api-key=demo'),
    'https://mainnet.helius-rpc.com/?api-key=demo'
  );
  assert.throws(() => resolveMainnetRpcUrl('https://api.devnet.solana.com'));
  assert.throws(() => resolveMainnetRpcUrl('https://api.testnet.solana.com'));
});

test('computeAtomicPriceSplit splits SOL price into exact integer lamports', () => {
  const split = computeAtomicPriceSplit(2, 250, true);
  assert.equal(split.totalLamports, 2 * LAMPORTS_PER_SOL);
  assert.equal(split.marketplaceFeeLamports, Math.floor(2 * LAMPORTS_PER_SOL * 0.025));
  assert.equal(split.creatorPayoutLamports + split.marketplaceFeeLamports, split.totalLamports);
});

test('creator Ed25519 voucher signature verifies valid payload and rejects tampering/expiry', async () => {
  const creator = Keypair.generate();
  const secretSeed = creator.secretKey.slice(0, 32);

  const voucher: LazyMintVoucher = {
    version: 1,
    network: 'mainnet-beta',
    listingId: '550e8400-e29b-41d4-a716-446655440000',
    creator: creator.publicKey.toBase58(),
    metadataUri: 'https://assets.mintmarket.pages.dev/lazy-metadata/sample.json',
    name: 'Mint Prism #01',
    priceLamports: LAMPORTS_PER_SOL,
    royaltyBps: 500,
    nonce: 'nonce-1234567890abcdef',
    expiresAtUnix: 4_102_444_800,
  };

  const msgBytes = serializeLazyMintVoucher(voucher);
  const sigBytes = await ed25519.signAsync(msgBytes, secretSeed);
  const sigBase58 = bs58.encode(sigBytes);

  const validRes = await verifyCreatorVoucherSignature(voucher, sigBase58, 1_700_000_000);
  assert.equal(validRes.valid, true);

  // Price tampering invalidates Ed25519 signature
  const tampered = { ...voucher, priceLamports: 100 };
  const tamperedRes = await verifyCreatorVoucherSignature(tampered, sigBase58, 1_700_000_000);
  assert.equal(tamperedRes.valid, false);

  // Expired voucher fails check
  const expiredRes = await verifyCreatorVoucherSignature(voucher, sigBase58, 4_102_444_801);
  assert.equal(expiredRes.valid, false);
});

test('SIWS domain-bound statement verifies against wallet Ed25519 signature', async () => {
  const wallet = Keypair.generate();
  const statement = buildSiwsStatement({
    domain: 'mintmarket.pages.dev',
    address: wallet.publicKey.toBase58(),
    nonce: 'siws-nonce-987654321',
  });
  const sig = await ed25519.signAsync(
    new TextEncoder().encode(statement),
    wallet.secretKey.slice(0, 32)
  );
  const ok = await verifyWalletMessageSignature(
    wallet.publicKey.toBase58(),
    statement,
    bs58.encode(sig)
  );
  assert.equal(ok, true);
});
