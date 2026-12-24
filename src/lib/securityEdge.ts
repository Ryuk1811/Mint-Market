/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Cross-Runtime Edge & Server Security Utilities:
 *   - Strict CORS Origin Allowlisting (no blind Origin reflection)
 *   - Pure-TS Strict XML/Tag Allowlist SVG Sanitizer (Cloudflare Workers & Node safe)
 *   - Tightened SVG CSP (style-src 'none')
 *   - Sliding-Window Rate Limiter (Workers + Node fallback)
 *   - Bounded Single-Use Anti-Replay Store (Challenges, E2EE Nonces, Consumed Tx Signatures)
 *   - Canonical Site Origin Pinning
 */

export const STRICT_SVG_CSP =
  "default-src 'none'; script-src 'none'; object-src 'none'; style-src 'none'; img-src 'self' data:; sandbox";

export function buildEdgeHtmlCspHeader(upgradeInsecure: boolean): string {
  const directives = [
    "default-src 'self'",
    "frame-ancestors 'self' https://aistudio.google.com https://*.google.com",
    "frame-src 'self' https://mintmarket1.firebaseapp.com https://accounts.google.com https://*.google.com https://recaptcha.net https://*.recaptcha.net https://connect.solflare.com https://*.solflare.com",
    "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://apis.google.com https://www.gstatic.com https://www.google.com https://www.googletagmanager.com https://www.google-analytics.com https://www.clarity.ms https://*.clarity.ms https://recaptcha.net https://*.recaptcha.net https://cdn.ui.porsche.com https://static.cloudflareinsights.com",
    "script-src-attr 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdn.ui.porsche.com",
    "font-src 'self' https://fonts.gstatic.com data: https://cdn.ui.porsche.com",
    "img-src 'self' data: blob: https:",
    "connect-src 'self' https://*.google.com https://*.googleapis.com https://www.googletagmanager.com https://*.google-analytics.com https://*.clarity.ms https://c.bing.com https://*.firebaseio.com https://*.identitytoolkit.googleapis.com https://securetoken.googleapis.com https://*.solana.com https://*.alchemy.com https://*.pokt.network https://*.publicnode.com https://*.extrnode.com https://*.helius-rpc.com https://*.helius.xyz https://*.r2.cloudflarestorage.com https://*.cloudflare.com https://api.devnet.solana.com https://*.ipfs.io https://*.infura-ipfs.io wss://*.solana.com wss://*.alchemy.com wss://*.pokt.network wss://*.publicnode.com",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ];
  if (upgradeInsecure) {
    directives.push('upgrade-insecure-requests');
  }
  return directives.join('; ');
}

export function timingSafeEqualStrings(a: string, b: string): boolean {
  const bytesA = new TextEncoder().encode(a);
  const bytesB = new TextEncoder().encode(b);
  const maxLen = Math.max(bytesA.length, bytesB.length);
  let diff = bytesA.length ^ bytesB.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (bytesA[i] ?? 0) ^ (bytesB[i] ?? 0);
  }
  return diff === 0;
}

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

const ALLOWED_SVG_TAGS = new Map<string, string>([
  ['svg', 'svg'],
  ['g', 'g'],
  ['defs', 'defs'],
  ['symbol', 'symbol'],
  ['title', 'title'],
  ['desc', 'desc'],
  ['metadata', 'metadata'],
  ['path', 'path'],
  ['rect', 'rect'],
  ['circle', 'circle'],
  ['ellipse', 'ellipse'],
  ['line', 'line'],
  ['polyline', 'polyline'],
  ['polygon', 'polygon'],
  ['text', 'text'],
  ['tspan', 'tspan'],
  ['lineargradient', 'linearGradient'],
  ['radialgradient', 'radialGradient'],
  ['stop', 'stop'],
  ['pattern', 'pattern'],
  ['clippath', 'clipPath'],
  ['mask', 'mask'],
  ['marker', 'marker'],
  ['filter', 'filter'],
  ['feblend', 'feBlend'],
  ['fecolormatrix', 'feColorMatrix'],
  ['fecomponenttransfer', 'feComponentTransfer'],
  ['fecomposite', 'feComposite'],
  ['feconvolvematrix', 'feConvolveMatrix'],
  ['fediffuselighting', 'feDiffuseLighting'],
  ['fedisplacementmap', 'feDisplacementMap'],
  ['fedistantlight', 'feDistantLight'],
  ['fedropshadow', 'feDropShadow'],
  ['feflood', 'feFlood'],
  ['fefunca', 'feFuncA'],
  ['fefuncb', 'feFuncB'],
  ['fefuncg', 'feFuncG'],
  ['fefuncr', 'feFuncR'],
  ['fegaussianblur', 'feGaussianBlur'],
  ['femerge', 'feMerge'],
  ['femergenode', 'feMergeNode'],
  ['femorphology', 'feMorphology'],
  ['feoffset', 'feOffset'],
  ['fepointlight', 'fePointLight'],
  ['fespecularlighting', 'feSpecularLighting'],
  ['fespotlight', 'feSpotLight'],
  ['fetile', 'feTile'],
  ['feturbulence', 'feTurbulence'],
  ['switch', 'switch'],
  ['view', 'view'],
]);

