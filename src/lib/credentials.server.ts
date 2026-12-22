/**
 * @license SPDX-License-Identifier: Apache-2.0
 *
 * SERVER-ONLY CREDENTIALS — Contains secrets, NEVER bundle in browser code
 * This module MUST only be imported by Node/Cloudflare server code
 *
 * SECRETS ROTATION REQUIRED:
 * Before deploying, rotate ALL secrets via their respective dashboards:
 * - Firebase Admin: Firebase Console > Project Settings > Service Accounts > Generate new private key
 * - Cloudflare R2: Cloudflare Dashboard > R2 > API Tokens > Create new token
 * - Marketplace cosigner: Generate new 32-byte hex secret
 * - Alchemy/Helius: Regenerate API keys in respective dashboards
 * - E2EE master secret: Generate new 32-byte hex secret
 */

import {
  FIREBASE_CLIENT,
  R2_CLIENT,
  SOLANA_RPC,
  MARKETPLACE,
  HELIUS,
  SITE,
  DEVNET_TOGGLE,
  resolveRpcUrl,
  resolveClientCredentials,
  type RpcTier,
  type CredentialEnv,
  type ResolvedClientCredentials,
} from "./credentials.client";

// Re-export client-safe constants and types for server use
export {
  FIREBASE_CLIENT,
  R2_CLIENT,
  SOLANA_RPC,
  MARKETPLACE,
  HELIUS,
  SITE,
  DEVNET_TOGGLE,
  resolveRpcUrl,
  resolveClientCredentials,
  type RpcTier,
  type CredentialEnv,
  type ResolvedClientCredentials,
};

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// FIREBASE — Admin service account (SERVER-ONLY)
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

