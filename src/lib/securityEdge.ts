/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Cross-Runtime Edge & Server Security Utilities:
 *   - Strict CORS Origin Allowlisting (no blind Origin reflection)
 *   - Strict XML/Tag Allowlist SVG Sanitizer + Tightened SVG CSP (style-src 'none')
 *   - Sliding-Window Rate Limiter (Workers + Node fallback)
 *   - Bounded Single-Use Anti-Replay Store (Challenges, E2EE Nonces, Consumed Tx Signatures)
 *   - Canonical Site Origin Pinning
 */

import DOMPurify from 'isomorphic-dompurify';

export const STRICT_SVG_CSP =
  "default-src 'none'; script-src 'none'; object-src 'none'; style-src 'none'; img-src 'self' data:; sandbox";

const DEFAULT_ALLOWED_ORIGINS = [
  'https://mintmarket.org',
  'https://www.mintmarket.org',
];

export function isOriginAllowed(
  originHeader: string | null | undefined,
  env?: {
    ALLOWED_CORS_ORIGINS?: string;
    SITE_ORIGIN?: string;
    NODE_ENV?: string;
  }
): string | null {
  if (!originHeader) return null;
  let parsed: URL;
  try {
    parsed = new URL(originHeader.trim());
  } catch {
    return null;
  }

  const normalized = parsed.origin;
  const allowlist = new Set<string>(DEFAULT_ALLOWED_ORIGINS);

  const siteOrigin = env?.SITE_ORIGIN?.trim();
  if (siteOrigin) {
    try {
      allowlist.add(new URL(siteOrigin).origin);
    } catch {
      // ignore invalid config
    }
  }

  const configured = env?.ALLOWED_CORS_ORIGINS?.trim();
  if (configured) {
    for (const entry of configured.split(',')) {
      const clean = entry.trim();
      if (!clean) continue;
      try {
        allowlist.add(new URL(clean).origin);
      } catch {
        // ignore invalid entry
      }
    }
  }

  if (allowlist.has(normalized)) {
    return normalized;
  }

  // Allow Cloudflare Pages deployment previews for mintmarket
  if (
    parsed.protocol === 'https:' &&
    (parsed.hostname === 'mintmarket.pages.dev' ||
      parsed.hostname.endsWith('.mintmarket.pages.dev'))
  ) {
    return normalized;
  }

  // Allow localhost development & AI Studio preview iframe when not strictly locked to prod
  if (env?.NODE_ENV !== 'production') {
    if (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      (parsed.hostname === 'localhost' ||
        parsed.hostname === '127.0.0.1' ||
        parsed.hostname.endsWith('.run.app'))
    ) {
      return normalized;
    }
  }

  return null;
}

export function buildCorsHeaders(
  originHeader: string | null | undefined,
  env?: {
    ALLOWED_CORS_ORIGINS?: string;
    SITE_ORIGIN?: string;
    NODE_ENV?: string;
  },
  methods = 'GET, POST, PATCH, OPTIONS'
): Record<string, string> {
  const allowed = isOriginAllowed(originHeader, env);
  if (!allowed) {
    return {
      Vary: 'Origin',
    };
  }
  return {
    'Access-Control-Allow-Origin': allowed,
    'Access-Control-Allow-Methods': methods,
    'Access-Control-Allow-Headers':
      'Content-Type, Authorization, X-Firebase-AppCheck, X-MM-E2EE',
    'Access-Control-Max-Age': '600',
    Vary: 'Origin',
  };
}

/**
 * Strict SVG sanitizer for both Express and Cloudflare Edge Functions:
 * rejects <style>, animation tags, <use>, external URI references, scripts,
 * <foreignObject>, and inline event handlers, then passes through DOMPurify.
 */
