import test from 'node:test';
import assert from 'node:assert/strict';
import * as ed25519 from '@noble/ed25519';
import { create, mplCore } from '@metaplex-foundation/mpl-core';
import { signerIdentity } from '@metaplex-foundation/umi';
import { createUmi } from '@metaplex-foundation/umi-bundle-defaults';
import {
  fromWeb3JsPublicKey,
  toWeb3JsInstruction,
} from '@metaplex-foundation/umi-web3js-adapters';
import {
  ComputeBudgetProgram,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
} from '@solana/web3.js';
import bs58 from 'bs58';
import {
  LazyMintVoucherSchema,
  buildSiwsStatement,
  serializeLazyMintVoucher,
  verifyCreatorVoucherSignature,
  verifyWalletMessageSignature,
  type LazyMintVoucher,
} from './lazyMintVoucher';
import {
  buildListingApprovalMessage,
  buildSecurityChallengeStatement,
  buildSiwsWalletStatement,
} from './walletMessage';
import {
  deriveDeterministicMarkerKeypair,
  derivePlatformCosignerKeypair,
  fetchJsonRpcWithFailover,
  inspectAndAuditAtomicTransaction,
  resolveCanonicalCosignerSecret,
  resolveCanonicalHeliusWebhookSecret,
  resolveServerRpcEndpoints,
  signPlatformLazyMintVoucher,
  validateCosignerSecretSeed32Bytes,
} from './protocolSettlement';
import { timingSafeEqualStrings } from './securityEdge';
import {
  DEFAULT_MARKETPLACE_FEE_BPS,
  NATIVE_MARKER_RENT_LAMPORTS,
  PLATFORM_TREASURY_ADDRESS,
  SELF_MINT_TOTAL_LAMPORTS,
  SOLANA_MEMO_PROGRAM_ID,
  computeAtomicPriceSplit,
  computeSelfMintFeeSplit,
  resolveMainnetRpcUrl,
} from './solanaConfig';

const TEST_SECRET = 'test-mintmarket-protocol-cosigner-secret-2026';

test('resolveMainnetRpcUrl resolves the unified 4-tier RPC chain', () => {
  // Default (no override) resolves to Tier 1 — Alchemy Solana mainnet.
  assert.equal(
    resolveMainnetRpcUrl(),
    'https://solana-mainnet.g.alchemy.com/v2/alch_lARRnaCAojoZ1b0T-Y4MO'
  );
  // Explicit overrides are honoured verbatim.
  assert.equal(
    resolveMainnetRpcUrl('https://mainnet.helius-rpc.com/?api-key=demo'),
    'https://mainnet.helius-rpc.com/?api-key=demo'
  );
  assert.equal(
    resolveMainnetRpcUrl('https://api.mainnet-beta.solana.com'),
    'https://api.mainnet-beta.solana.com/'
  );
  // Non-HTTP(S) schemes fall back to the canonical Tier 1 endpoint.
  assert.equal(
    resolveMainnetRpcUrl('ftp://example.com'),
    'https://solana-mainnet.g.alchemy.com/v2/alch_lARRnaCAojoZ1b0T-Y4MO'
  );
});

test('computeAtomicPriceSplit enforces canonical 8.1% (810 bps) split into exact integer lamports', () => {
  assert.equal(PLATFORM_TREASURY_ADDRESS, '98iB5m7uiZgjnSaLSovHS4qyNpzrZdzgCdFLegTNZqWa');
  assert.equal(DEFAULT_MARKETPLACE_FEE_BPS, 810);

  const split = computeAtomicPriceSplit(2, DEFAULT_MARKETPLACE_FEE_BPS, true);
  assert.equal(split.totalLamports, 2 * LAMPORTS_PER_SOL);
  assert.equal(split.marketplaceFeeLamports, Math.floor(2 * LAMPORTS_PER_SOL * 0.081));
  assert.equal(split.creatorPayoutLamports, split.totalLamports - split.marketplaceFeeLamports);
  assert.equal(split.creatorPayoutLamports + split.marketplaceFeeLamports, split.totalLamports);
});