// Firebase Admin private key - MUST be rotated before production
// Set via FIREBASE_SERVICE_ACCOUNT_KEY env var or Cloudflare secret binding
// Format: full JSON string of service account key
export function getFirebaseServiceAccount(): {
  type: string;
  project_id: string;
  private_key_id: string;
  private_key: string;
  client_email: string;
  client_id: string;
  auth_uri: string;
  token_uri: string;
  auth_provider_x509_cert_url: string;
  client_x509_cert_url: string;
  universe_domain: string;
} {
  const fromEnv = process.env.FIREBASE_SERVICE_ACCOUNT_KEY;
  if (fromEnv && fromEnv.trim()) {
    try {
      return JSON.parse(fromEnv);
    } catch {
      // Fall through to placeholder
    }
  }
  // PLACEHOLDER - REPLACE WITH ROTATED KEY BEFORE PRODUCTION
  return {
    type: "service_account",
    project_id: "mintmarket1",
    private_key_id: "REPLACE_ME",
    private_key: "REPLACE_ME",
    client_email: "firebase-adminsdk-fbsvc@mintmarket1.iam.gserviceaccount.com",
    client_id: "REPLACE_ME",
    auth_uri: "https://accounts.google.com/o/oauth2/auth",
    token_uri: "https://oauth2.googleapis.com/token",
    auth_provider_x509_cert_url: "https://oauth2.googleapis.com/v1/certs",
    client_x509_cert_url: "https://robot.v1.credentials.x/googleapis.com/service_account/firebase-adminsdk-fbsvc%40mintmarket1.iam.gserviceaccount.com",
    universe_domain: "googleapis.com",
  };
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// CLOUDFLARE R2 — Secret keys (SERVER-ONLY)
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

// R2 access keys - MUST be rotated before production
// Set via R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY env vars or Cloudflare secret bindings
export function getR2AccessKeyId(): string {
  return process.env.R2_ACCESS_KEY_ID?.trim() || "REPLACE_ME";
}

export function getR2SecretAccessKey(): string {
  return process.env.R2_SECRET_ACCESS_KEY?.trim() || "REPLACE_ME";
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// MARKETPLACE — Cosigner secret (SERVER-ONLY)
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

// Cosigner secret - MUST be rotated before production
// Set via MARKETPLACE_COSIGNER_SECRET env var or Cloudflare secret binding
export function getMarketplaceCosignerSecret(): string {
  return process.env.MARKETPLACE_COSIGNER_SECRET?.trim() || "a".repeat(64);
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// E2EE — Master secret (SERVER-ONLY)
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

// E2EE master secret - MUST be rotated before production
// Set via E2EE_MASTER_SECRET env var or Cloudflare secret binding
export function getE2eeMasterSecret(): string {
  return process.env.E2EE_MASTER_SECRET?.trim() || "REPLACE_ME";
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// HELIUS/ALCHEMY — API keys (can be public but treated as server-preferred)
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export function getHeliusApiKey(): string {
  return process.env.HELIUS_API_KEY?.trim() || "REPLACE_ME";
}

export function getHeliusWebhookId(): string {
  return process.env.HELIUS_WEBHOOK_ID?.trim() || "REPLACE_ME";
}

export function getHeliusWebhookSecret(): string {
  return process.env.HELIUS_WEBHOOK_SECRET?.trim() || "MintMarket";
}

export function getAlchemyApiKey(): string {
  return process.env.ALCHEMY_API_KEY?.trim() || "REPLACE_ME";
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// RUNTIME BINDING — Server version with secrets
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export interface ResolvedCredentials {
  firebase: ResolvedClientCredentials["firebase"] & { serviceAccountKey: string };
  r2: ResolvedClientCredentials["r2"] & { accessKeyId: string; secretAccessKey: string; stageEncryptionKey: string };
  solana: ResolvedClientCredentials["solana"] & { alchemyApiKey: string };
  marketplace: ResolvedClientCredentials["marketplace"] & { cosignerSecret: string };
  helius: ResolvedClientCredentials["helius"];
  e2ee: ResolvedClientCredentials["e2ee"] & { masterSecret: string };
  site: ResolvedClientCredentials["site"];
}

/**
 * Resolves the effective credentials for server runtimes (Node/Cloudflare).
 * Includes ALL secrets - this MUST NOT be bundled in client code.
 *
 * Priority (highest first):
 *   1. Cloudflare `env` binding (Pages secret / wrangler.toml var)
 *   2. Node `process.env` (local dev server)
 *   3. Client-safe defaults from credentials.client.ts
 *   4. Placeholder "REPLACE_ME" for secrets that must be rotated
 */
export function resolveCredentials(env?: CredentialEnv) {
  const read = (key: string): string => {
    const fromEnv = env?.[key];
    if (typeof fromEnv === "string" && fromEnv.trim()) return fromEnv.trim();
    const fromProc =
      typeof process !== "undefined" && process.env ? process.env[key] : undefined;
    if (typeof fromProc === "string" && fromProc.trim()) return fromProc.trim();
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

  const clientCreds = resolveClientCredentials(env);

  return {
    firebase: {
      ...clientCreds.firebase,
      serviceAccountKey: read("FIREBASE_SERVICE_ACCOUNT_KEY") || JSON.stringify(getFirebaseServiceAccount()),
      projectNumber: read("FIREBASE_PROJECT_NUMBER") || FIREBASE_CLIENT.projectNumber,
    },
    r2: {
      ...clientCreds.r2,
      accessKeyId: read("R2_ACCESS_KEY_ID") || getR2AccessKeyId(),
      secretAccessKey: read("R2_SECRET_ACCESS_KEY") || getR2SecretAccessKey(),
      stageEncryptionKey: read("R2_STAGE_ENCRYPTION_KEY") || "",
    },
    solana: {
      ...clientCreds.solana,
      alchemyApiKey: read("ALCHEMY_API_KEY") || getAlchemyApiKey(),
    },
    marketplace: {
      ...clientCreds.marketplace,
      cosignerSecret: read("MARKETPLACE_COSIGNER_SECRET") || getMarketplaceCosignerSecret(),
      minListingPriceSol: Number(
        read("MIN_LISTING_PRICE_SOL") || MARKETPLACE.minListingPriceSol
      ),
    },
    helius: {
      apiKey: read("HELIUS_API_KEY") || getHeliusApiKey(),
      webhookId: read("HELIUS_WEBHOOK_ID") || getHeliusWebhookId(),
      webhookSecret: read("HELIUS_WEBHOOK_SECRET") || getHeliusWebhookSecret(),
    },
    e2ee: {
      masterSecret: read("E2EE_MASTER_SECRET") || getE2eeMasterSecret(),
    },
    site: {
      ...clientCreds.site,
      origin: read("SITE_ORIGIN") || SITE.origin,
      allowedCorsOrigins: read("ALLOWED_CORS_ORIGINS") || SITE.allowedCorsOrigins,
      indexNowKey: read("INDEXNOW_KEY") || SITE.indexNowKey,
    },
  };
}

export type ResolvedServerCredentials = ResolvedCredentials;