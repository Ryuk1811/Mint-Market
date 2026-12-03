import type { Env } from './health';

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const { env, request } = context;
  const url = new URL(request.url);
  const key = url.searchParams.get('key');

  if (env.MINT_MARKET_R2) {
    if (key) {
      const object = await env.MINT_MARKET_R2.get(key);
      if (!object) {
        return Response.json({ error: 'Object not found' }, { status: 404 });
      }
      const headers = new Headers();
      object.writeHttpMetadata(headers);
      headers.set('etag', object.httpEtag);
      return new Response(object.body, { headers });
    }

    const listed = await env.MINT_MARKET_R2.list({ limit: 50 });
    return Response.json({
      bucket: env.R2_BUCKET_NAME ?? 'mint-market-assets',
      objects: listed.objects.map((o) => ({
        key: o.key,
        size: o.size,
        uploaded: o.uploaded.toISOString(),
      })),
    });
  }

  return Response.json(
    {
      bucket: env.R2_BUCKET_NAME ?? 'mint-market-assets',
      mode: env.R2_S3_ENDPOINT ? 's3-compatible-env' : 'unconfigured',
      message:
        'Bind [[r2_buckets]] in wrangler.toml or configure R2_* environment secrets in Cloudflare Pages.',
    },
    { status: 200 }
  );
};
