/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface Env {
  ASSETS: {
    fetch: (request: Request | string) => Promise<Response>;
  };
  APP_NAME?: string;
  R2_BUCKET_NAME?: string;
  R2_S3_ENDPOINT?: string;
  R2_ACCESS_KEY_ID?: string;
  R2_SECRET_ACCESS_KEY?: string;
  MINT_MARKET_R2?: {
    get: (key: string) => Promise<{
      body: ReadableStream | null;
      httpEtag: string;
      writeHttpMetadata: (headers: Headers) => void;
    } | null>;
    list: (options?: { limit?: number }) => Promise<{
      objects: Array<{
        key: string;
        size: number;
        uploaded: Date;
      }>;
    }>;
  };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    // API Routes
    if (url.pathname === '/api/health') {
      return Response.json(
        {
          ok: true,
          app: env.APP_NAME ?? 'Mint Market',
          runtime: 'cloudflare-worker-with-assets',
          r2BindingConfigured: Boolean(env.MINT_MARKET_R2),
          r2S3Configured: Boolean(
            env.R2_S3_ENDPOINT && env.R2_ACCESS_KEY_ID && env.R2_SECRET_ACCESS_KEY
          ),
        },
        {
          headers: {
            'Cache-Control': 'no-store',
          },
        }
      );
    }

    if (url.pathname === '/api/storage') {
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
            'Bind [[r2_buckets]] in wrangler.toml or configure R2_* environment secrets in Cloudflare.',
        },
        { status: 200 }
      );
    }

    // Static Assets fallback (index.html, JS, CSS, images, etc.)
    if (env.ASSETS && typeof env.ASSETS.fetch === 'function') {
      const response = await env.ASSETS.fetch(request);
      if (response.status === 404 && request.method === 'GET' && !url.pathname.includes('.')) {
        const indexRequest = new Request(new URL('/', request.url), request);
        return await env.ASSETS.fetch(indexRequest);
      }
      return response;
    }

    return new Response(
      'Static asset binding (env.ASSETS) is unconfigured. Please ensure [assets] is defined in wrangler.toml.',
      { status: 500, headers: { 'Content-Type': 'text/plain' } }
    );
  },
};
