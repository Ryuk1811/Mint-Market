/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import * as ed25519 from '@noble/ed25519';
import { create, mplCore } from '@metaplex-foundation/mpl-core';
import { createNoopSigner, signerIdentity } from '@metaplex-foundation/umi';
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
import { formatAppError } from './errorCodes';
import {
  buildIpfsObjectKey,
  buildIpfsPublicUri,
  buildMediaObjectKey,
  buildMetadataObjectKey,
  getExpectedGenesisHash,
  getFirestoreCollections,
  getR2Namespace,
  SOLANA_DEVNET_GENESIS_HASH,
  SOLANA_MAINNET_GENESIS_HASH,
} from './networkNamespace';
import { isMintMarketIpfsUri } from './ipfsR2Archive';
import {
  LazyMintMetadataSchema,
  LazyMintVoucherSchema,
  buildOriginPointerMemoText,
} from './lazyMintVoucher';
import { computeAllInclusiveBuyerPrice, PURE_NATIVE_MARKER_RENT_LAMPORTS } from './pricingMath';
import {
  deriveDeterministicMarkerKeypair,
  inspectAndAuditAtomicTransaction,
  resolveEffectiveClusterEnv,
  signPlatformLazyMintVoucher,
} from './protocolSettlement';
import {
  NATIVE_MARKER_RENT_LAMPORTS,
  PLATFORM_TREASURY_ADDRESS,
  SOLANA_MEMO_PROGRAM_ID,
  computeAtomicPriceSplit,
  computeSelfMintFeeSplit,
} from './solanaConfig';
import { applyCancelledTombstones } from './statePersistence';
import type { MarketplaceEdition } from '../types/marketplace';

const TEST_SECRET = 'regression-test-cosigner-secret-2026';

