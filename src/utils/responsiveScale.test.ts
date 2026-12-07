import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeDynamicShellClearancePx,
  computeFluidArtworkHeightPx,
  computeFluidRootFontSizePx,
} from './responsiveScale';

test('computeFluidRootFontSizePx scales smoothly across mobile, laptop, desktop, and 4K viewports', () => {
  const mobile = computeFluidRootFontSizePx(390, 844);
  const laptop = computeFluidRootFontSizePx(1280, 720);
  const desktop = computeFluidRootFontSizePx(1440, 900);
  const ultrawide = computeFluidRootFontSizePx(2560, 1440);

  assert.ok(mobile >= 13.5 && mobile < laptop);
  assert.ok(laptop < desktop);
  assert.ok(desktop >= 15.8 && desktop <= 16.2);
  assert.equal(ultrawide, 18.5);
});

test('computeFluidArtworkHeightPx adapts smoothly to active window width and height within bounds', () => {
  const smallPhone = computeFluidArtworkHeightPx(375, 667, 0.3, 176, 320);
  const shortLaptop = computeFluidArtworkHeightPx(1280, 620, 0.3, 176, 320);
  const largeDesktop = computeFluidArtworkHeightPx(1920, 1080, 0.3, 176, 320);

  assert.equal(smallPhone, 176);
  assert.ok(shortLaptop >= 176 && shortLaptop <= 220);
  assert.equal(largeDesktop, 320);
});

test('computeDynamicShellClearancePx derives exact clearance from live measured header height', () => {
  assert.equal(computeDynamicShellClearancePx(0, 40), 108);
  assert.equal(computeDynamicShellClearancePx(64.4, 40), 104);
  assert.equal(computeDynamicShellClearancePx(92, 40), 132);
});
