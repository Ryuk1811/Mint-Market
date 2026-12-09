import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeFinestScore,
  computePortfolioCounts,
  extractDocOutline,
  filterAndSortListings,
  filterPortfolioListings,
  isUserMarketListing,
  parseMarkdownDocument,
  resolveEditionActionState,
  resolveMintMachineActionState,
  sanitizeSafeDocHref,
  tokenizeInlineMarkdown,
} from './marketplaceLogic';
import { INITIAL_EDITIONS } from '../data/marketplaceData';
import { DOCS_GROUP_ORDER, DOCS_PAGES } from '../data/docsContent';
import { detectDangerousSvgPatterns, parseBinaryRasterDimensions } from '../lib/mediaValidation';
import { formatAppError, validateListingPriceInput } from '../lib/errorCodes';
import type { MarketplaceEdition } from '../types/marketplace';

test('filterAndSortListings filters by single Type, multi-Type combinations, date, and >=1 SOL bounds', () => {
  const refNow = Date.parse('2026-12-04T12:00:00Z');

  // Single Type filter
  const artOnly = filterAndSortListings(
    INITIAL_EDITIONS,
    {
      query: '',
      selectedTypes: ['Art'],
      dateRange: 'all',
      minPriceSol: 1.0,
      maxPriceSol: null,
      statusFilter: 'all',
      verifiedOnly: false,
      sortBy: 'finest',
    },
    refNow
  );
  assert.equal(artOnly.length, 1);
  assert.equal(artOnly[0].nftType, 'Art');

  // Combined multi-Type filter (Art + Generative + Aesthetic)
  const combined = filterAndSortListings(
    INITIAL_EDITIONS,
    {
      query: '',
      selectedTypes: ['Art', 'Generative', 'Aesthetic'],
      dateRange: '7d',
      minPriceSol: 1.0,
      maxPriceSol: 3.0,
      statusFilter: 'listed',
      verifiedOnly: false,
      sortBy: 'finest',
    },
    refNow
  );
  assert.equal(combined.length, 3);
  assert.ok(combined.every((item) => ['Art', 'Generative', 'Aesthetic'].includes(item.nftType)));
});

test('filterAndSortListings defaults to Finest Items First and enforces >=1.0 SOL floor', () => {
  const refNow = Date.parse('2026-12-04T12:00:00Z');
  const finest = filterAndSortListings(
    INITIAL_EDITIONS,
    {
      query: '',
      selectedTypes: [],
      dateRange: 'all',
      minPriceSol: 1.0,
      maxPriceSol: null,
      statusFilter: 'all',
      verifiedOnly: false,
      sortBy: 'finest',
    },
    refNow
  );

  assert.equal(finest.length, INITIAL_EDITIONS.length);
  assert.ok(computeFinestScore(finest[0], refNow) >= computeFinestScore(finest[1], refNow));
  assert.ok(finest.every((item) => item.priceSol >= 1.0 && item.supplyCap === 1 && item.royaltyBps === 0));

  const asc = filterAndSortListings(
    INITIAL_EDITIONS,
    {
      query: '',
      selectedTypes: [],
      dateRange: 'all',
      minPriceSol: 1.0,
      maxPriceSol: null,
      statusFilter: 'all',
      verifiedOnly: false,
      sortBy: 'price-asc',
    },
    refNow
  );
  assert.ok(asc[0].priceSol >= 1.0);
  assert.ok(asc[0].priceSol <= asc[asc.length - 1].priceSol);
});