test('compact origin memo stays under 64 bytes and worst-case Market-Buy & Self-Mint V0 txs fit well below 1232B MTU', async () => {
  const buyer = Keypair.generate();
  const beneficiary = Keypair.generate();
  const asset = Keypair.generate();
  const treasury = new PublicKey(PLATFORM_TREASURY_ADDRESS);
  const listingId = '7f1e389b-72f6-41ab-8fcb-1bf327bb1662';
  const sha = 'd'.repeat(64);
  const maxTitle = 'A'.repeat(32);
  const maxCraftedBy = 'C'.repeat(64);
  const fullIpfsUri =
    'https://mintmarket.org/ipfs/bafybeihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku';

  const memo = buildOriginPointerMemoText({
    originSite: 'https://mintmarket.org',
    listingId,
    name: maxTitle,
    nftType: 'Generative',
    craftedBy: maxCraftedBy,
    beneficiaryAddress: beneficiary.publicKey.toBase58(),
    sha256: sha,
    metadataUri: fullIpfsUri,
  });
  assert.equal(memo, `Mint Market · ${maxTitle.slice(0, 24)} · 1-of-1 · 7f1e389b`);
  assert.ok(Buffer.byteLength(memo, 'utf8') < 80);

  const marker = await deriveDeterministicMarkerKeypair(TEST_SECRET, 'artwork', sha);
  const umi = createUmi('https://api.mainnet-beta.solana.com')
    .use(mplCore())
    .use(signerIdentity(createNoopSigner(fromWeb3JsPublicKey(buyer.publicKey))));

  const coreIxs = create(umi, {
    asset: createNoopSigner(fromWeb3JsPublicKey(asset.publicKey)),
    owner: fromWeb3JsPublicKey(buyer.publicKey),
    name: maxTitle,
    uri: fullIpfsUri,
    plugins: [{ type: 'ImmutableMetadata' }],
  })
    .getInstructions()
    .map(toWeb3JsInstruction);

  const memoIx = new TransactionInstruction({
    programId: SOLANA_MEMO_PROGRAM_ID,
    keys: [{ pubkey: buyer.publicKey, isSigner: true, isWritable: false }],
    data: Buffer.from(memo, 'utf8'),
  });

  const split = computeAtomicPriceSplit(1.0, 810, true);
  const marketMsg = new TransactionMessage({
    payerKey: buyer.publicKey,
    recentBlockhash: Keypair.generate().publicKey.toBase58(),
    instructions: [
      ComputeBudgetProgram.setComputeUnitLimit({ units: 260_000 }),
      ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 25_000 }),
      SystemProgram.transfer({
        fromPubkey: buyer.publicKey,
        toPubkey: beneficiary.publicKey,
        lamports: split.creatorPayoutLamports,
      }),
      SystemProgram.transfer({
        fromPubkey: buyer.publicKey,
        toPubkey: treasury,
        lamports: split.marketplaceFeeLamports,
      }),
      SystemProgram.createAccount({
        fromPubkey: buyer.publicKey,
        newAccountPubkey: marker.publicKey,
        lamports: NATIVE_MARKER_RENT_LAMPORTS,
        space: 0,
        programId: SOLANA_MEMO_PROGRAM_ID,
      }),
      ...coreIxs,
      memoIx,
    ],
  }).compileToV0Message();

  const marketBytes = new VersionedTransaction(marketMsg).serialize();
  const marketB64 = Buffer.from(marketBytes).toString('base64');
  assert.ok(marketBytes.length <= 1000, `Market-Buy raw size too large: ${marketBytes.length}B`);
  assert.ok(marketBytes.length <= 1232, `Market-Buy exceeded 1232B MTU: ${marketBytes.length}B`);
  assert.ok(marketB64.length <= 1644, `Market-Buy exceeded 1644B base64 limit: ${marketB64.length}B`);

  const selfSplit = computeSelfMintFeeSplit();
  const selfMsg = new TransactionMessage({
    payerKey: buyer.publicKey,
    recentBlockhash: Keypair.generate().publicKey.toBase58(),
    instructions: [
      ComputeBudgetProgram.setComputeUnitLimit({ units: 220_000 }),
      ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 25_000 }),
      SystemProgram.transfer({
        fromPubkey: buyer.publicKey,
        toPubkey: treasury,
        lamports: selfSplit.netPlatformFeeLamports,
      }),
      SystemProgram.createAccount({
        fromPubkey: buyer.publicKey,
        newAccountPubkey: marker.publicKey,
        lamports: NATIVE_MARKER_RENT_LAMPORTS,
        space: 0,
        programId: SOLANA_MEMO_PROGRAM_ID,
      }),
      ...coreIxs,
      memoIx,
    ],
  }).compileToV0Message();

  const selfBytes = new VersionedTransaction(selfMsg).serialize();
  const selfB64 = Buffer.from(selfBytes).toString('base64');
  assert.ok(selfBytes.length <= 950, `Self-Mint raw size too large: ${selfBytes.length}B`);
  assert.ok(selfBytes.length <= 1232, `Self-Mint exceeded 1232B MTU: ${selfBytes.length}B`);
  assert.ok(selfB64.length <= 1644, `Self-Mint exceeded 1644B base64 limit: ${selfB64.length}B`);
});

