/**
 * End-to-end check of the /api/storage media route using the real Pages
 * Function handler, so we can prove the response body is a valid PNG with
 * no double-compression before deploying.
 *
 * Usage: bun run scripts/verify-storage-route.ts
 */

import { onRequestGet } from '../functions/api/storage';
import { resolveCredentials } from '../src/lib/credentials';

function hexPreview(b: Uint8Array, n = 12): string {
  return Array.from(b.slice(0, n)).map((x) => x.toString(16).padStart(2, '0')).join(' ');
}

async function main(): Promise<void> {
  const key = process.argv[2] ?? 'media/0156597e-8071-4175-8c4a-7292fc6320d9.png';
  const env = resolveCredentials({}) as Record<string, unknown>;

  for (const acceptEncoding of ['', 'gzip, deflate, br', 'identity']) {
    const request = new Request(
      `https://mintmarket.org/api/storage?key=${encodeURIComponent(key)}`,
      {
        method: 'GET',
        headers: acceptEncoding ? { 'Accept-Encoding': acceptEncoding } : {},
      }
    );

    const response = await onRequestGet({
      request,
      env,
      // @ts-expect-error minimal PagesFunctionContext stub for local verification
      data: {},
      // @ts-expect-error minimal PagesFunctionContext stub for local verification
      functionPath: '/api/storage',
      // @ts-expect-error minimal PagesFunctionContext stub for local verification
      waitUntil: () => undefined,
      // @ts-expect-error minimal PagesFunctionContext stub for local verification
      passThroughOnException: () => undefined,
      // @ts-expect-error minimal PagesFunctionContext stub for local verification
      next: () => new Response(null),
    } as never);

    const buf = new Uint8Array(await response.arrayBuffer());
    const isPng =
      buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
    const isGzip =
      buf[0] === 0x1f && buf[1] === 0x8b && buf[2] === 0x08;

    console.log(`\n=== Accept-Encoding: ${acceptEncoding || '(none)'} ===`);
    console.log(`  status           : ${response.status}`);
    console.log(`  content-type     : ${response.headers.get('content-type')}`);
    console.log(
      `  content-encoding : ${response.headers.get('content-encoding') ?? '(none)'}`
    );
    console.log(`  content-length   : ${response.headers.get('content-length')}`);
    console.log(`  body bytes       : ${buf.length}`);
    console.log(`  first bytes      : ${hexPreview(buf)}`);
    console.log(`  is PNG           : ${isPng}`);
    console.log(`  is gzip          : ${isGzip}`);
    console.log(
      `  VERDICT          : ${
        isPng
          ? '✅ plain PNG — edge may compress once, browser decodes correctly'
          : isGzip
            ? '⚠️  gzip bytes — risk of double compression at the edge'
            : '❌ unrecognized payload'
      }`
    );
  }
}

main().catch((e) => {
  console.error('❌', e.message);
  process.exit(1);
});
