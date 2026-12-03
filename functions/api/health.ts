export interface Env {
  APP_NAME?: string;
  R2_BUCKET_NAME?: string;
  R2_S3_ENDPOINT?: string;
  R2_ACCESS_KEY_ID?: string;
  R2_SECRET_ACCESS_KEY?: string;
  MINT_MARKET_R2?: R2Bucket;
}

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const { env } = context;

  return Response.json(
    {
      ok: true,
      app: env.APP_NAME ?? 'Mint Market',
      runtime: 'cloudflare-pages',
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
};
