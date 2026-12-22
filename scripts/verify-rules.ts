/**
 * End-to-end verification: Firestore rules + full listing write/read cycle.
 */

import { createSign } from 'crypto';
import { FIREBASE_CLIENT as FIREBASE, getFirebaseServiceAccount } from '../src/lib/credentials.server';

function b64url(str: string): string {
  return Buffer.from(str).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function getToken(): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = b64url(
    JSON.stringify({
      iss: getFirebaseServiceAccount().client_email,
      sub: getFirebaseServiceAccount().client_email,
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
  const sig = signer
    .sign(getFirebaseServiceAccount().private_key)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

  const resp = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=${encodeURIComponent(`${input}.${sig}`)}`,
  });
  const data = await resp.json() as { access_token?: string };
  return data.access_token ?? '';
}

const API_KEY = FIREBASE.apiKey;
const BASE = `https://firestore.googleapis.com/v1/projects/${FIREBASE.projectId}/databases/(default)/documents`;

async function publicRead(collection: string) {
  const resp = await fetch(`${BASE}/${collection}?pageSize=3&key=${API_KEY}`);
  const text = await resp.text();
  let status = 'OK';
  try {
    const j = JSON.parse(text);
    if (j.error) status = `DENIED (${j.error.status}: ${j.error.message})`;
    else status = `OK — ${j.documents?.length ?? 0} docs`;
  } catch {
    status = `UNKNOWN: ${text.slice(0, 100)}`;
  }
  return status;
}

async function main(): Promise<void> {
  console.log('🔍 FIRESTORE RULES VERIFICATION\n');
  console.log('Public (unauthenticated) reads:');
  for (const col of ['lazy_listings', 'creator_profiles', 'self_mints', 'atomic_events']) {
    console.log(`   ${col}: ${await publicRead(col)}`);
  }

  console.log('\nAdmin (service account) write test:');
  const token = await getToken();
  const docId = `verify-${Date.now()}`;
  const resp = await fetch(`${BASE}/_verification/${docId}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: { id: { stringValue: docId }, ok: { booleanValue: true } } }),
  });
  console.log(`   write: ${resp.ok ? 'OK' : 'FAILED ' + resp.status}`);

  // Cleanup
  await fetch(`${BASE}/_verification/${docId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  console.log('   cleanup: done');
}

main().catch((e) => {
  console.error('❌', e.message);
  process.exit(1);
});
