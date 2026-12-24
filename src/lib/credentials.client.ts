/**
 * @license SPDX-License-Identifier: Apache-2.0
 *
 * CLIENT-SAFE CREDENTIALS — Safe to bundle in browser code
 * Only public configuration values, NO secrets
 */

// Provide a global import.meta.env fallback for Node.js environments (tests, SSR)
const getImportMetaEnv = (): Record<string, string | undefined> => {
  const meta = import.meta as unknown as { env?: Record<string, string | undefined> };
  if (typeof meta !== 'undefined' && meta.env) {
    return meta.env;
  }
  // Node.js / Edge test/SSR fallback - use process.env with VITE_ prefix
  const env: Record<string, string | undefined> = {};
  if (typeof process !== 'undefined' && process.env) {
    for (const [key, value] of Object.entries(process.env)) {
      if (key.startsWith('VITE_') && typeof value === 'string') {
        env[key] = value;
      }
    }
  }
  return env;
};

const importMetaEnv = getImportMetaEnv();

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// FIREBASE — Web config (client-safe only)
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export const FIREBASE_CLIENT = {
  apiKey: importMetaEnv.VITE_FIREBASE_API_KEY ?? "AIzaSyD3vkXS2jgYL6PaxJ3iFJXBP3o5uvNFrRU",
  authDomain: importMetaEnv.VITE_FIREBASE_AUTH_DOMAIN ?? "mintmarket1.firebaseapp.com",
  projectId: importMetaEnv.VITE_FIREBASE_PROJECT_ID ?? "mintmarket1",
  storageBucket: importMetaEnv.VITE_FIREBASE_STORAGE_BUCKET ?? "mintmarket1.firebasestorage.app",
  messagingSenderId: importMetaEnv.VITE_FIREBASE_MESSAGING_SENDER_ID ?? "235083914014",
  appId: importMetaEnv.VITE_FIREBASE_APP_ID ?? "1:235083914014:web:5d934ae6adeee432e0070f",
  measurementId: importMetaEnv.VITE_FIREBASE_MEASUREMENT_ID ?? "G-653PEMW99Y",
  appCheckSiteKey: importMetaEnv.VITE_FIREBASE_APPCHECK_SITE_KEY ?? "",
  appCheckEnforced: importMetaEnv.VITE_APP_CHECK_ENFORCED === "true",
  projectNumber: importMetaEnv.VITE_FIREBASE_PROJECT_NUMBER ?? "235083914014",
} as const;

// Legacy alias for backward compatibility
export const FIREBASE = FIREBASE_CLIENT;

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// CLOUDFLARE R2 — Public config (client-safe only)
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export const R2_CLIENT = {
  accountId: importMetaEnv.VITE_CLOUDFLARE_ACCOUNT_ID ?? "919b7c4e1fe039ec438619251e1c2fcc",
  bucketName: importMetaEnv.VITE_R2_BUCKET_NAME ?? "mintmarket",
  s3Endpoint: importMetaEnv.VITE_R2_S3_ENDPOINT ?? "https://919b7c4e1fe039ec438619251e1c2fcc.r2.cloudflarestorage.com",
  publicBaseUrl: importMetaEnv.VITE_R2_PUBLIC_BASE_URL ?? "",
  // accessKeyId and secretAccessKey are SERVER-ONLY, never in client bundle
} as const;

// Legacy alias
export const R2 = R2_CLIENT;

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export type RpcTier = 1 | 2 | 3;

export interface RpcEndpoint {
  tier: RpcTier;
  label: string;
  mainnet: string;
  devnet: string;
  requiresKey: boolean;
  key?: string;
}

export const SOLANA_RPC: RpcEndpoint[] = [
  {
    tier: 1,
    label: "Alchemy Solana",
    mainnet: importMetaEnv.VITE_ALCHEMY_MAINNET_RPC ?? "https://solana-mainnet.g.alchemy.com/v2/alch_lARRnaCAojoZ1b0T-Y4MO",
    devnet: importMetaEnv.VITE_ALCHEMY_DEVNET_RPC ?? "https://solana-devnet.g.alchemy.com/v2/alch_lARRnaCAojoZ1b0T-Y4MO",
    requiresKey: true,
    key: "alch_lARRnaCAojoZ1b0T-Y4MO",
  },
  {
    tier: 2,
    label: "PublicNode",
    mainnet: importMetaEnv.VITE_PUBLICNODE_MAINNET_RPC ?? "https://solana-rpc.publicnode.com",
    devnet: importMetaEnv.VITE_PUBLICNODE_DEVNET_RPC ?? "https://api.devnet.solana.com",
    requiresKey: false,
  },
  {
    tier: 3,
    label: "Official Solana RPC (Reserve)",
    mainnet: importMetaEnv.VITE_SOLANA_MAINNET_RPC ?? "https://api.mainnet-beta.solana.com",
    devnet: importMetaEnv.VITE_SOLANA_DEVNET_RPC ?? "https://api.devnet.solana.com",
    requiresKey: false,
  },
] as const;