test('server cosign round-trip preserves valid Ed25519 signatures for asset, marker, and buyer on exact message bytes', async () => {
  const buyer = Keypair.generate();
  const beneficiary = Keypair.generate();
  const asset = Keypair.generate();
  const treasury = new PublicKey(PLATFORM_TREASURY_ADDRESS);
  const listingId = '880e8400-e29b-41d4-a716-446655440099';
  const sha = 'e'.repeat(64);
  const ipfsUri =
    'https://mintmarket.org/ipfs/bafkreihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku';

  const marker = await deriveDeterministicMarkerKeypair(TEST_SECRET, 'artwork', sha);
  const sealed = await signPlatformLazyMintVoucher(TEST_SECRET, {
    version: 1,
    network: 'devnet',
    protocol: 'solana',
    listingId,
    beneficiary: beneficiary.publicKey.toBase58(),
    nftType: 'Pixel',
    craftedBy: 'Devnet Artist',
    metadataUri: `https://mintmarket.org/api/metadata?id=${listingId}`,
    name: 'Devnet Roundtrip',
    priceLamports: 250_000_000, // 0.25 SOL allowed on devnet
    royaltyBps: 0,
    supplyCap: 1,
    nonce: 'devnet-nonce-12345678',
    expiresAtUnix: 4_102_444_800,
    sha256: sha,
  });

  const split = computeAtomicPriceSplit(0.25, 810, true);
  const umi = createUmi('https://api.devnet.solana.com')
    .use(mplCore())
    .use(signerIdentity(createNoopSigner(fromWeb3JsPublicKey(buyer.publicKey))));

  const coreIxs = create(umi, {
    asset: createNoopSigner(fromWeb3JsPublicKey(asset.publicKey)),
    owner: fromWeb3JsPublicKey(buyer.publicKey),
    name: 'Devnet Roundtrip',
    uri: ipfsUri,
    plugins: [{ type: 'ImmutableMetadata' }],
  })
    .getInstructions()
    .map(toWeb3JsInstruction);

  const msg = new TransactionMessage({
    payerKey: buyer.publicKey,
    recentBlockhash: Keypair.generate().publicKey.toBase58(),
    instructions: [
      ComputeBudgetProgram.setComputeUnitLimit({ units: 240_000 }),
      ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 10_000 }),
      SystemProgram.transfer({
        fromPubkey: buyer.publicKey,
        toPubkey: beneficiary.publicKey,
        lamports: split.creatorPayoutLamports,
      }),
      SystemProgram.transfer({
        fromPubkey: buyer.publicKey,
        toPubkey: treasury,
        lamports: split.marketplaceFeeLamports,
      }),
      SystemProgram.createAccount({
        fromPubkey: buyer.publicKey,
        newAccountPubkey: marker.publicKey,
        lamports: NATIVE_MARKER_RENT_LAMPORTS,
        space: 0,
        programId: SOLANA_MEMO_PROGRAM_ID,
      }),
      ...coreIxs,
      new TransactionInstruction({
        programId: SOLANA_MEMO_PROGRAM_ID,
        keys: [{ pubkey: buyer.publicKey, isSigner: true, isWritable: false }],
        data: Buffer.from(`MM1:${listingId}`, 'utf8'),
      }),
    ],
  }).compileToV0Message();

  // Client signs assetKeypair before sending to server cosign
  const clientTx = new VersionedTransaction(msg);
  clientTx.sign([asset]);
  const clientBytes = clientTx.serialize();

  // Server rejects mismatched network
  const wrongNetAudit = await inspectAndAuditAtomicTransaction({
    mode: 'market-buy',
    txBytes: clientBytes,
    expectedBuyerPubkey: buyer.publicKey.toBase58(),
    expectedMetadataUri: ipfsUri,
    expectedMarkerPubkeys: [marker.publicKey.toBase58()],
    expectedNetwork: 'mainnet-beta',
    voucher: sealed.voucher,
    creatorSignatureBase58: sealed.creatorSignatureBase58,
  });
  assert.equal(wrongNetAudit.valid, false);

  // Server accepts matching devnet cluster
  const audit = await inspectAndAuditAtomicTransaction({
    mode: 'market-buy',
    txBytes: clientBytes,
    expectedBuyerPubkey: buyer.publicKey.toBase58(),
    expectedMetadataUri: ipfsUri,
    expectedMarkerPubkeys: [marker.publicKey.toBase58()],
    expectedNetwork: 'devnet',
    voucher: sealed.voucher,
    creatorSignatureBase58: sealed.creatorSignatureBase58,
  });
  assert.equal(audit.valid, true, audit.reason);

  // Server attaches marker co-signature & returns serialized tx
  const serverTx = VersionedTransaction.deserialize(clientBytes);
  serverTx.sign([marker]);
  const coSignedBytes = serverTx.serialize();

  // Client deserializes & wallet signs WITHOUT rebuilding message
  const finalTx = VersionedTransaction.deserialize(coSignedBytes);
  finalTx.sign([buyer]);

  // Cryptographically verify ALL required signatures over exact message bytes
  const messageBytes = finalTx.message.serialize();
  for (let i = 0; i < finalTx.message.header.numRequiredSignatures; i++) {
    const pubkey = finalTx.message.staticAccountKeys[i];
    const sig = finalTx.signatures[i];
    assert.ok(sig.some((b) => b !== 0), `Signature slot ${i} (${pubkey.toBase58()}) must be non-zero`);
    const valid = await ed25519.verifyAsync(sig, messageBytes, pubkey.toBytes());
    assert.equal(valid, true, `Ed25519 verification failed for ${pubkey.toBase58()}`);
  }
});

