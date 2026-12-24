import { resolveServerMasterSecret } from '../../src/lib/e2eeServer';
import { CANONICAL_SITE_ORIGIN } from '../../src/lib/ipfsR2Archive';
import {
  CANONICAL_HELIUS_WEBHOOK_ID,
  resolveCanonicalCosignerSecret,
  resolveCanonicalHeliusWebhookSecret,
  resolveServerRpcEndpoints,
} from '../../src/lib/protocolSettlement';
import { buildCorsHeaders } from '../../src/lib/securityEdge';

export interface Env {
  APP_NAME?: string;
  SITE_ORIGIN?: string;
  SOLANA_NETWORK?: string;
  ALLOW_DEVNET_HEADER?: string;
  SOLANA_RPC_TIER?: string;
  SOLANA_RPC_URL?: string;
  SOLANA_RPC_FALLBACK_URL?: string;
  ALCHEMY_API_KEY?: string;
  FIREBASE_API_KEY?: string;
  FIREBASE_WEB_API_KEY?: string;
  FIREBASE_SERVICE_ACCOUNT_KEY?: string;
  FIREBASE_AUTH_DOMAIN?: string;
  FIREBASE_STORAGE_BUCKET?: string;
  FIREBASE_MESSAGING_SENDER_ID?: string;
  FIREBASE_APP_ID?: string;
  FIREBASE_MEASUREMENT_ID?: string;
  FIREBASE_APPCHECK_SITE_KEY?: string;
  MARKETPLACE_FEE_BPS?: string;
  MARKETPLACE_TREASURY_ADDRESS?: string;
  MARKETPLACE_TREASURY_AD?: string;
  MARKETPLACE_COSIGNER_SECRET?: string;
  MIN_LISTING_PRICE_SOL?: string;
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
  HELIUS_API_KEY?: string;
  HELIUS_WEBHOOK_ID?: string;
  HELIUS_WEBHOOK_SECRET?: string;
}

const CANONICAL_TREASURY = '98iB5m7uiZgjnSaLSovHS4qyNpzrZdzgCdFLegTNZqWa';

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const rpcEndpoints = resolveServerRpcEndpoints(env);
  const heliusConfigured = rpcEndpoints.some((e) => e.provider === 'helius');
  const r2S3Configured = Boolean(
    (env.R2_S3_ENDPOINT || env.CLOUDFLARE_ACCOUNT_ID) &&
      env.R2_ACCESS_KEY_ID &&
      env.R2_SECRET_ACCESS_KEY
  );
  const r2Configured = Boolean(env.MINT_MARKET_R2 || r2S3Configured);
  const cosignerSecret = resolveCanonicalCosignerSecret(env);
  const webhookSecret = resolveCanonicalHeliusWebhookSecret(env);
  const masterSecret = resolveServerMasterSecret({
    E2EE_MASTER_SECRET: env.E2EE_MASTER_SECRET,
    MARKETPLACE_COSIGNER_SECRET: cosignerSecret,
    R2_STAGE_ENCRYPTION_KEY: env.R2_STAGE_ENCRYPTION_KEY,
    NODE_ENV: env.NODE_ENV,
    IS_CLOUDFLARE_EDGE: true,
  });
  const cors = buildCorsHeaders(request.headers.get('Origin'), env, 'GET, OPTIONS');
  const configuredTreasury = (
    env.MARKETPLACE_TREASURY_ADDRESS ||
    env.MARKETPLACE_TREASURY_AD ||
    ''
  ).trim();

  return Response.json(
    {
      ok: true,
      app: env.APP_NAME ?? 'Mint Market',
      siteOrigin: env.SITE_ORIGIN?.trim() || CANONICAL_SITE_ORIGIN,
      solanaNetwork: env.SOLANA_NETWORK ?? 'mainnet-beta',
      supportedProtocols: ['solana'],
      treasuryAddress:
        configuredTreasury === CANONICAL_TREASURY ? configuredTreasury : CANONICAL_TREASURY,
      marketplaceFeeBps: 810,
      selfMintTotalLamports: 25_000_000,
      heliusConfigured,
      heliusWebhookConfigured: Boolean(webhookSecret),
      heliusWebhookId: env.HELIUS_WEBHOOK_ID?.trim() || CANONICAL_HELIUS_WEBHOOK_ID,
      solanaRpcConfigured: rpcEndpoints.length > 0,
      rpcFailoverChain: rpcEndpoints.map((entry) => {
        try {
          return { provider: entry.provider, host: new URL(entry.url).host };
        } catch {
          return { provider: entry.provider, host: 'configured' };
        }
      }),
      cosignerConfigured: Boolean(cosignerSecret),
      r2Configured,
      r2BindingConfigured: Boolean(env.MINT_MARKET_R2),
      r2S3Configured,
      d1Configured: Boolean(env.MINT_MARKET_DB),
      ipfsMode: 'r2-compressed-cidv1',
      e2eeEnabled: Boolean(masterSecret),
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