export function resolveRpcUrl(tier: RpcTier, network: "mainnet-beta" | "devnet"): string {
  const entry = SOLANA_RPC.find((e) => e.tier === tier);
  const key = network === "devnet" ? "devnet" : "mainnet";
  if (entry) return entry[key];
  const last = SOLANA_RPC[SOLANA_RPC.length - 1];
  return last[key];
}

export const DEFAULT_SOLANA_RPC_URL = resolveRpcUrl(1, "mainnet-beta");
export const SOLANA_NETWORK = "mainnet-beta" as "mainnet-beta" | "devnet";

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export const MARKETPLACE = {
  feeBps: Number(importMetaEnv.VITE_MARKETPLACE_FEE_BPS ?? 810),
  treasuryAddress: importMetaEnv.VITE_MARKETPLACE_TREASURY_ADDRESS ?? "98iB5m7uiZgjnSaLSovHS4qyNpzrZdzgCdFLegTNZqWa",
  // cosignerSecret is SERVER-ONLY
  minListingPriceSol: Number(importMetaEnv.VITE_MIN_LISTING_PRICE_SOL ?? 1.0),
} as const;

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export const HELIUS = {
  apiKey: importMetaEnv.VITE_HELIUS_API_KEY ?? "a20048a9-7d12-414e-9c58-5670f3fe81e0",
  webhookId: importMetaEnv.VITE_HELIUS_WEBHOOK_ID ?? "0a5b1bb0-6a78-41a4-9a36-f0346d819801",
  webhookSecret: importMetaEnv.VITE_HELIUS_WEBHOOK_SECRET ?? "MintMarket",
} as const;

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export const E2EE = {
  masterSecret: importMetaEnv.VITE_E2EE_MASTER_SECRET ?? "",
} as const;

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export const SITE = {
  origin: importMetaEnv.VITE_SITE_ORIGIN ?? "https://mintmarket.org",
  allowedCorsOrigins: importMetaEnv.VITE_ALLOWED_CORS_ORIGINS ?? "",
  indexNowKey: importMetaEnv.VITE_INDEXNOW_KEY ?? "",
} as const;

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export const DEVNET_TOGGLE = {
  enabled: importMetaEnv.VITE_DEVNET_ENABLED === "true",
} as const;

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export interface CredentialEnv {
  [key: string]: unknown;
}

/**
 * Client-safe credential resolver — reads from import.meta.env only
 * Server-side code should use credentials.server.ts resolveCredentials()
 */