test('isUserMarketListing excludes self-mints and other creators while keeping user market listings across states', () => {
  const uid = 'creator-uid-1';
  const listedWork: MarketplaceEdition = {
    ...INITIAL_EDITIONS[0],
    id: 'list-1',
    code: 'MM-101',
    creatorUid: uid,
    listingMode: 'lazy-voucher',
    status: 'listed',
    storageBucket: 'mintmarket',
  };
  const soldWork: MarketplaceEdition = {
    ...INITIAL_EDITIONS[1],
    id: 'list-2',
    code: 'MM-102',
    creatorUid: uid,
    listingMode: 'on-chain',
    status: 'minted',
    storageBucket: 'mintmarket',
    mintTxSignature: 'tx123',
  };
  const cancelledWork: MarketplaceEdition = {
    ...INITIAL_EDITIONS[2],
    id: 'list-3',
    code: 'MM-103',
    creatorUid: uid,
    listingMode: 'lazy-voucher',
    status: 'cancelled',
  };
  const selfMintedWork: MarketplaceEdition = {
    ...INITIAL_EDITIONS[3],
    id: 'self-1',
    code: 'MM-104',
    creatorUid: uid,
    listingMode: 'on-chain',
    status: 'minted',
    storageBucket: 'mintmarket',
    selfMintOverheadLamports: 19_700_000,
  };
  const otherUsersWork: MarketplaceEdition = {
    ...listedWork,
    id: 'other-1',
    creatorUid: 'someone-else',
  };

  assert.equal(isUserMarketListing(listedWork, uid), true);
  assert.equal(isUserMarketListing(soldWork, uid), true);
  assert.equal(isUserMarketListing(cancelledWork, uid), true);
  assert.equal(isUserMarketListing(selfMintedWork, uid), false);
  assert.equal(isUserMarketListing(otherUsersWork, uid), false);
  assert.equal(isUserMarketListing(listedWork, null), false);

  const userPortfolio = [listedWork, soldWork, cancelledWork];
  assert.deepEqual(computePortfolioCounts(userPortfolio), {
    all: 3,
    listed: 1,
    sold: 1,
    cancelled: 1,
  });

  assert.deepEqual(
    filterPortfolioListings(userPortfolio, { statusFilter: 'listed', query: '' }).map((i) => i.code),
    ['MM-101']
  );
  assert.deepEqual(
    filterPortfolioListings(userPortfolio, { statusFilter: 'sold', query: '' }).map((i) => i.code),
    ['MM-102']
  );
  assert.deepEqual(
    filterPortfolioListings(userPortfolio, { statusFilter: 'all', query: 'mm-103' }).map((i) => i.code),
    ['MM-103']
  );
});

test('media validation catches dangerous SVG vectors and extracts PNG IHDR dimensions', () => {
  assert.ok(detectDangerousSvgPatterns('<svg><script>alert(1)</script></svg>'));
  assert.equal(detectDangerousSvgPatterns('<svg viewBox="0 0 800 800"><rect width="800" height="800"/></svg>'), null);

  // Minimal valid 24-byte PNG IHDR (1280 x 720)
  const png = new Uint8Array(24);
  png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  png.set([0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52], 8);
  const view = new DataView(png.buffer);
  view.setUint32(16, 1280, false);
  view.setUint32(20, 720, false);

  const dims = parseBinaryRasterDimensions(png, 'image/png');
  assert.deepEqual(dims, { width: 1280, height: 720 });
});

test('parseMarkdownDocument and tokenizeInlineMarkdown handle LaTeX and headings cleanly', () => {
  const sample = `## Heading One

Body with **bold** and $P_{\\text{list}} \\ge 1.00$ inline.

$$
P_{\\text{beneficiary}} = P_{\\text{list}} - \\Phi_{\\text{market}}
$$

> Note with \`code\`.

- Item A
- Item B`;

  const blocks = parseMarkdownDocument(sample);
  assert.equal(blocks[0].type, 'h2');
  assert.equal(blocks[1].type, 'paragraph');
  assert.equal(blocks[2].type, 'display-math');
  assert.equal(blocks[3].type, 'callout');
  assert.equal(blocks[4].type, 'list');
  assert.deepEqual(blocks[4].items, ['Item A', 'Item B']);

  const inline = tokenizeInlineMarkdown(blocks[1].content);
  assert.ok(inline.some((t) => t.type === 'bold' && t.value === 'bold'));
  assert.ok(inline.some((t) => t.type === 'inline-math'));
});

