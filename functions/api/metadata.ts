import type { Env } from './health';

const ASSET_PATH_MAP: Record<string, string> = {
  prism: '/src/assets/images/mint_prism_sculpture_1796286546155.jpg',
  wave: '/src/assets/images/velvet_wave_artifact_1796286545993.jpg',
  medallion: '/src/assets/images/aurora_botanical_foil_1796286545784.jpg',
  orb: '/src/assets/images/kinetic_glass_orb_1796286545525.jpg',
  chrono: '/src/assets/images/modular_chrono_block_1796286547643.jpg',
};

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  const id = url.searchParams.get('id');

  if (id && env.MINT_MARKET_R2) {
    const obj = await env.MINT_MARKET_R2.get(`metadata/${id}.json`);
    if (obj) {
      return new Response(obj.body, {
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'public, max-age=31536000, immutable',
          'Access-Control-Allow-Origin': '*',
        },
      });
    }
  }

  if (id && env.MINT_MARKET_DB) {
    const row = await env.MINT_MARKET_DB.prepare(
      'SELECT metadata_json FROM lazy_listings WHERE listing_id = ? LIMIT 1'
    )
      .bind(id)
      .first<{ metadata_json: string }>();
    if (row?.metadata_json) {
      return new Response(row.metadata_json, {
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'public, max-age=31536000, immutable',
          'Access-Control-Allow-Origin': '*',
        },
      });
    }
  }

  // Deterministic compact fallback metadata for newly created Mint Machine editions
  const name = url.searchParams.get('n')?.slice(0, 32) ?? 'Mint Market Edition';
  const series = url.searchParams.get('s')?.slice(0, 24) ?? 'Studio Mint';
  const finish = url.searchParams.get('f')?.slice(0, 24) ?? 'Frosted Mint';
  const imgKey = url.searchParams.get('k') ?? 'prism';
  const imagePath = ASSET_PATH_MAP[imgKey] ?? ASSET_PATH_MAP.prism;
  const imageUrl = `${url.origin}${imagePath}`;

  return Response.json(
    {
      name,
      symbol: 'MINT',
      description: `${name} — ${series} collection in ${finish} finish, issued on Mint Market (Solana Mainnet-Beta).`,
      image: imageUrl,
      external_url: url.origin,
      attributes: [
        { trait_type: 'Series', value: series },
        { trait_type: 'Finish', value: finish },
        { trait_type: 'Network', value: 'Solana Mainnet-Beta' },
      ],
      properties: {
        category: 'image',
        files: [{ uri: imageUrl, type: 'image/jpeg' }],
      },
    },
    {
      headers: {
        'Cache-Control': 'public, max-age=3600',
        'Access-Control-Allow-Origin': '*',
      },
    }
  );
};
