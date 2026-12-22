/**
 * Verify Firestore database exists and is writable using the service account.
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
  if (!resp.ok) throw new Error(`OAuth failed: ${resp.status} ${await resp.text()}`);
  const data = await resp.json() as { access_token?: string };
  return data.access_token ?? '';
}

async function main(): Promise<void> {
  console.log('🔑 Getting admin token...');
  const token = await getToken();
  console.log('   ✅ Token obtained\n');

  const base = `https://firestore.googleapis.com/v1/projects/${FIREBASE.projectId}/databases/(default)`;

  // 1. Check database exists
  const dbResp = await fetch(`${base}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (dbResp.ok) {
    const db = (await dbResp.json()) as { name?: string; locationId?: string; type?: string; databaseId?: string };
    console.log('✅ DATABASE EXISTS:', db.name);
    console.log('   location:', db.locationId, '| type:', db.type, '| state:', db.databaseId);
  } else {
    console.log('❌ Database check failed:', dbResp.status, await dbResp.text());
  }

  // 2. Test write
  console.log('\n✍️  Testing write...');
  const testDoc = {
    fields: {
      id: { stringValue: 'healthcheck_probe' },
      probe: { booleanValue: true },
      checkedAt: { timestampValue: new Date().toISOString() },
    },
  };
  const writeResp = await fetch(`${base}/documents/_healthcheck/${crypto.randomUUID()}`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(testDoc),
  });
  console.log(writeResp.ok ? '   ✅ WRITE OK' : `   ❌ WRITE FAILED: ${writeResp.status} ${await writeResp.text()}`);
}

main().catch((e) => {
  console.error('❌', e.message);
  process.exit(1);
});
