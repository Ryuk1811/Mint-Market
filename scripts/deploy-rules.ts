/**
 * Deploy Firestore security rules using the service account.
 * Uses the Firestore Rules API directly (no gcloud/firebase CLI required).
 */

import { createSign } from 'crypto';
import { readFileSync } from 'fs';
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
  const rulesPath = new URL('../firestore.rules', import.meta.url);
  const rules = readFileSync(rulesPath, 'utf8');

  const token = await getToken();
  console.log('🔑 Token OK — deploying firestore.rules...\n');

  // 1. Create a ruleset via the Firebase Rules API
  const rulesetId = crypto.randomUUID();
  const rulesetResp = await fetch(
    `https://firebaserules.googleapis.com/v1/projects/${FIREBASE.projectId}/rulesets`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: `projects/${FIREBASE.projectId}/rulesets/${rulesetId}`,
        source: {
          files: [{ name: 'firestore.rules', content: rules }],
        },
      }),
    }
  );

  const rulesetBody = await rulesetResp.text();
  if (!rulesetResp.ok) {
    console.log('❌ Ruleset create failed:', rulesetResp.status);
    console.log(rulesetBody.slice(0, 900));
    process.exit(1);
  }

  const ruleset = JSON.parse(rulesetBody);
  console.log('✅ Ruleset created:', ruleset.name);
  console.log('   bytes:', rules.length);

  // 2. Release the ruleset to the default Firestore database via PATCH /releases/cloud.firestore.
  const releaseResp = await fetch(
    `https://firebaserules.googleapis.com/v1/projects/${FIREBASE.projectId}/releases/cloud.firestore`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        release: {
          name: `projects/${FIREBASE.projectId}/releases/cloud.firestore`,
          rulesetName: ruleset.name,
        },
      }),
    }
  );

  const releaseBody = await releaseResp.text();
  if (!releaseResp.ok) {
    console.log('❌ Release failed:', releaseResp.status);
    console.log(releaseBody.slice(0, 900));
    process.exit(1);
  }

  const release = JSON.parse(releaseBody);
  console.log('✅ Rules deployed and released:', release.name);
  console.log('   ruleset:', release.rulesetName);
  console.log('   createTime:', release.createTime);
}

main().catch((e) => {
  console.error('❌', e.message);
  process.exit(1);
});
