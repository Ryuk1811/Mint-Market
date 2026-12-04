/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { importX509, jwtVerify } from 'jose';

const FIREBASE_CERTS_URL =
  'https://www.googleapis.com/service_accounts/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedCerts: Record<string, string> | null = null;
let cachedCertsExpiresAtMs = 0;

async function fetchFirebasePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && cachedCerts && now < cachedCertsExpiresAtMs) {
    return cachedCerts;
  }

  const resp = await fetch(FIREBASE_CERTS_URL);
  if (!resp.ok) {
    throw new Error(`Failed to fetch Firebase public certificates (${resp.status}).`);
  }

  const cacheControl = resp.headers.get('cache-control') ?? '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const ttlSeconds = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;

  const data = (await resp.json()) as Record<string, string>;
  cachedCerts = data;
  cachedCertsExpiresAtMs = now + Math.max(300, ttlSeconds) * 1000;
  return data;
}

export interface VerifiedFirebaseUser {
  uid: string;
  email?: string;
}

export async function verifyFirebaseBearerToken(
  authHeader: string | null | undefined,
  projectId = 'mintmarket1'
): Promise<{ verified: true; user: VerifiedFirebaseUser } | { verified: false; error: string }> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { verified: false, error: 'Missing Authorization Bearer Firebase ID token.' };
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return { verified: false, error: 'Empty Firebase ID token.' };
  }

  try {
    let certs = await fetchFirebasePublicCerts(false);
    const verifyWithCerts = async (certMap: Record<string, string>) => {
      return jwtVerify(
        token,
        async (protectedHeader) => {
          const kid = protectedHeader.kid;
          if (!kid) {
            throw new Error('Firebase token missing key identifier (kid).');
          }
          if (!certMap[kid]) {
            certs = await fetchFirebasePublicCerts(true);
            if (!certs[kid]) {
              throw new Error('Unknown Firebase signing key id.');
            }
            return importX509(certs[kid], 'RS256');
          }
          return importX509(certMap[kid], 'RS256');
        },
        {
          issuer: `https://securetoken.google.com/${projectId}`,
          audience: projectId,
          algorithms: ['RS256'],
        }
      );
    };

    const { payload } = await verifyWithCerts(certs);
    const uid = typeof payload.sub === 'string' && payload.sub.length > 0 ? payload.sub : '';
    if (!uid) {
      return { verified: false, error: 'Firebase ID token missing subject (uid).' };
    }

    return {
      verified: true,
      user: {
        uid,
        email: typeof payload.email === 'string' ? payload.email : undefined,
      },
    };
  } catch (err) {
    return {
      verified: false,
      error: err instanceof Error ? err.message : 'Firebase token verification failed.',
    };
  }
}
