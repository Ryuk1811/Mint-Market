import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compressPayloadForStorage,
  gzipDecompressBytes,
  sha256Hex,
  stripNonEssentialMetadata,
} from './compression';
import {
  buildProvenanceSealSvg,
  buildPurgedOriginPointerMetadata,
  extractR2KeyFromUrl,
} from './optionBHandoff';
import { normalizeR2Endpoint } from './r2Storage';

test('minifies SVG comments/whitespace, compresses via gzip, and round-trips cleanly', async () => {
  const rawSvg = `<!-- exported by illustrator -->
    <svg xmlns="http://www.w3.org/2000/svg" width="800" height="800">
      <!-- decorative layer -->
      <rect width="800" height="800" fill="#98E2C6" />
      <circle cx="400" cy="400" r="180" fill="#D81B80" />
      <text x="120" y="140">Mint Market Compression Probe With Repeated Text Pattern Mint Market Compression Probe</text>
    </svg>`;
  const rawBytes = new TextEncoder().encode(rawSvg);

  const compressed = await compressPayloadForStorage(rawBytes, 'image/svg+xml');
  assert.equal(compressed.codec, 'gzip');
  assert.ok(compressed.storedBytes < compressed.rawBytes);
  assert.ok(compressed.savingsPercent > 0);
  assert.match(compressed.sha256, /^[a-f0-9]{64}$/);

  const restored = new TextDecoder().decode(await gzipDecompressBytes(compressed.payload));
  assert.ok(!restored.includes('exported by illustrator'));
  assert.ok(restored.includes('<svg'));
  assert.ok(restored.includes('#D81B80'));
});

test('strips PNG tEXt ancillary chunk while preserving core PNG chunks', () => {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  const makeChunk = (type: string, dataLen: number) => {
    const out = new Uint8Array(12 + dataLen);
    const view = new DataView(out.buffer);
    view.setUint32(0, dataLen, false);
    for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
    return out;
  };
  const ihdr = makeChunk('IHDR', 13);
  const textChunk = makeChunk('tEXt', 40);
  const idat = makeChunk('IDAT', 24);
  const iend = makeChunk('IEND', 0);

  const total = sig.length + ihdr.length + textChunk.length + idat.length + iend.length;
  const png = new Uint8Array(total);
  let offset = 0;
  for (const part of [new Uint8Array(sig), ihdr, textChunk, idat, iend]) {
    png.set(part, offset);
    offset += part.length;
  }

  const stripped = stripNonEssentialMetadata(png, 'image/png');
  assert.equal(stripped.byteLength, total - textChunk.length);
});

test('skips gzip wrapping when payload entropy does not save >= 3%', async () => {
  const noise = new Uint8Array(256);
  let seed = 0x13579bdf;
  for (let i = 0; i < noise.length; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    noise[i] = seed & 0xff;
  }
  const res = await compressPayloadForStorage(noise, 'application/octet-stream');
  assert.equal(res.codec, 'none');
  assert.equal(res.storedBytes, 256);
  assert.equal(res.sha256, await sha256Hex(noise));
});

test('normalizes R2 S3 endpoint with trailing bucket name cleanly', () => {
  assert.equal(
    normalizeR2Endpoint(
      'https://919b7c4e1fe039ec438619251e1c2fcc.r2.cloudflarestorage.com/mintmarket',
      '919b7c4e1fe039ec438619251e1c2fcc',
      'mintmarket'
    ),
    'https://919b7c4e1fe039ec438619251e1c2fcc.r2.cloudflarestorage.com'
  );

  assert.equal(
    normalizeR2Endpoint(undefined, '919b7c4e1fe039ec438619251e1c2fcc', 'mintmarket'),
    'https://919b7c4e1fe039ec438619251e1c2fcc.r2.cloudflarestorage.com'
  );
});

test('builds Option B Origin Provenance Pointer and extracts R2 keys safely', () => {
  assert.equal(extractR2KeyFromUrl('/api/storage?key=media%2Fabc-123.png'), 'media/abc-123.png');
  assert.equal(extractR2KeyFromUrl('/api/media/abc-123.svg'), 'media/abc-123.svg');
  assert.equal(extractR2KeyFromUrl('/api/storage?key=..%2Fsecret'), null);

  const pointer = buildPurgedOriginPointerMetadata({
    listingId: '11111111-1111-4111-8111-111111111111',
    name: 'Prism Artifact',
    symbol: 'MM1',
    craftedBy: 'Studio Zero',
    nftType: 'Art',
    beneficiaryAddress: '11111111111111111111111111111111',
    originSite: 'https://mintmarket.pages.dev/',
    sha256: 'a'.repeat(64),
    storageState: 'purged_sold',
    txSignature: 'tx123',
    mintedAssetAddress: 'asset123',
  });

  assert.equal(pointer.external_url, 'https://mintmarket.pages.dev');
  assert.ok(pointer.image.includes('https://mintmarket.pages.dev/api/provenance-seal.svg'));
  assert.equal(pointer.origin_provenance?.platform, 'Mint Market');
  assert.equal(pointer.origin_provenance?.storage_state, 'purged_sold');
  assert.equal(
    pointer.attributes.find((a) => a.trait_type === 'Originated Site')?.value,
    'https://mintmarket.pages.dev'
  );

  const svg = buildProvenanceSealSvg({
    name: 'Prism <Artifact>',
    nftType: 'Art',
    listingId: 'mm-001',
    site: 'https://mintmarket.pages.dev',
  });
  assert.ok(svg.includes('Prism &lt;Artifact&gt;'));
  assert.ok(svg.includes('MINT MARKET'));
});
