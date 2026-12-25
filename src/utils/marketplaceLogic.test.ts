import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeFinestScore,
  computePortfolioCounts,
  extractDocOutline,
  filterAndSortListings,
  filterPortfolioListings,
  getEditionDisplayPriceSol,
  isUserMarketListing,
  parseMarkdownDocument,
  resolveEditionActionState,
  resolveMintMachineActionState,
  sanitizeSafeDocHref,
  tokenizeInlineMarkdown,
} from './marketplaceLogic';
import {
  INITIAL_ACTIVITY,
  INITIAL_EDITIONS,
  INITIAL_HOLDINGS,
} from '../data/marketplaceData';
import { DOCS_GROUP_ORDER, DOCS_PAGES } from '../data/docsContent';
import {
  INSIGHTS_ARTICLES,
  INSIGHT_CATEGORIES,
  getInsightBySlug,
} from '../data/insightsContent';
import { detectDangerousSvgPatterns, parseBinaryRasterDimensions } from '../lib/mediaValidation';
import { formatAppError, validateListingPriceInput } from '../lib/errorCodes';
import { computeAllInclusiveBuyerPrice } from '../lib/pricingMath';
import { getMarketFilterPath, parseAppRoute } from '../lib/routes';
import {
  CONTENT_SIGNAL_HEADER,
  buildCategoriesSitemapXml,
  buildCreatorsSitemapXml,
  buildDiscoveryLinkHeader,
  buildFeedXml,
  buildImageSitemapXml,
  buildInsightsSitemapXml,
  buildListingsSitemapXml,
  buildLlmsFullTxt,
  buildLlmsTxt,
  buildPagesSitemapXml,
  buildRobotsTxt,
  buildRouteMarkdown,
  buildSecurityTxt,
  buildSitemapIndexXml,
  resolveRouteSeoAndHtml,
} from '../lib/seoEngine';
import {
  buildA2aAgentCard,
  buildAgentsJson,
  buildMcpServerCard,
  buildOpenApiSpec,
} from '../lib/aiDiscovery';
import {
  getListingSlug,
  matchesListingSlug,
  validateCreatorSlug,
} from '../lib/slugs';
import { sha256Hex, stripNonEssentialMetadata } from '../lib/compression';
import {
  STATE_SCHEMA_VERSION,
  computeNextEditionSequence,
  mergeEditionsNonDestructive,
  migratePersistedPayload,
  reconcileStaleAtomicEvents,
  reconstructMediaBlobUrl,
} from '../lib/statePersistence';
import { getMultiExplorerLinks } from '../lib/rpcClient';
import { archivePreMintIpfsBundleToR2 } from '../lib/ipfsR2Archive';
import { filterConfirmedWebhookTransactions } from '../lib/protocolSettlement';
import type { LazyMintMetadata } from '../lib/lazyMintVoucher';
import type { AtomicEventEntry, CreatorProfile, MarketplaceEdition } from '../types/marketplace';

