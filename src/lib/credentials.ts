/**
 * @license SPDX-License-Identifier: Apache-2.0
 *
 * UNIFIED CREDENTIALS FACADE — Backward compatible re-exports
 *
 * Client code: imports from credentials.client.ts (safe for browser bundling)
 * Server code: imports from credentials.server.ts (includes secrets)
 *
 * This file exists for backward compatibility only.
 * New code should import directly from credentials.client.ts or credentials.server.ts
 */

// Client-safe exports (safe for browser bundles)
export {
  FIREBASE_CLIENT as FIREBASE,
  FIREBASE_CLIENT,
  R2_CLIENT as R2,
  R2_CLIENT,
  SOLANA_RPC,
  resolveRpcUrl,
  DEFAULT_SOLANA_RPC_URL,
  SOLANA_NETWORK,
  MARKETPLACE,
  HELIUS,
  E2EE,
  SITE,
  DEVNET_TOGGLE,
  type RpcTier,
  type RpcEndpoint,
  type CredentialEnv,
  resolveClientCredentials,
  type ResolvedClientCredentials,
} from "./credentials.client";

// Server-only exports (NOT safe for browser bundles)
export {
  getFirebaseServiceAccount,
  getR2AccessKeyId,
  getR2SecretAccessKey,
  getMarketplaceCosignerSecret,
  getE2eeMasterSecret,
  getHeliusApiKey,
  getHeliusWebhookId,
  getHeliusWebhookSecret,
  getAlchemyApiKey,
  resolveCredentials,
  type ResolvedCredentials,
} from "./credentials.server";

// Legacy constants for backward compatibility (client-safe) - NO LONGER RE-EXPORTED HERE
// These are already exported above from credentials.client
// export const FIREBASE = FIREBASE_CLIENT;
// export const R2 = R2_CLIENT;
// export const DEFAULT_SOLANA_RPC_URL = resolveRpcUrl(1, "mainnet-beta");
// export const SOLANA_NETWORK = "mainnet-beta" as "mainnet-beta" | "devnet";