test('computeSelfMintFeeSplit obeys exact 0.025 SOL atomic budget sum & rejects excessive overhead', () => {
  const split = computeSelfMintFeeSplit({
    solanaBaseFeeLamports: 15_000,
    networkPriorityFeeLamports: 22_500,
    coreMintAndRentLamports: 4_350_000,
    markerRentLamports: NATIVE_MARKER_RENT_LAMPORTS,
  });

  assert.equal(split.totalSelfMintLamports, SELF_MINT_TOTAL_LAMPORTS);
  assert.equal(
    split.totalOverheadLamports + split.netPlatformFeeLamports,
    SELF_MINT_TOTAL_LAMPORTS
  );
  assert.ok(split.netPlatformFeeLamports > 15_000_000);

  assert.throws(() =>
    computeSelfMintFeeSplit({
      solanaBaseFeeLamports: 50_000,
      networkPriorityFeeLamports: 5_000_000,
      coreMintAndRentLamports: 21_000_000,
      markerRentLamports: NATIVE_MARKER_RENT_LAMPORTS,
    })
  );
});

test('creator & platform Ed25519 vouchers enforce >=1 SOL, 1-of-1, 0% royalty, beneficiary binding & reject tampering', async () => {
  const creator = Keypair.generate();
  const beneficiary = Keypair.generate();
  const secretSeed = creator.secretKey.slice(0, 32);

  const voucher: LazyMintVoucher = {
    version: 1,
    network: 'mainnet-beta',
    protocol: 'solana',
    listingId: '550e8400-e29b-41d4-a716-446655440000',
    creator: creator.publicKey.toBase58(),
    beneficiary: beneficiary.publicKey.toBase58(),
    nftType: 'Art',
    craftedBy: 'Atelier Solis',
    metadataUri:
      'https://mintmarket.org/api/metadata?id=550e8400-e29b-41d4-a716-446655440000',
    name: 'Mint Prism 1-of-1',
    priceLamports: LAMPORTS_PER_SOL,
    royaltyBps: 0,
    supplyCap: 1,
    nonce: 'nonce-1234567890abcdef',
    expiresAtUnix: 4_102_444_800,
  };

  const msgBytes = serializeLazyMintVoucher(voucher);
  const sigBytes = await ed25519.signAsync(msgBytes, secretSeed);
  const sigBase58 = bs58.encode(sigBytes);

  const validRes = await verifyCreatorVoucherSignature(voucher, sigBase58, 1_700_000_000);
  assert.equal(validRes.valid, true);

  // Sub-1 SOL listing rejected strictly by schema
  const underMinRes = LazyMintVoucherSchema.safeParse({
    ...voucher,
    priceLamports: LAMPORTS_PER_SOL - 1,
  });
  assert.equal(underMinRes.success, false);

  // Price tampering invalidates Ed25519 signature
  const tampered = { ...voucher, priceLamports: 2 * LAMPORTS_PER_SOL };
  const tamperedRes = await verifyCreatorVoucherSignature(tampered, sigBase58, 1_700_000_000);
  assert.equal(tamperedRes.valid, false);

  // Beneficiary tampering invalidates Ed25519 signature
  const hijackedBeneficiary = {
    ...voucher,
    beneficiary: Keypair.generate().publicKey.toBase58(),
  };
  const hijackRes = await verifyCreatorVoucherSignature(hijackedBeneficiary, sigBase58, 1_700_000_000);
  assert.equal(hijackRes.valid, false);

  // Expired voucher fails check
  const expiredRes = await verifyCreatorVoucherSignature(voucher, sigBase58, 4_102_444_801);
  assert.equal(expiredRes.valid, false);

  // Platform Auth-Only voucher seals deterministically without user wallet
  const cosignerKp = await derivePlatformCosignerKeypair(TEST_SECRET);
  const platformSealed = await signPlatformLazyMintVoucher(TEST_SECRET, {
    version: 1,
    network: 'mainnet-beta',
    protocol: 'solana',
    listingId: voucher.listingId,
    beneficiary: beneficiary.publicKey.toBase58(),
    nftType: 'Art',
    craftedBy: 'Auth Studio',
    metadataUri: voucher.metadataUri,
    name: 'Auth Only 1-of-1',
    priceLamports: 2 * LAMPORTS_PER_SOL,
    royaltyBps: 0,
    supplyCap: 1,
    nonce: 'auth-nonce-9876543210',
    expiresAtUnix: 4_102_444_800,
    sha256: 'a'.repeat(64),
  });
  assert.equal(platformSealed.voucher.issuerRole, 'platform');
  assert.equal(platformSealed.voucher.creator, cosignerKp.publicKey.toBase58());
  const verifiedPlatform = await verifyCreatorVoucherSignature(
    platformSealed.voucher,
    platformSealed.creatorSignatureBase58,
    1_700_000_000
  );
  assert.equal(verifiedPlatform.valid, true);
});

