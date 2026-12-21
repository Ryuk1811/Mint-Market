/**
 * @license SPDX-License-Identifier: Apache-2.0
 *
 * UNIFIED CREDENTIALS — Single Source of Truth for Dev & Production
 *
 * This module is the ONLY place credentials are defined. It is imported by:
 *   - Browser code  (Vite)          → reads import.meta.env.VITE_* + hardcoded fallbacks
 *   - Node dev server (server.ts)  → reads process.env + hardcoded fallbacks
 *   - Cloudflare Pages Functions   → reads `env` bindings (injected per-request) + hardcoded fallbacks
 *
 * Because every value has a hardcoded fallback, NO environment secret setup is
 * required in any environment. Cloudflare Pages Functions call
 * `resolveCredentials(env)` to layer env bindings over the defaults, so a single
 * source of truth serves all three runtimes.
 */

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// FIREBASE — Web config + Admin service account
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

/**
 * Firebase Admin service account (server-only).
 * Stored as a structured object (not a JSON string) so it survives bundling
 * without escaping issues, then serialized on demand for the Admin SDK.
 */
export const FIREBASE_SERVICE_ACCOUNT = {
  type: 'service_account',
  project_id: 'mintmarket1',
  private_key_id: 'd539d7393fc28fd117dc1af339ad6b6a4575a356',
  private_key: [
    '-----BEGIN PRIVATE KEY-----',
    'MIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQC3cCYd3yMnGzDy',
    '0rtYEltlSyZrFPS6BGp2snlP8GsErFjUgSPmPa0MjZ0aR2CG2gIOqgvQChVTY8xs',
    'qhW3s2+LT/m6iXzmLq9aASo2+8iuA3eSdXF1uXxym0qCJG5OWf8FJLVGCAJWgCm1',
    '3qnmgIu8Wkn7YZABbhzrQuCalgdiMVNk7U1gF1r0+a1jde1siVqrMtMY7gMSqsyB',
    'pOW7AXwKBTXHDvYXQjnGAVrDu5GLuIs4EG/QIg3lMDccn+SRvvlC2x99QD1X4T/I',
    'wgAoD2uNwvRr6+c7pjyTLymq+95Na+L7zHmT9pr38rpfltc40+b4QqqYeipzVhtp',
    'EEdldDkdAgMBAAECggEALAGvX0Cx+/Z5vHNCJvuGagtIjO1i1YJsMQwZbsxIPD+F',
    'cvuFK33V1zpc+1ouxcMktbRlL5RPr+jz+IioO6EELDl0OWQ07rq57f90C2tFZjum',
    'MqBSpxGn0Y3AJu8K+Gh+NdNr2oBe4TYPa5Zej5H8k+PcNj6eT72FGgp5/BPscwlm',
    'L/LEeOMF/6vZZEAZVJd9ATp/ALHICbQw5ky0M5vZYL+qt9xvNI2H08pN2S+cDBbl',
    'I6P8jwrwr/8/rn9nWRu2snCTQfzyzO0A4x+EdsYNl34Cl1Z+bIsubxIfWC/bZu+P',
    'sDq6MPMpQ3qgKVkMTINpzakxdd0t9IcyPeo+8FTHMQKBgQDyNOYv6krX7kKrdS/x',
    'CJL6F+XyURxpMGjpRlEu+VextbcqCJ+/y2hZbSQtjsbLtELd5ZECcnFrD2lAU4bW',
    'TGQ0f6Twrr1M9oE7DQGru94TXAGoPBsqYBMeSldmX0UjK4oYL7Otu8YdnfK/iCok',
    'XfKVulrGSg4bWexnDQAuhX6EzQKBgQDB4nhcvHIAoazh/Z60Z+O1Jea0ZiitTiFc',
    'gEUpR5AWoNUm2ZhxWYEa8n8w2rXP57gGb8i9nl9zeVI9Jq5ZkNgSJb7r3ylFD3TG',
    'FoAKVPDa7EmbRBcIqTgGfMaDRXlot4x4EpLaM/HQcZlwAgM2kH1Hme1ktNRgc8JC',
    '8e28KP8FkQKBgEH60R4KaBsMh9LnWIkDue4xJm3tVJz/GAU8J49xU0dQ5jWoJcR8',
    'p898oNdcRqFlWLXT/L266VSt3REt79Re+QkoIImEQIM/v5KTh3n98pA5hyYKQag4',
    'hdzBia+UkmPzT2opTHwuY9jbly4/7KL9iMDrBCFyOQeQZoroCr2hlgadAoGBAKTg',
    'pmKWjowi8RYty6y3PFlsJcj7p1PZwV0cZ7Q2+z2DAEDNgmnCJ5x249rz4vEuqLww',
    'i5FVAO7+GQWPw2y/VD/6gWWsnTfxcOiTccdXfItvrRiwyrW+0boSme5AQoLetEHX',
    '6bJNwjH0qPsrevgH38HoEI03ifOL/YNYoUcFxflBAoGAN7CpYgs8ddEEUdO7nYa9',
    '+LOvc3ZJVzqHGMjOQwNphHWL9o+A4pNWiX071A/mZGAkyMqoT27uPb2Q+grbIh3x',
    'K9hwE/om98cIFEjmJ2KxBxYtwVsnjWYE7VaPT1SibtcviC+FZEauNNWhPYQT7fUc',
    'voOKmA26asH7Yx6xpm18ACc=',
    '-----END PRIVATE KEY-----',
  ].join('\n'),
  client_email: 'firebase-adminsdk-fbsvc@mintmarket1.iam.gserviceaccount.com',
  client_id: '103293918458676811627',
  auth_uri: 'https://accounts.google.com/o/oauth2/auth',
  token_uri: 'https://oauth2.googleapis.com/token',
  auth_provider_x509_cert_url: 'https://oauth2.googleapis.com/v1/certs',
  client_x509_cert_url:
    'https://robot.v1.credentials.x/googleapis.com/service_account/firebase-adminsdk-fbsvc%40mintmarket1.iam.gserviceaccount.com',
  universe_domain: 'googleapis.com',
} as const;