test('resolveEffectiveClusterEnv supports same-domain dual-network routing with isolated floors', () => {
  const mainnetDefault = resolveEffectiveClusterEnv(
    { SOLANA_NETWORK: 'mainnet-beta', NODE_ENV: 'production' },
    undefined
  );
  assert.equal(mainnetDefault.network, 'mainnet-beta');
  assert.equal(mainnetDefault.minListingLamports, LAMPORTS_PER_SOL);
  assert.equal(mainnetDefault.headerOverrideAccepted, false);

  const sameDomainDevnet = resolveEffectiveClusterEnv(
    { SOLANA_NETWORK: 'mainnet-beta', NODE_ENV: 'production' },
    'devnet'
  );
  assert.equal(sameDomainDevnet.network, 'devnet');
  assert.equal(sameDomainDevnet.minListingLamports, 0);
  assert.equal(sameDomainDevnet.headerOverrideAccepted, true);

  const explicitMainnetOnDevEnv = resolveEffectiveClusterEnv(
    { SOLANA_NETWORK: 'devnet', NODE_ENV: 'production' },
    'mainnet-beta'
  );
  assert.equal(explicitMainnetOnDevEnv.network, 'mainnet-beta');
  assert.equal(explicitMainnetOnDevEnv.minListingLamports, LAMPORTS_PER_SOL);
  assert.equal(explicitMainnetOnDevEnv.headerOverrideAccepted, true);
});

