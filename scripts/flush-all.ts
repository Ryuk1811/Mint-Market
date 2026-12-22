/**
 * @license SPDX-License-Identifier: Apache-2.0
 *
 * FLUSH ALL — Purge Cloudflare R2 bucket + Firestore collections.
 * Uses the unified credentials (single source of truth).
 */

import { AwsClient } from 'aws4fetch';
import { createSign } from 'crypto';
import { FIREBASE_CLIENT as FIREBASE, getFirebaseServiceAccount, getR2AccessKeyId, getR2SecretAccessKey, R2_CLIENT } from '../src/lib/credentials.server';

const PROJECT_ID = FIREBASE.projectId;
const R2_ENDPOINT = R2_CLIENT.s3Endpoint.replace(/\/+$/, '');
const BUCKET = R2_CLIENT.bucketName;

// ── R2 (SigV4 via aws4fetch) ────────────────────────────────────────────────
const s3 = new AwsClient({
  accessKeyId: getR2AccessKeyId(),
  secretAccessKey: getR2SecretAccessKey(),
  region: 'auto',
  service: 's3',
});

async function listR2Keys(): Promise<string[]> {
  const keys: string[] = [];
  let token: string | undefined;

  do {
    const url = new URL(`${R2_ENDPOINT}/${BUCKET}`);
    url.searchParams.set('list-type', '2');
    url.searchParams.set('max-keys', '1000');
    if (token) url.searchParams.set('continuation-token', token);

    const resp = await s3.fetch(url.toString(), { method: 'GET' });
    if (!resp.ok) {
      const body = await resp.text().catch(() => '');
      throw new Error(`R2 list failed (${resp.status}): ${body.slice(0, 200)}`);
    }

    const xml = await resp.text();
    for (const m of xml.matchAll(/<Key>([^<]+)<\/Key>/g)) {
      if (m[1]) keys.push(m[1]);
    }

    const trunc = xml.includes('<IsTruncated>true</IsTruncated>');
    const next = xml.match(/<NextContinuationToken>([^<]+)<\/NextContinuationToken>/);
    token = trunc && next ? next[1] : undefined;
  } while (token);

  return keys;
}

async function deleteR2Key(key: string): Promise<void> {
  const url = `${R2_ENDPOINT}/${BUCKET}/${key.split('/').map(encodeURIComponent).join('/')}`;
  await s3.fetch(url, { method: 'DELETE' });
}

async function flushR2(): Promise<void> {
  console.log('☁️  Flushing R2 bucket...');
  const keys = await listR2Keys();
  console.log(`   Found ${keys.length} objects`);

  let deleted = 0;
  for (const key of keys) {
    try {
      await deleteR2Key(key);
      deleted++;
    } catch {
      // ignore individual failures
    }
  }

  const remaining = await listR2Keys();
  console.log(`   Deleted ${deleted} objects — ${remaining.length} remaining`);
}

// ── Firestore (JWT-bearer + REST API) ───────────────────────────────────────
const SERVICE_ACCOUNT = getFirebaseServiceAccount();

function b64url(str: string): string {
  return Buffer.from(str).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function getToken(): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = b64url(
    JSON.stringify({
      iss: SERVICE_ACCOUNT.client_email,
      sub: SERVICE_ACCOUNT.client_email,
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
      scope: 'https://www.googleapis.com/auth/cloud-platform https://www.googleapis.com/auth/datastore',
    })
  );
  const input = `${header}.${payload}`;
  const signer = createSign('RSA-SHA256');
  signer.update(input);
  signer.end();
  const sig = signer.sign(SERVICE_ACCOUNT.private_key).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const jwt = `${input}.${sig}`;

  const resp = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=${encodeURIComponent(jwt)}`,
  });
  if (!resp.ok) throw new Error(`OAuth failed: ${resp.status} ${await resp.text()}`);
  const data = await resp.json() as { access_token?: string };
  return data.access_token ?? '';
}

const FS_BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`;

async function flushFirestore(token: string): Promise<void> {
  console.log('🔥 Flushing Firestore...');
  const COLLECTIONS = [
    'users',
    'creator_profiles',
    'creator_slugs',
    'lazy_listings',
    'self_mints',
    'atomic_events',
    '_healthcheck',
  ];

  for (const col of COLLECTIONS) {
    let deleted = 0;
    let pageToken: string | undefined;
    try {
      do {
        const url = pageToken
          ? `${FS_BASE}/${col}?pageSize=500&pageToken=${encodeURIComponent(pageToken)}`
          : `${FS_BASE}/${col}?pageSize=500`;
        const resp = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
        if (!resp.ok) break;
        const data = await resp.json();
        const docs = (data as { documents?: unknown[] })?.documents ?? [];
        if (docs.length === 0) break;
        await Promise.all(
          docs.map((d: any) =>
            fetch(`${FS_BASE}/${encodeURIComponent(d.name)}`, {
              method: 'DELETE',
              headers: { Authorization: `Bearer ${token}` },
            })
          )
        );
        deleted += docs.length;
        pageToken = (data as { nextPageToken?: string })?.nextPageToken;
      } while (pageToken);
    } catch {
      // collection may not exist
    }
    console.log(`   ${col}: ${deleted} deleted`);
  }
}

async function main(): Promise<void> {
  console.log('🚀 FLUSH ALL — R2 + Firestore\n');
  await flushR2();
  try {
    const token = await getToken();
    await flushFirestore(token);
  } catch (e: any) {
    console.log(`\n⚠️  Firestore flush skipped: ${e.message}`);
  }
  console.log('\n✅ Flush complete.');
}

main().catch((e) => {
  console.error('❌', e.message);
  process.exit(1);
});