export const FIREBASE = {
  apiKey: "AIzaSyD3vkXS2jgYL6PaxJ3iFJXBP3o5uvNFrRU",
  authDomain: "mintmarket1.firebaseapp.com",
  projectId: "mintmarket1",
  storageBucket: "mintmarket1.firebasestorage.app",
  messagingSenderId: "235083914014",
  appId: "1:235083914014:web:5d934ae6adeee432e0070f",
  measurementId: "G-653PEMW99Y",
  appCheckSiteKey: "",
  appCheckEnforced: false,
  serviceAccountKey: JSON.stringify(FIREBASE_SERVICE_ACCOUNT),
  projectNumber: "235083914014",
} as const;

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// CLOUDFLARE R2
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export const R2 = {
  accountId: "919b7c4e1fe039ec438619251e1c2fcc",
  bucketName: "mintmarket",
  s3Endpoint: "https://919b7c4e1fe039ec438619251e1c2fcc.r2.cloudflarestorage.com",
  publicBaseUrl: "",
  accessKeyId: "376b799c7d5615496a40189734adff9c",
  secretAccessKey: "31a94ae4ca161dcad8857660f3aa224f7b55dac5dfaccb1fdfc94ebdc6fa66a1",
  stageEncryptionKey: "",
} as const;

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// SOLANA RPC — 4-tier failover (mainnet + devnet for every tier)
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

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
    mainnet: "https://solana-mainnet.g.alchemy.com/v2/alch_lARRnaCAojoZ1b0T-Y4MO",
    devnet: "https://solana-devnet.g.alchemy.com/v2/alch_lARRnaCAojoZ1b0T-Y4MO",
    requiresKey: true,
    key: "alch_lARRnaCAojoZ1b0T-Y4MO",
  },
  {
    // Replaced Pocket Network: mainnet.pokt.network has no DNS A/AAAA record and
    // never resolves, so this tier could never fail over. PublicNode's mainnet
    // host is `solana-rpc.publicnode.com` — `solana-mainnet.publicnode.com` 404s.
    tier: 2,
    label: "PublicNode",
    mainnet: "https://solana-rpc.publicnode.com",
    // PublicNode has no devnet product; api.devnet.solana.com is the canonical
    // Solana Foundation devnet RPC and the only reliable public devnet tier.
    devnet: "https://api.devnet.solana.com",
    requiresKey: false,
  },
  {
    tier: 3,
    label: "Official Solana RPC (Reserve)",
    mainnet: "https://api.mainnet-beta.solana.com",
    devnet: "https://api.devnet.solana.com",
    requiresKey: false,
  },
] as const;

