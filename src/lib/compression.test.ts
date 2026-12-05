import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compressPayloadForStorage,
  gzipDecompressBytes,
  sha256Hex,
  stripNonEssentialMetadata,
} from './compression';
import {
  CANONICAL_SITE_ORIGIN,
  archivePreMintIpfsBundleToR2,
  computeDeterministicCidV1,
  extractCidFromIpfsUri,
  finalizePermanentIpfsArchiveInR2,
  isMintMarketIpfsUri,
  isValidIpfsCid,
  normalizeCanonicalSiteOrigin,
  purgeUnmintedIpfsObjectsForListing,
} from './ipfsR2Archive';
import {
  buildProvenanceSealSvg,
  buildPurgedOriginPointerMetadata,
  extractR2KeyFromUrl,
} from './optionBHandoff';
import {
  deleteAndVerifyPurgeR2,
  normalizeR2Endpoint,
  type R2BindingMinimal,
  type R2RuntimeEnv,
} from './r2Storage';

function createMemoryR2Env(): { env: R2RuntimeEnv; store: Map<string, { bytes: Uint8Array; httpMetadata?: Record<string, string>; customMetadata?: Record<string, string> }> } {
  const store = new Map<
    string,
    { bytes: Uint8Array; httpMetadata?: Record<string, string>; customMetadata?: Record<string, string> }
  >();

  const binding: R2BindingMinimal = {
    async put(key, value, options) {
      const bytes =
        value instanceof ArrayBuffer
          ? new Uint8Array(value)
          : ArrayBuffer.isView(value)
            ? new Uint8Array(value.buffer, value.byteOffset, value.byteLength)
            : typeof value === 'string'
              ? new TextEncoder().encode(value)
              : new Uint8Array(0);
      store.set(key, {
        bytes,
        httpMetadata: options?.httpMetadata,
        customMetadata: options?.customMetadata,
      });
    },
    async get(key) {
      const entry = store.get(key);
      if (!entry) return null;
      return {
        async arrayBuffer() {
          const copy = new Uint8Array(entry.bytes.byteLength);
          copy.set(entry.bytes);
          return copy.buffer;
        },
        body: new ReadableStream(),
        size: entry.bytes.byteLength,
        httpEtag: `"etag-${key}"`,
        httpMetadata: entry.httpMetadata,
        customMetadata: entry.customMetadata,
      };
    },
    async head(key) {
      const entry = store.get(key);
      if (!entry) return null;
      return {
        size: entry.bytes.byteLength,
        httpEtag: `"etag-${key}"`,
        httpMetadata: entry.httpMetadata,
        customMetadata: entry.customMetadata,
      };
    },
    async delete(keys) {
      const arr = Array.isArray(keys) ? keys : [keys];
      for (const k of arr) store.delete(k);
    },
    async list(options) {
      const prefix = options?.prefix ?? '';
      const objects = Array.from(store.entries())
        .filter(([k]) => k.startsWith(prefix))
        .map(([k, v]) => ({ key: k, size: v.bytes.byteLength, uploaded: new Date() }));
      return { objects, truncated: false };
    },
  };

  return {
    env: { MINT_MARKET_R2: binding, R2_BUCKET_NAME: 'mintmarket' },
    store,
  };
}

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

test('computes deterministic IPFS CIDv1 hashes and validates mintmarket.org/ipfs/<cid> URIs', async () => {
  const sampleA = new TextEncoder().encode('Mint Market 1-of-1 Provenance Payload');
  const cid1 = await computeDeterministicCidV1(sampleA);
  const cid2 = await computeDeterministicCidV1(sampleA);
  assert.equal(cid1, cid2);
  assert.ok(cid1.startsWith('bafkrei'));
  assert.equal(isValidIpfsCid(cid1), true);

  // Multi-chunk > 256 KiB produces balanced UnixFS DAG-PB CIDv1 (`bafybei...`)
  const bigBuf = new Uint8Array(300_000);
  bigBuf.fill(42);
  const bigCid = await computeDeterministicCidV1(bigBuf);
  assert.ok(bigCid.startsWith('bafybei'));
  assert.equal(isValidIpfsCid(bigCid), true);

  const uri = `${CANONICAL_SITE_ORIGIN}/ipfs/${cid1}`;
  assert.ok(uri.length < 200);
  assert.equal(isMintMarketIpfsUri(uri), true);
  assert.equal(extractCidFromIpfsUri(uri), cid1);
  assert.equal(isMintMarketIpfsUri(`https://gateway.pinata.cloud/ipfs/${cid1}`), false);
  assert.equal(normalizeCanonicalSiteOrigin('http://localhost:3000'), CANONICAL_SITE_ORIGIN);
  assert.equal(normalizeCanonicalSiteOrigin('https://mintmarket.pages.dev'), CANONICAL_SITE_ORIGIN);
  assert.equal(normalizeCanonicalSiteOrigin('https://mintmarket.org/'), CANONICAL_SITE_ORIGIN);
});

