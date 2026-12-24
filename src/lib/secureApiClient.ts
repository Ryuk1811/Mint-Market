/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Client-Side Encrypted Fetch & App Check Attestation Transport (`X-MM-E2EE: 1`)
 * Performs automatic ECDH P-256 + HKDF-SHA256 + AES-256-GCM request & response encryption
 * against Express and Cloudflare Pages API endpoints, plus fresh single-use challenge fetching.
 */

import { getToken, type AppCheck } from 'firebase/app-check';
import { getNetwork } from './devnetState';
import {
  E2EE_HEADER_NAME,
  openE2eeJsonResponse,
  sealE2eeJsonRequest,
  type E2eeEncryptedResponseEnvelope,
} from './e2eeCrypto';

let cachedKeyBundle: {
  keyId: string;
  serverPublicKeyJwk: JsonWebKey;
  fetchedAtMs: number;
} | null = null;

let registeredAppCheck: AppCheck | null = null;

export function registerClientAppCheck(instance: AppCheck | null): void {
  registeredAppCheck = instance;
}

export async function getClientAppCheckHeader(): Promise<Record<string, string>> {
  if (!registeredAppCheck) return {};
  try {
    const res = await getToken(registeredAppCheck, false);
    if (res?.token) {
      return { 'X-Firebase-AppCheck': res.token };
    }
  } catch {
    // Graceful fallback when App Check site key is not active in local preview
  }
  return {};
}