export function resolveRpcUrl(tier: RpcTier, network: "mainnet-beta" | "devnet"): string {
  const entry = SOLANA_RPC.find((e) => e.tier === tier);
  const key = network === "devnet" ? "devnet" : "mainnet";
  if (entry) return entry[key];
  // Fall back to the last configured tier rather than a fixed index, so the
  // resolver cannot read out of bounds if the tier list ever shrinks.
  const last = SOLANA_RPC[SOLANA_RPC.length - 1];
  return last[key];
}

export const DEFAULT_SOLANA_RPC_URL = resolveRpcUrl(1, "mainnet-beta");
export const SOLANA_NETWORK = "mainnet-beta" as "mainnet-beta" | "devnet";

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// MARKETPLACE
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export const MARKETPLACE = {
  feeBps: 810,
  treasuryAddress: "98iB5m7uiZgjnSaLSovHS4qyNpzrZdzgCdFLegTNZqWa",
  cosignerSecret: "47b1a5e89c6d5a588b9e4d2f9f8bd054b4f9b67bad4369b0b7e8ca7aed14475e",
  minListingPriceSol: 1.0,
} as const;

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// HELIUS (legacy — being replaced by the 4-tier RPC failover)
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export const HELIUS = {
  apiKey: "a20048a9-7d12-414e-9c58-5670f3fe81e0",
  webhookId: "0a5b1bb0-6a78-41a4-9a36-f0346d819801",
  webhookSecret: "MintMarket",
} as const;

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// E2EE
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export const E2EE = {
  masterSecret: "4f995d6846dab2c15c86f29cb5047fc8259156c9788c8021932375568345769b",
} as const;

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// SITE / CORS / IndexNow
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export const SITE = {
  origin: "https://mintmarket.org",
  allowedCorsOrigins: "",
  indexNowKey: "",
} as const;

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// Devnet toggle — temporary bypass for atomic event testing
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export const DEVNET_TOGGLE = {
  enabled: false,
} as const;

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// RUNTIME BINDING — Layer Cloudflare Pages `env` over the defaults
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export interface CredentialEnv {
  [key: string]: unknown;
}

/**
 * Resolves the effective credentials for any runtime.
 *
 * Priority (highest first):
 *   1. Cloudflare `env` binding (Pages secret / wrangler.toml var)
 *   2. Node `process.env` (local dev server)
 *   3. Hardcoded defaults in this file (single source of truth)
 *
 * Because every key has a hardcoded default, production works with ZERO
 * secret configuration. The env binding layer exists only to allow
 * overriding a value without a code change.
 */
