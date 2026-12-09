import type { Env } from './health';
import { CANONICAL_SITE_ORIGIN, normalizeCanonicalSiteOrigin } from '../../src/lib/ipfsR2Archive';
import { buildProvenanceSealSvg } from '../../src/lib/optionBHandoff';
import { STRICT_SVG_CSP } from '../../src/lib/securityEdge';

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  const name = url.searchParams.get('n') ?? 'Mint Market 1-of-1';
  const nftType = url.searchParams.get('t') ?? 'Art';
  const listingId = url.searchParams.get('id') ?? 'mm-001';
  const pinnedSite = normalizeCanonicalSiteOrigin(env.SITE_ORIGIN || CANONICAL_SITE_ORIGIN);

  const svg = buildProvenanceSealSvg({
    name,
    nftType,
    listingId,
    site: pinnedSite,
  });

  return new Response(svg, {
    headers: {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': STRICT_SVG_CSP,
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  });
};