const ALLOWED_SVG_ATTRS = new Set<string>([
  'xmlns',
  'xmlns:xlink',
  'version',
  'baseprofile',
  'id',
  'class',
  'lang',
  'tabindex',
  'width',
  'height',
  'x',
  'y',
  'x1',
  'y1',
  'x2',
  'y2',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'fx',
  'fy',
  'fr',
  'viewbox',
  'preserveaspectratio',
  'transform',
  'gradientunits',
  'gradienttransform',
  'spreadmethod',
  'patternunits',
  'patterncontentunits',
  'patterntransform',
  'clippathunits',
  'maskunits',
  'maskcontentunits',
  'filterunits',
  'primitiveunits',
  'markerunits',
  'markerwidth',
  'markerheight',
  'refx',
  'refy',
  'orient',
  'd',
  'points',
  'pathlength',
  'dx',
  'dy',
  'rotate',
  'textlength',
  'lengthadjust',
  'fill',
  'fill-opacity',
  'fill-rule',
  'stroke',
  'stroke-width',
  'stroke-opacity',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-miterlimit',
  'stroke-dasharray',
  'stroke-dashoffset',
  'opacity',
  'color',
  'stop-color',
  'stop-opacity',
  'flood-color',
  'flood-opacity',
  'lighting-color',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'text-anchor',
  'dominant-baseline',
  'alignment-baseline',
  'letter-spacing',
  'word-spacing',
  'clip-path',
  'clip-rule',
  'mask',
  'filter',
  'marker-start',
  'marker-mid',
  'marker-end',
  'display',
  'visibility',
  'overflow',
  'shape-rendering',
  'image-rendering',
  'text-rendering',
  'color-interpolation',
  'color-interpolation-filters',
  'offset',
  'in',
  'in2',
  'result',
  'mode',
  'type',
  'values',
  'stddeviation',
  'k1',
  'k2',
  'k3',
  'k4',
  'operator',
  'radius',
  'scale',
  'xchannelselector',
  'ychannelselector',
  'basefrequency',
  'numoctaves',
  'seed',
  'stitchtiles',
  'order',
  'kernelmatrix',
  'divisor',
  'bias',
  'targetx',
  'targety',
  'edgemode',
  'kernelunitlength',
  'preservealpha',
  'surfacescale',
  'specularconstant',
  'specularexponent',
  'diffuseconstant',
  'azimuth',
  'elevation',
  'pointsatx',
  'pointsaty',
  'pointsatz',
  'limitingconeangle',
  'vector-effect',
  'paint-order',
  'mix-blend-mode',
  'isolation',
  'xml:space',
]);

const FORBIDDEN_SVG_ATTRS = new Set<string>([
  'style',
  'href',
  'xlink:href',
  'src',
  'action',
  'formaction',
  'poster',
  'background',
  'ping',
  'srcdoc',
  'srcset',
]);

function decodeBasicXmlEntities(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);?/gi, (_, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);?/g, (_, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&colon;/gi, ':')
    .replace(/&tab;|&newline;/gi, '');
}

