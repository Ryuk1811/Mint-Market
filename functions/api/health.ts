export interface Env {
  APP_NAME?: string;
  SOLANA_NETWORK?: string;
  HELIUS_API_KEY?: string;
  SOLANA_RPC_URL?: string;
  SOLANA_RPC_FALLBACK_URL?: string;
  MARKETPLACE_FEE_BPS?: string;
  MARKETPLACE_COSIGNER_SECRET?: string;
  R2_BUCKET_NAME?: string;
  R2_S3_ENDPOINT?: string;
  R2_ACCESS_KEY_ID?: string;
  R2_SECRET_ACCESS_KEY?: string;
  R2_PUBLIC_BASE_URL?: string;
  CLOUDFLARE_ACCOUNT_ID?: string;
  FIREBASE_PROJECT_ID?: string;
  PINATA_JWT?: string;
  MINT_MARKET_R2?: R2Bucket;
  MINT_MARKET_DB?: D1Database;
}

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const { env } = context;
  const heliusConfigured = Boolean(
    env.HELIUS_API_KEY?.trim() ||
      (env.SOLANA_RPC_URL?.trim() && env.SOLANA_RPC_URL.toLowerCase().includes('helius'))
  );

  return Response.json(
    {
      ok: true,
      app: env.APP_NAME ?? 'Mint Market',
      runtime: 'cloudflare-pages',
      solanaNetwork: env.SOLANA_NETWORK ?? 'mainnet-beta',
      heliusConfigured,
      solanaRpcConfigured: Boolean(env.HELIUS_API_KEY?.trim() || env.SOLANA_RPC_URL?.trim()),
      cosignerConfigured: Boolean(env.MARKETPLACE_COSIGNER_SECRET),
      d1Configured: Boolean(env.MINT_MARKET_DB),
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
