import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AUTHENTIC_NFT_IMAGES,
  LANDING_NFT_COLLECTION,
  getLandingPricingConstants,
} from './landingArtworks';

test('LANDING_NFT_COLLECTION provides 12 unique authentic JPG NFTs (6 falling + 6 stacked) with zero SVGs', () => {
  assert.equal(LANDING_NFT_COLLECTION.length, 12);

  const stackCards = LANDING_NFT_COLLECTION.filter((item) => item.role === 'stack');
  const fallingCards = LANDING_NFT_COLLECTION.filter((item) => item.role === 'falling');
  assert.equal(stackCards.length, 6);
  assert.equal(fallingCards.length, 6);

  const uniqueUrls = new Set(LANDING_NFT_COLLECTION.map((item) => item.imageUrl));
  assert.equal(uniqueUrls.size, 12);

  for (const item of LANDING_NFT_COLLECTION) {
    assert.equal(item.creator, 'Mint Market');
    assert.ok(
      item.imageUrl.endsWith('.jpg') ||
        item.imageUrl.endsWith('.jpeg') ||
        item.imageUrl.endsWith('.png') ||
        item.imageUrl.endsWith('.webp')
    );
    assert.ok(!item.imageUrl.startsWith('data:image/svg+xml'));
    assert.ok(!item.imageUrl.includes('mint_prism_sculpture'));
    assert.ok(!item.imageUrl.includes('velvet_wave_artifact'));
    assert.ok(!item.imageUrl.includes('aurora_botanical_foil'));
    assert.ok(!item.imageUrl.includes('kinetic_glass_orb'));
    assert.ok(!item.imageUrl.includes('modular_chrono_block'));
  }

  assert.equal(Object.keys(AUTHENTIC_NFT_IMAGES).length, 24);
});

test('getLandingPricingConstants reflects canonical marketplace charges cleanly', () => {
  const pricing = getLandingPricingConstants();
  assert.equal(pricing.minListingSol, 1);
  assert.equal(pricing.platformFeePercent, 8.1);
  assert.equal(pricing.creatorKeepPercent, 91.9);
  assert.equal(pricing.selfMintTotalSol, 0.025);
  assert.equal(pricing.categoryCount, 10);
  assert.equal(pricing.supplyCap, 1);
  assert.equal(pricing.royaltyPercent, 0);
});
