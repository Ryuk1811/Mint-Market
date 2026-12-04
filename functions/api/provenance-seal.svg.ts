import type { Env } from './health';
import { buildProvenanceSealSvg } from '../../src/lib/optionBHandoff';

export const onRequestGet: PagesFunction<Env> = async ({ request }) => {
  const url = new URL(request.url);
  const name = url.searchParams.get('n') ?? 'Mint Market 1-of-1';
  const nftType = url.searchParams.get('t') ?? 'Art';
  const listingId = url.searchParams.get('id') ?? 'mm-001';

  const svg = buildProvenanceSealSvg({
    name,
    nftType,
    listingId,
    site: url.origin,
  });

  return new Response(svg, {
    headers: {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy':
        "default-src 'none'; script-src 'none'; object-src 'none'; style-src 'unsafe-inline'; sandbox",
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  });
};