test('validateListingPriceInput rejects every invalid format and accepts valid SOL amounts', () => {
  assert.equal(validateListingPriceInput('', 1.0).errorCode, 'MM-PRC-001');
  assert.equal(validateListingPriceInput('   ', 1.0).errorCode, 'MM-PRC-001');
  assert.equal(validateListingPriceInput('-2.5', 1.0).errorCode, 'MM-PRC-002');
  assert.equal(validateListingPriceInput('1.2.3', 1.0).errorCode, 'MM-PRC-003');
  assert.equal(validateListingPriceInput('.', 1.0).errorCode, 'MM-PRC-003');
  assert.equal(validateListingPriceInput('2.', 1.0).errorCode, 'MM-PRC-003');
  assert.equal(validateListingPriceInput('abc', 1.0).errorCode, 'MM-PRC-004');
  assert.equal(validateListingPriceInput('1e5', 1.0).errorCode, 'MM-PRC-004');
  assert.equal(validateListingPriceInput('1.1234567890', 1.0).errorCode, 'MM-PRC-005');
  assert.equal(validateListingPriceInput('0', 1.0).errorCode, 'MM-PRC-006');
  assert.equal(validateListingPriceInput('0.99', 1.0).errorCode, 'MM-PRC-006');
  assert.equal(validateListingPriceInput('1000001', 1.0).errorCode, 'MM-PRC-007');

  const validInt = validateListingPriceInput('1', 1.0);
  assert.equal(validInt.valid, true);
  assert.equal(validInt.numericValue, 1);

  const validDecimal = validateListingPriceInput(' 2.55 ', 1.0);
  assert.equal(validDecimal.valid, true);
  assert.equal(validDecimal.numericValue, 2.55);

  const validNineDecimals = validateListingPriceInput('1.123456789', 1.0);
  assert.equal(validNineDecimals.valid, true);
  assert.equal(validNineDecimals.numericValue, 1.123456789);
});

test('formatAppError formats clean plain-English messages without MM-* code prefixes and strips infrastructure jargon', () => {
  const rejected = formatAppError(new Error('User rejected the request.'));
  assert.equal(rejected.code, 'MM-WAL-400');
  assert.equal(rejected.display, 'Wallet approval was declined.');
  assert.ok(!rejected.display.includes('MM-'));

  const duplicate = formatAppError(
    new Error('On-chain Marker (Abc123) already claimed on Mainnet-Beta.')
  );
  assert.equal(duplicate.code, 'MM-DUP-409');
  assert.ok(!duplicate.display.includes('Mainnet-Beta'));
  assert.ok(!duplicate.display.includes('Marker'));

  const storageErr = formatAppError(
    new Error('Staging media object was not found in Cloudflare R2.')
  );
  assert.equal(storageErr.code, 'MM-MED-404');
  assert.ok(!storageErr.display.includes('R2'));
  assert.ok(!storageErr.display.includes('Cloudflare'));

  const rpcErr = formatAppError(new Error('Helius/Mainnet Marker verification RPC error (500).'));
  assert.equal(rpcErr.code, 'MM-NET-503');
  assert.ok(!rpcErr.display.includes('Helius'));
});