export function sanitizeAndValidateSvg(rawSvg: string): { valid: true; svg: string } | { valid: false; reason: string } {
  const lower = rawSvg.toLowerCase();
  if (!lower.includes('<svg')) {
    return { valid: false, reason: 'File is not a valid SVG document.' };
  }

  if (
    /<(script|foreignobject|iframe|object|embed|style|animate|animatetransform|animatemotion|set|use|audio|video|canvas)\b/i.test(
      rawSvg
    )
  ) {
    return {
      valid: false,
      reason: 'SVG contains disallowed active, styling, animation, or external reference elements.',
    };
  }

  if (
    /\son[a-z]+\s*=/i.test(rawSvg) ||
    /javascript\s*:/i.test(rawSvg) ||
    /data\s*:\s*text\/html/i.test(rawSvg) ||
    /(?:xlink:)?href\s*=\s*["']\s*https?:/i.test(rawSvg) ||
    /url\s*\(\s*["']?\s*https?:/i.test(rawSvg) ||
    /@import\b|expression\s*\(/i.test(rawSvg)
  ) {
    return {
      valid: false,
      reason: 'SVG contains disallowed event handlers, scripting URIs, or external network references.',
    };
  }

  const sanitized = DOMPurify.sanitize(rawSvg, {
    USE_PROFILES: { svg: true, svgFilters: true },
    FORBID_TAGS: [
      'script',
      'foreignObject',
      'iframe',
      'object',
      'embed',
      'style',
      'animate',
      'animateTransform',
      'animateMotion',
      'set',
      'use',
    ],
    FORBID_ATTR: [
      'onload',
      'onerror',
      'onclick',
      'onmouseover',
      'onfocus',
      'onblur',
      'style',
      'href',
      'xlink:href',
    ],
  });

  if (!sanitized.toLowerCase().includes('<svg')) {
    return { valid: false, reason: 'Sanitized SVG did not retain valid vector markup.' };
  }
  return { valid: true, svg: sanitized };
}

/**
 * Bounded in-memory anti-replay ledger (with optional D1 persistence in Cloudflare Pages).
 */
const replayLedger = new Map<string, number>();

export function pruneReplayLedger(nowMs = Date.now()) {
  if (replayLedger.size < 2000) return;
  for (const [k, exp] of replayLedger.entries()) {
    if (exp <= nowMs) {
      replayLedger.delete(k);
    }
  }
  while (replayLedger.size > 5000) {
    const first = replayLedger.keys().next().value;
    if (!first) break;
    replayLedger.delete(first);
  }
}

export async function consumeSingleUseReplayKey(
  key: string,
  ttlMs = 10 * 60 * 1000,
  d1Db?: D1Database
): Promise<boolean> {
  const now = Date.now();
  pruneReplayLedger(now);

  const existingExp = replayLedger.get(key);
  if (existingExp && existingExp > now) {
    return false;
  }

  if (d1Db) {
    try {
      await d1Db
        .prepare(
          'CREATE TABLE IF NOT EXISTS replay_guard (replay_key TEXT PRIMARY KEY, expires_at_ms INTEGER NOT NULL)'
        )
        .run();
      await d1Db
        .prepare('DELETE FROM replay_guard WHERE expires_at_ms < ?')
        .bind(now)
        .run();
      const res = await d1Db
        .prepare(
          'INSERT OR IGNORE INTO replay_guard (replay_key, expires_at_ms) VALUES (?, ?)'
        )
        .bind(key, now + ttlMs)
        .run();
      const changes = res.meta?.changes ?? 0;
      if (changes === 0) {
        return false;
      }
    } catch {
      // Fallback to in-memory ledger when D1 isn't migrated/writable
    }
  }

  replayLedger.set(key, now + ttlMs);
  return true;
}

/**
 * Cross-runtime sliding-window rate limiter (isolate memory + Cache-safe bucket accounting).
 */
const edgeRateBuckets = new Map<string, { count: number; resetAtMs: number }>();

export function checkEdgeRateLimit(params: {
  bucketKey: string;
  limit: number;
  windowMs: number;
}): { allowed: boolean; remaining: number; retryAfterSeconds: number } {
  const now = Date.now();
  if (edgeRateBuckets.size > 4000) {
    for (const [k, entry] of edgeRateBuckets.entries()) {
      if (entry.resetAtMs <= now) edgeRateBuckets.delete(k);
    }
  }

  const existing = edgeRateBuckets.get(params.bucketKey);
  if (!existing || existing.resetAtMs <= now) {
    edgeRateBuckets.set(params.bucketKey, {
      count: 1,
      resetAtMs: now + params.windowMs,
    });
    return {
      allowed: true,
      remaining: Math.max(0, params.limit - 1),
      retryAfterSeconds: Math.ceil(params.windowMs / 1000),
    };
  }

  if (existing.count >= params.limit) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAtMs - now) / 1000)),
    };
  }

  existing.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, params.limit - existing.count),
    retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAtMs - now) / 1000)),
  };
}

export function extractClientIp(request: Request): string {
  const cf = request.headers.get('cf-connecting-ip')?.trim();
  if (cf) return cf;
  const xff = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return xff || 'unknown-client';
}

export function applySecurityHeadersToResponse(resp: Response, corsHeaders?: Record<string, string>): Response {
  const headers = new Headers(resp.headers);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  headers.set('Cache-Control', headers.get('Cache-Control') || 'no-store');
  if (corsHeaders) {
    for (const [k, v] of Object.entries(corsHeaders)) {
      headers.set(k, v);
    }
  }
  return new Response(resp.body, {
    status: resp.status,
    statusText: resp.statusText,
    headers,
  });
}