const TEST_EDITIONS: MarketplaceEdition[] = [
  {
    id: '11111111-1111-4111-8111-111111111111',
    slug: 'solstice-horizon-11111111',
    code: 'MM-001',
    title: 'Solstice Horizon',
    craftedBy: 'Studio Udaipur',
    creatorSlug: 'studio-udaipur',
    nftType: 'Art',
    sidenote: 'Architectural horizon study rendered natively on Solana Mainnet-Beta.',
    priceSol: 1.0,
    imageUrl: 'https://mintmarket.org/ipfs/bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi',
    imageWidth: 1400,
    imageHeight: 1400,
    imageMimeType: 'image/png',
    aspect: '1:1',
    protocol: 'solana',
    beneficiaryAddress: 'CreatorPubkey11111111111111111111111111111111',
    listingMode: 'lazy-voucher',
    status: 'listed',
    royaltyBps: 0,
    supplyCap: 1,
    publishedAtIso: '2026-12-03T10:00:00Z',
    publishedAtLabel: 'Dec 3, 2026',
    curatorScore: 95,
    sha256: 'abc123',
    creatorSignatureBase58: 'sig123',
    voucher: {
      version: 1,
      network: 'mainnet-beta',
      protocol: 'solana',
      listingId: '11111111-1111-4111-8111-111111111111',
      creator: 'CreatorPubkey11111111111111111111111111111111',
      beneficiary: 'CreatorPubkey11111111111111111111111111111111',
      nftType: 'Art',
      craftedBy: 'Studio Udaipur',
      metadataUri: 'https://mintmarket.org/api/metadata?id=ed-01',
      name: 'Solstice Horizon',
      priceLamports: 1_000_000_000,
      royaltyBps: 0,
      supplyCap: 1,
      nonce: 'nonce1234567890',
      expiresAtUnix: 1900000000,
      sha256: 'abc123',
    },
  },
  {
    id: '22222222-2222-4222-8222-222222222222',
    slug: 'chromatic-field-22222222',
    code: 'MM-002',
    title: 'Chromatic Field',
    craftedBy: 'Vector Monk',
    creatorSlug: 'vector-monk',
    nftType: 'Generative',
    sidenote: 'Procedural vector color matrix generated strictly as a 1-of-1.',
    priceSol: 2.25,
    imageUrl: 'https://mintmarket.org/ipfs/bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi',
    imageWidth: 1600,
    imageHeight: 1200,
    imageMimeType: 'image/svg+xml',
    aspect: '4:3',
    protocol: 'solana',
    beneficiaryAddress: 'CreatorPubkey22222222222222222222222222222222',
    listingMode: 'lazy-voucher',
    status: 'listed',
    royaltyBps: 0,
    supplyCap: 1,
    publishedAtIso: '2026-12-02T09:00:00Z',
    publishedAtLabel: 'Dec 2, 2026',
    curatorScore: 91,
    creatorSignatureBase58: 'sig234',
  },
  {
    id: '33333333-3333-4333-8333-333333333333',
    slug: 'marble-nocturne-33333333',
    code: 'MM-003',
    title: 'Marble Nocturne',
    craftedBy: 'Studio Udaipur',
    creatorSlug: 'studio-udaipur',
    nftType: 'Aesthetic',
    sidenote: 'Frosted mineral geometry and warm sand gradient texture.',
    priceSol: 2.75,
    imageUrl: 'https://mintmarket.org/ipfs/bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi',
    imageWidth: 1080,
    imageHeight: 1350,
    imageMimeType: 'image/png',
    aspect: '3:4',
    protocol: 'solana',
    beneficiaryAddress: 'CreatorPubkey11111111111111111111111111111111',
    listingMode: 'lazy-voucher',
    status: 'listed',
    royaltyBps: 0,
    supplyCap: 1,
    publishedAtIso: '2026-12-01T18:00:00Z',
    publishedAtLabel: 'Dec 1, 2026',
    curatorScore: 88,
    creatorSignatureBase58: 'sig345',
  },
  {
    id: '44444444-4444-4444-8444-444444444444',
    slug: 'desert-prism-44444444',
    code: 'MM-004',
    title: 'Desert Prism',
    craftedBy: 'Null Atelier',
    creatorSlug: 'null-atelier',
    nftType: '3D',
    sidenote: 'High-contrast spatial study locked permanently on Solana.',
    priceSol: 4.5,
    imageUrl: 'https://mintmarket.org/ipfs/bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi',
    imageWidth: 1920,
    imageHeight: 1080,
    imageMimeType: 'image/jpeg',
    aspect: '4:3',
    protocol: 'solana',
    beneficiaryAddress: 'CreatorPubkey33333333333333333333333333333333',
    listingMode: 'on-chain',
    status: 'minted',
    mintedAssetAddress: 'Asset11111111111111111111111111111111111111',
    royaltyBps: 0,
    supplyCap: 1,
    publishedAtIso: '2026-11-28T12:00:00Z',
    publishedAtLabel: 'Nov 28, 2026',
    curatorScore: 90,
  },
];

test('live catalog removes all placeholder bundled editions, holdings, and activity', () => {
  assert.equal(INITIAL_EDITIONS.length, 0);
  assert.equal(INITIAL_HOLDINGS.length, 0);
  assert.equal(INITIAL_ACTIVITY.length, 0);
});

test('all-inclusive buyer pricing adds overhead while taking 8.1% strictly on creator base price', () => {
  const pricing = computeAllInclusiveBuyerPrice(1.0, { hasArtworkSha256: true });
  assert.equal(pricing.creatorSetLamports, 1_000_000_000);
  assert.equal(pricing.marketplaceFeeLamports, 81_000_000); // strict 8.1% of 1.00 SOL
  assert.equal(pricing.creatorPayoutLamports, 919_000_000); // strict 91.9% of 1.00 SOL
  assert.ok(pricing.overheadLamports > 0);
  assert.equal(
    pricing.finalBuyerLamports,
    pricing.creatorSetLamports + pricing.overheadLamports
  );
  assert.ok(pricing.finalBuyerSol > 1.0 && pricing.finalBuyerSol < 1.02);

  // Catalog display price helper returns exact inclusive final price
  assert.equal(getEditionDisplayPriceSol(TEST_EDITIONS[0]), pricing.finalBuyerSol);
});