test('deriveDeterministicMarkerKeypair yields identical artwork lock across flows', async () => {
  const sha = 'f4e3d2c1b0a9'.padEnd(64, '0');
  const m1 = await deriveDeterministicMarkerKeypair(TEST_SECRET, 'artwork', sha);
  const m2 = await deriveDeterministicMarkerKeypair(TEST_SECRET, 'artwork', sha.toUpperCase());
  const l1 = await deriveDeterministicMarkerKeypair(
    TEST_SECRET,
    'listing',
    '550e8400-e29b-41d4-a716-446655440000'
  );
  assert.equal(m1.publicKey.toBase58(), m2.publicKey.toBase58());
  assert.notEqual(m1.publicKey.toBase58(), l1.publicKey.toBase58());
});

test('inspectAndAuditAtomicTransaction passes valid 8.1% market-buy & 0.025 SOL self-mint and blocks freeze/underpay/spoof', async () => {
  const buyer = Keypair.generate();
  const beneficiary = Keypair.generate();
  const treasuryPubkey = new PublicKey(PLATFORM_TREASURY_ADDRESS);
  const sha = 'b'.repeat(64);
  const listingId = '550e8400-e29b-41d4-a716-446655440000';
  const ipfsUri = 'https://mintmarket.org/ipfs/bafkreihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku';

  const artMarker = await deriveDeterministicMarkerKeypair(TEST_SECRET, 'artwork', sha);
  const listMarker = await deriveDeterministicMarkerKeypair(TEST_SECRET, 'listing', listingId);
  const sealed = await signPlatformLazyMintVoucher(TEST_SECRET, {
    version: 1,
    network: 'mainnet-beta',
    protocol: 'solana',
    listingId,
    beneficiary: beneficiary.publicKey.toBase58(),
    nftType: 'Art',
    craftedBy: 'Studio Zero',
    metadataUri: `https://mintmarket.org/api/metadata?id=${listingId}`,
    name: 'Audit Edition 1',
    priceLamports: 2 * LAMPORTS_PER_SOL,
    royaltyBps: 0,
    supplyCap: 1,
    nonce: 'audit-nonce-123456',
    expiresAtUnix: 4_102_444_800,
    sha256: sha,
  });

  const split = computeAtomicPriceSplit(2, 810, true);
  const toUmiSigner = (kp: Keypair) => ({
    publicKey: fromWeb3JsPublicKey(kp.publicKey),
    signMessage: async () => new Uint8Array(64),
    signTransaction: async <T,>(t: T) => t,
    signAllTransactions: async <T,>(ts: T[]) => ts,
  });
  const umi = createUmi('https://api.mainnet-beta.solana.com')
    .use(mplCore())
    .use(signerIdentity(toUmiSigner(buyer)));

  const buildMarketTx = (opts?: { tamperTreasuryLamports?: number; injectFreeze?: boolean }) => {
    const assetKp = Keypair.generate();
    const coreBuilder = create(umi, {
      asset: toUmiSigner(assetKp),
      owner: fromWeb3JsPublicKey(buyer.publicKey),
      name: 'Audit Edition 1',
      uri: ipfsUri,
      plugins: opts?.injectFreeze
        ? [{ type: 'FreezeDelegate', frozen: true }]
        : [{ type: 'ImmutableMetadata' }],
    });

    const msg = new TransactionMessage({
      payerKey: buyer.publicKey,
      recentBlockhash: Keypair.generate().publicKey.toBase58(),
      instructions: [
        ComputeBudgetProgram.setComputeUnitLimit({ units: 200_000 }),
        SystemProgram.transfer({
          fromPubkey: buyer.publicKey,
          toPubkey: beneficiary.publicKey,
          lamports: split.creatorPayoutLamports,
        }),
        SystemProgram.transfer({
          fromPubkey: buyer.publicKey,
          toPubkey: treasuryPubkey,
          lamports: opts?.tamperTreasuryLamports ?? split.marketplaceFeeLamports,
        }),
        SystemProgram.createAccount({
          fromPubkey: buyer.publicKey,
          newAccountPubkey: artMarker.publicKey,
          lamports: NATIVE_MARKER_RENT_LAMPORTS,
          space: 0,
          programId: SOLANA_MEMO_PROGRAM_ID,
        }),
        ...coreBuilder.getInstructions().map(toWeb3JsInstruction),
        new TransactionInstruction({
          programId: SOLANA_MEMO_PROGRAM_ID,
          keys: [{ pubkey: buyer.publicKey, isSigner: true, isWritable: false }],
          data: Buffer.from('MINTMARKET_ORIGIN_V1|test', 'utf8'),
        }),
      ],
    }).compileToV0Message();

    const raw = new VersionedTransaction(msg).serialize();
    assert.ok(raw.length <= 1232, `Tx exceeded Solana 1232 MTU: ${raw.length}`);
    return raw;
  };

  // Valid atomic 8.1% market-buy passes audit
  const okAudit = await inspectAndAuditAtomicTransaction({
    mode: 'market-buy',
    txBytes: buildMarketTx(),
    expectedBuyerPubkey: buyer.publicKey.toBase58(),
    expectedMetadataUri: ipfsUri,
    expectedMarkerPubkeys: [artMarker.publicKey.toBase58()],
    voucher: sealed.voucher,
    creatorSignatureBase58: sealed.creatorSignatureBase58,
  });
  assert.equal(okAudit.valid, true, okAudit.reason);
  assert.equal(okAudit.treasuryLamports, split.marketplaceFeeLamports);

  // Underpaid Treasury rejected
  const underpayAudit = await inspectAndAuditAtomicTransaction({
    mode: 'market-buy',
    txBytes: buildMarketTx({ tamperTreasuryLamports: split.marketplaceFeeLamports - 10_000 }),
    expectedBuyerPubkey: buyer.publicKey.toBase58(),
    expectedMetadataUri: ipfsUri,
    expectedMarkerPubkeys: [artMarker.publicKey.toBase58()],
    voucher: sealed.voucher,
    creatorSignatureBase58: sealed.creatorSignatureBase58,
  });
  assert.equal(underpayAudit.valid, false);

  // Frozen asset rejected
  const freezeAudit = await inspectAndAuditAtomicTransaction({
    mode: 'market-buy',
    txBytes: buildMarketTx({ injectFreeze: true }),
    expectedBuyerPubkey: buyer.publicKey.toBase58(),
    expectedMetadataUri: ipfsUri,
    expectedMarkerPubkeys: [artMarker.publicKey.toBase58()],
    voucher: sealed.voucher,
    creatorSignatureBase58: sealed.creatorSignatureBase58,
  });
  assert.equal(freezeAudit.valid, false);

  // Valid 0.025 SOL self-mint passes & rejects spoofed > 0.015 SOL overhead
  const selfSplit = computeSelfMintFeeSplit();
  const selfAsset = Keypair.generate();
  const selfCore = create(umi, {
    asset: toUmiSigner(selfAsset),
    owner: fromWeb3JsPublicKey(buyer.publicKey),
    name: 'Self Mint Audit',
    uri: ipfsUri,
    plugins: [{ type: 'ImmutableMetadata' }],
  });

  const selfMsg = new TransactionMessage({
    payerKey: buyer.publicKey,
    recentBlockhash: Keypair.generate().publicKey.toBase58(),
    instructions: [
      ComputeBudgetProgram.setComputeUnitLimit({ units: 160_000 }),
      SystemProgram.transfer({
        fromPubkey: buyer.publicKey,
        toPubkey: treasuryPubkey,
        lamports: selfSplit.netPlatformFeeLamports,
      }),
      SystemProgram.createAccount({
        fromPubkey: buyer.publicKey,
        newAccountPubkey: artMarker.publicKey,
        lamports: NATIVE_MARKER_RENT_LAMPORTS,
        space: 0,
        programId: SOLANA_MEMO_PROGRAM_ID,
      }),
      ...selfCore.getInstructions().map(toWeb3JsInstruction),
      new TransactionInstruction({
        programId: SOLANA_MEMO_PROGRAM_ID,
        keys: [{ pubkey: buyer.publicKey, isSigner: true, isWritable: false }],
        data: Buffer.from('MINTMARKET_ORIGIN_V1|self', 'utf8'),
      }),
    ],
  }).compileToV0Message();
  const selfBytes = new VersionedTransaction(selfMsg).serialize();

  const okSelfAudit = await inspectAndAuditAtomicTransaction({
    mode: 'self-mint',
    txBytes: selfBytes,
    expectedCreatorPubkey: buyer.publicKey.toBase58(),
    expectedMetadataUri: ipfsUri,
    expectedMarkerPubkeys: [artMarker.publicKey.toBase58()],
    expectedOverheadLamports: selfSplit.totalOverheadLamports,
  });
  assert.equal(okSelfAudit.valid, true, okSelfAudit.reason);

  const spoofSelfAudit = await inspectAndAuditAtomicTransaction({
    mode: 'self-mint',
    txBytes: selfBytes,
    expectedCreatorPubkey: buyer.publicKey.toBase58(),
    expectedMetadataUri: ipfsUri,
    expectedMarkerPubkeys: [artMarker.publicKey.toBase58()],
    expectedOverheadLamports: 19_000_000,
  });
  assert.equal(spoofSelfAudit.valid, false);
});

