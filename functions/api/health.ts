import { CANONICAL_SITE_ORIGIN } from '../../src/lib/ipfsR2Archive';
import { buildCorsHeaders } from '../../src/lib/securityEdge';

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
  E2EE_MASTER_SECRET?: string;
  R2_STAGE_ENCRYPTION_KEY?: string;
  ALLOWED_CORS_ORIGINS?: string;
  APP_CHECK_ENFORCED?: string;
  FIREBASE_PROJECT_NUMBER?: string;
  NODE_ENV?: string;
  R2_BUCKET_NAME?: string;
  R2_S3_ENDPOINT?: string;
  R2_ACCESS_KEY_ID?: string;
  R2_SECRET_ACCESS_KEY?: string;
  R2_PUBLIC_BASE_URL?: string;
  CLOUDFLARE_ACCOUNT_ID?: string;
  FIREBASE_PROJECT_ID?: string;
  MINT_MARKET_R2?: R2Bucket;
  MINT_MARKET_DB?: D1Database;
  INDEXNOW_KEY?: string;
  HELIUS_WEBHOOK_ID?: string;
  HELIUS_WEBHOOK_SECRET?: string;
}

const CANONICAL_TREASURY = '98iB5m7uiZgjnSaLSovHS4qyNpzrZdzgCdFLegTNZqWa';

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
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
  const cors = buildCorsHeaders(request.headers.get('Origin'), env, 'GET, OPTIONS');

  return Response.json(
    {
      ok: true,
      app: env.APP_NAME ?? 'Mint Market',
      siteOrigin: env.SITE_ORIGIN?.trim() || CANONICAL_SITE_ORIGIN,
      solanaNetwork: env.SOLANA_NETWORK ?? 'mainnet-beta',
      supportedProtocols: ['solana'],
      treasuryAddress: CANONICAL_TREASURY,
      marketplaceFeeBps: 810,
      selfMintTotalLamports: 25_000_000,
      heliusConfigured,
      heliusWebhookConfigured: Boolean(env.HELIUS_WEBHOOK_SECRET?.trim()),
      heliusWebhookId: env.HELIUS_WEBHOOK_ID?.trim() || '0a5b1bb0-6a78-41a4-9a36-f0346d819801',
      solanaRpcConfigured: Boolean(env.HELIUS_API_KEY?.trim() || env.SOLANA_RPC_URL?.trim()),
      cosignerConfigured: Boolean(env.MARKETPLACE_COSIGNER_SECRET?.trim()),
      r2Configured,
      r2BindingConfigured: Boolean(env.MINT_MARKET_R2),
      r2S3Configured,
      d1Configured: Boolean(env.MINT_MARKET_DB),
      ipfsMode: 'r2-compressed-cidv1',
      e2eeEnabled: Boolean(
        env.E2EE_MASTER_SECRET?.trim() ||
          env.MARKETPLACE_COSIGNER_SECRET?.trim() ||
          env.R2_STAGE_ENCRYPTION_KEY?.trim()
      ),
      appCheckEnforced: env.APP_CHECK_ENFORCED === 'true',
      firebaseProjectNumber: env.FIREBASE_PROJECT_NUMBER || '235083914014',
    },
    {
      headers: {
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        ...cors,
      },
    }
  );
};