test('resolveEditionActionState accurately handles disconnected, creator, low-balance, owned, sold, and collectable states', () => {
  const baseLive: MarketplaceEdition = {
    ...INITIAL_EDITIONS[0],
    beneficiaryAddress: 'CreatorPubkey11111111111111111111111111111111',
    creatorSignatureBase58: 'sig123',
    voucher: {
      version: 1,
      network: 'mainnet-beta',
      protocol: 'solana',
      listingId: '11111111-1111-4111-8111-111111111111',
      creator: 'CreatorPubkey11111111111111111111111111111111',
      beneficiary: 'CreatorPubkey11111111111111111111111111111111',
      nftType: INITIAL_EDITIONS[0].nftType,
      craftedBy: INITIAL_EDITIONS[0].craftedBy,
      metadataUri: 'https://mintmarket.org/api/metadata?id=ed-01',
      name: INITIAL_EDITIONS[0].title,
      priceLamports: 1_450_000_000,
      royaltyBps: 0,
      supplyCap: 1,
      nonce: 'nonce1234567890',
      expiresAtUnix: 1900000000,
      sha256: 'abc',
    },
  };

  // Disconnected user on buyable listing -> Connect & Collect
  const disconnectedState = resolveEditionActionState(baseLive, {
    isOwned: false,
    connected: false,
    walletAddress: null,
    solBalance: null,
  });
  assert.equal(disconnectedState.kind, 'connect_to_collect');
  assert.equal(disconnectedState.ctaLabel, 'Connect & Collect');
  assert.equal(disconnectedState.canCollect, true);
  assert.ok(disconnectedState.helperMessage?.includes('MM-001'));

  // Connected creator viewing own listing -> Your Listing
  const creatorState = resolveEditionActionState(baseLive, {
    isOwned: false,
    connected: true,
    walletAddress: 'CreatorPubkey11111111111111111111111111111111',
    solBalance: 5.0,
  });
  assert.equal(creatorState.kind, 'creator');
  assert.equal(creatorState.ctaLabel, 'Your Listing');
  assert.equal(creatorState.canCollect, false);

  // Connected buyer with insufficient balance -> Collect + low balance warning
  const lowBalanceState = resolveEditionActionState(baseLive, {
    isOwned: false,
    connected: true,
    walletAddress: 'BuyerPubkey111111111111111111111111111111111',
    solBalance: 0.4,
  });
  assert.equal(lowBalanceState.kind, 'collect');
  assert.equal(lowBalanceState.isLowBalance, true);
  assert.ok(lowBalanceState.helperMessage?.includes('0.4000 SOL'));

  // Connected buyer with sufficient balance
  const readyState = resolveEditionActionState(baseLive, {
    isOwned: false,
    connected: true,
    walletAddress: 'BuyerPubkey111111111111111111111111111111111',
    solBalance: 4.0,
  });
  assert.equal(readyState.kind, 'collect');
  assert.equal(readyState.isLowBalance, false);
  assert.equal(readyState.helperMessage, null);

  // Owned and sold
  const ownedState = resolveEditionActionState(baseLive, {
    isOwned: true,
    connected: true,
    walletAddress: 'BuyerPubkey111111111111111111111111111111111',
    solBalance: 4.0,
  });
  assert.equal(ownedState.kind, 'owned');

  const exhibitionState = resolveEditionActionState(INITIAL_EDITIONS[0], {
    isOwned: false,
    connected: true,
    walletAddress: 'BuyerPubkey111111111111111111111111111111111',
    solBalance: 4.0,
  });
  assert.equal(exhibitionState.kind, 'exhibition');
  assert.equal(exhibitionState.ctaLabel, 'Inspect');
});

test('resolveMintMachineActionState gates sign-in for listings and wallet+SOL balance for self-mint', () => {
  const listingNoAuth = resolveMintMachineActionState({
    publishMode: 'mintmarket-listing',
    isSignedIn: false,
    walletConnected: false,
    solBalance: null,
    selfMintTotalSol: 0.025,
    submitting: false,
    uploadingMedia: false,
  });
  assert.equal(listingNoAuth.buttonLabel, 'Sign In to Publish');
  assert.equal(listingNoAuth.disabled, false);

  const selfNoWallet = resolveMintMachineActionState({
    publishMode: 'self-mint',
    isSignedIn: false,
    walletConnected: false,
    solBalance: null,
    selfMintTotalSol: 0.025,
    submitting: false,
    uploadingMedia: false,
  });
  assert.equal(selfNoWallet.buttonLabel, 'Connect Wallet to Mint');
  assert.equal(selfNoWallet.disabled, false);

  const selfLowSol = resolveMintMachineActionState({
    publishMode: 'self-mint',
    isSignedIn: true,
    walletConnected: true,
    solBalance: 0.012,
    selfMintTotalSol: 0.025,
    submitting: false,
    uploadingMedia: false,
  });
  assert.equal(selfLowSol.isLowBalance, true);
  assert.equal(selfLowSol.disabled, true);
  assert.equal(selfLowSol.buttonLabel, 'Insufficient SOL for Minting');
  assert.ok(selfLowSol.gateNotice?.includes('0.0120 SOL'));

  const selfReady = resolveMintMachineActionState({
    publishMode: 'self-mint',
    isSignedIn: false,
    walletConnected: true,
    solBalance: 0.25,
    selfMintTotalSol: 0.025,
    submitting: false,
    uploadingMedia: false,
  });
  assert.equal(selfReady.isLowBalance, false);
  assert.equal(selfReady.disabled, false);
  assert.equal(selfReady.buttonLabel, 'Mint to Wallet (0.025 SOL)');
});