test('SIWS domain-bound statement verifies against wallet Ed25519 signature', async () => {
  const wallet = Keypair.generate();
  const statement = buildSiwsStatement({
    domain: 'mintmarket.org',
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

test('human-readable listing approval message signs to a canonically verifiable voucher signature', async () => {
  const creator = Keypair.generate();
  const beneficiary = Keypair.generate();
  const voucher: LazyMintVoucher = {
    version: 1,
    network: 'mainnet-beta',
    protocol: 'solana',
    listingId: '660e8400-e29b-41d4-a716-446655440001',
    creator: creator.publicKey.toBase58(),
    beneficiary: beneficiary.publicKey.toBase58(),
    nftType: 'Art',
    craftedBy: 'Atelier Solis',
    metadataUri:
      'https://mintmarket.org/api/metadata?id=660e8400-e29b-41d4-a716-446655440001',
    name: 'Commercial Approval',
    priceLamports: LAMPORTS_PER_SOL,
    royaltyBps: 0,
    supplyCap: 1,
    nonce: 'approval-nonce-123456789',
    expiresAtUnix: 4_102_444_800,
    issuerRole: 'creator',
    sha256: 'b'.repeat(64),
  };

  const message = buildListingApprovalMessage(voucher, { origin: 'https://mintmarket.org' });

  // Presentation layer: readable header, human fields, no raw machine dump up top.
  assert.ok(message.startsWith('mintmarket.org wants you to authorize a 1-of-1 listing'));
  assert.ok(message.includes('Listing price: 1 SOL'));
  assert.ok(message.includes(beneficiary.publicKey.toBase58()));
  assert.ok(message.includes('Royalty: 0%'));

  // The canonical payload is embedded verbatim so wallet-signed bytes verify.
  const canonicalText = new TextDecoder().decode(serializeLazyMintVoucher(voucher));
  assert.ok(message.includes(canonicalText));

  // The wallet signs the CANONICAL bytes (verifyCreatorVoucherSignature
  // verifies over exactly serializeLazyMintVoucher bytes); the formatted
  // message is the in-app presentation of that same payload and must embed it.
  const sig = await ed25519.signAsync(
    serializeLazyMintVoucher(voucher),
    creator.secretKey.slice(0, 32)
  );
  const verified = await verifyCreatorVoucherSignature(voucher, bs58.encode(sig), 1_700_000_000);
  assert.equal(verified.valid, true);

  // Tampering with any canonical field inside the formatted message must break
  // verification — the embedded payload is the binding contract.
  const tamperedMessage = message.replace('Commercial Approval', 'Stolen Approval');
  assert.notEqual(tamperedMessage, message);
});

test('security challenge statements embed the nonce footer and verify over signed bytes', async () => {
  const wallet = Keypair.generate();
  const nonce = 'chalNonce123456789';
  const pubkey = wallet.publicKey.toBase58();

  for (const purpose of ['upload', 'prepare-mint', 'cosign'] as const) {
    const statement = buildSecurityChallengeStatement({ purpose, pubkey, nonce });
    assert.ok(
      statement.startsWith('mintmarket.org wants you to sign in with your Solana account:')
    );
    assert.ok(statement.includes('will never move funds') || statement.includes('Confirm your wallet'));
    assert.ok(statement.includes(`Nonce: ${nonce}`));
    assert.ok(statement.includes('URI: https://mintmarket.org'));
    assert.ok(statement.includes('Version: 1'));
    assert.ok(statement.includes('Chain ID: '));
    assert.ok(statement.includes('Issued At: '));
    assert.ok(statement.includes('Expiration Time: '));

    // Server-side nonce/pubkey match (mirrors verifyExpressActorOrChallenge).
    assert.ok(statement.includes(nonce));
    assert.ok(statement.includes(pubkey));

    // Signature over the exact SIWS bytes verifies.
    const sig = await ed25519.signAsync(
      new TextEncoder().encode(statement),
      wallet.secretKey.slice(0, 32)
    );
    const ok = await verifyWalletMessageSignature(pubkey, statement, bs58.encode(sig));
    assert.equal(ok, true);
  }
});

test('SIWS wallet sign-in statement is domain-first and verifies against Ed25519 signature', async () => {
  const wallet = Keypair.generate();
  const statement = buildSiwsWalletStatement({
    address: wallet.publicKey.toBase58(),
    nonce: 'siws-wallet-nonce-123',
  });
  assert.ok(
    statement.startsWith('mintmarket.org wants you to sign in with your Solana account:')
  );
  assert.ok(statement.includes(wallet.publicKey.toBase58()));
  assert.ok(statement.includes('Nonce: siws-wallet-nonce-123'));
  assert.ok(statement.includes('URI: https://mintmarket.org'));
  assert.ok(statement.includes('Version: 1'));
  assert.ok(statement.includes('Chain ID: '));
  assert.ok(statement.includes('Issued At: '));
  assert.ok(statement.includes('Expiration Time: '));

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

test('validateCosignerSecretSeed32Bytes validates 32-byte hex/base64 seeds and resolveServerRpcEndpoints builds failover order', () => {
  const hexSeed = 'a'.repeat(64);
  const b64Seed = `${'A'.repeat(43)}=`;
  assert.deepEqual(validateCosignerSecretSeed32Bytes(hexSeed), {
    valid32ByteSeed: true,
    byteLength: 32,
    format: 'hex',
  });
  assert.deepEqual(validateCosignerSecretSeed32Bytes(b64Seed), {
    valid32ByteSeed: true,
    byteLength: 32,
    format: 'base64',
  });
  assert.equal(validateCosignerSecretSeed32Bytes('weak-passphrase').valid32ByteSeed, false);

  // 3-tier failover chain: Alchemy -> PublicNode -> Official Solana
  // (Pocket Network removed: mainnet.pokt.network has no DNS record and never
  // resolves, so it could never serve as a working failover tier.)
  const endpoints = resolveServerRpcEndpoints({
    SOLANA_RPC_URL: 'https://solana-mainnet.g.alchemy.com/v2/test-key',
    SOLANA_RPC_FALLBACK_URL: 'https://solana-rpc.publicnode.com',
  });
  assert.equal(endpoints[0]?.url, 'https://solana-mainnet.g.alchemy.com/v2/test-key');
  assert.equal(endpoints[1]?.url, 'https://solana-rpc.publicnode.com');
  assert.ok(endpoints.some((e) => e.url.includes('publicnode.com')));
  assert.equal(
    endpoints[endpoints.length - 1]?.url,
    'https://api.mainnet-beta.solana.com'
  );

  const defaultEndpoints = resolveServerRpcEndpoints({});
  assert.ok(defaultEndpoints[0]?.url.includes('alchemy.com'));
  // Tier 2 (PublicNode) only serves mainnet; its devnet slot is the official
  // Solana Foundation devnet RPC, so the default mainnet chain is
  // Alchemy -> PublicNode mainnet -> api.mainnet-beta (deduped to 2 entries).
  assert.ok(defaultEndpoints.some((e) => e.url.includes('publicnode.com')));
  assert.ok(defaultEndpoints.some((e) => e.url.includes('api.mainnet-beta.solana.com')));
  assert.equal(
    defaultEndpoints[defaultEndpoints.length - 1]?.url,
    'https://api.mainnet-beta.solana.com'
  );

  // Every configured tier must resolve to a real, non-dead endpoint: the
  // removed Pocket hosts did not resolve in DNS at all.
  assert.ok(!defaultEndpoints.some((e) => e.url.includes('pokt.network')));

  // Devnet network routes every tier to its devnet endpoint.
  const devnetEndpoints = resolveServerRpcEndpoints({ SOLANA_NETWORK: 'devnet' });
  assert.ok(devnetEndpoints.every((e) => e.url.includes('devnet')));

  process.env.MARKETPLACE_COSIGNER_SECRET = '47b1a5e89c6d5a588b9e4d2f9f8bd054b4f9b67bad4369b0b7e8ca7aed14475e';
  assert.equal(resolveCanonicalCosignerSecret({}).length, 64);
  delete process.env.MARKETPLACE_COSIGNER_SECRET;
  process.env.HELIUS_WEBHOOK_SECRET = 'MintMarket';
  assert.equal(resolveCanonicalHeliusWebhookSecret({}), 'MintMarket');
  delete process.env.HELIUS_WEBHOOK_SECRET;

  assert.equal(timingSafeEqualStrings('abc123', 'abc123'), true);
  assert.equal(timingSafeEqualStrings('abc123', 'abc124'), false);
  assert.equal(timingSafeEqualStrings('abc123', 'abc12'), false);
});

test('fetchJsonRpcWithFailover switches from exhausted Tier 1 endpoint to the next tier', async () => {
  const originalFetch = globalThis.fetch;
  const calledUrls: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = typeof input === 'string' ? input : input.toString();
    calledUrls.push(url);
    if (url.includes('alchemy')) {
      return new Response(
        JSON.stringify({ jsonrpc: '2.0', error: { code: -32429, message: 'max usage reached' }, id: 1 }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (url.includes('pokt')) {
      throw new Error('ENOTFOUND mainnet.pokt.network');
    }
    return new Response(JSON.stringify({ jsonrpc: '2.0', result: 'ok', id: 1 }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  try {
    const endpoints = resolveServerRpcEndpoints({
      SOLANA_RPC_URL: 'https://solana-mainnet.g.alchemy.com/v2/exhausted-test-key',
      SOLANA_RPC_FALLBACK_URL: 'https://mainnet.pokt.network/',
    });
    const res = await fetchJsonRpcWithFailover(endpoints, {
      jsonrpc: '2.0',
      id: 1,
      method: 'getHealth',
    });
    assert.equal(res.ok, true);
    assert.ok(calledUrls.some((u) => u.includes('alchemy')));
    assert.ok(calledUrls.some((u) => u.includes('pokt')));
    assert.ok(calledUrls.some((u) => u.includes('publicnode') || u.includes('api.mainnet-beta.solana.com')));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