export function resolveCredentials(env?: CredentialEnv) {
  const read = (key: string): string => {
    const fromEnv = env?.[key];
    if (typeof fromEnv === 'string' && fromEnv.trim()) return fromEnv.trim();
    const fromProc =
      typeof process !== 'undefined' && process.env ? process.env[key] : undefined;
    if (typeof fromProc === 'string' && fromProc.trim()) return fromProc.trim();
    return '';
  };

  const rpcTier = (raw: string): RpcTier => {
    const n = Number(raw);
    return n >= 1 && n <= 3 ? (n as RpcTier) : 1;
  };

  const tier = rpcTier(read('SOLANA_RPC_TIER') || '1');
  const network: 'mainnet-beta' | 'devnet' =
    read('SOLANA_NETWORK') === 'devnet' ? 'devnet' : 'mainnet-beta';

  // A configured RPC URL is only honoured when it matches the active network.
  // This prevents a mainnet URL from silently overriding devnet mode (and vice versa).
  const matchesNetwork = (url: string): boolean => {
    const lower = url.toLowerCase();
    if (network === 'devnet') return lower.includes('devnet');
    return !lower.includes('devnet');
  };

  const configuredRpc = read('SOLANA_RPC_URL');
  const configuredFallback = read('SOLANA_RPC_FALLBACK_URL');

  return {
    firebase: {
      apiKey: read('FIREBASE_API_KEY') || read('VITE_FIREBASE_API_KEY') || FIREBASE.apiKey,
      authDomain:
        read('FIREBASE_AUTH_DOMAIN') || read('VITE_FIREBASE_AUTH_DOMAIN') || FIREBASE.authDomain,
      projectId:
        read('FIREBASE_PROJECT_ID') || read('VITE_FIREBASE_PROJECT_ID') || FIREBASE.projectId,
      storageBucket:
        read('FIREBASE_STORAGE_BUCKET') ||
        read('VITE_FIREBASE_STORAGE_BUCKET') ||
        FIREBASE.storageBucket,
      messagingSenderId:
        read('FIREBASE_MESSAGING_SENDER_ID') ||
        read('VITE_FIREBASE_MESSAGING_SENDER_ID') ||
        FIREBASE.messagingSenderId,
      appId:
        read('FIREBASE_APP_ID') || read('VITE_FIREBASE_APP_ID') || FIREBASE.appId,
      measurementId:
        read('FIREBASE_MEASUREMENT_ID') ||
        read('VITE_FIREBASE_MEASUREMENT_ID') ||
        FIREBASE.measurementId,
      webApiKey:
        read('FIREBASE_WEB_API_KEY') ||
        read('VITE_FIREBASE_API_KEY') ||
        FIREBASE.apiKey,
      appCheckSiteKey:
        read('VITE_FIREBASE_APPCHECK_SITE_KEY') || FIREBASE.appCheckSiteKey,
      appCheckEnforced: read('APP_CHECK_ENFORCED') === 'true',
      serviceAccountKey:
        read('FIREBASE_SERVICE_ACCOUNT_KEY') || FIREBASE.serviceAccountKey,
      projectNumber:
        read('FIREBASE_PROJECT_NUMBER') ||
        read('VITE_FIREBASE_PROJECT_NUMBER') ||
        FIREBASE.projectNumber,
    },
    r2: {
      accountId: read('CLOUDFLARE_ACCOUNT_ID') || R2.accountId,
      bucketName: read('R2_BUCKET_NAME') || R2.bucketName,
      s3Endpoint: read('R2_S3_ENDPOINT') || R2.s3Endpoint,
      publicBaseUrl: read('R2_PUBLIC_BASE_URL') || R2.publicBaseUrl,
      accessKeyId: read('R2_ACCESS_KEY_ID') || R2.accessKeyId,
      secretAccessKey: read('R2_SECRET_ACCESS_KEY') || R2.secretAccessKey,
      stageEncryptionKey: read('R2_STAGE_ENCRYPTION_KEY') || R2.stageEncryptionKey,
    },
    solana: {
      network,
      tier,
      rpcUrl:
        (configuredRpc && matchesNetwork(configuredRpc) ? configuredRpc : '') ||
        resolveRpcUrl(tier, network),
      rpcFallbackUrl:
        (configuredFallback && matchesNetwork(configuredFallback) ? configuredFallback : '') ||
        resolveRpcUrl(2, network),
      alchemyApiKey: read('ALCHEMY_API_KEY') || SOLANA_RPC[0].key || '',
    },
    marketplace: {
      feeBps: Number(read('MARKETPLACE_FEE_BPS') || MARKETPLACE.feeBps),
      treasuryAddress:
        read('MARKETPLACE_TREASURY_ADDRESS') || MARKETPLACE.treasuryAddress,
      cosignerSecret:
        read('MARKETPLACE_COSIGNER_SECRET') || MARKETPLACE.cosignerSecret,
      minListingPriceSol: Number(
        read('MIN_LISTING_PRICE_SOL') || MARKETPLACE.minListingPriceSol
      ),
    },
    helius: {
      apiKey: read('HELIUS_API_KEY') || HELIUS.apiKey,
      webhookId: read('HELIUS_WEBHOOK_ID') || HELIUS.webhookId,
      webhookSecret: read('HELIUS_WEBHOOK_SECRET') || HELIUS.webhookSecret,
    },
    e2ee: {
      masterSecret: read('E2EE_MASTER_SECRET') || E2EE.masterSecret,
    },
    site: {
      origin: read('SITE_ORIGIN') || SITE.origin,
      allowedCorsOrigins: read('ALLOWED_CORS_ORIGINS') || SITE.allowedCorsOrigins,
      indexNowKey: read('INDEXNOW_KEY') || SITE.indexNowKey,
    },
  };
}

export type ResolvedCredentials = ReturnType<typeof resolveCredentials>;
