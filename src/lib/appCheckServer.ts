/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Firebase App Check Token Verification via Google App Check JWKS (`jose`).
 * Compatible with Node.js Express & Cloudflare Pages Functions.
 */

import { createRemoteJWKSet, jwtVerify } from 'jose';

const APP_CHECK_JWKS_URL = 'https://firebaseappcheck.googleapis.com/v1/jwks';
let cachedRemoteAppCheckJwks: ReturnType<typeof createRemoteJWKSet> | null = null;

function getRemoteAppCheckJwks() {
  if (!cachedRemoteAppCheckJwks) {
    cachedRemoteAppCheckJwks = createRemoteJWKSet(new URL(APP_CHECK_JWKS_URL));
  }
  return cachedRemoteAppCheckJwks;
}

export interface AppCheckVerificationResult {
  verified: boolean;
  enforced: boolean;
  appId?: string;
  error?: string;
}

export async function verifyFirebaseAppCheckToken(params: {
  tokenHeader: string | null | undefined;
  projectNumber?: string;
  enforced?: boolean;
}): Promise<AppCheckVerificationResult> {
  const enforced = Boolean(params.enforced);
  const token = params.tokenHeader?.trim();

  if (!token) {
    if (!enforced) {
      return { verified: true, enforced: false };
    }
    return {
      verified: false,
      enforced: true,
      error: 'Missing Firebase App Check attestation token.',
    };
  }

  const projectNumber = (params.projectNumber || '235083914014').trim();
  const expectedIssuer = `https://firebaseappcheck.googleapis.com/${projectNumber}`;
  const expectedAudience = `projects/${projectNumber}`;

  try {
    const { payload } = await jwtVerify(token, getRemoteAppCheckJwks(), {
      issuer: expectedIssuer,
      audience: expectedAudience,
      algorithms: ['RS256'],
    });
    const appId = typeof payload.sub === 'string' ? payload.sub : undefined;
    return {
      verified: true,
      enforced,
      appId,
    };
  } catch (err) {
    if (!enforced) {
      return { verified: true, enforced: false };
    }
    return {
      verified: false,
      enforced: true,
      error: err instanceof Error ? err.message : 'App Check attestation verification failed.',
    };
  }
}