test('filterAndSortListings filters by Type, creatorSlug, date, and >=1 SOL bounds', () => {
  const refNow = Date.parse('2026-12-04T12:00:00Z');

  // Single Type filter
  const artOnly = filterAndSortListings(
    TEST_EDITIONS,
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

  // Creator slug filter
  const studioWorks = filterAndSortListings(
    TEST_EDITIONS,
    {
      query: '',
      selectedTypes: [],
      creatorSlug: 'studio-udaipur',
      dateRange: 'all',
      minPriceSol: 1.0,
      maxPriceSol: null,
      statusFilter: 'all',
      verifiedOnly: false,
      sortBy: 'finest',
    },
    refNow
  );
  assert.equal(studioWorks.length, 2);

  // Combined multi-Type filter (Art + Generative + Aesthetic)
  const combined = filterAndSortListings(
    TEST_EDITIONS,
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
    TEST_EDITIONS,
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

  assert.equal(finest.length, TEST_EDITIONS.length);
  assert.ok(computeFinestScore(finest[0], refNow) >= computeFinestScore(finest[1], refNow));
  assert.ok(finest.every((item) => item.priceSol >= 1.0 && item.supplyCap === 1 && item.royaltyBps === 0));

  const asc = filterAndSortListings(
    TEST_EDITIONS,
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
    ...TEST_EDITIONS[0],
    id: 'list-1',
    code: 'MM-101',
    creatorUid: uid,
    listingMode: 'lazy-voucher',
    status: 'listed',
    storageBucket: 'mintmarket',
  };
  const soldWork: MarketplaceEdition = {
    ...TEST_EDITIONS[1],
    id: 'list-2',
    code: 'MM-102',
    creatorUid: uid,
    listingMode: 'on-chain',
    status: 'minted',
    storageBucket: 'mintmarket',
    mintTxSignature: 'tx123',
  };
  const cancelledWork: MarketplaceEdition = {
    ...TEST_EDITIONS[2],
    id: 'list-3',
    code: 'MM-103',
    creatorUid: uid,
    listingMode: 'lazy-voucher',
    status: 'cancelled',
  };
  const selfMintedWork: MarketplaceEdition = {
    ...TEST_EDITIONS[3],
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

test('resolveEditionActionState accurately handles Buy Now states without exhibition mode', () => {
  const baseLive = TEST_EDITIONS[0];

  // Disconnected user on buyable listing -> Buy Now
  const disconnectedState = resolveEditionActionState(baseLive, {
    isOwned: false,
    connected: false,
    walletAddress: null,
    solBalance: null,
  });
  assert.equal(disconnectedState.kind, 'connect_to_collect');
  assert.equal(disconnectedState.ctaLabel, 'Buy Now');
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

  // Connected buyer with insufficient balance -> Buy Now + low balance warning
  const lowBalanceState = resolveEditionActionState(baseLive, {
    isOwned: false,
    connected: true,
    walletAddress: 'BuyerPubkey11111111111111111111111111111111',
    solBalance: 0.4,
  });
  assert.equal(lowBalanceState.kind, 'collect');
  assert.equal(lowBalanceState.ctaLabel, 'Buy Now');
  assert.equal(lowBalanceState.isLowBalance, true);
  assert.ok(lowBalanceState.helperMessage?.includes('0.4000 SOL'));

  // Connected buyer with sufficient balance
  const readyState = resolveEditionActionState(baseLive, {
    isOwned: false,
    connected: true,
    walletAddress: 'BuyerPubkey11111111111111111111111111111111',
    solBalance: 4.0,
  });
  assert.equal(readyState.kind, 'collect');
  assert.equal(readyState.ctaLabel, 'Buy Now');
  assert.equal(readyState.isLowBalance, false);
  assert.equal(readyState.helperMessage, null);

  // Owned
  const ownedState = resolveEditionActionState(baseLive, {
    isOwned: true,
    connected: true,
    walletAddress: 'BuyerPubkey11111111111111111111111111111111',
    solBalance: 4.0,
  });
  assert.equal(ownedState.kind, 'owned');

  // Missing voucher & unminted -> unavailable
  const unbackedEdition: MarketplaceEdition = {
    ...TEST_EDITIONS[1],
    voucher: undefined,
    creatorSignatureBase58: undefined,
  };
  const unavailableState = resolveEditionActionState(unbackedEdition, {
    isOwned: false,
    connected: true,
    walletAddress: 'BuyerPubkey11111111111111111111111111111111',
    solBalance: 4.0,
  });
  assert.equal(unavailableState.kind, 'unavailable');
  assert.equal(unavailableState.ctaLabel, 'Unavailable');
});

test('resolveMintMachineActionState gates sign-in for listings and wallet+SOL balance for self-mint without dead buttons', () => {
  const listingNoAuth = resolveMintMachineActionState({
    publishMode: 'mintmarket-listing',
    isSignedIn: false,
    walletConnected: false,
    solBalance: null,
    selfMintTotalSol: 0.025,
    listingPriceSol: 2.5,
    submitting: false,
    uploadingMedia: false,
  });
  assert.equal(listingNoAuth.buttonLabel, 'Sign In to Publish');
  assert.equal(listingNoAuth.ctaText, 'Sign In to Publish');
  assert.equal(listingNoAuth.ctaValueLabel, '2.50 SOL');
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
  assert.equal(selfNoWallet.ctaText, 'Connect Wallet to Mint');
  assert.equal(selfNoWallet.ctaValueLabel, '0.025 SOL');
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
  assert.equal(selfLowSol.disabled, false);
  assert.equal(selfLowSol.buttonLabel, 'Insufficient SOL for Minting');
  assert.equal(selfLowSol.ctaValueLabel, '0.025 SOL');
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
  assert.equal(selfReady.ctaText, 'Mint to Wallet');
  assert.equal(selfReady.ctaValueLabel, '0.025 SOL');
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

test('slugs, routes, and seoEngine handle multi-page URLs, inclusive JSON-LD, sitemaps, and crawlers cleanly', () => {
  assert.equal(getListingSlug(TEST_EDITIONS[0]), 'solstice-horizon-11111111');
  assert.equal(matchesListingSlug(TEST_EDITIONS[0], 'solstice-horizon-11111111'), true);
  assert.equal(validateCreatorSlug('Studio_Udaipur').normalized, 'studio-udaipur');
  assert.equal(validateCreatorSlug('admin').valid, false);
  assert.equal(validateCreatorSlug('ab').valid, false);

  assert.deepEqual(parseAppRoute('/market', '?category=art&creator=studio-udaipur'), {
    kind: 'market',
    pathname: '/market',
    category: 'Art',
    creatorSlug: 'studio-udaipur',
  });
  assert.deepEqual(parseAppRoute('/market/solstice-horizon-11111111'), {
    kind: 'listing',
    pathname: '/market/solstice-horizon-11111111',
    slug: 'solstice-horizon-11111111',
  });
  assert.deepEqual(parseAppRoute('/creator/studio-udaipur'), {
    kind: 'creator',
    pathname: '/creator/studio-udaipur',
    slug: 'studio-udaipur',
  });
  assert.equal(parseAppRoute('/trust').pathname, '/docs/trust-and-contracts');
  assert.equal(parseAppRoute('/facts').pathname, '/docs/facts');
  assert.equal(parseAppRoute('/', '?page=docs&doc=buyer-guide').pathname, '/docs/buyer-guide');

  const listingSeo = resolveRouteSeoAndHtml({
    pathname: '/market/solstice-horizon-11111111',
    origin: 'https://mintmarket.org',
    listing: TEST_EDITIONS[0],
  });
  assert.equal(listingSeo.statusCode, 200);
  const inclusiveExpected = computeAllInclusiveBuyerPrice(1.0).finalBuyerSol.toFixed(4);
  assert.ok(listingSeo.title.includes(inclusiveExpected));
  assert.ok(listingSeo.ssrHtml.includes(`Buy Now · ${inclusiveExpected} SOL`));
  assert.ok(JSON.stringify(listingSeo.jsonLd).includes(`"price":"${inclusiveExpected}"`));

  const creatorProfile: CreatorProfile = {
    uid: 'uid-1',
    slug: 'studio-udaipur',
    displayName: 'Studio Udaipur',
    bio: 'Architectural 1-of-1 Solana studies.',
    walletAddress: 'CreatorPubkey11111111111111111111111111111111',
    websiteUrl: 'https://nullminds.me',
    twitterHandle: 'nullminds',
    isPublic: true,
    createdAtIso: '2026-12-01T00:00:00Z',
    updatedAtIso: '2026-12-04T00:00:00Z',
  };

  const creatorSeo = resolveRouteSeoAndHtml({
    pathname: '/creator/studio-udaipur',
    origin: 'https://mintmarket.org',
    creatorProfile,
    creatorWorks: [TEST_EDITIONS[0], TEST_EDITIONS[2]],
  });
  assert.equal(creatorSeo.statusCode, 200);
  assert.equal(creatorSeo.canonicalUrl, 'https://mintmarket.org/creator/studio-udaipur');
  assert.ok(creatorSeo.ssrHtml.includes('Studio Udaipur'));

  const robots = buildRobotsTxt('https://mintmarket.org');
  assert.ok(robots.includes('OAI-SearchBot'));
  assert.ok(robots.includes('Sitemap: https://mintmarket.org/sitemap.xml'));
  assert.ok(buildSecurityTxt('https://mintmarket.org').includes('nullminds@outlook.com'));
  assert.ok(buildLlmsTxt('https://mintmarket.org').includes('/docs/trust-and-contracts'));
  assert.ok(buildLlmsFullTxt('https://mintmarket.org').includes('98iB5m7uiZgjnSaLSovHS4qyNpzrZdzgCdFLegTNZqWa'));
  assert.ok(buildSitemapIndexXml('https://mintmarket.org').includes('/sitemap-creators.xml'));
  assert.ok(
    buildListingsSitemapXml('https://mintmarket.org', TEST_EDITIONS).includes(
      '/market/solstice-horizon-11111111'
    )
  );
  assert.ok(
    buildCreatorsSitemapXml('https://mintmarket.org', [creatorProfile]).includes(
      '/creator/studio-udaipur'
    )
  );
});

test('DOCS_PAGES provides 14 substantial grouped chapters including Guides, Trust, and Facts', () => {
  assert.equal(DOCS_PAGES.length, 14);
  assert.equal(DOCS_GROUP_ORDER.length, 6);

  for (const page of DOCS_PAGES) {
    assert.ok(DOCS_GROUP_ORDER.includes(page.group), `Invalid group on ${page.id}`);
    assert.ok(
      page.markdownSource.length >= 2400,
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

test('migratePersistedPayload upgrades v1/v2/v3/corrupt shapes safely without losing valid user data or assuming arbitrary defaults', () => {
  // Corrupt / null payload yields clean defaults
  const corrupt = migratePersistedPayload('broken');
  assert.equal(corrupt.version, STATE_SCHEMA_VERSION);
  assert.equal(corrupt.uiPrefs.highestSequenceSeen, 0);
  assert.equal(corrupt.marketFilters.sortBy, 'finest');

  // Legacy v1/v2 payload with legacy property aliases, stale blob URL, and valid data
  const legacyV2 = {
    version: 2,
    studio: {
      name: 'Sunset Lithograph',
      craftedBy: 'Studio X',
      nftType: 'Art',
      priceSol: 2.5,
      customTraits: [{ trait_type: 'Medium', value: 'Ink' }],
      uploadedMedia: {
        url: 'blob:https://mintmarket.org/expired-blob-id',
        mimeType: 'image/png',
        byteSize: 12000,
        width: 1000,
        height: 1000,
        aspectRatioLabel: '1:1',
        aspectHint: '1:1',
        fileName: 'art.png',
        draftMediaId: 'draft-123',
      },
    },
    filters: {
      query: 'horizon',
      selectedTypes: ['Art', 'INVALID_TYPE'],
      sortBy: 'newest',
      minPriceSol: 0.25, // invalid below floor -> safely clamped to default floor
      maxPriceCapSol: 12,
      unboundedMaxPrice: false,
    },
    portfolio: {
      statusFilter: 'sold',
      searchQuery: 'mm-004',
    },
    prefs: {
      studioOptionalOpen: true,
      customRpcUrl: 'https://mainnet.helius-rpc.com/?api-key=demo',
      highestSequenceSeen: 7,
    },
    editions: [
      TEST_EDITIONS[0],
      { ...TEST_EDITIONS[1], imageUrl: 'blob:https://mintmarket.org/dead-cached' },
    ],
  };

  const upgraded = migratePersistedPayload(legacyV2);
  assert.equal(upgraded.version, STATE_SCHEMA_VERSION);
  assert.equal(upgraded.migratedFromVersion, 2);
  assert.equal(upgraded.studioConfig.name, 'Sunset Lithograph');
  assert.equal(upgraded.studioConfig.uploadedMedia?.url, '');
  assert.equal(upgraded.studioConfig.uploadedMedia?.draftMediaId, 'draft-123');
  assert.deepEqual(upgraded.marketFilters.selectedTypes, ['Art']);
  assert.equal(upgraded.marketFilters.minPriceSol, 1.0);
  assert.equal(upgraded.marketFilters.maxPriceCapSol, 12);
  assert.equal(upgraded.portfolioState.statusFilter, 'sold');
  assert.equal(upgraded.uiPrefs.studioOptionalOpen, true);
  assert.equal(upgraded.uiPrefs.highestSequenceSeen, 7);
  // Stale blob edition dropped from cache while valid edition survives
  assert.equal(upgraded.cachedEditions.length, 1);
  assert.equal(upgraded.cachedEditions[0].id, TEST_EDITIONS[0].id);

  // Explicit strip of orphan blob: URLs without bytes
  const strippedBlob = reconstructMediaBlobUrl({
    url: 'blob:https://mintmarket.org/stale',
    localBlobUrl: 'blob:https://mintmarket.org/stale',
    mimeType: 'image/png',
    byteSize: 100,
    width: 800,
    height: 800,
    aspectRatioLabel: '1:1',
    aspectHint: '1:1',
    fileName: 'stale.png',
  });
  assert.equal(strippedBlob?.url, '');
  assert.equal(strippedBlob?.localBlobUrl, undefined);
});

test('computeNextEditionSequence and mergeEditionsNonDestructive preserve monotonic numbering and live state', () => {
  assert.equal(computeNextEditionSequence([], [], 0), 1);
  assert.equal(computeNextEditionSequence(TEST_EDITIONS, [], 0), 5);
  // Even if catalog fetch returns empty temporarily, persisted watermark prevents sequence regression
  assert.equal(computeNextEditionSequence([], [], 14), 15);
  // Respects higher code inside selfMints
  const highSelfMint: MarketplaceEdition = {
    ...TEST_EDITIONS[0],
    id: 'self-high',
    code: 'MM-022',
  };
  assert.equal(computeNextEditionSequence(TEST_EDITIONS, [highSelfMint], 10), 23);

  // Non-destructive merge updates status while retaining items missing from partial fetch
  const existing = [TEST_EDITIONS[0], TEST_EDITIONS[1]];
  const partialUpdate: MarketplaceEdition[] = [
    { ...TEST_EDITIONS[1], status: 'minted' },
    TEST_EDITIONS[2],
  ];
  const merged = mergeEditionsNonDestructive(existing, partialUpdate);
  assert.equal(merged.length, 3);
  assert.equal(merged.find((i) => i.id === TEST_EDITIONS[1].id)?.status, 'minted');
  assert.ok(merged.some((i) => i.id === TEST_EDITIONS[0].id));
  assert.ok(merged.some((i) => i.id === TEST_EDITIONS[2].id));
});

test('stripNonEssentialMetadata and sha256Hex produce deterministic normalized artwork hashes', async () => {
  const svgA = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800"><!-- comment --><rect width="800" height="800"/></svg>';
  const svgB = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800"><rect width="800" height="800"/></svg>';

  const normA = stripNonEssentialMetadata(new TextEncoder().encode(svgA), 'image/svg+xml');
  const normB = stripNonEssentialMetadata(new TextEncoder().encode(svgB), 'image/svg+xml');
  const [hashA, hashB] = await Promise.all([sha256Hex(normA), sha256Hex(normB)]);
  assert.equal(hashA, hashB);
  assert.equal(hashA.length, 64);
});

test('getMultiExplorerLinks builds Solana Explorer, Solscan, and SolanaFM URLs for tx and address', () => {
  const sig = '5VERv8NMvzbJMEkV8xnrLkEaWRtSz9CosKDYjCJjBRnbJLgp8uirBgmQpjKhoR4tjF3ZpRzrFmBV6UjKdiSZkQUW';
  const txLinks = getMultiExplorerLinks('tx', sig);
  assert.equal(txLinks.solanaExplorer, `https://explorer.solana.com/tx/${sig}`);
  assert.equal(txLinks.solscan, `https://solscan.io/tx/${sig}`);
  assert.equal(txLinks.solanaFm, `https://solana.fm/tx/${sig}`);
  assert.equal(txLinks.all.length, 3);
  assert.deepEqual(
    txLinks.all.map((item) => item.id),
    ['solana-explorer', 'solscan', 'solana-fm']
  );

  const addr = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU';
  const addrLinks = getMultiExplorerLinks('address', addr);
  assert.equal(addrLinks.solanaExplorer, `https://explorer.solana.com/address/${addr}`);
  assert.equal(addrLinks.solscan, `https://solscan.io/account/${addr}`);
  assert.equal(addrLinks.solanaFm, `https://solana.fm/address/${addr}`);
  assert.equal(addrLinks.all.length, 3);
});

test('archivePreMintIpfsBundleToR2 with dryRun returns deterministic CIDv1 URIs with zero R2 writes', async () => {
  const samplePng = new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
    0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
    0x89, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e,
    0x44, 0xae, 0x42, 0x60, 0x82,
  ]);
  const sampleMeta: LazyMintMetadata = {
    name: 'Dry Run Horizon',
    symbol: 'MM1',
    description: '1-of-1 test metadata',
    image: 'https://mintmarket.org/placeholder.png',
    attributes: [{ trait_type: 'Edition', value: '1 of 1' }],
    properties: {
      category: 'image',
      files: [{ uri: 'https://mintmarket.org/placeholder.png', type: 'image/png' }],
    },
  };

  let fetchCalled = false;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => {
    fetchCalled = true;
    throw new Error('dryRun must not hit network or R2');
  }) as typeof fetch;

  try {
    const res1 = await archivePreMintIpfsBundleToR2({
      env: {},
      listingId: '11111111-1111-4111-8111-111111111111',
      imageBytes: samplePng,
      imageMimeType: 'image/png',
      metadata: sampleMeta,
      dryRun: true,
    });
    const res2 = await archivePreMintIpfsBundleToR2({
      env: {},
      listingId: '11111111-1111-4111-8111-111111111111',
      imageBytes: samplePng,
      imageMimeType: 'image/png',
      metadata: sampleMeta,
      dryRun: true,
    });

    assert.equal(fetchCalled, false);
    assert.equal(res1.storedInR2, false);
    assert.match(res1.imageCid, /^(bafkrei|bafybei)[a-z2-7]+$/);
    assert.match(res1.metadataCid, /^(bafkrei|bafybei)[a-z2-7]+$/);
    assert.equal(res1.permanentImageUri, `https://mintmarket.org/ipfs/${res1.imageCid}?ext=png`);
    assert.equal(res1.permanentMetadataUri, `https://mintmarket.org/ipfs/${res1.metadataCid}`);
    assert.equal(res1.imageCid, res2.imageCid);
    assert.equal(res1.metadataCid, res2.metadataCid);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('filterConfirmedWebhookTransactions rejects failed, malformed, and duplicate signatures and extracts accountKeys', () => {
  const validSig1 = '5VERv8NMvzbJMEkV8xnrLkEaWRtSz9CosKDYjCJjBRnbJLgp8uirBgmQpjKhoR4tjF3ZpRzrFmBV6UjKdiSZkQUW';
  const validSig2 = '4Nd1m7Q6k5x9vZpLq3YrTn8wK2bF7cE9hJ1mN4pQ6rS8tU2vW4xY6zA1bC3dE5fG7hJ9kL2mN4pQ6rS8tU2vW4xY';
  const seen = new Set<string>();

  const payload = [
    // 1. Rejected: meta.err present
    {
      signature: validSig2,
      meta: { err: { InstructionError: [0, 'Custom'] } },
      accountData: [{ account: 'AccErrMeta' }],
    },
    // 2. Rejected: transactionError present
    {
      signature: validSig2,
      transactionError: 'SimulationFailed',
      accountData: [{ account: 'AccErrTx' }],
    },
    // 3. Rejected: top-level err present
    {
      signature: validSig2,
      err: 'Dropped',
      accountData: [{ account: 'AccErrTop' }],
    },
    // 4. Rejected: missing or short signature
    {
      signature: 'too-short',
      accountData: [{ account: 'AccShort' }],
    },
    {
      accountData: [{ account: 'AccMissing' }],
    },
    // 5. Accepted: valid confirmed tx
    {
      signature: validSig1,
      accountData: [{ account: 'WalletA' }, { account: 'WalletB' }],
      instructions: [{ accounts: ['WalletB', 'AssetC'] }],
      nativeTransfers: [{ fromUserAccount: 'WalletA', toUserAccount: 'TreasuryD', amount: 1000 }],
    },
    // 6. Rejected: duplicate signature in same batch
    {
      signature: validSig1,
      accountData: [{ account: 'WalletDuplicate' }],
    },
  ];

  const accepted = filterConfirmedWebhookTransactions(payload, seen);
  assert.equal(accepted.length, 1);
  assert.equal(accepted[0].signature, validSig1);
  assert.deepEqual(accepted[0].accountKeys.sort(), ['AssetC', 'TreasuryD', 'WalletA', 'WalletB']);

  // Duplicate across subsequent webhook delivery is also rejected
  const secondBatch = filterConfirmedWebhookTransactions(
    [
      { signature: validSig1, accountData: [{ account: 'WalletA' }] },
      { signature: validSig2, accountData: [{ account: 'WalletZ' }] },
    ],
    seen
  );
  assert.equal(secondBatch.length, 1);
  assert.equal(secondBatch[0].signature, validSig2);
  assert.deepEqual(secondBatch[0].accountKeys, ['WalletZ']);
});

test('2026 SEO, medium hub routing, non-empty sitemaps, Markdown twins, RSS feed, and AI agent manifests', () => {
  assert.deepEqual(parseAppRoute('/market/art'), {
    kind: 'market',
    pathname: '/market/art',
    category: 'Art',
  });
  assert.deepEqual(parseAppRoute('/market/3d'), {
    kind: 'market',
    pathname: '/market/3d',
    category: '3D',
  });
  assert.equal(getMarketFilterPath({ category: 'Generative' }), '/market/generative');
  assert.equal(
    getMarketFilterPath({ category: 'Art', creatorSlug: 'studio-udaipur' }),
    '/market/art?creator=studio-udaipur'
  );

  // Sitemap index omits empty child sitemaps so Google Search Console never hits 0-URL <urlset>
  const coldSitemap = buildSitemapIndexXml('https://mintmarket.org', {
    hasListings: false,
    hasCreators: false,
    hasImages: false,
  });
  assert.ok(coldSitemap.includes('/sitemap-pages.xml'));
  assert.ok(coldSitemap.includes('/sitemap-categories.xml'));
  assert.ok(coldSitemap.includes('/sitemap-docs.xml'));
  assert.ok(coldSitemap.includes('<lastmod>'));
  assert.equal(coldSitemap.includes('/sitemap-listings.xml'), false);
  assert.equal(coldSitemap.includes('/sitemap-creators.xml'), false);
  assert.equal(coldSitemap.includes('/sitemap-images.xml'), false);

  const populatedSitemap = buildSitemapIndexXml('https://mintmarket.org', {
    hasListings: true,
    hasCreators: true,
    hasImages: true,
  });
  assert.ok(populatedSitemap.includes('/sitemap-listings.xml'));
  assert.ok(populatedSitemap.includes('/sitemap-creators.xml'));
  assert.ok(populatedSitemap.includes('/sitemap-images.xml'));

  const catSitemap = buildCategoriesSitemapXml('https://mintmarket.org');
  assert.ok(catSitemap.includes('/market/generative'));
  assert.ok(catSitemap.includes('/market/3d'));

  const imgSitemap = buildImageSitemapXml('https://mintmarket.org', TEST_EDITIONS);
  assert.ok(imgSitemap.includes('xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"'));
  assert.ok(
    imgSitemap.includes(
      '<image:loc>https://mintmarket.org/ipfs/bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi</image:loc>'
    )
  );

  const liveFeed = buildFeedXml('https://mintmarket.org', TEST_EDITIONS, []);
  assert.ok(liveFeed.includes('<rss version="2.0"'));
  assert.ok(liveFeed.includes('Solstice Horizon'));
  const coldFeed = buildFeedXml('https://mintmarket.org', [], []);
  assert.ok(coldFeed.includes('<item>'));

  const robots = buildRobotsTxt('https://mintmarket.org');
  assert.ok(robots.includes(`Content-Signal: ${CONTENT_SIGNAL_HEADER}`));
  assert.ok(robots.includes('Google-InspectionTool'));
  assert.ok(robots.includes('Google-Extended'));
  assert.ok(robots.includes('ChatGPT-User'));
  assert.ok(robots.includes('meta-externalagent'));

  const homeMd = buildRouteMarkdown({
    pathname: '/index.md',
    origin: 'https://mintmarket.org',
  });
  assert.equal(homeMd.statusCode, 200);
  assert.ok(homeMd.markdown.includes('# Mint Market – 1-of-1 Digital Art on Solana'));
  assert.ok(homeMd.markdown.includes('/.well-known/mcp.json'));

  const linkHdr = buildDiscoveryLinkHeader('https://mintmarket.org', '/market/art');
  assert.ok(linkHdr.includes('rel="describedby"'));
  assert.ok(linkHdr.includes('rel="sitemap"'));
  assert.ok(linkHdr.includes('/market/art.md>; rel="alternate"; type="text/markdown"'));

  const mcp = buildMcpServerCard('https://mintmarket.org');
  assert.equal(mcp.protocol, 'mcp');
  const a2a = buildA2aAgentCard('https://mintmarket.org');
  assert.equal(a2a.protocolVersion, '1.0.0');
  const agents = buildAgentsJson('https://mintmarket.org');
  assert.ok(Array.isArray(agents.flows) && agents.flows.length >= 3);
  const openapi = buildOpenApiSpec('https://mintmarket.org');
  assert.equal(openapi.openapi, '3.1.0');
});

test('Insights editorial hub, About disambiguation page, safe link schemes, and sitemap hygiene', () => {
  assert.equal(
    sanitizeSafeDocHref('insight:best-1-of-1-solana-marketplaces-2026'),
    'insight:best-1-of-1-solana-marketplaces-2026'
  );
  assert.equal(sanitizeSafeDocHref('route:/about'), 'route:/about');
  assert.equal(sanitizeSafeDocHref('route:/market/generative'), 'route:/market/generative');

  assert.equal(INSIGHTS_ARTICLES.length, 12);
  assert.equal(INSIGHT_CATEGORIES.length, 5);
  for (const article of INSIGHTS_ARTICLES) {
    assert.ok(article.directAnswer.length >= 160, `Direct answer too short on ${article.slug}`);
    assert.ok(article.faqs.length >= 3, `Need >= 3 FAQs on ${article.slug}`);
    assert.ok(article.markdownSource.length >= 2200, `Article too thin on ${article.slug}`);
    const outline = extractDocOutline(parseMarkdownDocument(article.markdownSource));
    assert.ok(outline.length >= 2, `Expected >= 2 H2 sections on ${article.slug}`);
  }
  assert.ok(getInsightBySlug('non-custodial-vs-escrow-nft-marketplaces'));

  assert.deepEqual(parseAppRoute('/about'), { kind: 'about', pathname: '/about' });
  assert.deepEqual(parseAppRoute('/insights'), { kind: 'insights', pathname: '/insights' });
  assert.deepEqual(parseAppRoute('/insights', '?category=comparisons'), {
    kind: 'insights',
    pathname: '/insights',
    category: 'Comparisons',
  });
  assert.deepEqual(parseAppRoute('/insights/best-1-of-1-solana-marketplaces-2026'), {
    kind: 'insight-detail',
    pathname: '/insights/best-1-of-1-solana-marketplaces-2026',
    slug: 'best-1-of-1-solana-marketplaces-2026',
  });

  const aboutSeo = resolveRouteSeoAndHtml({
    pathname: '/about',
    origin: 'https://mintmarket.org',
  });
  assert.equal(aboutSeo.statusCode, 200);
  assert.ok(aboutSeo.title.includes('About Mint Market'));
  assert.ok(JSON.stringify(aboutSeo.jsonLd).includes('AboutPage'));
  assert.ok(aboutSeo.ssrHtml.includes('Gurutva Murdia'));
  assert.ok(aboutSeo.ssrHtml.includes('nullminds.me'));

  const articleSeo = resolveRouteSeoAndHtml({
    pathname: '/insights/best-1-of-1-solana-marketplaces-2026',
    origin: 'https://mintmarket.org',
  });
  assert.equal(articleSeo.statusCode, 200);
  assert.equal(articleSeo.ogType, 'article');
  assert.ok(JSON.stringify(articleSeo.jsonLd).includes('BlogPosting'));
  assert.ok(JSON.stringify(articleSeo.jsonLd).includes('FAQPage'));
  assert.ok(articleSeo.ssrHtml.includes('2026'));

  const insightsMd = buildRouteMarkdown({
    pathname: '/insights/non-custodial-vs-escrow-nft-marketplaces.md',
    origin: 'https://mintmarket.org',
  });
  assert.equal(insightsMd.statusCode, 200);
  assert.ok(insightsMd.markdown.includes('Direct Summary:'));
  assert.ok(insightsMd.markdown.includes('## Frequently Asked Questions'));

  const pagesSitemap = buildPagesSitemapXml('https://mintmarket.org');
  assert.ok(pagesSitemap.includes('https://mintmarket.org/about'));
  assert.ok(pagesSitemap.includes('https://mintmarket.org/insights'));
  assert.equal(pagesSitemap.includes('https://mintmarket.org/trust'), false);
  assert.equal(pagesSitemap.includes('https://mintmarket.org/facts'), false);

  const insightsSitemap = buildInsightsSitemapXml('https://mintmarket.org');
  assert.ok(insightsSitemap.includes('/insights/best-1-of-1-solana-marketplaces-2026'));
  assert.ok(insightsSitemap.includes('/insights/why-0-percent-royalties-matter-for-collectors'));
  assert.ok(buildSitemapIndexXml('https://mintmarket.org').includes('/sitemap-insights.xml'));
});

test('reconcileStaleAtomicEvents converts orphaned in-flight stages to rolled_back while preserving settled events', () => {
  const sampleEvents: AtomicEventEntry[] = [
    {
      id: 'ev-1',
      kind: 'SELF_MINT',
      stage: 'preparing',
      platformName: 'Mint Market',
      platformLogoUrl: 'https://mintmarket.org/logo.png',
      editionTitle: 'Orphaned Mint',
      editionCode: 'MM-001',
      amountSol: 0.025,
      lamports: 25_000_000,
      walletAddress: '98iB5m7uiZgjnSaLSovHS4qyNpzrZdzgCdFLegTNZqWa',
      detail: 'Validating Self Mint request...',
      timestampIso: '2026-12-13T00:00:00Z',
      timestampLabel: 'Just now',
    },
    {
      id: 'ev-2',
      kind: 'LAZY_LIST',
      stage: 'committed',
      platformName: 'Mint Market',
      platformLogoUrl: 'https://mintmarket.org/logo.png',
      editionTitle: 'Completed Listing',
      editionCode: 'MM-002',
      amountSol: 1.0,
      lamports: 1_000_000_000,
      walletAddress: '98iB5m7uiZgjnSaLSovHS4qyNpzrZdzgCdFLegTNZqWa',
      detail: 'Published to Mint Market.',
      timestampIso: '2026-12-13T00:01:00Z',
      timestampLabel: '1m ago',
    },
  ];

  const reconciled = reconcileStaleAtomicEvents(sampleEvents);
  assert.equal(reconciled[0].stage, 'rolled_back');
  assert.equal(reconciled[0].detail, 'Previous attempt did not complete. Ready to try again.');
  assert.equal(reconciled[1].stage, 'committed');
  assert.equal(reconciled[1].detail, 'Published to Mint Market.');
});