test('parseMarkdownDocument parses tables, ordered lists, dividers, safe links, and unique outline headings', () => {
  const sample = `## Pricing Schedule

Visit [Nullminds](https://nullminds.me) or [Terms](doc:terms-of-service) and avoid [Bad](javascript:alert(1)).

---

| Mode | Fee |
| --- | --- |
| Listing | 8.1% |
| Self Mint | 0.025 SOL |

1. First rule
2. Second rule`;

  const blocks = parseMarkdownDocument(sample);
  const outline = extractDocOutline(blocks);
  assert.deepEqual(outline, [{ id: 'pricing-schedule', title: 'Pricing Schedule' }]);

  const paraTokens = tokenizeInlineMarkdown(blocks[1].content);
  assert.ok(paraTokens.some((t) => t.type === 'link' && t.href === 'https://nullminds.me'));
  assert.ok(paraTokens.some((t) => t.type === 'link' && t.href === 'doc:terms-of-service'));
  assert.ok(!paraTokens.some((t) => t.href?.startsWith('javascript:')));

  assert.equal(sanitizeSafeDocHref('javascript:alert(1)'), null);
  assert.equal(sanitizeSafeDocHref('mailto:nullminds@outlook.com'), 'mailto:nullminds@outlook.com');

  assert.equal(blocks[2].type, 'divider');
  assert.equal(blocks[3].type, 'table');
  assert.deepEqual(blocks[3].headers, ['Mode', 'Fee']);
  assert.equal(blocks[3].rows?.length, 2);
  assert.equal(blocks[4].type, 'ordered-list');
  assert.deepEqual(blocks[4].items, ['First rule', 'Second rule']);
});

test('DOCS_PAGES provides 9 substantial grouped chapters anchored to Nullminds, Udaipur India, and live platform rules', () => {
  assert.equal(DOCS_PAGES.length, 9);
  assert.equal(DOCS_GROUP_ORDER.length, 4);

  for (const page of DOCS_PAGES) {
    assert.ok(DOCS_GROUP_ORDER.includes(page.group), `Invalid group on ${page.id}`);
    assert.ok(
      page.markdownSource.length >= 2500,
      `Expected substantial content length on ${page.id}, got ${page.markdownSource.length}`
    );
    const outline = extractDocOutline(parseMarkdownDocument(page.markdownSource));
    assert.ok(outline.length >= 2, `Expected Top Jump Outline items on ${page.id}`);
  }

  const combinedCorpus = DOCS_PAGES.map((p) => p.markdownSource).join('\n');
  assert.ok(combinedCorpus.includes('https://nullminds.me'));
  assert.ok(combinedCorpus.includes('Republic of India'));
  assert.ok(combinedCorpus.includes('Udaipur, Rajasthan'));
  assert.ok(combinedCorpus.includes('8.1%'));
  assert.ok(combinedCorpus.includes('91.9%'));
  assert.ok(combinedCorpus.includes('0.025 SOL'));
  assert.ok(combinedCorpus.includes('1.00 SOL'));
  assert.ok(combinedCorpus.includes('nullminds@outlook.com'));

  // Regression guard: ensure no itemized breakup of 0.025 SOL remains in user-facing docs
  assert.equal(combinedCorpus.includes('net_platform'), false);
  assert.equal(combinedCorpus.includes('Residual after network'), false);
  assert.equal(combinedCorpus.includes('minus actual chain fees'), false);
  assert.equal(combinedCorpus.includes('all-in atomic transaction cap'), false);
});

