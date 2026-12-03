import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateMintEstimate,
  computeDashboardMetrics,
  filterAndSortListings,
  parseMarkdownDocument,
  tokenizeInlineMarkdown,
} from './marketplaceLogic';
import { INITIAL_ACTIVITY, INITIAL_EDITIONS, INITIAL_HOLDINGS } from '../data/marketplaceData';

test('filterAndSortListings filters by query, series, finish, and maxPrice', () => {
  const result = filterAndSortListings(INITIAL_EDITIONS, {
    query: 'prism',
    series: 'Refraction',
    finish: 'Frosted Mint',
    maxPrice: 300,
    sortBy: 'featured',
  });

  assert.equal(result.length, 1);
  assert.equal(result[0].id, 'ed-01');
});

test('filterAndSortListings sorts ascending and descending by price', () => {
  const asc = filterAndSortListings(INITIAL_EDITIONS, {
    query: '',
    series: 'All',
    finish: 'All',
    maxPrice: 1000,
    sortBy: 'price-asc',
  });
  assert.ok(asc[0].priceUsd <= asc[1].priceUsd);
  assert.ok(asc[asc.length - 2].priceUsd <= asc[asc.length - 1].priceUsd);

  const desc = filterAndSortListings(INITIAL_EDITIONS, {
    query: '',
    series: 'All',
    finish: 'All',
    maxPrice: 1000,
    sortBy: 'price-desc',
  });
  assert.ok(desc[0].priceUsd >= desc[1].priceUsd);
});

test('calculateMintEstimate scales scarcity and finish weights deterministically', () => {
  const baseTravertine = calculateMintEstimate({
    title: 'Test',
    series: 'Studio Mint',
    finish: 'Silky Travertine',
    supplyCap: 100,
    refractionDepth: 50,
    baseRateUsd: 100,
    notes: '',
  });

  const rareMagenta = calculateMintEstimate({
    title: 'Test',
    series: 'Studio Mint',
    finish: 'Magenta Anodized',
    supplyCap: 20,
    refractionDepth: 90,
    baseRateUsd: 100,
    notes: '',
  });

  assert.equal(baseTravertine.scarcityMultiplier, 1);
  assert.ok(rareMagenta.unitMintPriceUsd > baseTravertine.unitMintPriceUsd);
  assert.ok(rareMagenta.rarityScore > baseTravertine.rarityScore);
  assert.equal(
    rareMagenta.studioFeeUsd,
    Number((rareMagenta.unitMintPriceUsd * 0.045).toFixed(2))
  );
});

test('computeDashboardMetrics aggregates valuation, unique series, and resonance', () => {
  const summary = computeDashboardMetrics(INITIAL_HOLDINGS, INITIAL_ACTIVITY);
  assert.equal(summary.editionsHeld, 3);
  assert.equal(summary.portfolioValueUsd, 240 + 165 + 310);
  assert.equal(summary.uniqueSeriesCount, 3);
  assert.equal(summary.recentVolumeUsd, 240 + 165 + 310);
});

test('parseMarkdownDocument and tokenizeInlineMarkdown handle LaTeX and headings cleanly', () => {
  const sample = `## Heading One

Body with **bold** and $P_{\\text{mint}} = 100$ inline.

$$
R(S, D) = 99
$$

> Note with \`code\`.

- Item A
- Item B`;

  const blocks = parseMarkdownDocument(sample);
  assert.equal(blocks[0].type, 'h2');
  assert.equal(blocks[1].type, 'paragraph');
  assert.equal(blocks[2].type, 'display-math');
  assert.equal(blocks[2].content, 'R(S, D) = 99');
  assert.equal(blocks[3].type, 'callout');
  assert.equal(blocks[4].type, 'list');
  assert.deepEqual(blocks[4].items, ['Item A', 'Item B']);

  const inline = tokenizeInlineMarkdown(blocks[1].content);
  assert.ok(inline.some((t) => t.type === 'bold' && t.value === 'bold'));
  assert.ok(inline.some((t) => t.type === 'inline-math' && t.value.includes('P_{\\text{mint}}')));
});
