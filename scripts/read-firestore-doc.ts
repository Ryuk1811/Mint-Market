/**
 * Read the raw Firestore document for a listing (diagnostic helper).
 * Usage: bun run scripts/read-firestore-doc.ts <listingId>
 */

import { createSign } from 'crypto';
import { getFirebaseServiceAccount } from '../src/lib/credentials.server';

function b64url(s: string): string {
  return Buffer.from(s).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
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
      scope:
        'https://www.googleapis.com/auth/cloud-platform https://www.googleapis.com/auth/datastore',
    })
  );
  const signer = createSign('RSA-SHA256');
  signer.update(`${header}.${payload}`);
  signer.end();
  const sig = signer
    .sign(getFirebaseServiceAccount().private_key)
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

async function main(): Promise<void> {
  const listingId = process.argv[2] ?? '9019f6e5-d90e-453a-8cb4-c7564e454897';
  const token = await getToken();
  const base = 'https://firestore.googleapis.com/v1/projects/mintmarket1/databases/(default)/documents';
  const resp = await fetch(`${base}/lazy_listings/${listingId}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!resp.ok) {
    console.log('HTTP', resp.status, await resp.text());
    return;
  }
  const j = (await resp.json()) as { fields?: Record<string, Record<string, unknown>> };
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(j.fields ?? {})) {
    out[k] =
      v.stringValue ??
      v.integerValue ??
      v.doubleValue ??
      v.booleanValue ??
      v.timestampValue ??
      v.nullValue ??
      v.arrayValue ??
      v.mapValue;
  }
  console.log(JSON.stringify(out, null, 2));
}

main().catch((e) => {
  console.error('❌', e.message);
  process.exit(1);
});