function isSafeSvgAttrValue(attrLower: string, rawValue: string): boolean {
  const normalized = decodeBasicXmlEntities(rawValue).replace(/[\u0000-\u0020]+/g, ' ').trim();
  const compact = normalized.replace(/\s+/g, '').toLowerCase();

  if (attrLower === 'xmlns') {
    return normalized === 'http://www.w3.org/2000/svg';
  }
  if (attrLower === 'xmlns:xlink') {
    return normalized === 'http://www.w3.org/1999/xlink';
  }

  if (
    compact.includes('javascript:') ||
    compact.includes('vbscript:') ||
    compact.includes('data:') ||
    compact.includes('expression(') ||
    compact.includes('@import') ||
    /https?:|\/\//i.test(compact)
  ) {
    return false;
  }

  return true;
}

function escapeXmlAttr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function sanitizeSvgAttributes(rawAttrs: string): string {
  const kept: string[] = [];
  const attrPattern = /([a-zA-Z_:][a-zA-Z0-9:._-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let match: RegExpExecArray | null;

  while ((match = attrPattern.exec(rawAttrs)) !== null) {
    const rawName = match[1];
    const lowerName = rawName.toLowerCase();
    if (lowerName.startsWith('on') || FORBIDDEN_SVG_ATTRS.has(lowerName)) {
      continue;
    }
    const isAllowed = ALLOWED_SVG_ATTRS.has(lowerName) || /^aria-[a-z0-9_-]+$/.test(lowerName);
    if (!isAllowed) {
      continue;
    }

    const rawVal = match[2] ?? match[3] ?? match[4] ?? '';
    if (!isSafeSvgAttrValue(lowerName, rawVal)) {
      continue;
    }

    kept.push(`${rawName}="${escapeXmlAttr(rawVal)}"`);
  }

  return kept.length > 0 ? ` ${kept.join(' ')}` : '';
}

/**
 * Strict pure-TypeScript SVG sanitizer for both Express and Cloudflare Edge Functions:
 * strips XML comments, rejects DTD/entity declarations, <style>, animation tags, <use>,
 * external URI references, scripts, <foreignObject>, and inline event handlers,
 * then enforces a strict tag and attribute allowlist with zero DOM/jsdom dependency.
 */
export function sanitizeAndValidateSvg(rawSvg: string): { valid: true; svg: string } | { valid: false; reason: string } {
  const withoutComments = rawSvg
    .replace(/^\uFEFF/, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<\?xml(?!-stylesheet)\b[^?]*\?>/gi, '')
    .trim();

  if (!withoutComments.toLowerCase().includes('<svg')) {
    return { valid: false, reason: 'File is not a valid SVG document.' };
  }

  if (/<!(?:doctype|entity|element|attlist|notation)\b|<!\[cdata\[|<\?xml-stylesheet\b/i.test(withoutComments)) {
    return {
      valid: false,
      reason: 'SVG contains disallowed DTD, entity, CDATA, or external stylesheet declarations.',
    };
  }

  if (
    /<\/?\s*(?:[a-z0-9_-]+:)?(script|foreignobject|iframe|frame|frameset|object|embed|applet|style|link|meta|base|animate|animatetransform|animatemotion|animatecolor|set|mpath|use|audio|video|canvas|handler|listener)\b/i.test(
      withoutComments
    )
  ) {
    return {
      valid: false,
      reason: 'SVG contains disallowed active, styling, animation, or external reference elements.',
    };
  }

  const decodedForScan = decodeBasicXmlEntities(withoutComments);
  if (
    /\son[a-z0-9_-]*\s*=/i.test(decodedForScan) ||
    /(?:javascript|vbscript)\s*:/i.test(decodedForScan) ||
    /data\s*:\s*(?:text\/html|application\/|image\/svg\+xml)/i.test(decodedForScan) ||
    /(?:xlink:)?href\s*=\s*["']\s*(?:https?:|\/\/|data:|javascript:|vbscript:)/i.test(decodedForScan) ||
    /url\s*\(\s*["']?\s*(?:https?:|\/\/|data:|javascript:)/i.test(decodedForScan) ||
    /@import\b|expression\s*\(/i.test(decodedForScan)
  ) {
    return {
      valid: false,
      reason: 'SVG contains disallowed event handlers, scripting URIs, or external network references.',
    };
  }

  const sanitized = withoutComments.replace(
    /<(\/?)\s*([a-zA-Z][a-zA-Z0-9:_-]*)([^>]*?)(\/?)>/g,
    (_full, slash: string, rawTagName: string, rawAttrs: string, selfClose: string) => {
      const localName = rawTagName.includes(':')
        ? rawTagName.toLowerCase().startsWith('svg:')
          ? rawTagName.slice(4)
          : ''
        : rawTagName;
      const canonicalTag = ALLOWED_SVG_TAGS.get(localName.toLowerCase());
      if (!canonicalTag) {
        return '';
      }
      if (slash) {
        return `</${canonicalTag}>`;
      }
      const cleanAttrs = sanitizeSvgAttributes(rawAttrs);
      return `<${canonicalTag}${cleanAttrs}${selfClose ? '/' : ''}>`;
    }
  );

  if (!/<svg\b/i.test(sanitized)) {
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

  if (!d1Db) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('D1 database is required for anti-replay ledger; no in-memory fallback.');
    }
    // Dev-only in-memory fallback (explicit, not silent).
    console.warn('[securityEdge] D1 not available; using in-memory anti-replay ledger (dev only).');
    replayLedger.set(key, now + ttlMs);
    return true;
  }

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
    throw new Error('D1 anti-replay ledger operation failed.');
  }

  return true;
}

/**
 * Cross-runtime sliding-window rate limiter (isolate memory + Cache-safe bucket accounting).
 */
const edgeRateBuckets = new Map<string, { count: number; resetAtMs: number }>();

export async function checkEdgeRateLimit(params: {
  bucketKey: string;
  limit: number;
  windowMs: number;
  d1Db?: D1Database;
}): Promise<{ allowed: boolean; remaining: number; retryAfterSeconds: number }> {
  const now = Date.now();

  if (!params.d1Db) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('D1 database is required for rate limiting; no in-memory fallback.');
    }
    console.warn('[securityEdge] D1 not available; using in-memory rate-limit buckets (dev only).');
    if (edgeRateBuckets.size > 4000) {
      for (const [k, entry] of edgeRateBuckets.entries()) {
        if (entry.resetAtMs <= now) edgeRateBuckets.delete(k);
      }
    }
    const existing = edgeRateBuckets.get(params.bucketKey);
    if (!existing || existing.resetAtMs <= now) {
      edgeRateBuckets.set(params.bucketKey, { count: 1, resetAtMs: now + params.windowMs });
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

  // D1-backed rate limiting path
  try {
    const tableName = 'rate_limit_buckets';
    await params.d1Db
      .prepare(
        `CREATE TABLE IF NOT EXISTS ${tableName} (
          bucket_key TEXT PRIMARY KEY,
          count INTEGER NOT NULL DEFAULT 0,
          reset_at_ms INTEGER NOT NULL
        )`
      )
      .run();
    await params.d1Db
      .prepare(`DELETE FROM ${tableName} WHERE reset_at_ms < ?`)
      .bind(now)
      .run();
    const row = await params.d1Db
      .prepare(`SELECT count, reset_at_ms FROM ${tableName} WHERE bucket_key = ?`)
      .bind(params.bucketKey)
      .first<{ count: number; reset_at_ms: number }>();
    if (!row || row.reset_at_ms < now) {
      await params.d1Db
        .prepare(
          `INSERT INTO ${tableName} (bucket_key, count, reset_at_ms) VALUES (?, 1, ?)`
        )
        .bind(params.bucketKey, now + params.windowMs)
        .run();
      return {
        allowed: true,
        remaining: Math.max(0, params.limit - 1),
        retryAfterSeconds: Math.ceil(params.windowMs / 1000),
      };
    }
    if (row.count >= params.limit) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil((row.reset_at_ms - now) / 1000)),
      };
    }
    await params.d1Db
      .prepare(`UPDATE ${tableName} SET count = count + 1 WHERE bucket_key = ?`)
      .bind(params.bucketKey)
      .run();
    return {
      allowed: true,
      remaining: Math.max(0, params.limit - row.count - 1),
      retryAfterSeconds: Math.max(1, Math.ceil((row.reset_at_ms - now) / 1000)),
    };
  } catch {
    throw new Error('D1 rate-limit operation failed.');
  }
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
  headers.set('X-Frame-Options', 'SAMEORIGIN');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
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