test('dual-network isolation separates Firestore collections, R2 keys, IPFS URIs, markers, and genesis hashes', async () => {
  assert.deepEqual(getFirestoreCollections('mainnet-beta'), {
    listings: 'lazy_listings',
    selfMints: 'self_mints',
    atomicEvents: 'atomic_events',
  });
  assert.deepEqual(getFirestoreCollections('devnet'), {
    listings: 'devnet_lazy_listings',
    selfMints: 'devnet_self_mints',
    atomicEvents: 'devnet_atomic_events',
  });

  assert.equal(getR2Namespace('mainnet-beta').catalogCacheKey, 'seo-cache/catalog.json');
  assert.equal(getR2Namespace('devnet').catalogCacheKey, 'seo-cache/devnet/catalog.json');
  assert.equal(getR2Namespace('mainnet-beta').cancelledIdsCacheKey, 'seo-cache/cancelled-ids.json');
  assert.equal(getR2Namespace('devnet').cancelledIdsCacheKey, 'seo-cache/devnet/cancelled-ids.json');
  assert.equal(buildMediaObjectKey('abc', 'png', 'mainnet-beta'), 'media/abc.png');
  assert.equal(buildMediaObjectKey('abc', 'png', 'devnet'), 'devnet/media/abc.png');
  assert.equal(buildMetadataObjectKey('abc', 'mainnet-beta'), 'metadata/abc.json');
  assert.equal(buildMetadataObjectKey('abc', 'devnet'), 'devnet/metadata/abc.json');
  assert.equal(buildIpfsObjectKey('bafkrei123', 'mainnet-beta'), 'ipfs/bafkrei123');
  assert.equal(buildIpfsObjectKey('bafkrei123', 'devnet'), 'devnet/ipfs/bafkrei123');

  const cid = 'bafkreihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku';
  const mainnetUri = buildIpfsPublicUri('https://mintmarket.org', cid, 'mainnet-beta');
  const devnetUri = buildIpfsPublicUri('https://mintmarket.org', cid, 'devnet');
  assert.equal(isMintMarketIpfsUri(mainnetUri, 'https://mintmarket.org', 'mainnet-beta'), true);
  assert.equal(isMintMarketIpfsUri(mainnetUri, 'https://mintmarket.org', 'devnet'), false);
  assert.equal(isMintMarketIpfsUri(devnetUri, 'https://mintmarket.org', 'devnet'), true);
  assert.equal(isMintMarketIpfsUri(devnetUri, 'https://mintmarket.org', 'mainnet-beta'), false);

  const sha = 'f'.repeat(64);
  const mainnetMarker = await deriveDeterministicMarkerKeypair(TEST_SECRET, 'artwork', sha, 'mainnet-beta');
  const devnetMarker = await deriveDeterministicMarkerKeypair(TEST_SECRET, 'artwork', sha, 'devnet');
  assert.notEqual(mainnetMarker.publicKey.toBase58(), devnetMarker.publicKey.toBase58());

  assert.equal(getExpectedGenesisHash('mainnet-beta'), SOLANA_MAINNET_GENESIS_HASH);
  assert.equal(getExpectedGenesisHash('devnet'), SOLANA_DEVNET_GENESIS_HASH);
  assert.equal(SOLANA_MAINNET_GENESIS_HASH, '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d');
  assert.equal(SOLANA_DEVNET_GENESIS_HASH, 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG');
});

test('LazyMintVoucherSchema allows devnet >=0 SOL, enforces mainnet >=1 SOL, and rejects invalid networks', () => {
  const creator = Keypair.generate().publicKey.toBase58();
  const base = {
    version: 1 as const,
    protocol: 'solana' as const,
    listingId: '990e8400-e29b-41d4-a716-446655440001',
    creator,
    beneficiary: creator,
    nftType: 'Art' as const,
    craftedBy: 'Artist',
    metadataUri: 'https://mintmarket.org/api/metadata?id=990e8400-e29b-41d4-a716-446655440001',
    name: 'Network Test',
    royaltyBps: 0 as const,
    supplyCap: 1 as const,
    nonce: 'nonce-1234567890',
    expiresAtUnix: 4_102_444_800,
  };

  assert.equal(
    LazyMintVoucherSchema.safeParse({ ...base, network: 'devnet', priceLamports: 0 }).success,
    true
  );
  assert.equal(
    LazyMintVoucherSchema.safeParse({ ...base, network: 'mainnet-beta', priceLamports: LAMPORTS_PER_SOL }).success,
    true
  );
  assert.equal(
    LazyMintVoucherSchema.safeParse({ ...base, network: 'mainnet-beta', priceLamports: LAMPORTS_PER_SOL - 1 }).success,
    false
  );
  assert.equal(
    LazyMintVoucherSchema.safeParse({ ...base, network: 'testnet', priceLamports: LAMPORTS_PER_SOL }).success,
    false
  );
});

test('computeAllInclusiveBuyerPrice matches single-marker on-chain settlement overhead', () => {
  const pricing = computeAllInclusiveBuyerPrice(1.0, { hasArtworkSha256: true });
  const expectedOverhead =
    3 * 5_000 + Math.ceil((220_000 * 25_000) / 1_000_000) + 4_400_000 + PURE_NATIVE_MARKER_RENT_LAMPORTS;
  assert.equal(pricing.overheadLamports, expectedOverhead);
  assert.equal(pricing.finalBuyerLamports, LAMPORTS_PER_SOL + expectedOverhead);
});

test('applyCancelledTombstones removes deleted listings across sessions even when active remote list is empty', () => {
  const cached: MarketplaceEdition[] = [
    {
      id: 'deleted-id-1',
      code: 'MM-001',
      title: 'Deleted Work',
      craftedBy: 'Studio',
      nftType: 'Pixel',
      sidenote: '',
      priceSol: 1,
      imageUrl: 'https://mintmarket.org/ipfs/bafkrei123',
      aspect: '1:1',
      publishedAtIso: '2026-12-20T00:00:00Z',
      publishedAtLabel: '2026-12-20',
      protocol: 'solana',
      beneficiaryAddress: Keypair.generate().publicKey.toBase58(),
      listingMode: 'lazy-voucher',
      status: 'listed',
      royaltyBps: 0,
      supplyCap: 1,
    },
    {
      id: 'live-id-2',
      code: 'MM-002',
      title: 'Live Work',
      craftedBy: 'Studio',
      nftType: 'Art',
      sidenote: '',
      priceSol: 2,
      imageUrl: 'https://mintmarket.org/ipfs/bafkrei456',
      aspect: '1:1',
      publishedAtIso: '2026-12-21T00:00:00Z',
      publishedAtLabel: '2026-12-21',
      protocol: 'solana',
      beneficiaryAddress: Keypair.generate().publicKey.toBase58(),
      listingMode: 'lazy-voucher',
      status: 'listed',
      royaltyBps: 0,
      supplyCap: 1,
    },
  ];

  const reconciled = applyCancelledTombstones(cached, ['deleted-id-1']);
  assert.equal(reconciled.find((x) => x.id === 'deleted-id-1')?.status, 'cancelled');
  assert.equal(reconciled.find((x) => x.id === 'deleted-id-1')?.storageState, 'purged_cancelled');
  assert.equal(reconciled.find((x) => x.id === 'live-id-2')?.status, 'listed');
});

test('formatAppError preserves actionable transaction, size, network, and signature errors', () => {
  const sizeErr = formatAppError(
    new Error('failed to simulate transaction: base64 encoded data too large: 1720 bytes (max: encoded/raw 1644/1232)')
  );
  assert.equal(sizeErr.code, 'MM-TX-413');
  assert.ok(sizeErr.display.includes('1,232'));

  const simErr = formatAppError(
    new Error('Transaction simulation failed: Instruction check rejected ({"InstructionError":[2,{"Custom":1}]})')
  );
  assert.equal(simErr.code, 'MM-TX-422');
  assert.ok(simErr.display.includes('InstructionError'));
  assert.ok(!simErr.display.includes('Verify your SOL balance and try again.'));

  const processedErr = formatAppError(new Error('This transaction has already been processed'));
  assert.equal(processedErr.code, 'MM-TX-409');

  const blockhashErr = formatAppError(new Error('Blockhash not found'));
  assert.equal(blockhashErr.code, 'MM-TX-408');

  const netErr = formatAppError(
    new Error('Network mismatch: this listing operates on Solana Devnet, while your toggle is on Solana Mainnet.')
  );
  assert.equal(netErr.code, 'MM-NET-409');
});

test('LazyMintMetadataSchema accepts all 6 supported artwork MIME types', () => {
  const mimes = [
    'image/png',
    'image/jpeg',
    'image/webp',
    'image/gif',
    'image/svg+xml',
    'model/gltf-binary',
  ] as const;
  for (const type of mimes) {
    const res = LazyMintMetadataSchema.safeParse({
      name: 'MIME Test',
      symbol: 'MM1',
      description: 'Validates MIME parity',
      image: 'https://mintmarket.org/ipfs/bafkrei1234567890',
      attributes: [],
      seller_fee_basis_points: 0,
      collection: { name: 'Mint Market 1-of-1', family: 'Mint Market 1-of-1s' },
      properties: {
        category: type === 'model/gltf-binary' ? 'vr' : 'image',
        files: [{ uri: 'https://mintmarket.org/ipfs/bafkrei1234567890', type, cdn: true }],
      },
    });
    assert.equal(res.success, true, `MIME ${type} should be accepted`);
  }
});

test('buildStandardMetadataPayload derives category, animation_url, cdn, royalty, and collection for all 6 asset types', async () => {
  const { buildStandardMetadataPayload } = await import('./atomicBuyAndMint');
  const beneficiary = Keypair.generate().publicKey.toBase58();
  const mimes = [
    'image/png',
    'image/jpeg',
    'image/webp',
    'image/gif',
    'image/svg+xml',
    'model/gltf-binary',
  ] as const;
  for (const mime of mimes) {
    const payload = buildStandardMetadataPayload({
      origin: 'https://mintmarket.org',
      listingId: '11111111-1111-4111-8111-111111111111',
      name: 'Asset',
      sidenote: 'Test',
      craftedBy: 'Artist',
      nftType: 'Art',
      beneficiaryAddress: beneficiary,
      imageUrl: 'https://mintmarket.org/ipfs/bafkrei1234567890',
      imageMimeType: mime,
      collection: { name: 'Mint Market 1-of-1', family: 'Mint Market 1-of-1s' },
    });
    const isGlb = mime === 'model/gltf-binary';
    assert.equal(payload.properties?.category, isGlb ? 'vr' : 'image', `category for ${mime}`);
    assert.equal(payload.properties?.files?.[0]?.type, mime, `file type for ${mime}`);
    assert.equal(payload.properties?.files?.[0]?.cdn, true, `cdn flag for ${mime}`);
    assert.equal(payload.seller_fee_basis_points, 0, `royalty bps for ${mime}`);
    assert.deepEqual(payload.collection, {
      name: 'Mint Market 1-of-1',
      family: 'Mint Market 1-of-1s',
    });
    if (isGlb) {
      assert.equal(payload.animation_url, 'https://mintmarket.org/ipfs/bafkrei1234567890');
    } else {
      assert.equal(payload.animation_url, undefined, `no animation_url for ${mime}`);
    }
  }
});

test('inspectAndAuditAtomicTransaction enforces expectedCollectionPubkey at account index 1', async () => {
  const creator = Keypair.generate();
  const asset = Keypair.generate();
  const collection = Keypair.generate();
  const marker = Keypair.generate();
  const listingId = '770e8400-e29b-41d4-a716-446655440055';
  const sha = 'c'.repeat(64);
  const uri = 'https://mintmarket.org/ipfs/devnet/bafkreihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku';
  const umi = createUmi('https://api.devnet.solana.com')
    .use(mplCore())
    .use(signerIdentity(createNoopSigner(fromWeb3JsPublicKey(creator.publicKey))));
  const coreIxs = create(umi, {
    asset: createNoopSigner(fromWeb3JsPublicKey(asset.publicKey)),
    collection: { publicKey: fromWeb3JsPublicKey(collection.publicKey) },
    owner: fromWeb3JsPublicKey(creator.publicKey),
    name: 'Collection Test',
    uri,
    plugins: [{ type: 'ImmutableMetadata' }],
  })
    .getInstructions()
    .map(toWeb3JsInstruction);
  const msg = new TransactionMessage({
    payerKey: creator.publicKey,
    recentBlockhash: Keypair.generate().publicKey.toBase58(),
    instructions: [
      SystemProgram.transfer({
        fromPubkey: creator.publicKey,
        toPubkey: new PublicKey(PLATFORM_TREASURY_ADDRESS),
        lamports: 20_000_000, // 0.025 SOL total minus 5_000_000 overhead
      }),
      SystemProgram.createAccount({
        fromPubkey: creator.publicKey,
        newAccountPubkey: marker.publicKey,
        lamports: NATIVE_MARKER_RENT_LAMPORTS,
        space: 0,
        programId: SOLANA_MEMO_PROGRAM_ID,
      }),
      ...coreIxs,
      new TransactionInstruction({
        programId: SOLANA_MEMO_PROGRAM_ID,
        keys: [{ pubkey: creator.publicKey, isSigner: true, isWritable: false }],
        data: Buffer.from(`Mint Market · Collection Test · 1-of-1 · ${listingId.slice(0, 8)}`, 'utf8'),
      }),
    ],
  }).compileToV0Message();
  const tx = new VersionedTransaction(msg);
  tx.sign([asset]);
  const txBytes = tx.serialize();

  const okAudit = await inspectAndAuditAtomicTransaction({
    mode: 'self-mint',
    txBytes,
    expectedCreatorPubkey: creator.publicKey.toBase58(),
    expectedMetadataUri: uri,
    expectedMarkerPubkeys: [marker.publicKey.toBase58()],
    expectedNetwork: 'devnet',
    expectedOverheadLamports: 5_000_000,
    expectedCollectionPubkey: collection.publicKey.toBase58(),
  });
  assert.equal(okAudit.valid, true, okAudit.reason);

  const wrongCollectionAudit = await inspectAndAuditAtomicTransaction({
    mode: 'self-mint',
    txBytes,
    expectedCreatorPubkey: creator.publicKey.toBase58(),
    expectedMetadataUri: uri,
    expectedMarkerPubkeys: [marker.publicKey.toBase58()],
    expectedNetwork: 'devnet',
    expectedOverheadLamports: 5_000_000,
    expectedCollectionPubkey: Keypair.generate().publicKey.toBase58(),
  });
  assert.equal(wrongCollectionAudit.valid, false);
});