async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit = {},
  timeoutMs = 20_000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, {
      ...init,
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('Request timed out while waiting for the Mint Market server. Please try again.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function safeParseResponseJson<T>(resp: Response): Promise<T> {
  const rawText = await resp.text();
  if (!rawText) {
    return {
      ok: false,
      error: `Empty response from server (HTTP ${resp.status}).`,
    } as unknown as T;
  }
  try {
    return JSON.parse(rawText) as T;
  } catch {
    return {
      ok: false,
      error:
        resp.status >= 500
          ? `Server error (HTTP ${resp.status}). Please try again shortly.`
          : `Unexpected server response (HTTP ${resp.status}).`,
    } as unknown as T;
  }
}

async function getServerE2eeKey(forceRefresh = false): Promise<{
  keyId: string;
  serverPublicKeyJwk: JsonWebKey;
} | null> {
  const now = Date.now();
  if (!forceRefresh && cachedKeyBundle && now - cachedKeyBundle.fetchedAtMs < 4 * 60 * 1000) {
    return {
      keyId: cachedKeyBundle.keyId,
      serverPublicKeyJwk: cachedKeyBundle.serverPublicKeyJwk,
    };
  }

  try {
    const resp = await fetchWithTimeout('/api/security/e2ee-key', { cache: 'no-store' }, 10_000);
    if (!resp.ok) return null;
    const json = await safeParseResponseJson<{
      ok?: boolean;
      keyId?: string;
      serverPublicKeyJwk?: JsonWebKey;
    }>(resp);
    if (!json.ok || !json.keyId || !json.serverPublicKeyJwk) {
      return null;
    }
    cachedKeyBundle = {
      keyId: json.keyId,
      serverPublicKeyJwk: json.serverPublicKeyJwk,
      fetchedAtMs: now,
    };
    return {
      keyId: json.keyId,
      serverPublicKeyJwk: json.serverPublicKeyJwk,
    };
  } catch {
    return null;
  }
}

export async function fetchServerSecurityChallenge(
  purpose: 'upload' | 'prepare-mint' | 'cosign' | 'upload-url' | 'cancel' | 'metadata'
): Promise<{
  nonce: string;
  challengeToken: string;
  domain: string;
  expiresAtMs: number;
}> {
  const appCheckHeaders = await getClientAppCheckHeader();
  const resp = await fetchWithTimeout(
    `/api/security/challenge?purpose=${encodeURIComponent(purpose)}`,
    {
      method: 'GET',
      cache: 'no-store',
      headers: {
        'X-MM-Network': getNetwork(),
        ...appCheckHeaders,
      },
    },
    10_000
  );
  const json = await safeParseResponseJson<{
    ok?: boolean;
    error?: string;
    nonce?: string;
    challengeToken?: string;
    domain?: string;
    expiresAtMs?: number;
  }>(resp);
  if (!resp.ok || !json.ok || !json.nonce || !json.challengeToken) {
    throw new Error(json.error || 'Could not acquire single-use security challenge.');
  }
  return {
    nonce: json.nonce,
    challengeToken: json.challengeToken,
    domain: json.domain || (typeof window !== 'undefined' ? window.location.host : 'mintmarket.org'),
    expiresAtMs: json.expiresAtMs ?? Date.now() + 300_000,
  };
}

export async function secureApiJson<T = unknown>(
  url: string,
  options: {
    method: 'POST' | 'PATCH' | 'PUT';
    body: unknown;
    headers?: Record<string, string>;
  }
): Promise<{ ok: boolean; status: number; data: T }> {
  const appCheckHeaders = await getClientAppCheckHeader();
  const networkHeader = { 'X-MM-Network': getNetwork() };
  const pathname = url.startsWith('http') ? new URL(url).pathname : url.split('?')[0];

  const keyBundle = await getServerE2eeKey(false);
  if (keyBundle && typeof crypto !== 'undefined' && crypto.subtle) {
    const sealed = await sealE2eeJsonRequest({
      serverPublicKeyJwk: keyBundle.serverPublicKeyJwk,
      keyId: keyBundle.keyId,
      method: options.method,
      pathname,
      payload: options.body,
    });

    const sendEncrypted = async (env: typeof sealed) => {
      const resp = await fetchWithTimeout(
        url,
        {
          method: options.method,
          headers: {
            'Content-Type': 'application/json',
            [E2EE_HEADER_NAME]: '1',
            ...networkHeader,
            ...appCheckHeaders,
            ...(options.headers ?? {}),
          },
          body: JSON.stringify(env.envelope),
        },
        35_000
      );
      const raw = await safeParseResponseJson<E2eeEncryptedResponseEnvelope | T>(resp);
      if (
        raw &&
        typeof raw === 'object' &&
        'encrypted' in raw &&
        (raw as E2eeEncryptedResponseEnvelope).encrypted === true
      ) {
        const decrypted = await openE2eeJsonResponse<T>({
          envelope: raw as E2eeEncryptedResponseEnvelope,
          responseKey: env.responseKey,
          responseAad: env.responseAad,
        });
        return { ok: resp.ok, status: resp.status, data: decrypted };
      }
      return { ok: resp.ok, status: resp.status, data: raw as T };
    };

    const firstAttempt = await sendEncrypted(sealed);
    // Retry once if server key rotated
    if (
      !firstAttempt.ok &&
      firstAttempt.status === 400 &&
      typeof (firstAttempt.data as { error?: string })?.error === 'string' &&
      (firstAttempt.data as { error: string }).error.includes('keyId')
    ) {
      const refreshed = await getServerE2eeKey(true);
      if (refreshed) {
        const reSealed = await sealE2eeJsonRequest({
          serverPublicKeyJwk: refreshed.serverPublicKeyJwk,
          keyId: refreshed.keyId,
          method: options.method,
          pathname,
          payload: options.body,
        });
        return sendEncrypted(reSealed);
      }
    }
    return firstAttempt;
  }

  const resp = await fetchWithTimeout(
    url,
    {
      method: options.method,
      headers: {
        'Content-Type': 'application/json',
        ...networkHeader,
        ...appCheckHeaders,
        ...(options.headers ?? {}),
      },
      body: JSON.stringify(options.body),
    },
    35_000
  );
  const data = await safeParseResponseJson<T>(resp);
  return { ok: resp.ok, status: resp.status, data };
}