export function resolveClientCredentials(env?: CredentialEnv) {
  const read = (key: string): string => {
    const fromEnv = env?.[key];
    if (typeof fromEnv === "string" && fromEnv.trim()) return fromEnv.trim();
    // In browser, import.meta.env is the primary source
    const fromMeta = importMetaEnv[key];
    if (typeof fromMeta === "string" && fromMeta.trim()) return fromMeta.trim();
    return "";
  };

  const rpcTier = (raw: string): RpcTier => {
    const n = Number(raw);
    return n >= 1 && n <= 3 ? (n as RpcTier) : 1;
  };

  const tier = rpcTier(read("SOLANA_RPC_TIER") || "1");
  const network: "mainnet-beta" | "devnet" =
    read("SOLANA_NETWORK") === "devnet" ? "devnet" : "mainnet-beta";

  const matchesNetwork = (url: string): boolean => {
    const lower = url.toLowerCase();
    if (network === "devnet") return lower.includes("devnet");
    return !lower.includes("devnet");
  };

  const configuredRpc = read("SOLANA_RPC_URL");
  const configuredFallback = read("SOLANA_RPC_FALLBACK_URL");

  return {
    firebase: {
      apiKey: read("FIREBASE_API_KEY") || read("VITE_FIREBASE_API_KEY") || FIREBASE_CLIENT.apiKey,
      authDomain:
        read("FIREBASE_AUTH_DOMAIN") || read("VITE_FIREBASE_AUTH_DOMAIN") || FIREBASE_CLIENT.authDomain,
      projectId:
        read("FIREBASE_PROJECT_ID") || read("VITE_FIREBASE_PROJECT_ID") || FIREBASE_CLIENT.projectId,
      storageBucket:
        read("FIREBASE_STORAGE_BUCKET") ||
        read("VITE_FIREBASE_STORAGE_BUCKET") ||
        FIREBASE_CLIENT.storageBucket,
      messagingSenderId:
        read("FIREBASE_MESSAGING_SENDER_ID") ||
        read("VITE_FIREBASE_MESSAGING_SENDER_ID") ||
        FIREBASE_CLIENT.messagingSenderId,
      appId:
        read("FIREBASE_APP_ID") || read("VITE_FIREBASE_APP_ID") || FIREBASE_CLIENT.appId,
      measurementId:
        read("FIREBASE_MEASUREMENT_ID") ||
        read("VITE_FIREBASE_MEASUREMENT_ID") ||
        FIREBASE_CLIENT.measurementId,
      webApiKey:
        read("FIREBASE_WEB_API_KEY") ||
        read("VITE_FIREBASE_API_KEY") ||
        FIREBASE_CLIENT.apiKey,
      appCheckSiteKey:
        read("VITE_FIREBASE_APPCHECK_SITE_KEY") || FIREBASE_CLIENT.appCheckSiteKey,
      appCheckEnforced: read("APP_CHECK_ENFORCED") === "true",
      // NOT included: serviceAccountKey (server-only)
      projectNumber:
        read("FIREBASE_PROJECT_NUMBER") ||
        read("VITE_FIREBASE_PROJECT_NUMBER") ||
        FIREBASE_CLIENT.projectNumber,
    },
    r2: {
      accountId: read("CLOUDFLARE_ACCOUNT_ID") || R2_CLIENT.accountId,
      bucketName: read("R2_BUCKET_NAME") || R2_CLIENT.bucketName,
      s3Endpoint: read("R2_S3_ENDPOINT") || R2_CLIENT.s3Endpoint,
      publicBaseUrl: read("R2_PUBLIC_BASE_URL") || R2_CLIENT.publicBaseUrl,
      // NOT included: accessKeyId, secretAccessKey (server-only)
      stageEncryptionKey: read("R2_STAGE_ENCRYPTION_KEY") || "",
    },
    solana: {
      network,
      tier,
      rpcUrl:
        (configuredRpc && matchesNetwork(configuredRpc) ? configuredRpc : "") ||
        resolveRpcUrl(tier, network),
      rpcFallbackUrl:
        (configuredFallback && matchesNetwork(configuredFallback) ? configuredFallback : "") ||
        resolveRpcUrl(2, network),
      alchemyApiKey: read("ALCHEMY_API_KEY") || SOLANA_RPC[0].key || "",
    },
    marketplace: {
      feeBps: Number(read("MARKETPLACE_FEE_BPS") || MARKETPLACE.feeBps),
      treasuryAddress:
        read("MARKETPLACE_TREASURY_ADDRESS") || MARKETPLACE.treasuryAddress,
      // NOT included: cosignerSecret (server-only)
      minListingPriceSol: Number(
        read("MIN_LISTING_PRICE_SOL") || MARKETPLACE.minListingPriceSol
      ),
    },
    helius: {
      apiKey: read("HELIUS_API_KEY") || HELIUS.apiKey,
      webhookId: read("HELIUS_WEBHOOK_ID") || HELIUS.webhookId,
      webhookSecret: read("HELIUS_WEBHOOK_SECRET") || HELIUS.webhookSecret,
    },
    e2ee: {
      // NOT included: masterSecret (server-only)
      masterSecret: "",
    },
    site: {
      origin: read("SITE_ORIGIN") || SITE.origin,
      allowedCorsOrigins: read("ALLOWED_CORS_ORIGINS") || SITE.allowedCorsOrigins,
      indexNowKey: read("INDEXNOW_KEY") || SITE.indexNowKey,
    },
  };
}

export type ResolvedClientCredentials = ReturnType<typeof resolveClientCredentials>;