test('archives compressed CIDv1 objects to R2 for sold/self-mint while purging cancelled listings to zero bytes', async () => {
  const { env, store } = createMemoryR2Env();
  const svgArt = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800"><!-- strip me --><rect width="800" height="800" fill="#98E2C6"/><circle cx="400" cy="400" r="220" fill="#D81B80"/><text x="90" y="120">Mint Market R2 Archive Budget Test Mint Market R2 Archive Budget Test</text></svg>`;
  const svgBytes = new TextEncoder().encode(svgArt);
  const listingId = '11111111-1111-4111-8111-111111111111';

  const staged = await archivePreMintIpfsBundleToR2({
    env,
    listingId,
    imageBytes: svgBytes,
    imageMimeType: 'image/svg+xml',
    metadata: {
      name: 'Compressed Relic',
      symbol: 'MM1',
      description: 'Compressed SVG and Metaplex JSON stored permanently in mintmarket R2.',
      image: `${CANONICAL_SITE_ORIGIN}/api/media/temp.svg`,
      attributes: [{ trait_type: 'Type', value: 'Art' }],
      properties: {
        category: 'image',
        files: [{ uri: `${CANONICAL_SITE_ORIGIN}/api/media/temp.svg`, type: 'image/svg+xml' }],
      },
    },
    originSite: 'http://localhost:3000',
  });

  assert.equal(staged.storedInR2, true);
  assert.equal(staged.imageCodec, 'gzip');
  assert.equal(staged.metadataCodec, 'gzip');
  assert.ok(staged.savingsPercent > 15);
  assert.ok(staged.permanentImageUri.startsWith('https://mintmarket.org/ipfs/baf'));
  assert.ok(staged.permanentMetadataUri.startsWith('https://mintmarket.org/ipfs/baf'));
  assert.ok(staged.permanentMetadataUri.length < 120);

  // Verify decompressed stored metadata points directly to mintmarket.org/ipfs/<imageCid>
  const rawStoredMeta = store.get(`ipfs/${staged.metadataCid}`)!;
  const decodedMetaJson = JSON.parse(
    new TextDecoder().decode(await gzipDecompressBytes(rawStoredMeta.bytes))
  );
  assert.equal(decodedMetaJson.image, staged.permanentImageUri);
  assert.equal(decodedMetaJson.origin_provenance.site, 'https://mintmarket.org');

  // Cancelled before minting -> completely purges pending ipfs/{cid} objects
  const cancelledPurged = await purgeUnmintedIpfsObjectsForListing({
    env,
    listingId,
    candidateUris: [staged.permanentImageUri, staged.permanentMetadataUri],
  });
  assert.equal(cancelledPurged.length, 2);
  assert.equal(store.size, 0);

  // Re-stage and finalize as MINTED (sold/self-mint) -> staging purged, compressed IPFS CIDs remain locked
  store.set('media/temp.svg', { bytes: svgBytes });
  store.set(`metadata/${listingId}.json`, { bytes: new Uint8Array([1, 2, 3]) });

  const reStaged = await archivePreMintIpfsBundleToR2({
    env,
    listingId,
    imageBytes: svgBytes,
    imageMimeType: 'image/svg+xml',
    metadata: decodedMetaJson,
    originSite: 'https://mintmarket.org',
  });
  await finalizePermanentIpfsArchiveInR2({
    env,
    listingId,
    permanentImageUri: reStaged.permanentImageUri,
    permanentMetadataUri: reStaged.permanentMetadataUri,
  });
  await deleteAndVerifyPurgeR2(env, ['media/temp.svg', `metadata/${listingId}.json`]);

  assert.equal(store.has('media/temp.svg'), false);
  assert.equal(store.has(`metadata/${listingId}.json`), false);
  assert.equal(store.get(`ipfs/${reStaged.imageCid}`)?.customMetadata?.status, 'minted');
  assert.equal(store.get(`ipfs/${reStaged.metadataCid}`)?.customMetadata?.status, 'minted');

  // Attempting to purge after mint is refused cleanly
  const refusePurge = await purgeUnmintedIpfsObjectsForListing({
    env,
    listingId,
    candidateUris: [reStaged.permanentImageUri, reStaged.permanentMetadataUri],
  });
  assert.equal(refusePurge.length, 0);
  assert.equal(store.has(`ipfs/${reStaged.metadataCid}`), true);
});

test('builds Origin Provenance Pointer under mintmarket.org and extracts R2 keys safely', () => {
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
    originSite: 'https://mintmarket.org/',
    sha256: 'a'.repeat(64),
    storageState: 'purged_sold',
    txSignature: 'tx123',
    mintedAssetAddress: 'asset123',
  });

  assert.equal(pointer.external_url, 'https://mintmarket.org');
  assert.ok(pointer.image.includes('https://mintmarket.org/api/provenance-seal.svg'));
  assert.equal(pointer.origin_provenance?.platform, 'Mint Market');
  assert.equal(pointer.origin_provenance?.storage_state, 'purged_sold');
  assert.equal(
    pointer.attributes.find((a) => a.trait_type === 'Originated Site')?.value,
    'https://mintmarket.org'
  );

  const svg = buildProvenanceSealSvg({
    name: 'Prism <Artifact>',
    nftType: 'Art',
    listingId: 'mm-001',
    site: 'https://mintmarket.org',
  });
  assert.ok(svg.includes('Prism &lt;Artifact&gt;'));
  assert.ok(svg.includes('MINT MARKET'));
});
