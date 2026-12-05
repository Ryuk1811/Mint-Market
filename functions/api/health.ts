import { CANONICAL_SITE_ORIGIN } from '../../src/lib/ipfsR2Archive';

export interface Env {
  APP_NAME?: string;
  SITE_ORIGIN?: string;
  SOLANA_NETWORK?: string;
  HELIUS_API_KEY?: string;
  SOLANA_RPC_URL?: string;
  SOLANA_RPC_FALLBACK_URL?: string;
  MARKETPLACE_FEE_BPS?: string;
  MARKETPLACE_TREASURY_ADDRESS?: string;
  MARKETPLACE_COSIGNER_SECRET?: string;
  R2_BUCKET_NAME?: string;
  R2_S3_ENDPOINT?: string;
  R2_ACCESS_KEY_ID?: string;
  R2_SECRET_ACCESS_KEY?: string;
  R2_PUBLIC_BASE_URL?: string;
  CLOUDFLARE_ACCOUNT_ID?: string;
  FIREBASE_PROJECT_ID?: string;
  MINT_MARKET_R2?: R2Bucket;
  MINT_MARKET_DB?: D1Database;
}

const CANONICAL_TREASURY = '98iB5m7uiZgjnSaLSovHS4qyNpzrZdzgCdFLegTNZqWa';

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const { env } = context;
  const heliusConfigured = Boolean(
    env.HELIUS_API_KEY?.trim() ||
      (env.SOLANA_RPC_URL?.trim() && env.SOLANA_RPC_URL.toLowerCase().includes('helius'))
  );
  const r2S3Configured = Boolean(
    (env.R2_S3_ENDPOINT || env.CLOUDFLARE_ACCOUNT_ID) &&
      env.R2_ACCESS_KEY_ID &&
      env.R2_SECRET_ACCESS_KEY
  );
  const r2Configured = Boolean(env.MINT_MARKET_R2 || r2S3Configured);

  return Response.json(
    {
      ok: true,
      app: env.APP_NAME ?? 'Mint Market',
      siteOrigin: env.SITE_ORIGIN?.trim() || CANONICAL_SITE_ORIGIN,
      runtime: 'cloudflare-pages',
      solanaNetwork: env.SOLANA_NETWORK ?? 'mainnet-beta',
      treasuryAddress: CANONICAL_TREASURY,
      marketplaceFeeBps: 810,
      selfMintTotalLamports: 25_000_000,
      heliusConfigured,
      solanaRpcConfigured: Boolean(env.HELIUS_API_KEY?.trim() || env.SOLANA_RPC_URL?.trim()),
      cosignerConfigured: Boolean(env.MARKETPLACE_COSIGNER_SECRET?.trim()),
      ipfsMode: 'r2-compressed-cidv1',
      ipfsGatewayBase: `${(env.SITE_ORIGIN?.trim() || CANONICAL_SITE_ORIGIN).replace(/\/+$/, '')}/ipfs`,
      r2Configured,
      d1Configured: Boolean(env.MINT_MARKET_DB),
      r2BindingConfigured: Boolean(env.MINT_MARKET_R2),
      r2S3Configured,
    },
    {
      headers: {
        'Cache-Control': 'no-store',
      },
    }
  );
};
