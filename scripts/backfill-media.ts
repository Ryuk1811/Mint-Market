/**
 * Backfill a missing R2 media object for an existing listing.
 *
 * Use case: a listing was published while the media write silently failed, so
 * the listing points at a media key that does not exist in the bucket. The
 * preview 404s and the parity check reports drift ("Status update pending").
 *
 * This script re-uploads the original artwork bytes under the EXACT key the
 * listing already references, using the same compression + staging encryption
 * pipeline as the live upload endpoint, so the object is byte-compatible with
 * what `/api/storage` expects.
 *
 * Usage:
 *   bun run scripts/backfill-media.ts <listingId> <pathToOriginalFile>
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { compressPayloadForStorage } from '../src/lib/compression';
import { headR2Object, putCompressedR2Object } from '../src/lib/r2Storage';
import { resolveCredentials } from '../src/lib/credentials';

interface FirestoreValue {
  stringValue?: string;
  integerValue?: string;
  booleanValue?: boolean;
  mapValue?: { fields?: Record<string, FirestoreValue> };
  arrayValue?: { values?: FirestoreValue[] };
}

function unwrap(v: FirestoreValue | undefined): unknown {
  if (!v) return undefined;
  if (v.stringValue !== undefined) return v.stringValue;
  if (v.integerValue !== undefined) return Number(v.integerValue);
  if (v.booleanValue !== undefined) return v.booleanValue;
  if (v.mapValue) {
    const out: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(v.mapValue.fields ?? {})) {
      out[k] = unwrap(val);
    }
    return out;
  }
  if (v.arrayValue) return (v.arrayValue.values ?? []).map((x) => unwrap(x));
  return undefined;
}

async function main(): Promise<void> {
  const listingId = process.argv[2];
  const filePath = process.argv[3];
  if (!listingId || !filePath) {
    console.error(
      'Usage: bun run scripts/backfill-media.ts <listingId> <pathToOriginalFile>'
    );
    process.exit(1);
  }

  const env = resolveCredentials({}) as Record<string, unknown>;

  // ── 1. Read the listing from Firestore to get the EXACT media key ────────
  const token = await fetchServiceAccountToken();
  const docUrl = `https://firestore.googleapis.com/v1/projects/mintmarket1/databases/(default)/documents/lazy_listings/${listingId}`;
  const docRes = await fetch(docUrl, { headers: { Authorization: `Bearer ${token}` } });
  if (!docRes.ok) {
    throw new Error(`Firestore read failed (${docRes.status}): ${await docRes.text()}`);
  }
  const doc = (await docRes.json()) as { fields?: Record<string, FirestoreValue> };
  const fields = doc.fields ?? {};
  const mediaObjectKey = unwrap(fields.mediaObjectKey) as string | undefined;
  const metadataObjectKey = unwrap(fields.metadataObjectKey) as string | undefined;
  const creatorUid = unwrap(fields.creatorUid) as string | undefined;
  const listingSha = unwrap(fields.sha256) as string | undefined;

  if (!mediaObjectKey) {
    throw new Error('Listing has no mediaObjectKey — nothing to backfill.');
  }
  console.log(`📦 Listing  : ${listingId}`);
  console.log(`   media key: ${mediaObjectKey}`);
  console.log(`   meta  key: ${metadataObjectKey ?? '(none)'}`);

  // ── 2. Refuse to overwrite an object that already exists ─────────────────
  const before = await headR2Object(env, mediaObjectKey);
  if (before.exists) {
    console.log(`\n✅ Media object already exists (${before.size} bytes) — nothing to do.`);
    return;
  }
  console.log('   state   : MISSING — will backfill');

  // ── 3. Read + verify the original artwork ───────────────────────────────
  const raw = await fs.readFile(filePath);
  const sha256 = await sha256Hex(raw);
  console.log(`   file    : ${path.basename(filePath)} (${raw.length} bytes)`);
  console.log(`   sha256  : ${sha256}`);
  if (listingSha && listingSha !== sha256) {
    console.log(
      `\n⚠️  WARNING: file sha256 does not match the listing's recorded sha256.\n` +
        `    listing: ${listingSha}\n` +
        `    file   : ${sha256}\n` +
        `    The listing will keep its original sha256 on record.`
    );
  }

  // ── 4. Compress + encrypt + upload using the live pipeline ──────────────
  const mimeType: 'image/png' | 'image/jpeg' = filePath.toLowerCase().endsWith('.png')
    ? 'image/png'
    : 'image/jpeg';
  const compressed = await compressPayloadForStorage(new Uint8Array(raw), mimeType);
  console.log(
    `   codec   : ${compressed.codec} (${compressed.rawBytes} → ${compressed.storedBytes} bytes, ${compressed.savingsPercent}% saved)`
  );

  const putRes = await putCompressedR2Object({
    env,
    key: mediaObjectKey,
    bytes: compressed.payload,
    contentType: mimeType,
    codec: compressed.codec,
    customMetadata: {
      'creator-uid': creatorUid ?? 'unknown',
      sha256,
      'raw-bytes': String(compressed.rawBytes),
      'stored-bytes': String(compressed.storedBytes),
      codec: compressed.codec,
    },
  });
  if (!putRes.stored) {
    throw new Error('Upload failed — object was not stored.');
  }
  console.log(`   upload  : OK (mode=${putRes.mode}, bucket=${putRes.bucket})`);

  // ── 5. Verify it is actually readable now ───────────────────────────────
  const after = await headR2Object(env, mediaObjectKey);
  if (!after.exists) {
    throw new Error('Verification failed — object still not found after upload.');
  }
  console.log(`\n✅ VERIFIED — media object present (${after.size} bytes stored)`);
  console.log(`   URL: https://mintmarket.org/api/storage?key=${encodeURIComponent(mediaObjectKey)}`);
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const { createHash } = await import('node:crypto');
  return createHash('sha256').update(bytes).digest('hex');
}

async function fetchServiceAccountToken(): Promise<string> {
  const { createSign } = await import('node:crypto');
  const { FIREBASE_SERVICE_ACCOUNT } = await import('../src/lib/credentials');
  const b64url = (s: string) =>
    Buffer.from(s).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = b64url(
    JSON.stringify({
      iss: FIREBASE_SERVICE_ACCOUNT.client_email,
      sub: FIREBASE_SERVICE_ACCOUNT.client_email,
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
      scope:
        'https://www.googleapis.com/auth/cloud-platform https://www.googleapis.com/auth/datastore',
    })
  );
  const signer = createSign('RSA-SHA256');
  signer.update(`${header}.${payload}`);
  signer.end();
  const sig = signer
    .sign(FIREBASE_SERVICE_ACCOUNT.private_key)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=${encodeURIComponent(
      `${header}.${payload}.${sig}`
    )}`,
  });
  const data = (await r.json()) as { access_token?: string };
  if (!data.access_token) throw new Error('OAuth failed');
  return data.access_token;
}

main().catch((e) => {
  console.error('❌', e.message);
  process.exit(1);
});
