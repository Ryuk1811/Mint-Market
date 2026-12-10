/**
 * Lightweight IndexNow helper for pushing real-time listing and creator portfolio URL updates
 * to Bing, Yandex, and participating search engines.
 */

import { DEFAULT_CANONICAL_ORIGIN, normalizeOrigin } from './seoEngine';

const DEFAULT_PUBLIC_INDEXNOW_KEY = '8c9d4a6f2e1b73c0a5d8e2f4b6c1d9e7';
const INDEXNOW_ENDPOINT = 'https://api.indexnow.org/indexnow';

export function resolveIndexNowKey(configuredKey?: string): string {
  const clean = (configuredKey ?? '').trim();
  if (/^[a-zA-Z0-9-]{8,128}$/.test(clean)) {
    return clean;
  }
  return DEFAULT_PUBLIC_INDEXNOW_KEY;
}

export async function submitIndexNowBatch(params: {
  hostOrigin?: string;
  key?: string;
  urls: string[];
}): Promise<{ submitted: boolean; status?: number; urlCount: number }> {
  const origin = normalizeOrigin(params.hostOrigin ?? DEFAULT_CANONICAL_ORIGIN);
  let hostname = 'mintmarket.org';
  try {
    hostname = new URL(origin).hostname.toLowerCase();
  } catch {
    return { submitted: false, urlCount: 0 };
  }

  // Only notify IndexNow for live canonical domains (never localhost / preview sandboxes)
  if (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.pages.dev')
  ) {
    return { submitted: false, urlCount: 0 };
  }

  const key = resolveIndexNowKey(params.key);
  const urlList = Array.from(
    new Set(
      params.urls
        .map((u) => {
          try {
            return new URL(u, origin).toString();
          } catch {
            return '';
          }
        })
        .filter((u) => u.startsWith(origin))
    )
  ).slice(0, 100);

  if (urlList.length === 0) {
    return { submitted: false, urlCount: 0 };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  try {
    const res = await fetch(INDEXNOW_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      signal: controller.signal,
      body: JSON.stringify({
        host: hostname,
        key,
        keyLocation: `${origin}/${key}.txt`,
        urlList,
      }),
    });
    return { submitted: res.ok, status: res.status, urlCount: urlList.length };
  } catch {
    return { submitted: false, urlCount: urlList.length };
  } finally {
    clearTimeout(timer);
  }
}
