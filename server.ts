import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { createServer as createViteServer } from 'vite';
import multer from 'multer';
import { fileTypeFromBuffer } from 'file-type';
import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { Keypair, VersionedTransaction } from '@solana/web3.js';
import { AwsClient } from 'aws4fetch';
import {
  compressPayloadForStorage,
  gzipDecompressBytes,
} from './src/lib/compression';
import { verifyFirebaseBearerToken } from './src/lib/firebaseAuthServer';
import {
  LazyMintMetadataSchema,
  LazyMintVoucherSchema,
  NFT_TYPE_VALUES,
  verifyCreatorVoucherSignature,
  verifyWalletMessageSignature,
} from './src/lib/lazyMintVoucher';
import {
  MAX_MEDIA_BYTES,
  MIN_MEDIA_DIMENSION_PX,
  detectDangerousSvgPatterns,
  deriveAspectHint,
  extractSvgDimensions,
  formatAspectRatioLabel,
  parseBinaryRasterDimensions,
} from './src/lib/mediaValidation';
import {
  CANONICAL_SITE_ORIGIN,
  archivePreMintIpfsBundleToR2,
  finalizePermanentIpfsArchiveInR2,
  isMintMarketIpfsUri,
  isValidIpfsCid,
  normalizeCanonicalSiteOrigin,
  purgeUnmintedIpfsObjectsForListing,
  verifyPermanentIpfsArchive,
} from './src/lib/ipfsR2Archive';
import {
  buildProvenanceSealSvg,
  buildPurgedOriginPointerMetadata,
  extractR2KeyFromUrl,
  type OriginPointerRecord,
} from './src/lib/optionBHandoff';
import {
  CANONICAL_HELIUS_WEBHOOK_ID,
  checkFirestoreSha256Exists,
  checkMarkersAvailableOnChain,
  deriveDeterministicMarkerKeypair,
  derivePlatformCosignerKeypair,
  fetchJsonRpcWithFailover,
  filterConfirmedWebhookTransactions,
  inspectAndAuditAtomicTransaction,
  resolveCanonicalCosignerSecret,
  resolveCanonicalHeliusWebhookSecret,
  resolveEffectiveClusterEnv,
  resolveServerRpcEndpoints,
  signPlatformLazyMintVoucher,
  verifyTransactionSettlementOnChain,
  type HeliusWebhookTxLike,
} from './src/lib/protocolSettlement';
import {
  deleteAndVerifyPurgeR2,
  getR2Object,
  headR2Object,
  listR2UsageSummary,
  putCompressedR2Object,
  resolveR2Target,
} from './src/lib/r2Storage';
import {
  DEFAULT_MARKETPLACE_FEE_BPS,
  MIN_LISTING_LAMPORTS,
  MIN_LISTING_PRICE_SOL,
  MPL_CORE_PROGRAM_ID,
  NATIVE_MARKER_RENT_LAMPORTS,
  PLATFORM_TREASURY_ADDRESS,
  SOLANA_CLUSTER_ID,
  isValidSolanaAddress,
} from './src/lib/solanaConfig';
import {
  E2EE_HEADER_NAME,
  base64ToBytes,
  type E2eeEncryptedRequestEnvelope,
} from './src/lib/e2eeCrypto';
import {
  getServerE2eePublicBundle,
  isE2eeRequestEnvelope,
  issueCosignPermitToken,
  issueSignedChallenge,
  openE2eeJsonRequest,
  resolveServerMasterSecret,
  verifyCosignPermitToken,
  verifySignedChallengeToken,
  type DecryptedE2eeSessionContext,
} from './src/lib/e2eeServer';
import {
  STRICT_SVG_CSP,
  buildCorsHeaders,
  checkEdgeRateLimit,
  consumeSingleUseReplayKey,
  isOriginAllowed,
  sanitizeAndValidateSvg,
  timingSafeEqualStrings,
} from './src/lib/securityEdge';
import { verifyFirebaseAppCheckToken } from './src/lib/appCheckServer';
import {
  buildA2aAgentCard,
  buildAgentsJson,
  buildMcpServerCard,
  buildOpenApiSpec,
} from './src/lib/aiDiscovery';
import {
  buildIpfsObjectKey,
  buildIpfsPublicUri,
  buildMediaObjectKey,
  buildMetadataObjectKey,
  detectNetworkFromR2Key,
  normalizeSolanaNetwork,
  type SolanaNetworkId,
} from './src/lib/networkNamespace';
import {
  fetchEdgeCancelledListingIds,
  fetchEdgeCreatorPortfolio,
  fetchEdgeListingBySlug,
  fetchEdgeListings,
  fetchEdgePublicCreators,
  upsertEdgeListingSnapshotToR2,
} from './src/lib/firestoreRestEdge';
import { resolveIndexNowKey, submitIndexNowBatch } from './src/lib/indexNow';
import { parseAppRoute, stripMarkdownTwinSuffix } from './src/lib/routes';
import {
  CONTENT_SIGNAL_HEADER,
  buildCategoriesSitemapXml,
  buildCreatorsSitemapXml,
  buildDiscoveryLinkHeader,
  buildDocsSitemapXml,
  buildFeedXml,
  buildImageSitemapXml,
  buildInsightsSitemapXml,
  buildListingsSitemapXml,
  buildLlmsFullTxt,
  buildLlmsTxt,
  buildPagesSitemapXml,
  buildRobotsTxt,
  buildRouteMarkdown,
  buildSecurityTxt,
  buildSitemapIndexXml,
  escapeHtml,
  estimateMarkdownTokens,
  normalizeOrigin,
  resolveRouteSeoAndHtml,
} from './src/lib/seoEngine';
import { getListingSlug, matchesListingSlug } from './src/lib/slugs';
import { resolveCredentials } from './src/lib/credentials';
import type { CreatorProfile, MarketplaceEdition, NftType } from './src/types/marketplace';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOAD_STORAGE_DIR = path.join(os.tmpdir(), 'mintmarket-uploads');

function getServerRuntimeEnv() {
  // Unified credentials — single source of truth shared with Cloudflare Pages Functions.
  // process.env values (from .env) override the hardcoded defaults when present.
  const creds = resolveCredentials();
  return {
    SITE_ORIGIN: creds.site.origin,
    FIREBASE_PROJECT_ID: creds.firebase.projectId,
    FIREBASE_WEB_API_KEY: creds.firebase.apiKey,
    FIREBASE_API_KEY: creds.firebase.apiKey,
    FIREBASE_SERVICE_ACCOUNT_KEY: creds.firebase.serviceAccountKey,
    HELIUS_API_KEY: creds.helius.apiKey,
    HELIUS_WEBHOOK_ID: creds.helius.webhookId,
    HELIUS_WEBHOOK_SECRET: creds.helius.webhookSecret,
    SOLANA_NETWORK: creds.solana.network,
    ALLOW_DEVNET_HEADER: process.env.ALLOW_DEVNET_HEADER,
    NODE_ENV: process.env.NODE_ENV,
    SOLANA_RPC_TIER: String(creds.solana.tier),
    SOLANA_RPC_URL: creds.solana.rpcUrl,
    SOLANA_RPC_FALLBACK_URL: creds.solana.rpcFallbackUrl,
    ALCHEMY_API_KEY: creds.solana.alchemyApiKey,
    CLOUDFLARE_ACCOUNT_ID: creds.r2.accountId,
    R2_ACCESS_KEY_ID: creds.r2.accessKeyId,
    R2_SECRET_ACCESS_KEY: creds.r2.secretAccessKey,
    R2_S3_ENDPOINT: creds.r2.s3Endpoint,
    R2_BUCKET_NAME: creds.r2.bucketName,
    R2_PUBLIC_BASE_URL: creds.r2.publicBaseUrl,
    R2_STAGE_ENCRYPTION_KEY: creds.r2.stageEncryptionKey,
    E2EE_MASTER_SECRET: creds.e2ee.masterSecret,
    MARKETPLACE_COSIGNER_SECRET: creds.marketplace.cosignerSecret,
    MARKETPLACE_FEE_BPS: String(creds.marketplace.feeBps),
    MARKETPLACE_TREASURY_ADDRESS: creds.marketplace.treasuryAddress,
    MIN_LISTING_PRICE_SOL: String(creds.marketplace.minListingPriceSol),
    ALLOWED_CORS_ORIGINS: creds.site.allowedCorsOrigins,
    INDEXNOW_KEY: creds.site.indexNowKey,
  };
}

const ALLOWED_RPC_METHODS = new Set([
  'getHealth',
  'getGenesisHash',
  'getVersion',
  'getAccountInfo',
  'getBalance',
  'getLatestBlockhash',
  'getBlockHeight',
  'getSignatureStatuses',
  'getTransaction',
  'simulateTransaction',
  'sendTransaction',
  'getRecentPrioritizationFees',
  'getMinimumBalanceForRentExemption',
  'getEpochInfo',
  'getSlot',
  'getFeeForMessage',
  'getMultipleAccounts',
  'isBlockhashValid',
  'getPriorityFeeEstimate',
  'getAssetsByOwner',
  'getAsset',
]);

interface StoredListingRecord {
  voucher: z.infer<typeof LazyMintVoucherSchema>;
  metadata: z.infer<typeof LazyMintMetadataSchema>;
  creatorSignatureBase58: string;
  creatorUid?: string;
  creatorSlug?: string;
  status: 'listed' | 'minted' | 'cancelled';
  storageBucket: string;
  mediaObjectKey: string | null;
  metadataObjectKey: string;
  storageState: 'active_r2' | 'purged_sold' | 'purged_cancelled';
  imageWidth?: number;
  imageHeight?: number;
  imageMimeType?: MarketplaceEdition['imageMimeType'];
  aspect?: MarketplaceEdition['aspect'];
  artworkMarkerPubkey?: string;
  listingMarkerPubkey?: string;
  rawBytes?: number;
  storedBytes?: number;
  compressionCodec?: 'gzip' | 'none';
  savingsPercent?: number;
  sha256?: string;
  buyerPubkey?: string;
  mintedAssetAddress?: string;
  mintTxSignature?: string;
  permanentImageUri?: string;
  permanentMetadataUri?: string;
  purgedAtIso?: string;
  createdAtIso: string;
}

const DEV_LEDGER_FILE = path.join(UPLOAD_STORAGE_DIR, 'dev-ledger.json');
const DEV_SECRET_FILE = path.join(UPLOAD_STORAGE_DIR, '.dev-secret');

const inMemoryListings = new Map<string, StoredListingRecord>();
const inMemoryMetadata = new Map<string, z.infer<typeof LazyMintMetadataSchema>>();
const inMemoryOriginPointers = new Map<string, OriginPointerRecord>();
const inMemoryClaimedSha256 = new Set<string>();
const inMemorySettlingLocks = new Map<string, { buyerPubkey: string; expiresAtMs: number }>();

function loadDevLedgerFromDisk() {
  if (process.env.NODE_ENV === 'production') return;
  try {
    if (!fsSync.existsSync(DEV_LEDGER_FILE)) return;
    const raw = fsSync.readFileSync(DEV_LEDGER_FILE, 'utf8');
    const parsed = JSON.parse(raw) as {
      listings?: Array<[string, StoredListingRecord]>;
      metadata?: Array<[string, z.infer<typeof LazyMintMetadataSchema>]>;
      originPointers?: Array<[string, OriginPointerRecord]>;
      claimedSha256?: string[];
    };
    for (const [k, v] of parsed.listings ?? []) {
      inMemoryListings.set(k, v);
    }
    for (const [k, v] of parsed.metadata ?? []) {
      inMemoryMetadata.set(k, v);
    }
    for (const [k, v] of parsed.originPointers ?? []) {
      inMemoryOriginPointers.set(k, v);
    }
    for (const sha of parsed.claimedSha256 ?? []) {
      inMemoryClaimedSha256.add(sha);
    }
  } catch {
    // Ignore corrupt local ledger file
  }
}

async function persistDevLedgerToDisk(): Promise<void> {
  if (process.env.NODE_ENV === 'production') return;
  try {
    await fs.mkdir(UPLOAD_STORAGE_DIR, { recursive: true });
    const payload = {
      listings: Array.from(inMemoryListings.entries()),
      metadata: Array.from(inMemoryMetadata.entries()),
      originPointers: Array.from(inMemoryOriginPointers.entries()),
      claimedSha256: Array.from(inMemoryClaimedSha256),
    };
    await fs.writeFile(DEV_LEDGER_FILE, JSON.stringify(payload), { mode: 0o600 });
  } catch {
    // Non-fatal in dev
  }
}

loadDevLedgerFromDisk();

function storedRecordToEdition(rec: StoredListingRecord): MarketplaceEdition {
  const imageUrl =
    rec.permanentImageUri ||
    (rec.mediaObjectKey
      ? `/api/storage?key=${encodeURIComponent(rec.mediaObjectKey)}`
      : rec.metadata.image);
  return {
    id: rec.voucher.listingId,
    slug: getListingSlug({ id: rec.voucher.listingId, title: rec.voucher.name }),
    code: `MM-${rec.voucher.listingId.slice(0, 6).toUpperCase()}`,
    title: rec.voucher.name,
    craftedBy: rec.voucher.craftedBy,
    creatorUid: rec.creatorUid,
    creatorSlug: rec.creatorSlug,
    nftType: rec.voucher.nftType as NftType,
    sidenote: rec.metadata.description || '',
    priceSol: rec.voucher.priceLamports / 1_000_000_000,
    imageUrl,
    permanentImageUri: rec.permanentImageUri,
    permanentMetadataUri: rec.permanentMetadataUri,
    imageWidth: rec.imageWidth,
    imageHeight: rec.imageHeight,
    imageMimeType: rec.imageMimeType ?? rec.metadata.properties?.files?.[0]?.type,
    aspect: rec.aspect ?? '1:1',
    publishedAtIso: rec.createdAtIso,
    publishedAtLabel: rec.createdAtIso.slice(0, 10),
    protocol: 'solana',
    beneficiaryAddress: rec.voucher.beneficiary,
    listingMode: 'lazy-voucher',
    status: rec.status,
    royaltyBps: 0,
    supplyCap: 1,
    creatorPubkey: rec.voucher.creator,
    metadataUri: rec.voucher.metadataUri,
    voucher: rec.voucher,
    creatorSignatureBase58: rec.creatorSignatureBase58,
    storageBucket: rec.storageBucket,
    mediaObjectKey: rec.mediaObjectKey ?? undefined,
    metadataObjectKey: rec.metadataObjectKey,
    storageState: rec.storageState,
    rawBytes: rec.rawBytes,
    storedBytes: rec.storedBytes,
    compressionCodec: rec.compressionCodec,
    savingsPercent: rec.savingsPercent,
    sha256: rec.sha256,
    artworkMarkerPubkey: rec.artworkMarkerPubkey,
    listingMarkerPubkey: rec.listingMarkerPubkey,
    mintedAssetAddress: rec.mintedAssetAddress,
    mintTxSignature: rec.mintTxSignature,
    buyerPubkey: rec.buyerPubkey,
    purgedAtIso: rec.purgedAtIso,
    updatedAtIso: rec.purgedAtIso || rec.createdAtIso,
  };
}

let cachedDevSecret: string | null = null;
function resolvePersistentDevSecret(): string | null {
  if (process.env.NODE_ENV === 'production') {
    return null;
  }
  if (cachedDevSecret) return cachedDevSecret;
  try {
    if (fsSync.existsSync(DEV_SECRET_FILE)) {
      const existing = fsSync.readFileSync(DEV_SECRET_FILE, 'utf8').trim();
      if (existing.length >= 32) {
        cachedDevSecret = existing;
        return cachedDevSecret;
      }
    }
    fsSync.mkdirSync(UPLOAD_STORAGE_DIR, { recursive: true });
    const generated = crypto.randomBytes(32).toString('hex');
    fsSync.writeFileSync(DEV_SECRET_FILE, generated, { mode: 0o600 });
    cachedDevSecret = generated;
    return cachedDevSecret;
  } catch {
    cachedDevSecret = crypto.randomBytes(32).toString('hex');
    return cachedDevSecret;
  }
}

function resolveCosignerSecret(): string {
  return resolveCanonicalCosignerSecret({
    MARKETPLACE_COSIGNER_SECRET: process.env.MARKETPLACE_COSIGNER_SECRET,
  });
}

const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_MEDIA_BYTES,
    files: 1,
  },
});

const AllowedImageMimeSchema = z.enum([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/svg+xml',
  'model/gltf-binary',
]);

const SignedVoucherSubmitSchema = z.object({
  mode: z.literal('signed-voucher').optional(),
  voucher: LazyMintVoucherSchema,
  metadata: LazyMintMetadataSchema,
  creatorSignatureBase58: z.string().min(64).max(256),
  mediaObjectKey: z.string().max(180).optional(),
  imageWidth: z.number().int().positive().optional(),
  imageHeight: z.number().int().positive().optional(),
  imageMimeType: AllowedImageMimeSchema.optional(),
  aspect: z.enum(['4:3', '3:4', '1:1']).optional(),
  creatorSlug: z.string().max(100).optional(),
  rawBytes: z.number().int().nonnegative().optional(),
  storedBytes: z.number().int().nonnegative().optional(),
  compressionCodec: z.enum(['gzip', 'none']).optional(),
  savingsPercent: z.number().min(0).max(100).optional(),
  sha256: z.string().max(128).optional(),
});

const AuthOnlyListingSubmitSchema = z.object({
  mode: z.literal('auth-listing'),
  listingId: z.string().uuid(),
  name: z.string().trim().min(1).max(32),
  craftedBy: z.string().trim().min(1).max(64),
  nftType: z.enum(NFT_TYPE_VALUES),
  beneficiaryAddress: z
    .string()
    .refine(isValidSolanaAddress, 'Payout address must be a valid Solana wallet address.'),
  priceSol: z
    .number()
    .finite()
    .min(0, 'Minimum listing price is 1.00 SOL on mainnet (0 SOL allowed in devnet mode).'),
  metadataUri: z.string().url().refine((u) => u.startsWith('https://')),
  metadata: LazyMintMetadataSchema,
  mediaObjectKey: z.string().max(180).optional(),
  imageWidth: z.number().int().positive().optional(),
  imageHeight: z.number().int().positive().optional(),
  imageMimeType: AllowedImageMimeSchema.optional(),
  aspect: z.enum(['4:3', '3:4', '1:1']).optional(),
  creatorSlug: z.string().max(100).optional(),
  rawBytes: z.number().int().nonnegative().optional(),
  storedBytes: z.number().int().nonnegative().optional(),
  compressionCodec: z.enum(['gzip', 'none']).optional(),
  savingsPercent: z.number().min(0).max(100).optional(),
  sha256: z.string().max(128).optional(),
});

const ListingSubmitSchema = z.union([AuthOnlyListingSubmitSchema, SignedVoucherSubmitSchema]);

const SettlePatchSchema = z.object({
  listingId: z.string().uuid(),
  status: z.enum(['minted', 'cancelled']),
  mintedAssetAddress: z.string().min(16).max(64).optional(),
  mintTxSignature: z.string().min(64).max(128).optional(),
  buyerPubkey: z.string().min(16).max(64).optional(),
  originSite: z.string().url().optional(),
  permanentMetadataUri: z.string().url().optional(),
  permanentImageUri: z.string().url().optional(),
  sha256: z.string().max(128).optional(),
  cancelChallengeToken: z.string().max(512).optional(),
  cancelMessage: z.string().max(512).optional(),
  cancelSignatureBase58: z.string().max(256).optional(),
  mediaObjectKey: z.string().max(180).optional(),
  imageDataBase64: z.string().min(8).max(8_000_000).optional(),
  imageMimeType: AllowedImageMimeSchema.optional(),
  metadata: LazyMintMetadataSchema.optional(),
});

const PrepareMintSchema = z.object({
  mode: z.enum(['market-buy', 'self-mint']),
  listingId: z.string().uuid(),
  buyerOrCreatorPubkey: z
    .string()
    .refine(isValidSolanaAddress, 'Enter a valid Solana wallet address.'),
  sha256: z.string().max(128).optional(),
  mediaObjectKey: z.string().max(200).optional(),
  imageDataBase64: z.string().min(8).max(8_000_000).optional(),
  imageMimeType: AllowedImageMimeSchema.optional(),
  originSite: z.string().url().optional(),
  metadata: LazyMintMetadataSchema,
  voucher: LazyMintVoucherSchema.optional(),
  creatorSignatureBase58: z.string().min(64).max(256).optional(),
  challengeToken: z.string().max(512).optional(),
  authMessage: z.string().max(512).optional(),
  authSignatureBase58: z.string().max(256).optional(),
});

const CosignMintSchema = z.object({
  mode: z.enum(['market-buy', 'self-mint']),
  transactionBase64: z.string().min(64).max(32_000),
  listingId: z.string().uuid(),
  sha256: z.string().max(128).optional(),
  buyerOrCreatorPubkey: z.string().min(32).max(128),
  expectedMetadataUri: z
    .string()
    .url()
    .refine(
      (u) => isMintMarketIpfsUri(u, process.env.SITE_ORIGIN),
      'Expected a valid Mint Market artwork link.'
    ),
  voucher: LazyMintVoucherSchema.optional(),
  creatorSignatureBase58: z.string().min(64).max(256).optional(),
  selfMintOverheadLamports: z.number().int().positive().optional(),
  cosignPermitToken: z.string().max(1024).optional(),
  challengeToken: z.string().max(512).optional(),
  authMessage: z.string().max(512).optional(),
  authSignatureBase58: z.string().max(256).optional(),
});

const EncryptedUploadBodySchema = z.object({
  fileName: z.string().trim().min(1).max(160).optional(),
  mimeType: z.string().max(64).optional(),
  // MAX_MEDIA_BYTES is 25 MB of raw media; base64 inflates by ~4/3, plus JSON
  // envelope overhead. 40 MB gives ample headroom for a 25 MB file.
  dataBase64: z.string().min(8).max(40_000_000),
  creatorPubkey: z.string().min(32).max(128).optional(),
  challengeToken: z.string().max(512).optional(),
  authMessage: z.string().max(512).optional(),
  authSignatureBase58: z.string().max(256).optional(),
});

async function ensureUploadDir() {
  await fs.mkdir(UPLOAD_STORAGE_DIR, { recursive: true });
}

function sanitizeSvgStrict(rawSvg: string): string {
  const result = sanitizeAndValidateSvg(rawSvg);
  if (!result.valid) {
    throw new Error(result.reason);
  }
  return result.svg;
}

function resolveServerE2eeMasterSecret(): string {
  return resolveServerMasterSecret({
    E2EE_MASTER_SECRET: process.env.E2EE_MASTER_SECRET,
    MARKETPLACE_COSIGNER_SECRET: process.env.MARKETPLACE_COSIGNER_SECRET,
    R2_STAGE_ENCRYPTION_KEY: process.env.R2_STAGE_ENCRYPTION_KEY,
    NODE_ENV: process.env.NODE_ENV,
  });
}

async function parseExpressEncryptedOrJsonBody<T = unknown>(
  req: Request,
  res: Response,
  pathname: string
): Promise<
  | {
      ok: true;
      body: T;
      e2eeSession: DecryptedE2eeSessionContext<T> | null;
      respondJson: (data: unknown, status?: number) => Promise<void>;
    }
  | { ok: false }
> {
  const wantsE2ee =
    req.get(E2EE_HEADER_NAME) === '1' || isE2eeRequestEnvelope(req.body);

  if (wantsE2ee) {
    if (!isE2eeRequestEnvelope(req.body)) {
      res.status(400).json({ ok: false, error: 'Invalid encrypted request format.' });
      return { ok: false };
    }
    const masterSecret = resolveServerE2eeMasterSecret();
    if (!masterSecret) {
      res.status(503).json({ ok: false, error: 'Encrypted requests are temporarily unavailable.' });
      return { ok: false };
    }
    try {
      const session = await openE2eeJsonRequest<T>({
        masterSecret,
        envelope: req.body as E2eeEncryptedRequestEnvelope,
        method: req.method,
        pathname,
        consumeNonce: (nonceKey, ttlMs) => consumeSingleUseReplayKey(nonceKey, ttlMs),
      });
      return {
        ok: true,
        body: session.payload,
        e2eeSession: session,
        respondJson: async (data: unknown, status = 200) => {
          const enc = await session.encryptResponse(data);
          res.setHeader(E2EE_HEADER_NAME, '1');
          res.setHeader('Cache-Control', 'no-store');
          res.setHeader('X-Content-Type-Options', 'nosniff');
          res.status(status).json(enc);
        },
      };
    } catch {
      res.status(400).json({
        ok: false,
        error: 'Unable to verify encrypted request.',
      });
      return { ok: false };
    }
  }

  return {
    ok: true,
    body: req.body as T,
    e2eeSession: null,
    respondJson: async (data: unknown, status = 200) => {
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.status(status).json(data);
    },
  };
}

async function verifyExpressActorOrChallenge(params: {
  req: Request;
  purpose: 'upload' | 'prepare-mint' | 'cosign' | 'upload-url' | 'cancel' | 'metadata';
  expectedPubkey?: string;
  challengeToken?: string;
  authMessage?: string;
  authSignatureBase58?: string;
  voucher?: z.infer<typeof LazyMintVoucherSchema>;
  creatorSignatureBase58?: string;
}): Promise<{ authorized: true; uid?: string; pubkey?: string } | { authorized: false; error: string; status: number }> {
  const authRes = await verifyFirebaseBearerToken(
    params.req.headers.authorization,
    process.env.FIREBASE_PROJECT_ID || 'mintmarket1'
  );
  if (authRes.verified) {
    return { authorized: true, uid: authRes.user.uid };
  }

  if (
    params.voucher &&
    params.creatorSignatureBase58 &&
    (params.purpose === 'prepare-mint' || params.purpose === 'cosign')
  ) {
    const sigCheck = await verifyCreatorVoucherSignature(
      params.voucher,
      params.creatorSignatureBase58
    );
    if (sigCheck.valid) {
      return { authorized: true, pubkey: params.voucher.creator };
    }
  }

  if (
    params.challengeToken &&
    params.authMessage &&
    params.authSignatureBase58 &&
    params.expectedPubkey
  ) {
    const masterSecret = resolveServerE2eeMasterSecret();
    if (!masterSecret) {
      return { authorized: false, error: 'Verification service is temporarily unavailable.', status: 503 };
    }
    const tokenCheck = await verifySignedChallengeToken({
      secret: masterSecret,
      challengeToken: params.challengeToken,
      expectedPurpose: params.purpose,
    });
    if (!tokenCheck.valid) {
      return { authorized: false, error: tokenCheck.reason, status: 401 };
    }
    // Commercial-grade messages carry the challenge nonce in a compact
    // machine footer (`MM1·v=<nonce>|k=<pubkey>`); legacy messages embedded it
    // as plain text. Accept both so old clients keep working during rollout.
    const footerMatch = params.authMessage.match(/MM1·v=([A-Za-z0-9_-]+)\|k=([1-9A-HJ-NP-Za-km-z]{32,44})/);
    const footerNonce = footerMatch?.[1];
    const footerPubkey = footerMatch?.[2];
    const nonceOk = footerNonce ? footerNonce === tokenCheck.nonce : params.authMessage.includes(tokenCheck.nonce);
    const pubkeyOk = footerPubkey
      ? footerPubkey === params.expectedPubkey
      : params.authMessage.includes(params.expectedPubkey);
    if (!nonceOk || !pubkeyOk) {
      return { authorized: false, error: 'Wallet verification did not match your wallet address.', status: 401 };
    }
    const fresh = await consumeSingleUseReplayKey(
      `challenge:${tokenCheck.nonce}`,
      5 * 60_000
    );
    if (!fresh) {
      return { authorized: false, error: 'Verification request has already been used. Please try again.', status: 409 };
    }
    const sigValid = await verifyWalletMessageSignature(
      params.expectedPubkey,
      params.authMessage,
      params.authSignatureBase58
    );
    if (!sigValid) {
      return { authorized: false, error: 'Wallet verification signature was invalid.', status: 401 };
    }
    return { authorized: true, pubkey: params.expectedPubkey };
  }

  return {
    authorized: false,
    error: 'Please sign in or verify your wallet to continue.',
    status: 401,
  };
}

async function checkExpressAppCheck(req: Request, res: Response, next: NextFunction) {
  const appCheckEnforced = process.env.APP_CHECK_ENFORCED === 'true';
  const appCheckRes = await verifyFirebaseAppCheckToken({
    tokenHeader: req.get('X-Firebase-AppCheck'),
    projectNumber: process.env.FIREBASE_PROJECT_NUMBER || '235083914014',
    enforced: appCheckEnforced,
  });
  if (!appCheckRes.verified) {
    res.status(403).json({ ok: false, error: 'Security check failed. Please refresh and try again.' });
    return;
  }
  next();
}

const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, error: 'Too many requests. Please slow down.' },
});

const rpcLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 90,
  standardHeaders: true,
  legacyHeaders: false,
  message: { jsonrpc: '2.0', error: { code: -32000, message: 'Too many network requests. Please wait a moment and try again.' }, id: null },
});

const uploadLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, error: 'Too many uploads. Please wait a moment and try again.' },
});

const mintLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, error: 'Too many mint requests. Please wait a moment and try again.' },
});

const listingsMutateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, error: 'Too many listing updates. Please wait a moment and try again.' },
});

const securityLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, error: 'Too many verification requests. Please wait a moment and try again.' },
});

function isSafeObjectKey(key: string): boolean {
  return (
    key.length > 0 &&
    key.length <= 220 &&
    /^(?:devnet\/)?(media|metadata)\/[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp|gif|svg|glb|json)$/.test(key) &&
    !key.includes('..')
  );
}

function resolveRequestOrigin(req: Request): string {
  const host = req.get('x-forwarded-host') || req.get('host');
  const proto = req.get('x-forwarded-proto') || req.protocol || 'https';
  if (host && !host.startsWith('localhost') && !host.startsWith('127.0.0.1')) {
    return `${proto}://${host}`;
  }
  return process.env.SITE_ORIGIN?.trim() || CANONICAL_SITE_ORIGIN;
}

export function createApiRouter() {
  const router = express.Router();

  router.use((req, res, next) => {
    const origin = req.get('Origin');
    const corsHeaders = buildCorsHeaders(origin, {
      ALLOWED_CORS_ORIGINS: process.env.ALLOWED_CORS_ORIGINS,
      SITE_ORIGIN: process.env.SITE_ORIGIN,
      NODE_ENV: process.env.NODE_ENV,
    });
    for (const [k, v] of Object.entries(corsHeaders)) {
      res.setHeader(k, v);
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  router.use(apiLimiter);

  router.get('/security/e2ee-key', securityLimiter, async (_req: Request, res: Response) => {
    const masterSecret = resolveServerE2eeMasterSecret();
    if (!masterSecret) {
      res.status(503).json({ ok: false, error: 'Secure encryption is temporarily unavailable.' });
      return;
    }
    try {
      const bundle = await getServerE2eePublicBundle(masterSecret);
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, ...bundle });
    } catch {
      res.status(500).json({ ok: false, error: 'Unable to prepare secure session.' });
    }
  });

  router.get('/security/challenge', securityLimiter, async (req: Request, res: Response) => {
    const masterSecret = resolveServerE2eeMasterSecret();
    if (!masterSecret) {
      res.status(503).json({ ok: false, error: 'Verification service is temporarily unavailable.' });
      return;
    }
    const purpose = typeof req.query.purpose === 'string' ? req.query.purpose.trim() : 'general';
    const domain = req.get('host') || 'mintmarket.org';
    const bundle = await issueSignedChallenge({ secret: masterSecret, purpose, domain });
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, ...bundle });
  });

  router.get('/health', (_req: Request, res: Response) => {
    const runtimeEnv = getServerRuntimeEnv();
    const rpcEndpoints = resolveServerRpcEndpoints(runtimeEnv);
    const heliusConfigured = rpcEndpoints.some((e) => e.provider === 'helius');
    const cosignerSecret = resolveCosignerSecret();
    const webhookSecret = resolveCanonicalHeliusWebhookSecret({
      HELIUS_WEBHOOK_SECRET: process.env.HELIUS_WEBHOOK_SECRET,
    });
    const r2Target = resolveR2Target(process.env);
    const siteOrigin = normalizeCanonicalSiteOrigin(process.env.SITE_ORIGIN || CANONICAL_SITE_ORIGIN);

    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.json({
      ok: true,
      app: process.env.APP_NAME ?? 'Mint Market',
      siteOrigin,
      runtime: process.env.NODE_ENV === 'production' ? 'node-express-cloudflare' : 'node-express-dev',
      supportedProtocols: ['solana'],
      solanaNetwork: process.env.SOLANA_NETWORK ?? 'mainnet-beta',
      treasuryAddress: PLATFORM_TREASURY_ADDRESS,
      marketplaceFeeBps: 810,
      selfMintTotalLamports: 25_000_000,
      heliusConfigured,
      heliusWebhookConfigured: Boolean(webhookSecret),
      heliusWebhookId: process.env.HELIUS_WEBHOOK_ID?.trim() || CANONICAL_HELIUS_WEBHOOK_ID,
      solanaRpcConfigured: rpcEndpoints.length > 0,
      rpcFailoverChain: rpcEndpoints.map((entry) => {
        try {
          return { provider: entry.provider, host: new URL(entry.url).host };
        } catch {
          return { provider: entry.provider, host: 'configured' };
        }
      }),
      cosignerConfigured: Boolean(cosignerSecret),
      e2eeEnabled: Boolean(resolveServerE2eeMasterSecret()),
      appCheckEnforced: process.env.APP_CHECK_ENFORCED === 'true',
      ipfsMode: 'r2-compressed-cidv1',
      ipfsGatewayBase: `${siteOrigin}/ipfs`,
      r2Configured: r2Target.mode !== 'unconfigured',
      r2BindingConfigured: r2Target.mode === 'binding',
      r2S3Configured: r2Target.mode === 's3',
      firebaseProjectNumber: process.env.FIREBASE_PROJECT_NUMBER || '235083914014',
    });
  });

  router.post('/rpc', rpcLimiter, async (req: Request, res: Response) => {
    const payload = req.body;
    const items = Array.isArray(payload) ? payload : [payload];
    if (items.length === 0 || items.length > 10) {
      res.status(400).json({ jsonrpc: '2.0', error: { code: -32700, message: 'Too many network requests in a single batch (1-10 allowed).' }, id: null });
      return;
    }

    for (const item of items) {
      const method = (item as Record<string, unknown>)?.method;
      if (typeof method !== 'string' || !ALLOWED_RPC_METHODS.has(method)) {
        res.status(403).json({
          jsonrpc: '2.0',
          error: { code: -32601, message: 'Requested Solana network action is not supported.' },
          id: null,
        });
        return;
      }
    }

    try {
      // Honor `X-MM-Network` strictly in local dev server mode or when explicitly enabled.
      const runtimeEnv = getServerRuntimeEnv();
      const cluster = resolveEffectiveClusterEnv(runtimeEnv, req.headers['x-mm-network'], {
        isLocalDevServer: true,
      });
      const endpoints = resolveServerRpcEndpoints(cluster.env);
      const rpcRes = await fetchJsonRpcWithFailover(endpoints, payload);
      res.setHeader('X-MintMarket-RPC-Provider', rpcRes.provider);
      res.setHeader('X-MintMarket-RPC-Failover', String(rpcRes.failoverCount));
      res.setHeader('X-MintMarket-Network', cluster.network);
      res.status(rpcRes.status).type('application/json').send(rpcRes.bodyText);
    } catch (err) {
      if (err instanceof Error && err.message.includes('Non-mainnet RPC')) {
        res.status(403).json({
          jsonrpc: '2.0',
          error: { code: -32000, message: 'Unsupported Solana network address.' },
          id: null,
        });
        return;
      }
      res.status(502).json({
        jsonrpc: '2.0',
        error: { code: -32000, message: 'Unable to reach Solana network right now.' },
        id: null,
      });
    }
  });

  router.post(
    '/upload',
    async (req: Request, res: Response) => {
      const contentType = (req.get('content-type') || '').toLowerCase();
      let buffer: Uint8Array;
      let creatorPubkey: string | undefined;
      let challengeToken: string | undefined;
      let authMessage: string | undefined;
      let authSignatureBase58: string | undefined;
      let originalFileName = 'artwork';
      let explicitMimeType: string | undefined;

      let respondJson: (data: unknown, status?: number) => Promise<void> = async (
        data,
        status = 200
      ) => {
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.status(status).json(data);
      };

      if (contentType.includes('application/json') || req.get(E2EE_HEADER_NAME) === '1' || isE2eeRequestEnvelope(req.body)) {
        const bodyState = await parseExpressEncryptedOrJsonBody<Record<string, unknown>>(
          req,
          res,
          '/api/upload'
        );
        if (!bodyState.ok) return;
        respondJson = bodyState.respondJson;

        const parsed = EncryptedUploadBodySchema.safeParse(bodyState.body);
        if (!parsed.success) {
          await respondJson(
            { ok: false, error: 'Invalid upload payload.', issues: parsed.error.issues },
            400
          );
          return;
        }

        try {
          buffer = base64ToBytes(parsed.data.dataBase64);
        } catch {
          await respondJson({ ok: false, error: 'Could not read uploaded image data.' }, 400);
          return;
        }

        originalFileName = parsed.data.fileName || 'artwork';
        explicitMimeType = parsed.data.mimeType;
        creatorPubkey = parsed.data.creatorPubkey;
        challengeToken = parsed.data.challengeToken;
        authMessage = parsed.data.authMessage;
        authSignatureBase58 = parsed.data.authSignatureBase58;
      } else {
        // Multipart/form-data upload
        const multerErr = await new Promise<unknown>((resolve) => {
          uploadMiddleware.single('file')(req, res, (err) => resolve(err));
        });

        if (multerErr instanceof multer.MulterError) {
          if (multerErr.code === 'LIMIT_FILE_SIZE') {
            res.status(413).json({
              ok: false,
              error: 'Image file exceeds the 25.00 MB maximum upload limit.',
            });
            return;
          }
          res.status(400).json({ ok: false, error: multerErr.message });
          return;
        }
        if (multerErr) {
          res.status(400).json({
            ok: false,
            error: multerErr instanceof Error ? multerErr.message : 'File upload failed.',
          });
          return;
        }

        const file = req.file;
        if (!file || !file.buffer || file.buffer.length === 0) {
          res.status(400).json({ ok: false, error: 'No image file provided.' });
          return;
        }

        buffer = new Uint8Array(file.buffer);
        originalFileName = file.originalname || 'artwork';
        explicitMimeType = file.mimetype;
        creatorPubkey = typeof req.body?.creatorPubkey === 'string' ? req.body.creatorPubkey : undefined;
        challengeToken = typeof req.body?.challengeToken === 'string' ? req.body.challengeToken : undefined;
        authMessage = typeof req.body?.authMessage === 'string' ? req.body.authMessage : undefined;
        authSignatureBase58 = typeof req.body?.authSignatureBase58 === 'string' ? req.body.authSignatureBase58 : undefined;
      }

      if (buffer.byteLength <= 0) {
        await respondJson({ ok: false, error: 'Uploaded image file is empty.' }, 400);
        return;
      }
      if (buffer.byteLength > MAX_MEDIA_BYTES) {
        await respondJson({ ok: false, error: 'Image exceeds the 25.00 MB limit.' }, 413);
        return;
      }

      const actor = await verifyExpressActorOrChallenge({
        req,
        purpose: 'upload',
        expectedPubkey: creatorPubkey,
        challengeToken,
        authMessage,
        authSignatureBase58,
      });
      if (!actor.authorized) {
        await respondJson({ ok: false, error: actor.error }, actor.status);
        return;
      }

      const creatorUid = actor.uid ?? (actor.pubkey ? `wallet:${actor.pubkey}` : 'anon');

      const isPng =
        buffer.length >= 8 &&
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47;
      const isJpg =
        buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;

      let mimeType: 'image/png' | 'image/jpeg' | 'image/svg+xml';
      let ext: 'png' | 'jpg' | 'svg';
      let width: number;
      let height: number;
      let storedBytesInput: Uint8Array;

      if (isPng || isJpg) {
        mimeType = isPng ? 'image/png' : 'image/jpeg';
        ext = isPng ? 'png' : 'jpg';
        const dims = parseBinaryRasterDimensions(buffer, mimeType);
        if (!dims) {
          await respondJson(
            { ok: false, error: 'Unable to read image dimensions. Please upload a valid PNG or JPG.' },
            400
          );
          return;
        }
        if (Math.min(dims.width, dims.height) < MIN_MEDIA_DIMENSION_PX) {
          await respondJson(
            {
              ok: false,
              error: `Image dimensions (${dims.width}x${dims.height}) must be at least 720px on the shortest side.`,
            },
            400
          );
          return;
        }
        width = dims.width;
        height = dims.height;
        storedBytesInput = buffer;
      } else {
        const lowerName = originalFileName.toLowerCase();
        const lowerExplicit = (explicitMimeType || '').toLowerCase();
        const looksSvg =
          lowerExplicit === 'image/svg+xml' ||
          lowerName.endsWith('.svg') ||
          new TextDecoder().decode(buffer.slice(0, Math.min(256, buffer.length))).toLowerCase().includes('<svg');

        if (!looksSvg) {
          await respondJson(
            {
              ok: false,
              error: 'Unsupported image format. Only PNG, JPG, and SVG files are accepted.',
            },
            415
          );
          return;
        }

        const rawSvg = new TextDecoder().decode(buffer);
        const danger = detectDangerousSvgPatterns(rawSvg);
        if (danger) {
          await respondJson({ ok: false, error: danger }, 400);
          return;
        }

        const sanitized = sanitizeAndValidateSvg(rawSvg);
        if (!sanitized.valid) {
          await respondJson({ ok: false, error: sanitized.reason }, 400);
          return;
        }

        const dims = extractSvgDimensions(sanitized.svg);
        width = dims.width;
        height = dims.height;
        mimeType = 'image/svg+xml';
        ext = 'svg';
        storedBytesInput = new TextEncoder().encode(sanitized.svg);
      }

      const compressed = await compressPayloadForStorage(storedBytesInput, mimeType);

      // Early Anti-Duplication Guard: In-Memory + Firestore + On-Chain Marker
      if (inMemoryClaimedSha256.has(compressed.sha256)) {
        await respondJson(
          {
            ok: false,
            error: 'This 1-of-1 artwork has already been minted.',
          },
          409
        );
        return;
      }
      for (const existingRec of inMemoryListings.values()) {
        if (existingRec.sha256 === compressed.sha256 && existingRec.status !== 'cancelled') {
          await respondJson(
            {
              ok: false,
              error:
                existingRec.status === 'minted'
                  ? 'This 1-of-1 artwork has already been minted.'
                  : 'An active listing already uses this artwork.',
            },
            409
          );
          return;
        }
      }

      const uploadCluster = resolveEffectiveClusterEnv(
        getServerRuntimeEnv(),
        req.headers['x-mm-network'],
        { isLocalDevServer: true }
      );
      const dupFs = await checkFirestoreSha256Exists(
        process.env.FIREBASE_PROJECT_ID || 'mintmarket1',
        compressed.sha256,
        undefined,
        uploadCluster.network
      );
      if (dupFs.duplicate) {
        await respondJson(
          {
            ok: false,
            error:
              dupFs.status === 'minted'
                ? 'This 1-of-1 artwork has already been minted.'
                : 'This artwork is already listed on Mint Market.',
          },
          409
        );
        return;
      }

      const cosignerSecret = resolveCosignerSecret();
      if (cosignerSecret) {
        try {
          const markerKp = await deriveDeterministicMarkerKeypair(
            cosignerSecret,
            'artwork',
            compressed.sha256,
            uploadCluster.network
          );
          const markerCheck = await checkMarkersAvailableOnChain(
            resolveServerRpcEndpoints(uploadCluster.env),
            [markerKp.publicKey.toBase58()]
          );
          if (!markerCheck.available) {
            await respondJson(
              {
                ok: false,
                error: 'This 1-of-1 artwork has already been registered on Solana.',
              },
              409
            );
            return;
          }
        } catch {
          // Non-fatal during upload; prepare/cosign enforces strictly
        }
      }

      const safeFileName = `${crypto.randomUUID()}.${ext}`;
      const objectKey = buildMediaObjectKey(safeFileName.replace(`.${ext}`, ''), ext, uploadCluster.network);
      const r2Target = resolveR2Target(process.env);
      const isProdRuntime = process.env.NODE_ENV === 'production';

      let storedInR2 = false;
      let storageBucket = r2Target.bucketName;
      if (r2Target.mode !== 'unconfigured') {
        try {
          const r2Put = await putCompressedR2Object({
            env: process.env,
            key: objectKey,
            bytes: compressed.payload,
            contentType: mimeType,
            codec: compressed.codec,
            customMetadata: {
              'creator-uid': creatorUid,
              sha256: compressed.sha256,
              'raw-bytes': String(compressed.rawBytes),
              'stored-bytes': String(compressed.storedBytes),
              codec: compressed.codec,
            },
          });
          storedInR2 = r2Put.stored;
          storageBucket = r2Put.bucket;

          // VERIFY the object actually landed in the bucket before reporting success.
          // A listing published against an unpersisted media key renders a broken
          // preview and reports "Status update pending" (parity drift).
          if (storedInR2) {
            const mediaHead = await headR2Object(process.env, objectKey).catch(() => ({
              exists: false,
              size: 0,
              customMetadata: {} as Record<string, string>,
            }));
            storedInR2 = mediaHead.exists;
          }
        } catch {
          storedInR2 = false;
        }

        if (!storedInR2) {
          await respondJson(
            {
              ok: false,
              error: 'Artwork storage is temporarily unavailable. Please try again.',
            },
            503
          );
          return;
        }
      } else if (isProdRuntime) {
        await respondJson(
          {
            ok: false,
            error: 'Artwork storage is not configured for production.',
          },
          503
        );
        return;
      } else {
        await ensureUploadDir();
        const targetPath = path.join(UPLOAD_STORAGE_DIR, safeFileName);
        await fs.writeFile(targetPath, Buffer.from(storedBytesInput));
        storageBucket = 'local-dev';
      }

      const url = `/api/storage?key=${encodeURIComponent(objectKey)}`;

      await respondJson(
        {
          ok: true,
          url,
          objectKey,
          storageBucket,
          mimeType,
          byteSize: compressed.rawBytes,
          rawBytes: compressed.rawBytes,
          storedBytes: compressed.storedBytes,
          compressionCodec: compressed.codec,
          savingsPercent: compressed.savingsPercent,
          sha256: compressed.sha256,
          width,
          height,
          aspectRatioLabel: formatAspectRatioLabel(width, height),
          aspectHint: deriveAspectHint(width, height),
        },
        201
      );
    }
  );

  router.post('/upload-url', uploadLimiter, async (req: Request, res: Response) => {
    const bodyState = await parseExpressEncryptedOrJsonBody<Record<string, unknown>>(
      req,
      res,
      '/api/upload-url'
    );
    if (!bodyState.ok) return;

    const ALLOWED_UPLOAD_MIMES = new Set([
      'image/png',
      'image/jpeg',
      'image/svg+xml',
      'application/json',
    ]);
    const UploadRequestSchema = z.object({
      creatorPubkey: z.string().min(32).max(44),
      fileName: z
        .string()
        .trim()
        .min(1)
        .max(80)
        .regex(/^[a-zA-Z0-9._-]+$/, 'File name may only contain letters, numbers, dots, underscores, or hyphens.'),
      contentType: z.string().refine((t) => ALLOWED_UPLOAD_MIMES.has(t), 'Only PNG, JPG, SVG, or artwork info files are allowed.'),
      byteSize: z.number().int().positive().max(MAX_MEDIA_BYTES, 'Maximum file size is 5 MB.'),
      challengeToken: z.string().min(16).max(512),
      authMessage: z.string().min(16).max(512),
      authSignatureBase58: z.string().min(64).max(256),
    });

    const parsed = UploadRequestSchema.safeParse(bodyState.body);
    if (!parsed.success) {
      await bodyState.respondJson(
        { ok: false, error: 'Please check the file details and try again.', issues: parsed.error.issues },
        400
      );
      return;
    }

    const {
      creatorPubkey,
      fileName,
      contentType,
      byteSize,
      challengeToken,
      authMessage,
      authSignatureBase58,
    } = parsed.data;

    const actor = await verifyExpressActorOrChallenge({
      req,
      purpose: 'upload-url',
      expectedPubkey: creatorPubkey,
      challengeToken,
      authMessage,
      authSignatureBase58,
    });
    if (!actor.authorized) {
      await bodyState.respondJson({ ok: false, error: actor.error }, actor.status);
      return;
    }

    const r2AccessKey = process.env.R2_ACCESS_KEY_ID?.trim();
    const r2SecretKey = process.env.R2_SECRET_ACCESS_KEY?.trim();
    const r2Endpoint = process.env.R2_S3_ENDPOINT?.trim();
    if (!r2AccessKey || !r2SecretKey || !r2Endpoint) {
      await bodyState.respondJson(
        { ok: false, error: 'File storage service is temporarily unavailable.' },
        503
      );
      return;
    }

    const bucket = process.env.R2_BUCKET_NAME ?? 'mintmarket';
    const safeKey = `lazy-metadata/${creatorPubkey}/${crypto.randomUUID()}-${fileName}`;

    const r2 = new AwsClient({
      accessKeyId: r2AccessKey,
      secretAccessKey: r2SecretKey,
      service: 's3',
      region: 'auto',
    });

    const targetEndpoint = new URL(`${r2Endpoint.replace(/\/$/, '')}/${bucket}/${safeKey}`);
    targetEndpoint.searchParams.set('X-Amz-Expires', '300');

    const signedRequest = await r2.sign(
      new Request(targetEndpoint.toString(), {
        method: 'PUT',
        headers: {
          'Content-Type': contentType,
          'Content-Length': String(byteSize),
        },
      }),
      { aws: { signQuery: true } }
    );

    const publicBase = process.env.R2_PUBLIC_BASE_URL?.replace(/\/$/, '') ?? '';
    await bodyState.respondJson({
      ok: true,
      uploadUrl: signedRequest.url,
      objectKey: safeKey,
      publicUri: publicBase ? `${publicBase}/${safeKey}` : null,
      expiresInSeconds: 300,
      signedContentLength: byteSize,
    });
  });

  router.get('/storage', async (req: Request, res: Response) => {
    const key = typeof req.query.key === 'string' ? req.query.key.trim() : '';
    if (!key) {
      const authRes = await verifyFirebaseBearerToken(
        req.headers.authorization,
        process.env.FIREBASE_PROJECT_ID || 'mintmarket1'
      );
      if (!authRes.verified) {
        res.setHeader('Cache-Control', 'no-store');
        res.status(401).json({ ok: false, error: 'Please sign in to inspect storage usage.' });
        return;
      }
      try {
        const summary = await listR2UsageSummary(process.env);
        res.setHeader('Cache-Control', 'no-store');
        res.json(summary);
      } catch {
        res.status(502).json({
          ok: false,
          error: 'Unable to read artwork storage summary.',
        });
      }
      return;
    }

    if (!isSafeObjectKey(key)) {
      res.status(400).json({ ok: false, error: 'Invalid artwork file key.' });
      return;
    }

    try {
      const obj = await getR2Object(process.env, key);
      if (!obj) {
        if (
          resolveR2Target(process.env).mode === 'unconfigured' &&
          process.env.NODE_ENV !== 'production' &&
          key.startsWith('media/')
        ) {
          const localName = key.slice('media/'.length);
          if (/^[a-zA-Z0-9-]+\.(png|jpg|webp|gif|svg|glb)$/.test(localName)) {
            try {
              const localBytes = await fs.readFile(path.join(UPLOAD_STORAGE_DIR, localName));
              const ext = localName.split('.').pop();
              const contentType =
                ext === 'png'
                  ? 'image/png'
                  : ext === 'jpg'
                    ? 'image/jpeg'
                    : ext === 'webp'
                      ? 'image/webp'
                      : ext === 'gif'
                        ? 'image/gif'
                        : ext === 'glb'
                          ? 'model/gltf-binary'
                          : 'image/svg+xml; charset=utf-8';
              res.setHeader('Content-Type', contentType);
              res.setHeader('X-Content-Type-Options', 'nosniff');
              res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
              res.setHeader('Access-Control-Allow-Origin', '*');
              if (ext === 'svg') {
                res.setHeader(
                  'Content-Security-Policy',
                  "default-src 'none'; script-src 'none'; object-src 'none'; style-src 'unsafe-inline'; sandbox"
                );
              }
              res.send(localBytes);
              return;
            } catch {
              // Fall through to 404
            }
          }
        }
        res.status(404).json({ ok: false, error: 'Artwork file was not found or was removed.' });
        return;
      }

      const isSvg = obj.contentType.includes('svg') || key.endsWith('.svg');

      res.setHeader('Content-Type', isSvg ? 'image/svg+xml; charset=utf-8' : obj.contentType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Vary', 'Accept-Encoding');
      if (obj.etag) res.setHeader('ETag', obj.etag);
      if (isSvg) {
        res.setHeader(
          'Content-Security-Policy',
          "default-src 'none'; script-src 'none'; object-src 'none'; style-src 'unsafe-inline'; sandbox"
        );
      }

      // Media payloads are stored gzip-compressed INSIDE the R2 object for
      // storage efficiency. We always decompress here and serve plain bytes.
      // Re-serving the stored gzip bytes with a `Content-Encoding: gzip`
      // header risks a DOUBLE-compressed body once a CDN edge applies its
      // own gzip on top, which browsers cannot decode as an image.
      const outBytes =
        obj.contentEncoding === 'gzip'
          ? await gzipDecompressBytes(obj.bytes)
          : obj.bytes;
      res.removeHeader('Content-Encoding');
      res.send(Buffer.from(outBytes));
    } catch {
      res.status(502).json({
        ok: false,
        error: 'Unable to load artwork file.',
      });
    }
  });

  router.get('/media/:filename', async (req: Request, res: Response) => {
    const rawParam = req.params.filename;
    const filename = Array.isArray(rawParam) ? rawParam[0] : rawParam;
    if (!filename || !/^[a-zA-Z0-9-]+\.(png|jpg|webp|gif|svg|glb)$/.test(filename)) {
      res.status(400).json({ ok: false, error: 'Invalid artwork link.' });
      return;
    }

    const r2Key = `media/${filename}`;
    try {
      const obj = await getR2Object(process.env, r2Key);
      if (obj) {
        const ext = filename.split('.').pop();
        res.setHeader('Content-Type', obj.contentType);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        res.setHeader('Access-Control-Allow-Origin', '*');
        if (ext === 'svg') {
          res.setHeader(
            'Content-Security-Policy',
            "default-src 'none'; script-src 'none'; object-src 'none'; style-src 'unsafe-inline'; sandbox"
          );
        }
        const outBytes =
          obj.contentEncoding === 'gzip' ? await gzipDecompressBytes(obj.bytes) : obj.bytes;
        res.send(Buffer.from(outBytes));
        return;
      }
    } catch {
      // Fall through to local temp storage
    }

    const fullPath = path.join(UPLOAD_STORAGE_DIR, filename);
    try {
      const data = await fs.readFile(fullPath);
      const ext = filename.split('.').pop();
      const contentType =
        ext === 'png'
          ? 'image/png'
          : ext === 'jpg'
            ? 'image/jpeg'
            : 'image/svg+xml; charset=utf-8';

      res.setHeader('Content-Type', contentType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.setHeader('Access-Control-Allow-Origin', '*');
      if (ext === 'svg') {
        res.setHeader(
          'Content-Security-Policy',
          "default-src 'none'; script-src 'none'; object-src 'none'; style-src 'unsafe-inline'; sandbox"
        );
      }
      res.send(data);
    } catch {
      res.status(404).json({ ok: false, error: 'Artwork file was not found or was removed.' });
    }
  });

  router.get('/provenance-seal.svg', (req: Request, res: Response) => {
    const name = typeof req.query.n === 'string' ? req.query.n : 'Mint Market 1-of-1';
    const nftType = typeof req.query.t === 'string' ? req.query.t : 'Art';
    const listingId = typeof req.query.id === 'string' ? req.query.id : 'mm-001';
    const site = resolveRequestOrigin(req);

    const svg = buildProvenanceSealSvg({ name, nftType, listingId, site });
    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; script-src 'none'; object-src 'none'; style-src 'unsafe-inline'; sandbox"
    );
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.send(svg);
  });

  router.post('/metadata', listingsMutateLimiter, async (req: Request, res: Response) => {
    const bodyState = await parseExpressEncryptedOrJsonBody<Record<string, unknown>>(
      req,
      res,
      '/api/metadata'
    );
    if (!bodyState.ok) return;

    const Schema = z.object({
      id: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
      metadata: LazyMintMetadataSchema,
      creatorPubkey: z.string().min(32).max(64).optional(),
      challengeToken: z.string().max(512).optional(),
      authMessage: z.string().max(512).optional(),
      authSignatureBase58: z.string().max(256).optional(),
    });
    const parsed = Schema.safeParse(bodyState.body);
    if (!parsed.success) {
      await bodyState.respondJson(
        { ok: false, error: 'Invalid artwork details.', issues: parsed.error.issues },
        400
      );
      return;
    }

    const { id, metadata, creatorPubkey, challengeToken, authMessage, authSignatureBase58 } =
      parsed.data;

    const actor = await verifyExpressActorOrChallenge({
      req,
      purpose: 'metadata',
      expectedPubkey: creatorPubkey,
      challengeToken,
      authMessage,
      authSignatureBase58,
    });
    if (!actor.authorized) {
      await bodyState.respondJson({ ok: false, error: actor.error }, actor.status);
      return;
    }

    const existingListing = inMemoryListings.get(id);
    if (existingListing?.status === 'minted') {
      await bodyState.respondJson(
        { ok: false, error: 'Sold artwork metadata cannot be edited.' },
        409
      );
      return;
    }
    if (
      existingListing?.creatorUid &&
      actor.uid &&
      existingListing.creatorUid !== actor.uid
    ) {
      await bodyState.respondJson(
        { ok: false, error: 'You do not have permission to update this listing.' },
        403
      );
      return;
    }
    if (
      existingListing?.voucher.creator &&
      actor.pubkey &&
      existingListing.voucher.creator !== actor.pubkey
    ) {
      await bodyState.respondJson(
        { ok: false, error: 'Only the listing creator may update artwork details.' },
        403
      );
      return;
    }

    inMemoryMetadata.set(id, metadata);

    const compressed = await compressPayloadForStorage(
      new TextEncoder().encode(JSON.stringify(metadata)),
      'application/json'
    );
    const metaNetwork = normalizeSolanaNetwork(req.headers['x-mm-network']);
    const metadataKey = buildMetadataObjectKey(id, metaNetwork);

    const r2Target = resolveR2Target(process.env);
    if (r2Target.mode !== 'unconfigured' || process.env.NODE_ENV === 'production') {
      try {
        const putRes = await putCompressedR2Object({
          env: process.env,
          key: metadataKey,
          bytes: compressed.payload,
          contentType: 'application/json',
          codec: compressed.codec,
          customMetadata: {
            'listing-id': id,
            'creator-uid': actor.uid ?? existingListing?.creatorUid ?? 'wallet',
            sha256: compressed.sha256,
            'raw-bytes': String(compressed.rawBytes),
            'stored-bytes': String(compressed.storedBytes),
          },
        });
        if (!putRes.stored) {
          await bodyState.respondJson(
            {
              ok: false,
              error: 'Artwork storage is temporarily unavailable. Please try again.',
            },
            503
          );
          return;
        }
      } catch {
        await bodyState.respondJson(
          {
            ok: false,
            error: 'Artwork storage is temporarily unavailable. Please try again.',
          },
          503
        );
        return;
      }
    } else {
      await persistDevLedgerToDisk();
    }

    await bodyState.respondJson(
      {
        ok: true,
        id,
        metadataObjectKey: metadataKey,
        rawBytes: compressed.rawBytes,
        storedBytes: compressed.storedBytes,
        compressionCodec: compressed.codec,
        savingsPercent: compressed.savingsPercent,
        sha256: compressed.sha256,
      },
      201
    );
  });

  router.get('/metadata', async (req: Request, res: Response) => {
    const id = typeof req.query.id === 'string' ? req.query.id.trim() : '';
    if (!id || !/^[a-zA-Z0-9_-]+$/.test(id)) {
      res.setHeader('Cache-Control', 'no-store');
      res.status(400).json({ ok: false, error: 'Invalid or missing artwork metadata id.' });
      return;
    }

    const pointer = inMemoryOriginPointers.get(id);
    if (pointer && pointer.storageState !== 'active_r2') {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.json(buildPurgedOriginPointerMetadata(pointer));
      return;
    }

    const requestedNetwork =
      (typeof req.query.network === 'string' ? req.query.network : undefined) ??
      (typeof req.headers['x-mm-network'] === 'string' ? req.headers['x-mm-network'] : undefined);
    const metaReadNetwork = normalizeSolanaNetwork(requestedNetwork);
    try {
      const obj =
        (await getR2Object(process.env, buildMetadataObjectKey(id, metaReadNetwork))) ??
        (requestedNetwork ? null : await getR2Object(process.env, buildMetadataObjectKey(id, 'devnet')));
      if (obj) {
        const decoded =
          obj.contentEncoding === 'gzip' ? await gzipDecompressBytes(obj.bytes) : obj.bytes;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.send(Buffer.from(decoded));
        return;
      }
    } catch {
      // Check in-memory listing/metadata stores below
    }

    const stored = inMemoryMetadata.get(id);
    if (stored) {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.json(stored);
      return;
    }

    const listing = inMemoryListings.get(id);
    if (listing?.metadata) {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.json(listing.metadata);
      return;
    }

    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.status(404).json({ ok: false, error: 'Artwork metadata not found.' });
  });

  router.get('/listings', async (req: Request, res: Response) => {
    const nowUnix = Math.floor(Date.now() / 1000);
    const runtimeEnv = getServerRuntimeEnv();
    const cluster = resolveEffectiveClusterEnv(runtimeEnv, req.headers['x-mm-network'], {
      isLocalDevServer: true,
    });
    const localCancelledIds = Array.from(inMemoryListings.values())
      .filter(
        (item) =>
          item.voucher.network === cluster.network && item.status === 'cancelled'
      )
      .map((item) => item.voucher.listingId);
    const localList = Array.from(inMemoryListings.values())
      .filter(
        (item) =>
          item.voucher.network === cluster.network &&
          item.status === 'listed' &&
          item.voucher.expiresAtUnix > nowUnix
      )
      .map(storedRecordToEdition);
    const projectId = process.env.FIREBASE_PROJECT_ID || 'mintmarket1';
    try {
      const [remoteList, remoteCancelledIds] = await Promise.all([
        fetchEdgeListings(projectId, 100, runtimeEnv, cluster.network),
        fetchEdgeCancelledListingIds(projectId, runtimeEnv, cluster.network),
      ]);
      const cancelledIds = Array.from(
        new Set([...localCancelledIds, ...remoteCancelledIds])
      );
      const cancelledSet = new Set(cancelledIds);
      const seen = new Set(localList.map((item) => item.id));
      const combined = [
        ...localList.filter((item) => !cancelledSet.has(item.id)),
        ...remoteList.filter(
          (item) =>
            !seen.has(item.id) &&
            item.status !== 'cancelled' &&
            !cancelledSet.has(item.id)
        ),
      ];
      res.setHeader('X-MintMarket-Network', cluster.network);
      res.json({ ok: true, network: cluster.network, listings: combined, cancelledIds });
    } catch (err) {
      console.warn(`[Express Listings GET:${cluster.network}] remote fetch failed:`, err);
      res.setHeader('X-MintMarket-Network', cluster.network);
      res.json({ ok: true, network: cluster.network, listings: localList, cancelledIds: localCancelledIds });
    }
  });

  router.post('/listings', listingsMutateLimiter, async (req: Request, res: Response) => {
    const bodyState = await parseExpressEncryptedOrJsonBody<Record<string, unknown>>(
      req,
      res,
      '/api/listings'
    );
    if (!bodyState.ok) return;

    const projectId = process.env.FIREBASE_PROJECT_ID || 'mintmarket1';
    const authRes = await verifyFirebaseBearerToken(req.headers.authorization, projectId);
    if (!authRes.verified) {
      await bodyState.respondJson(
        {
          ok: false,
          error: 'Account sign-in is required before publishing a Mint Market listing.',
        },
        401
      );
      return;
    }

    const parsed = ListingSubmitSchema.safeParse(bodyState.body);
    if (!parsed.success) {
      await bodyState.respondJson(
        { ok: false, error: 'Invalid listing details.', issues: parsed.error.issues },
        400
      );
      return;
    }

    const creatorUid = authRes.user.uid;
    const cosignerSecret = resolveCosignerSecret();
    const cluster = resolveEffectiveClusterEnv(getServerRuntimeEnv(), req.headers['x-mm-network'], {
      isLocalDevServer: true,
    });
    const rpcEndpoints = resolveServerRpcEndpoints(cluster.env);

    let voucher: z.infer<typeof LazyMintVoucherSchema>;
    let creatorSignatureBase58: string;
    let metadata: z.infer<typeof LazyMintMetadataSchema>;
    let sha256 = parsed.data.sha256?.trim().toLowerCase();

    if (parsed.data.mode === 'auth-listing') {
      if (!cosignerSecret) {
        await bodyState.respondJson(
          {
            ok: false,
            error: 'Listing service is temporarily unavailable.',
          },
          503
        );
        return;
      }

      const requestedLamports = Math.round(parsed.data.priceSol * 1_000_000_000);
      if (requestedLamports < cluster.minListingLamports) {
        await bodyState.respondJson(
          {
            ok: false,
            error: `Minimum listing price is ${cluster.minListingPriceSol.toFixed(2)} SOL.`,
          },
          400
        );
        return;
      }

      const signed = await signPlatformLazyMintVoucher(cosignerSecret, {
        version: 1,
        network: cluster.network,
        protocol: 'solana',
        listingId: parsed.data.listingId,
        beneficiary: parsed.data.beneficiaryAddress.trim(),
        nftType: parsed.data.nftType,
        craftedBy: parsed.data.craftedBy,
        metadataUri: parsed.data.metadataUri,
        name: parsed.data.name,
        priceLamports: Math.max(cluster.minListingLamports, requestedLamports),
        royaltyBps: 0,
        supplyCap: 1,
        nonce: crypto.randomBytes(12).toString('hex'),
        expiresAtUnix: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 30,
        sha256,
      });
      voucher = signed.voucher;
      creatorSignatureBase58 = signed.creatorSignatureBase58;
      metadata = parsed.data.metadata;
    } else {
      voucher = parsed.data.voucher;
      creatorSignatureBase58 = parsed.data.creatorSignatureBase58;
      metadata = parsed.data.metadata;
      sha256 = sha256 || voucher.sha256?.trim().toLowerCase();
      if (voucher.network !== cluster.network) {
        await bodyState.respondJson(
          {
            ok: false,
            error: `Network mismatch: voucher is for ${voucher.network}, while server expects ${cluster.network}.`,
          },
          409
        );
        return;
      }
      const verified = await verifyCreatorVoucherSignature(voucher, creatorSignatureBase58);
      if (!verified.valid) {
        await bodyState.respondJson(
          { ok: false, error: verified.reason ?? 'Invalid creator signature.' },
          401
        );
        return;
      }
    }

    const id = voucher.listingId;

    // Anti-Duplication Check across In-Memory, Firestore, and Solana On-Chain Markers
    if (sha256) {
      if (inMemoryClaimedSha256.has(sha256)) {
        await bodyState.respondJson(
          {
            ok: false,
            error: 'This 1-of-1 artwork has already been minted.',
          },
          409
        );
        return;
      }
      for (const existingRec of inMemoryListings.values()) {
        if (
          existingRec.sha256 === sha256 &&
          existingRec.voucher.listingId !== id &&
          existingRec.status !== 'cancelled'
        ) {
          await bodyState.respondJson(
            {
              ok: false,
              error: 'Another Mint Market listing already uses this artwork.',
            },
            409
          );
          return;
        }
      }
      const dupFs = await checkFirestoreSha256Exists(projectId, sha256, id, cluster.network);
      if (dupFs.duplicate) {
        await bodyState.respondJson(
          {
            ok: false,
            error:
              dupFs.status === 'minted'
                ? 'This 1-of-1 artwork has already been minted.'
                : 'This artwork already has an active Mint Market listing.',
          },
          409
        );
        return;
      }
    }

    let artworkMarkerPubkey: string | undefined;
    let listingMarkerPubkey: string | undefined;
    if (cosignerSecret) {
      const markerKeys: string[] = [];
      if (sha256) {
        const artKp = await deriveDeterministicMarkerKeypair(
          cosignerSecret,
          'artwork',
          sha256,
          cluster.network
        );
        artworkMarkerPubkey = artKp.publicKey.toBase58();
        markerKeys.push(artworkMarkerPubkey);
      }
      const listKp = await deriveDeterministicMarkerKeypair(
        cosignerSecret,
        'listing',
        id,
        cluster.network
      );
      listingMarkerPubkey = listKp.publicKey.toBase58();
      markerKeys.push(listingMarkerPubkey);

      try {
        const markerCheck = await checkMarkersAvailableOnChain(rpcEndpoints, markerKeys);
        if (!markerCheck.available) {
          await bodyState.respondJson(
            {
              ok: false,
              error: 'This 1-of-1 artwork has already been claimed on Solana.',
            },
            409
          );
          return;
        }
      } catch {
        // Non-fatal if local RPC rate limits on list
      }
    }

    const mediaObjectKey =
      parsed.data.mediaObjectKey || extractR2KeyFromUrl(metadata.image);
    const metadataObjectKey = buildMetadataObjectKey(id, cluster.network);

    const compressedMeta = await compressPayloadForStorage(
      new TextEncoder().encode(JSON.stringify(metadata)),
      'application/json'
    );

    const r2Target = resolveR2Target(process.env);
    const bucketName = r2Target.bucketName;
    if (r2Target.mode !== 'unconfigured' || process.env.NODE_ENV === 'production') {
      let metaPutOk = false;
      try {
        const metaPut = await putCompressedR2Object({
          env: process.env,
          key: metadataObjectKey,
          bytes: compressedMeta.payload,
          contentType: 'application/json',
          codec: compressedMeta.codec,
          customMetadata: {
            'listing-id': id,
            'creator-uid': creatorUid,
            sha256: sha256 || compressedMeta.sha256,
          },
        });
        metaPutOk = metaPut.stored;
      } catch {
        metaPutOk = false;
      }
      if (!metaPutOk) {
        await bodyState.respondJson(
          {
            ok: false,
            error: 'Artwork storage is temporarily unavailable. Please try again.',
          },
          503
        );
        return;
      }
    }

    const createdAtIso = new Date().toISOString();
    inMemoryMetadata.set(id, metadata);
    const createdRec: StoredListingRecord = {
      voucher,
      metadata,
      creatorSignatureBase58,
      creatorUid,
      creatorSlug: parsed.data.creatorSlug,
      status: 'listed',
      storageBucket: bucketName,
      mediaObjectKey,
      metadataObjectKey,
      storageState: 'active_r2',
      imageWidth: parsed.data.imageWidth,
      imageHeight: parsed.data.imageHeight,
      imageMimeType: parsed.data.imageMimeType ?? metadata.properties?.files?.[0]?.type,
      aspect: parsed.data.aspect ?? '1:1',
      artworkMarkerPubkey,
      listingMarkerPubkey,
      rawBytes: (parsed.data.rawBytes ?? 0) + compressedMeta.rawBytes,
      storedBytes: (parsed.data.storedBytes ?? 0) + compressedMeta.storedBytes,
      compressionCodec: parsed.data.compressionCodec ?? compressedMeta.codec,
      savingsPercent: parsed.data.savingsPercent ?? compressedMeta.savingsPercent,
      sha256: sha256 ?? compressedMeta.sha256,
      createdAtIso,
    };
    inMemoryListings.set(id, createdRec);
    await persistDevLedgerToDisk();

    const createdEdition = storedRecordToEdition(createdRec);
    await upsertEdgeListingSnapshotToR2(
      getServerRuntimeEnv(),
      createdEdition,
      cluster.network
    ).catch(() => undefined);

    if (cluster.network === 'mainnet-beta') {
      const pinnedSite = normalizeCanonicalSiteOrigin(
        process.env.SITE_ORIGIN || resolveRequestOrigin(req) || CANONICAL_SITE_ORIGIN
      );
      void submitIndexNowBatch({
        hostOrigin: pinnedSite,
        key: process.env.INDEXNOW_KEY,
        urls: [
          '/market',
          `/market/${encodeURIComponent(getListingSlug({ id, title: voucher.name }))}`,
          '/sitemap-listings.xml',
          '/feed.xml',
        ],
      }).catch(() => undefined);
    }

    await bodyState.respondJson(
      {
        ok: true,
        id,
        listingId: id,
        slug: createdEdition.slug,
        edition: createdEdition,
        status: 'listed',
        verified: true,
        voucher,
        metadata,
        creatorSignatureBase58,
        storageBucket: bucketName,
        mediaObjectKey,
        metadataObjectKey,
        storageState: 'active_r2',
        sha256: sha256 ?? compressedMeta.sha256,
        artworkMarkerPubkey,
        listingMarkerPubkey,
      },
      201
    );
  });

  router.post('/mint/prepare', mintLimiter, async (req: Request, res: Response) => {
    const cosignerSecret = resolveCosignerSecret();
    if (!cosignerSecret) {
      res.status(503).json({
        ok: false,
        error: 'Mint preparation service is temporarily unavailable.',
      });
      return;
    }

    const r2Target = resolveR2Target(process.env);
    if (r2Target.mode === 'unconfigured' && process.env.NODE_ENV === 'production') {
      res.status(503).json({
        ok: false,
        error: 'Artwork storage is temporarily unavailable. Please try again later.',
      });
      return;
    }

    const bodyState = await parseExpressEncryptedOrJsonBody<Record<string, unknown>>(
      req,
      res,
      '/api/mint/prepare'
    );
    if (!bodyState.ok) return;

    const parsed = PrepareMintSchema.safeParse(bodyState.body);
    if (!parsed.success) {
      await bodyState.respondJson(
        { ok: false, error: 'Please check the artwork details and try again.', issues: parsed.error.issues },
        400
      );
      return;
    }

    const data = parsed.data;
    const actor = await verifyExpressActorOrChallenge({
      req,
      purpose: 'prepare-mint',
      expectedPubkey: data.buyerOrCreatorPubkey,
      challengeToken: data.challengeToken,
      authMessage: data.authMessage,
      authSignatureBase58: data.authSignatureBase58,
      voucher: data.voucher,
      creatorSignatureBase58: data.creatorSignatureBase58,
    });
    if (!actor.authorized) {
      await bodyState.respondJson({ ok: false, error: actor.error }, actor.status);
      return;
    }

    const projectId = process.env.FIREBASE_PROJECT_ID || 'mintmarket1';
    const cluster = resolveEffectiveClusterEnv(getServerRuntimeEnv(), req.headers['x-mm-network'], {
      isLocalDevServer: true,
    });
    const rpcEndpoints = resolveServerRpcEndpoints(cluster.env);
    const sha =
      data.sha256?.trim().toLowerCase() || data.voucher?.sha256?.trim().toLowerCase() || '';

    if (data.mode === 'market-buy') {
      if (!data.voucher || !data.creatorSignatureBase58) {
        await bodyState.respondJson({ ok: false, error: 'Listing signature details are missing.' }, 400);
        return;
      }
      if (data.voucher.network !== cluster.network) {
        await bodyState.respondJson(
          {
            ok: false,
            error: `Network mismatch: this listing is on ${data.voucher.network}, while this server is operating on ${cluster.network}.`,
          },
          409
        );
        return;
      }
      const sigCheck = await verifyCreatorVoucherSignature(
        data.voucher,
        data.creatorSignatureBase58
      );
      if (!sigCheck.valid) {
        await bodyState.respondJson({ ok: false, error: sigCheck.reason ?? 'Invalid listing signature.' }, 401);
        return;
      }
      if (data.voucher.priceLamports < cluster.minListingLamports) {
        await bodyState.respondJson({ ok: false, error: 'Listing price cannot be below 1.00 SOL.' }, 400);
        return;
      }

      const existingRec = inMemoryListings.get(data.listingId);
      if (existingRec && (existingRec.status === 'minted' || existingRec.status === 'cancelled')) {
        await bodyState.respondJson(
          { ok: false, error: `This 1-of-1 listing is already ${existingRec.status}.` },
          409
        );
        return;
      }

      const activeLock = inMemorySettlingLocks.get(data.listingId);
      if (
        activeLock &&
        activeLock.expiresAtMs > Date.now() &&
        activeLock.buyerPubkey !== data.buyerOrCreatorPubkey
      ) {
        await bodyState.respondJson(
          {
            ok: false,
            error: 'Another collector is currently checking out this 1-of-1 artwork.',
          },
          409
        );
        return;
      }
      inMemorySettlingLocks.set(data.listingId, {
        buyerPubkey: data.buyerOrCreatorPubkey,
        expiresAtMs: Date.now() + 90_000,
      });
    } else if (!sha) {
      await bodyState.respondJson(
        {
          ok: false,
          error: 'Artwork verification fingerprint is missing.',
        },
        400
      );
      return;
    }

    if (sha) {
      if (inMemoryClaimedSha256.has(sha)) {
        await bodyState.respondJson(
          { ok: false, error: 'This 1-of-1 artwork has already been minted.' },
          409
        );
        return;
      }
      const dupFs = await checkFirestoreSha256Exists(
        projectId,
        sha,
        data.mode === 'market-buy' ? data.listingId : undefined,
        cluster.network
      );
      if (dupFs.duplicate) {
        await bodyState.respondJson(
          {
            ok: false,
            error:
              dupFs.status === 'minted'
                ? 'This 1-of-1 artwork has already been minted.'
                : 'This artwork is already listed on Mint Market.',
          },
          409
        );
        return;
      }
    }

    const markerPubkeys: string[] = [];
    let artworkMarkerPubkey: string | undefined;
    let listingMarkerPubkey: string | undefined;
    if (sha) {
      const artKp = await deriveDeterministicMarkerKeypair(
        cosignerSecret,
        'artwork',
        sha,
        cluster.network
      );
      artworkMarkerPubkey = artKp.publicKey.toBase58();
      markerPubkeys.push(artworkMarkerPubkey);
    } else {
      const listKp = await deriveDeterministicMarkerKeypair(
        cosignerSecret,
        'listing',
        data.listingId,
        cluster.network
      );
      listingMarkerPubkey = listKp.publicKey.toBase58();
      markerPubkeys.push(listingMarkerPubkey);
    }

    try {
      const markerAvail = await checkMarkersAvailableOnChain(rpcEndpoints, markerPubkeys);
      if (!markerAvail.available) {
        await bodyState.respondJson(
          {
            ok: false,
            error: 'This 1-of-1 artwork has already been claimed on Solana.',
          },
          409
        );
        return;
      }
    } catch {
      await bodyState.respondJson(
        {
          ok: false,
          error: 'Unable to verify artwork uniqueness on Solana right now.',
        },
        502
      );
      return;
    }

    let rawMediaBytes: Uint8Array | null = null;
    let mediaMimeType: string = data.imageMimeType || 'image/png';

    if (data.imageDataBase64) {
      try {
        rawMediaBytes = base64ToBytes(data.imageDataBase64);
      } catch {
        await bodyState.respondJson({ ok: false, error: 'Could not read artwork data for preparation.' }, 400);
        return;
      }
    } else {
      const mediaKey =
        data.mediaObjectKey ||
        extractR2KeyFromUrl(data.metadata.image) ||
        extractR2KeyFromUrl(data.metadata.properties?.files?.[0]?.uri);

      if (!mediaKey) {
        await bodyState.respondJson({ ok: false, error: 'Artwork file link is missing.' }, 400);
        return;
      }

      const r2Obj = await getR2Object(process.env, mediaKey);
      if (r2Obj) {
        rawMediaBytes =
          r2Obj.contentEncoding === 'gzip'
            ? await gzipDecompressBytes(r2Obj.bytes)
            : r2Obj.bytes;
        mediaMimeType = r2Obj.contentType || 'image/png';
      } else if (mediaKey.startsWith('media/')) {
        const localName = mediaKey.slice('media/'.length);
        if (/^[a-zA-Z0-9-]+\.(png|jpg|webp|gif|svg|glb)$/.test(localName)) {
          try {
            const buf = await fs.readFile(path.join(UPLOAD_STORAGE_DIR, localName));
            rawMediaBytes = new Uint8Array(buf);
            mediaMimeType = localName.endsWith('.png')
              ? 'image/png'
              : localName.endsWith('.svg')
                ? 'image/svg+xml'
                : localName.endsWith('.webp')
                  ? 'image/webp'
                  : localName.endsWith('.gif')
                    ? 'image/gif'
                    : localName.endsWith('.glb')
                      ? 'model/gltf-binary'
                      : 'image/jpeg';
          } catch {
            rawMediaBytes = null;
          }
        }
      }
    }

    if (!rawMediaBytes || rawMediaBytes.byteLength === 0) {
      await bodyState.respondJson({ ok: false, error: 'Artwork file could not be found.' }, 404);
      return;
    }

    try {
      const originSite = data.originSite || resolveRequestOrigin(req);
      // Strict dry-run CID derivation: zero bytes are written to remote storage before confirmed finality
      const archived = await archivePreMintIpfsBundleToR2({
        env: getServerRuntimeEnv(),
        listingId: data.listingId,
        imageBytes: rawMediaBytes,
        imageMimeType: mediaMimeType,
        metadata: data.metadata,
        originSite,
        lifecycleStatus: 'pending_finality',
        dryRun: true,
        network: cluster.network,
      });

      const cosignerKp = await derivePlatformCosignerKeypair(cosignerSecret);
      const permitSecret = resolveServerE2eeMasterSecret() || cosignerSecret;
      const cosignPermitToken = await issueCosignPermitToken({
        secret: permitSecret,
        listingId: data.listingId,
        actorPubkey: data.buyerOrCreatorPubkey,
        metadataUri: archived.permanentMetadataUri,
      });
      await bodyState.respondJson({
        ok: true,
        chain: 'solana',
        listingId: data.listingId,
        imageCid: archived.imageCid,
        metadataCid: archived.metadataCid,
        permanentImageUri: archived.permanentImageUri,
        permanentMetadataUri: archived.permanentMetadataUri,
        pinnedMetadata: archived.pinnedMetadata,
        compressionStats: {
          rawBytes: archived.totalRawBytes,
          storedBytes: archived.totalStoredBytes,
          savingsPercent: archived.savingsPercent,
          imageCodec: archived.imageCodec,
          metadataCodec: archived.metadataCodec,
        },
        artworkMarkerPubkey,
        listingMarkerPubkey,
        platformCosignerPubkey: cosignerKp.publicKey.toBase58(),
        markerRentLamports: NATIVE_MARKER_RENT_LAMPORTS,
        cosignPermitToken,
      });
    } catch {
      await bodyState.respondJson(
        {
          ok: false,
          error: 'Unable to prepare permanent artwork record. Please try again.',
        },
        502
      );
    }
  });

  router.post('/mint/cosign', mintLimiter, async (req: Request, res: Response) => {
    const cosignerSecret = resolveCosignerSecret();
    if (!cosignerSecret) {
      res.status(503).json({
        ok: false,
        error: 'Mint verification service is temporarily unavailable.',
      });
      return;
    }

    const bodyState = await parseExpressEncryptedOrJsonBody<Record<string, unknown>>(
      req,
      res,
      '/api/mint/cosign'
    );
    if (!bodyState.ok) return;

    const parsed = CosignMintSchema.safeParse(bodyState.body);
    if (!parsed.success) {
      await bodyState.respondJson(
        { ok: false, error: 'Invalid transaction request.', issues: parsed.error.issues },
        400
      );
      return;
    }

    const data = parsed.data;
    let actorAuthorized = false;
    if (data.cosignPermitToken) {
      const permitSecret = resolveServerE2eeMasterSecret() || cosignerSecret;
      const permitCheck = await verifyCosignPermitToken({
        secret: permitSecret,
        token: data.cosignPermitToken,
        expectedListingId: data.listingId,
        expectedActorPubkey: data.buyerOrCreatorPubkey,
        expectedMetadataUri: data.expectedMetadataUri,
      });
      if (permitCheck.valid) {
        const fresh = await consumeSingleUseReplayKey(
          `cosign-permit:${permitCheck.nonce}`,
          5 * 60_000
        );
        if (fresh) {
          actorAuthorized = true;
        }
      }
    }

    if (!actorAuthorized) {
      const actor = await verifyExpressActorOrChallenge({
        req,
        purpose: 'cosign',
        expectedPubkey: data.buyerOrCreatorPubkey,
        challengeToken: data.challengeToken,
        authMessage: data.authMessage,
        authSignatureBase58: data.authSignatureBase58,
        voucher: data.voucher,
        creatorSignatureBase58: data.creatorSignatureBase58,
      });
      if (!actor.authorized) {
        await bodyState.respondJson({ ok: false, error: actor.error }, actor.status);
        return;
      }
    }

    const cluster = resolveEffectiveClusterEnv(getServerRuntimeEnv(), req.headers['x-mm-network'], {
      isLocalDevServer: true,
    });
    const sha =
      data.sha256?.trim().toLowerCase() || data.voucher?.sha256?.trim().toLowerCase() || '';

    const markerKeypairs: Keypair[] = [];
    if (sha) {
      markerKeypairs.push(
        await deriveDeterministicMarkerKeypair(cosignerSecret, 'artwork', sha, cluster.network)
      );
    } else {
      markerKeypairs.push(
        await deriveDeterministicMarkerKeypair(
          cosignerSecret,
          'listing',
          data.listingId,
          cluster.network
        )
      );
    }

    const expectedMarkerPubkeys = Array.from(
      new Set(markerKeypairs.map((k) => k.publicKey.toBase58()))
    );
    const rpcEndpoints = resolveServerRpcEndpoints(cluster.env);
    if (data.mode === 'market-buy' && data.voucher && data.voucher.network !== cluster.network) {
      await bodyState.respondJson(
        {
          ok: false,
          error: `Network mismatch: voucher is for ${data.voucher.network}, while this server is operating on ${cluster.network}.`,
        },
        409
      );
      return;
    }
    try {
      const markerCheck = await checkMarkersAvailableOnChain(rpcEndpoints, expectedMarkerPubkeys);
      if (!markerCheck.available) {
        await bodyState.respondJson(
          {
            ok: false,
            error: 'This 1-of-1 artwork has already been claimed on Solana.',
          },
          409
        );
        return;
      }
    } catch {
      await bodyState.respondJson(
        {
          ok: false,
          error: 'Unable to check artwork availability on Solana right now.',
        },
        502
      );
      return;
    }

    const txBytes = new Uint8Array(Buffer.from(data.transactionBase64, 'base64'));
    const cosignerKp = await derivePlatformCosignerKeypair(cosignerSecret);

    const audit =
      data.mode === 'market-buy'
        ? await (async () => {
            if (!data.voucher || !data.creatorSignatureBase58) {
              return { valid: false, reason: 'Listing signature details are missing for verification.' };
            }
            return inspectAndAuditAtomicTransaction({
              mode: 'market-buy',
              txBytes,
              expectedBuyerPubkey: data.buyerOrCreatorPubkey,
              expectedMetadataUri: data.expectedMetadataUri,
              expectedMarkerPubkeys,
              expectedNetwork: cluster.network,
              voucher: data.voucher,
              creatorSignatureBase58: data.creatorSignatureBase58,
              platformCosignerPubkey: cosignerKp.publicKey.toBase58(),
            });
          })()
        : await (async () => {
            if (typeof data.selfMintOverheadLamports !== 'number') {
              return { valid: false, reason: 'Missing mint fee verification details.' };
            }
            return inspectAndAuditAtomicTransaction({
              mode: 'self-mint',
              txBytes,
              expectedCreatorPubkey: data.buyerOrCreatorPubkey,
              expectedMetadataUri: data.expectedMetadataUri,
              expectedMarkerPubkeys,
              expectedNetwork: cluster.network,
              expectedOverheadLamports: data.selfMintOverheadLamports,
            });
          })();

    if (!audit.valid) {
      await bodyState.respondJson(
        {
          ok: false,
          error: audit.reason ?? 'Transaction failed Mint Market verification checks.',
        },
        403
      );
      return;
    }

    const tx = VersionedTransaction.deserialize(txBytes);
    tx.sign(markerKeypairs);

    await bodyState.respondJson({
      ok: true,
      coSignedTransactionBase64: Buffer.from(tx.serialize()).toString('base64'),
      treasuryLamports: audit.treasuryLamports,
      beneficiaryLamports: audit.beneficiaryLamports,
      coreAssetPubkey: audit.coreAssetPubkey,
    });
  });

  router.patch('/listings', listingsMutateLimiter, async (req: Request, res: Response) => {
    const bodyState = await parseExpressEncryptedOrJsonBody<Record<string, unknown>>(
      req,
      res,
      '/api/listings'
    );
    if (!bodyState.ok) return;

    const parsed = SettlePatchSchema.safeParse(bodyState.body);
    if (!parsed.success) {
      await bodyState.respondJson(
        { ok: false, error: 'Invalid listing update details.', issues: parsed.error.issues },
        400
      );
      return;
    }

    const {
      listingId,
      status,
      mintedAssetAddress,
      mintTxSignature,
      buyerPubkey,
      originSite,
      permanentImageUri,
      permanentMetadataUri,
      sha256,
      cancelChallengeToken,
      cancelMessage,
      cancelSignatureBase58,
      mediaObjectKey: overrideMediaKey,
      imageDataBase64,
      imageMimeType,
      metadata: submittedMetadata,
    } = parsed.data;

    const runtimeEnv = getServerRuntimeEnv();
    const patchCluster = resolveEffectiveClusterEnv(runtimeEnv, req.headers['x-mm-network'], {
      isLocalDevServer: true,
    });
    const targetNetwork = patchCluster.network;
    const projectId = process.env.FIREBASE_PROJECT_ID || 'mintmarket1';
    const existing = inMemoryListings.get(listingId);
    if (existing && existing.voucher.network !== targetNetwork) {
      await bodyState.respondJson(
        {
          ok: false,
          error: `Cannot settle or modify a ${existing.voucher.network} listing in ${targetNetwork} mode.`,
        },
        409
      );
      return;
    }
    const remoteExisting = !existing
      ? await fetchEdgeListingBySlug(projectId, listingId, runtimeEnv, targetNetwork).catch(() => null)
      : null;
    if (!existing && !remoteExisting && targetNetwork === 'devnet') {
      const mainnetCollision = await fetchEdgeListingBySlug(
        projectId,
        listingId,
        runtimeEnv,
        'mainnet-beta'
      ).catch(() => null);
      if (mainnetCollision) {
        await bodyState.respondJson(
          { ok: false, error: 'Cannot settle or modify a Mainnet listing in Devnet mode.' },
          409
        );
        return;
      }
    }

    const currentStatus = existing?.status ?? remoteExisting?.status;
    if (currentStatus === 'minted' || currentStatus === 'cancelled') {
      await bodyState.respondJson(
        { ok: false, error: `Listing is already finalized (${currentStatus}).` },
        409
      );
      return;
    }

    const mediaKey =
      existing?.mediaObjectKey ??
      remoteExisting?.mediaObjectKey ??
      overrideMediaKey ??
      extractR2KeyFromUrl(existing?.metadata.image ?? remoteExisting?.imageUrl);
    const metaKey =
      existing?.metadataObjectKey ??
      remoteExisting?.metadataObjectKey ??
      buildMetadataObjectKey(listingId, targetNetwork);
    const stagedMetaHead = await headR2Object(process.env, metaKey).catch(() => ({
      exists: false,
      size: 0,
      customMetadata: {} as Record<string, string>,
    }));

    const storedCreatorUid =
      existing?.creatorUid ||
      remoteExisting?.creatorUid ||
      stagedMetaHead.customMetadata['creator-uid'];
    const storedCreatorPubkey =
      existing?.voucher.creator || remoteExisting?.creatorPubkey;
    const effectiveSha =
      sha256?.trim().toLowerCase() ||
      existing?.sha256 ||
      remoteExisting?.sha256 ||
      stagedMetaHead.customMetadata['sha256'];

    if (status === 'minted') {
      if (!mintTxSignature) {
        await bodyState.respondJson(
          {
            ok: false,
            error: 'Transaction confirmation signature is required to complete this sale.',
          },
          400
        );
        return;
      }

      const cosignerSecret = resolveCosignerSecret();
      const expectedMarkerPubkeys: string[] = [];
      if (cosignerSecret) {
        if (effectiveSha) {
          const artKp = await deriveDeterministicMarkerKeypair(
            cosignerSecret,
            'artwork',
            effectiveSha,
            targetNetwork
          );
          expectedMarkerPubkeys.push(artKp.publicKey.toBase58());
        } else {
          const listKp = await deriveDeterministicMarkerKeypair(
            cosignerSecret,
            'listing',
            listingId,
            targetNetwork
          );
          expectedMarkerPubkeys.push(listKp.publicKey.toBase58());
        }
      }

      const rpcEndpoints = resolveServerRpcEndpoints(patchCluster.env);
      const finality = await verifyTransactionSettlementOnChain(rpcEndpoints, mintTxSignature, {
        expectedAssetAddress: mintedAssetAddress,
        expectedBuyerPubkey: buyerPubkey,
        expectedMarkerPubkeys:
          expectedMarkerPubkeys.length > 0 ? expectedMarkerPubkeys : undefined,
        requireTreasuryAccount: true,
      });
      if (!finality.confirmed) {
        await bodyState.respondJson(
          {
            ok: false,
            error: finality.err ?? 'Solana transaction has not finished confirming yet.',
          },
          409
        );
        return;
      }

      const txFresh = await consumeSingleUseReplayKey(
        `tx:${mintTxSignature}`,
        365 * 24 * 60 * 60 * 1000
      );
      if (!txFresh) {
        await bodyState.respondJson(
          { ok: false, error: 'This transaction has already been used for a purchase.' },
          409
        );
        return;
      }

      inMemorySettlingLocks.delete(listingId);
      if (effectiveSha) {
        inMemoryClaimedSha256.add(effectiveSha);
      }
    }

    if (status === 'cancelled') {
      const authRes = await verifyFirebaseBearerToken(req.headers.authorization, projectId);

      let authorizedByWallet = false;
      if (storedCreatorPubkey && cancelMessage && cancelSignatureBase58) {
        if (cancelChallengeToken) {
          const chRes = await verifyExpressActorOrChallenge({
            req,
            purpose: 'cancel',
            expectedPubkey: storedCreatorPubkey,
            challengeToken: cancelChallengeToken,
            authMessage: cancelMessage,
            authSignatureBase58: cancelSignatureBase58,
          });
          authorizedByWallet = chRes.authorized;
        } else {
          authorizedByWallet = await verifyWalletMessageSignature(
            storedCreatorPubkey,
            cancelMessage,
            cancelSignatureBase58
          );
        }
      }

      const uidMatchesCreator =
        authRes.verified &&
        (!storedCreatorUid || storedCreatorUid === 'anon' || authRes.user.uid === storedCreatorUid);

      if (storedCreatorUid && storedCreatorUid !== 'anon') {
        if (!uidMatchesCreator && !authorizedByWallet) {
          await bodyState.respondJson(
            {
              ok: false,
              error: 'Only the account or wallet that listed this artwork may cancel it.',
            },
            authRes.verified ? 403 : 401
          );
          return;
        }
      } else if (!uidMatchesCreator && !authorizedByWallet) {
        await bodyState.respondJson(
          {
            ok: false,
            error: 'Sign in to your account or verify your wallet to cancel this listing.',
          },
          401
        );
        return;
      }
      inMemorySettlingLocks.delete(listingId);
    }

    const resolvedSite =
      originSite ||
      existing?.metadata.origin_provenance?.site ||
      resolveRequestOrigin(req);

    let archived: { permanentImageUri?: string; permanentMetadataUri?: string } = {
      permanentImageUri: permanentImageUri ?? existing?.permanentImageUri ?? remoteExisting?.permanentImageUri,
      permanentMetadataUri:
        permanentMetadataUri ?? existing?.permanentMetadataUri ?? remoteExisting?.permanentMetadataUri,
    };
    let extraPurgeKeys: string[] = [];

    if (status === 'minted') {
      let inlineBytes: Uint8Array | undefined;
      if (imageDataBase64) {
        try {
          inlineBytes = base64ToBytes(imageDataBase64);
        } catch {
          inlineBytes = undefined;
        }
      }
      archived = await finalizePermanentIpfsArchiveInR2({
        env: process.env,
        listingId,
        permanentImageUri: archived.permanentImageUri,
        permanentMetadataUri: archived.permanentMetadataUri,
        mediaKey,
        inlineImageBytes: inlineBytes,
        inlineImageMimeType: imageMimeType,
        fallbackMetadata: submittedMetadata ?? existing?.metadata ?? remoteExisting?.metadataPayload,
        originSite: resolvedSite,
        network: targetNetwork,
      });

      const archiveVerification = await verifyPermanentIpfsArchive(process.env, {
        permanentImageUri: archived.permanentImageUri,
        permanentMetadataUri: archived.permanentMetadataUri,
        network: targetNetwork,
      });
      if (!archiveVerification.ok) {
        res.status(409).json({
          ok: false,
          error:
            archiveVerification.reason ??
            'The permanent archive could not be verified. The purchase is confirmed on-chain but storage is still reconciling; it will be retried automatically.',
          archiveVerification: {
            imageOk: archiveVerification.imageOk,
            metadataOk: archiveVerification.metadataOk,
          },
        });
        return;
      }
    } else {
      const stagedImgCid = stagedMetaHead.customMetadata['staged-image-cid'];
      const stagedMetaCid = stagedMetaHead.customMetadata['staged-metadata-cid'];
      extraPurgeKeys = await purgeUnmintedIpfsObjectsForListing({
        env: process.env,
        listingId,
        network: targetNetwork,
        candidateUris: [
          permanentImageUri,
          permanentMetadataUri,
          existing?.permanentImageUri,
          existing?.permanentMetadataUri,
          remoteExisting?.permanentImageUri,
          remoteExisting?.permanentMetadataUri,
          stagedImgCid ? buildIpfsPublicUri(CANONICAL_SITE_ORIGIN, stagedImgCid, targetNetwork) : undefined,
          stagedMetaCid ? buildIpfsPublicUri(CANONICAL_SITE_ORIGIN, stagedMetaCid, targetNetwork) : undefined,
        ],
      });
    }

    const keysToPurge = [mediaKey, metaKey].filter((k): k is string => Boolean(k));
    const purgeResult = await deleteAndVerifyPurgeR2(process.env, keysToPurge);

    if (mediaKey?.startsWith('media/')) {
      const localFile = mediaKey.slice('media/'.length);
      if (/^[a-zA-Z0-9-]+\.(png|jpg|webp|gif|svg|glb)$/.test(localFile)) {
        await fs.unlink(path.join(UPLOAD_STORAGE_DIR, localFile)).catch(() => {});
      }
    }

    const purgedAtIso = new Date().toISOString();
    const storageState = status === 'minted' ? 'purged_sold' : 'purged_cancelled';

    const cachedMeta = inMemoryMetadata.get(listingId);
    inMemoryMetadata.delete(listingId);

    const pointerName =
      existing?.voucher.name ?? remoteExisting?.title ?? cachedMeta?.name ?? 'Mint Market 1-of-1';
    const pointerSymbol = existing?.metadata.symbol ?? cachedMeta?.symbol ?? 'MM1';
    const pointerCraftedBy =
      existing?.voucher.craftedBy ??
      remoteExisting?.craftedBy ??
      cachedMeta?.attributes?.find((a) => a.trait_type === 'Crafted By')?.value?.toString() ??
      'Mint Market Creator';
    const pointerNftType =
      existing?.voucher.nftType ??
      remoteExisting?.nftType ??
      cachedMeta?.attributes?.find((a) => a.trait_type === 'Type')?.value?.toString() ??
      'Art';
    const pointerBeneficiary =
      existing?.voucher.beneficiary ??
      remoteExisting?.beneficiaryAddress ??
      cachedMeta?.properties?.creators?.[0]?.address ??
      buyerPubkey ??
      '';

    inMemoryOriginPointers.set(listingId, {
      listingId,
      name: pointerName,
      symbol: pointerSymbol,
      craftedBy: pointerCraftedBy,
      nftType: pointerNftType,
      beneficiaryAddress: pointerBeneficiary,
      originSite: resolvedSite,
      sha256: effectiveSha ?? cachedMeta?.origin_provenance?.sha256,
      storageState,
      txSignature: mintTxSignature,
      mintedAssetAddress,
      permanentImageUri: archived.permanentImageUri,
      permanentMetadataUri: archived.permanentMetadataUri,
      imageMimeType: cachedMeta?.properties?.files?.[0]?.type,
      purgedAtIso,
    });

    if (existing) {
      const updatedRec: StoredListingRecord = {
        ...existing,
        status,
        storageState,
        purgedAtIso,
        buyerPubkey: buyerPubkey ?? existing.buyerPubkey,
        mintedAssetAddress: mintedAssetAddress ?? existing.mintedAssetAddress,
        mintTxSignature: mintTxSignature ?? existing.mintTxSignature,
        permanentImageUri: archived.permanentImageUri,
        permanentMetadataUri: archived.permanentMetadataUri,
      };
      inMemoryListings.set(listingId, updatedRec);
      await upsertEdgeListingSnapshotToR2(
        runtimeEnv,
        storedRecordToEdition(updatedRec),
        targetNetwork
      ).catch(() => undefined);
    } else if (remoteExisting) {
      await upsertEdgeListingSnapshotToR2(
        runtimeEnv,
        {
          ...remoteExisting,
          status,
          storageState,
          purgedAtIso,
          updatedAtIso: purgedAtIso,
          buyerPubkey: buyerPubkey ?? remoteExisting.buyerPubkey,
          mintedAssetAddress: mintedAssetAddress ?? remoteExisting.mintedAssetAddress,
          mintTxSignature: mintTxSignature ?? remoteExisting.mintTxSignature,
          permanentImageUri: archived.permanentImageUri ?? remoteExisting.permanentImageUri,
          permanentMetadataUri: archived.permanentMetadataUri ?? remoteExisting.permanentMetadataUri,
        },
        targetNetwork
      ).catch(() => undefined);
    }
    await persistDevLedgerToDisk();

    if (targetNetwork === 'mainnet-beta') {
      void submitIndexNowBatch({
        hostOrigin: normalizeCanonicalSiteOrigin(resolvedSite || CANONICAL_SITE_ORIGIN),
        key: process.env.INDEXNOW_KEY,
        urls: [
          '/market',
          `/market/${encodeURIComponent(getListingSlug({ id: listingId, title: pointerName }))}`,
          '/sitemap-listings.xml',
          '/feed.xml',
        ],
      }).catch(() => undefined);
    }

    await bodyState.respondJson({
      ok: true,
      listingId,
      status,
      storageState,
      purgedAtIso,
      purgedKeys: [...purgeResult.purgedKeys, ...extraPurgeKeys],
      verifiedGone: purgeResult.verifiedGone,
      permanentImageUri: archived.permanentImageUri,
      permanentMetadataUri: archived.permanentMetadataUri,
    });
  });

  router.post('/indexnow', async (req: Request, res: Response) => {
    const bodyState = await parseExpressEncryptedOrJsonBody<Record<string, unknown>>(
      req,
      res,
      '/api/indexnow'
    );
    if (!bodyState.ok) return;

    const authRes = await verifyFirebaseBearerToken(
      req.headers.authorization,
      process.env.FIREBASE_PROJECT_ID || 'mintmarket1'
    );
    if (!authRes.verified) {
      await bodyState.respondJson({ ok: false, error: 'Authentication required.' }, 401);
      return;
    }

    const BodySchema = z.object({
      urls: z.array(z.string().min(1).max(300)).min(1).max(50),
    });
    const parsed = BodySchema.safeParse(bodyState.body);
    if (!parsed.success) {
      await bodyState.respondJson({ ok: false, error: 'Invalid search update request.' }, 400);
      return;
    }

    const origin = normalizeCanonicalSiteOrigin(
      process.env.SITE_ORIGIN || CANONICAL_SITE_ORIGIN
    );
    const result = await submitIndexNowBatch({
      hostOrigin: origin,
      key: process.env.INDEXNOW_KEY,
      urls: parsed.data.urls,
    });
    await bodyState.respondJson({ ok: true, ...result });
  });

  router.post('/listings/parity', async (req: Request, res: Response) => {
    const bodyState = await parseExpressEncryptedOrJsonBody<Record<string, unknown>>(
      req,
      res,
      '/api/listings/parity'
    );
    if (!bodyState.ok) return;

    const authRes = await verifyFirebaseBearerToken(
      req.headers.authorization,
      process.env.FIREBASE_PROJECT_ID || 'mintmarket1'
    );
    if (!authRes.verified) {
      await bodyState.respondJson({ ok: false, error: 'Please sign in to check listings.' }, 401);
      return;
    }

    const BodySchema = z.object({
      listings: z
        .array(
          z.object({
            listingId: z.string().min(1).max(128),
            status: z.enum(['listed', 'settling', 'minted', 'cancelled']),
            mediaObjectKey: z.string().max(200).optional(),
            metadataObjectKey: z.string().max(200).optional(),
            imageUrl: z.string().optional(),
          })
        )
        .max(100),
    });

    const parsed = BodySchema.safeParse(bodyState.body);
    if (!parsed.success) {
      await bodyState.respondJson({ ok: false, error: 'Invalid listing check request.' }, 400);
      return;
    }

    let r2Usage: Awaited<ReturnType<typeof listR2UsageSummary>> | null = null;
    try {
      r2Usage = await listR2UsageSummary(process.env);
    } catch {
      r2Usage = null;
    }

    const parityNetwork = normalizeSolanaNetwork(req.headers['x-mm-network']);
    const checks = await Promise.all(
      parsed.data.listings.map(async (item) => {
        const mediaKey = item.mediaObjectKey || extractR2KeyFromUrl(item.imageUrl) || '';
        const metaKey = item.metadataObjectKey || buildMetadataObjectKey(item.listingId, parityNetwork);

        const [mediaHead, metaHead] = await Promise.all([
          mediaKey ? headR2Object(process.env, mediaKey) : Promise.resolve({ exists: false, size: 0, customMetadata: {} }),
          headR2Object(process.env, metaKey),
        ]);

        const expectsActive = item.status === 'listed' || item.status === 'settling';
        const parityStatus: 'synced' | 'drift' | 'purged' = expectsActive
          ? mediaHead.exists && metaHead.exists
            ? 'synced'
            : 'drift'
          : !mediaHead.exists && !metaHead.exists
            ? 'purged'
            : 'drift';

        return {
          listingId: item.listingId,
          r2MediaExists: mediaHead.exists,
          r2MetaExists: metaHead.exists,
          r2MediaBytes: mediaHead.size,
          r2MetaBytes: metaHead.size,
          parityStatus,
        };
      })
    );

    await bodyState.respondJson({
      ok: true,
      uid: authRes.user.uid,
      bucket: r2Usage,
      checks,
    });
  });

  const processedWebhookSignatures = new Set<string>();

  router.get(['/webhook/solana', '/webhook'], (_req: Request, res: Response) => {
    const pinnedSite = normalizeCanonicalSiteOrigin(process.env.SITE_ORIGIN || CANONICAL_SITE_ORIGIN);
    const webhookSecret = resolveCanonicalHeliusWebhookSecret({
      HELIUS_WEBHOOK_SECRET: process.env.HELIUS_WEBHOOK_SECRET,
    });
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.json({
      ok: true,
      webhookId: process.env.HELIUS_WEBHOOK_ID?.trim() || CANONICAL_HELIUS_WEBHOOK_ID,
      endpoint: `${pinnedSite}/api/webhook/solana`,
      aliases: [`${pinnedSite}/api/webhook/solana`, `${pinnedSite}/api/webhook`],
      authConfigured: Boolean(webhookSecret),
      authMethods: ['Authorization: <secret>', 'Authorization: Bearer <secret>', 'x-helius-auth'],
      monitoredAddresses: [PLATFORM_TREASURY_ADDRESS, MPL_CORE_PROGRAM_ID.toBase58()],
      network: process.env.SOLANA_NETWORK ?? 'mainnet-beta',
    });
  });

  router.post(['/webhook/solana', '/webhook'], async (req: Request, res: Response) => {
    const webhookSecret = resolveCanonicalHeliusWebhookSecret({
      HELIUS_WEBHOOK_SECRET: process.env.HELIUS_WEBHOOK_SECRET,
    });
    if (webhookSecret) {
      const authHeader = req.headers['authorization'] || req.headers['x-helius-auth'] || req.query['auth'];
      const token = typeof authHeader === 'string' ? authHeader.replace(/^Bearer\s+/i, '').trim() : '';
      if (!token || !timingSafeEqualStrings(token, webhookSecret)) {
        res.status(401).json({ ok: false, error: 'Unauthorized webhook caller.' });
        return;
      }
    }

    const confirmedTxs = filterConfirmedWebhookTransactions<HeliusWebhookTxLike>(
      req.body,
      processedWebhookSignatures
    );

    if (confirmedTxs.length === 0) {
      res.json({ ok: true, processed: 0, message: 'No confirmed transactions to process.' });
      return;
    }

    const runtimeEnv = getServerRuntimeEnv();
    const projectId = process.env.FIREBASE_PROJECT_ID || 'mintmarket1';
    const rpcEndpoints = resolveServerRpcEndpoints(runtimeEnv);
    let processedCount = 0;

    for (const { signature, accountKeys } of confirmedTxs) {
      try {
        const audit = await verifyTransactionSettlementOnChain(rpcEndpoints, signature, {
          requireTreasuryAccount: true,
        });
        if (!audit.confirmed) {
          continue;
        }

        const touchesTreasury =
          accountKeys.length === 0 || accountKeys.includes(PLATFORM_TREASURY_ADDRESS);
        if (!touchesTreasury) {
          continue;
        }

        for (const [listingId, listing] of inMemoryListings.entries()) {
          if (listing.status === 'minted' || listing.status === 'cancelled') continue;

          const isMatchingListing =
            accountKeys.includes(listing.voucher.beneficiary) ||
            accountKeys.includes(listing.voucher.creator) ||
            (listing.artworkMarkerPubkey ? accountKeys.includes(listing.artworkMarkerPubkey) : false) ||
            listing.mintTxSignature === signature;

          if (isMatchingListing) {
            inMemorySettlingLocks.delete(listingId);
            if (listing.sha256) {
              inMemoryClaimedSha256.add(listing.sha256);
            }

            const mediaKey = listing.mediaObjectKey || extractR2KeyFromUrl(listing.metadata.image);
            const metaKey = listing.metadataObjectKey || `metadata/${listingId}.json`;
            const archived = await finalizePermanentIpfsArchiveInR2({
              env: process.env,
              listingId,
              mediaKey,
              fallbackMetadata: listing.metadata,
              originSite: listing.metadata.origin_provenance?.site,
            }).catch(() => ({
              permanentImageUri: listing.permanentImageUri,
              permanentMetadataUri: listing.permanentMetadataUri,
            }));

            const keysToPurge = [mediaKey, metaKey].filter((k): k is string => Boolean(k));
            if (keysToPurge.length > 0) {
              await deleteAndVerifyPurgeR2(process.env, keysToPurge).catch(() => undefined);
            }

            const settledWebhookRec: StoredListingRecord = {
              ...listing,
              status: 'minted',
              storageState: 'purged_sold',
              purgedAtIso: new Date().toISOString(),
              mintTxSignature: signature,
              permanentImageUri: archived.permanentImageUri ?? listing.permanentImageUri,
              permanentMetadataUri: archived.permanentMetadataUri ?? listing.permanentMetadataUri,
            };
            inMemoryListings.set(listingId, settledWebhookRec);
            await persistDevLedgerToDisk();
            void upsertEdgeListingSnapshotToR2(
              runtimeEnv,
              storedRecordToEdition(settledWebhookRec)
            ).catch(() => undefined);

            processedCount++;
          }
        }

        if (accountKeys.length > 0) {
          const edgeListings = await fetchEdgeListings(projectId, 120, runtimeEnv).catch(() => []);
          for (const item of edgeListings) {
            if (inMemoryListings.has(item.id)) continue;
            if (item.status === 'minted' || item.status === 'cancelled') continue;
            const isMatchingEdge =
              accountKeys.includes(item.beneficiaryAddress) ||
              (item.creatorPubkey ? accountKeys.includes(item.creatorPubkey) : false) ||
              (item.artworkMarkerPubkey ? accountKeys.includes(item.artworkMarkerPubkey) : false) ||
              item.mintTxSignature === signature;
            if (!isMatchingEdge) continue;

            if (item.sha256) {
              inMemoryClaimedSha256.add(item.sha256);
            }
            const mediaKey = item.mediaObjectKey || extractR2KeyFromUrl(item.imageUrl);
            const archived = await finalizePermanentIpfsArchiveInR2({
              env: process.env,
              listingId: item.id,
              mediaKey,
              fallbackMetadata: item.metadataPayload,
              originSite: runtimeEnv.SITE_ORIGIN || CANONICAL_SITE_ORIGIN,
            }).catch(() => ({
              permanentImageUri: item.permanentImageUri,
              permanentMetadataUri: item.permanentMetadataUri,
            }));

            const purgeKeys = [mediaKey, `metadata/${item.id}.json`].filter(
              (k): k is string => Boolean(k)
            );
            if (purgeKeys.length > 0) {
              await deleteAndVerifyPurgeR2(process.env, purgeKeys).catch(() => undefined);
            }

            await upsertEdgeListingSnapshotToR2(runtimeEnv, {
              ...item,
              status: 'minted',
              storageState: 'purged_sold',
              mintTxSignature: signature,
              permanentImageUri: archived.permanentImageUri ?? item.permanentImageUri,
              permanentMetadataUri: archived.permanentMetadataUri ?? item.permanentMetadataUri,
              purgedAtIso: new Date().toISOString(),
            }).catch(() => undefined);

            processedCount++;
          }
        }
      } catch (err) {
        console.warn(`[Webhook] Error processing transaction ${signature}:`, err);
      }
    }

    res.json({
      ok: true,
      processed: processedCount,
      totalReceived: confirmedTxs.length,
    });
  });

  return router;
}

async function handleIpfsGatewayGet(
  req: Request,
  res: Response,
  network: SolanaNetworkId = 'mainnet-beta'
) {
  const rawCid = req.params.cid;
  const cid = (Array.isArray(rawCid) ? rawCid[0] : rawCid ?? '').trim();
  if (!cid || !isValidIpfsCid(cid)) {
    res.status(400).json({ ok: false, error: 'Invalid artwork record identifier.' });
    return;
  }

  const r2Key = buildIpfsObjectKey(cid, network);

  const sendPayload = async (
    bytes: Uint8Array,
    rawContentType: string,
    contentEncoding?: string,
    etag?: string
  ) => {
    const base = rawContentType.split(';')[0].trim().toLowerCase();
    const safeType =
      base === 'image/png' ||
      base === 'image/jpeg' ||
      base === 'image/webp' ||
      base === 'image/gif' ||
      base === 'image/svg+xml' ||
      base === 'model/gltf-binary' ||
      base === 'application/json'
        ? base === 'image/svg+xml'
          ? 'image/svg+xml; charset=utf-8'
          : base === 'application/json'
            ? 'application/json; charset=utf-8'
            : base
        : 'application/octet-stream';

    res.setHeader('Content-Type', safeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Vary', 'Accept-Encoding');
    res.setHeader('X-Ipfs-Cid', cid);
    if (etag) res.setHeader('ETag', etag);
    if (safeType.startsWith('image/svg+xml')) {
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'none'; script-src 'none'; object-src 'none'; style-src 'unsafe-inline'; sandbox"
      );
    }

    // Archive payloads are stored gzip-compressed INSIDE the R2 object for
    // storage efficiency. We always decompress here and serve plain bytes.
    // Re-serving the stored gzip bytes with a `Content-Encoding: gzip` header
    // lets a CDN edge gzip them AGAIN, producing a double-compressed body that
    // wallets and browsers cannot decode.
    const decoded = contentEncoding === 'gzip' ? await gzipDecompressBytes(bytes) : bytes;
    res.removeHeader('Content-Encoding');
    res.send(Buffer.from(decoded));
  };

  try {
    const obj = await getR2Object(process.env, r2Key);
    if (obj) {
      await sendPayload(obj.bytes, obj.contentType, obj.contentEncoding, obj.etag);
      return;
    }
  } catch {
    // Fall back to local tmp storage in dev
  }

  try {
    const localIpfsDir =
      network === 'devnet'
        ? path.join(UPLOAD_STORAGE_DIR, 'devnet', 'ipfs')
        : path.join(UPLOAD_STORAGE_DIR, 'ipfs');
    const resolvedFile = path.resolve(localIpfsDir, cid);
    if (!resolvedFile.startsWith(localIpfsDir + path.sep)) {
      res.status(400).json({ ok: false, error: 'Invalid artwork record link.' });
      return;
    }
    const data = new Uint8Array(await fs.readFile(resolvedFile));
    let meta: { contentType?: string; codec?: string } = {};
    try {
      meta = JSON.parse(await fs.readFile(`${resolvedFile}.meta.json`, 'utf8')) as {
        contentType?: string;
        codec?: string;
      };
    } catch {
      meta = {};
    }
    await sendPayload(
      data,
      meta.contentType || 'application/octet-stream',
      meta.codec === 'gzip' ? 'gzip' : undefined
    );
  } catch {
    res.status(404).json({ ok: false, error: 'Artwork file is unavailable or was cancelled.' });
  }
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT || 3000);
  const isProd = process.env.NODE_ENV === 'production';

  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(
    helmet({
      crossOriginEmbedderPolicy: false,
      crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          frameAncestors: [
            "'self'",
            'https://aistudio.google.com',
            'https://*.google.com',
            'http://localhost:*',
          ],
          frameSrc: [
            "'self'",
            'https://mintmarket1.firebaseapp.com',
            'https://accounts.google.com',
            'https://*.google.com',
            'https://recaptcha.net',
            'https://*.recaptcha.net',
            'https://connect.solflare.com',
            'https://*.solflare.com',
          ],
          scriptSrc: [
            "'self'",
            "'unsafe-inline'",
            "'unsafe-eval'",
            'https://apis.google.com',
            'https://www.gstatic.com',
            'https://www.google.com',
            'https://www.googletagmanager.com',
            'https://www.google-analytics.com',
            'https://www.clarity.ms',
            'https://*.clarity.ms',
            'https://recaptcha.net',
            'https://*.recaptcha.net',
            'https://cdn.ui.porsche.com',
          ],
          scriptSrcAttr: ["'unsafe-inline'"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com', 'https://cdn.ui.porsche.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:', 'https://cdn.ui.porsche.com'],
          imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
          connectSrc: [
            "'self'",
            'https://*.google.com',
            'https://*.googleapis.com',
            'https://www.googletagmanager.com',
            'https://*.google-analytics.com',
            'https://*.clarity.ms',
            'https://c.bing.com',
            'https://*.firebaseio.com',
            'https://*.identitytoolkit.googleapis.com',
            'https://securetoken.googleapis.com',
            'https://*.solana.com',
            'https://*.alchemy.com',
            'https://*.pokt.network',
            'https://*.publicnode.com',
            'https://*.helius-rpc.com',
            'https://*.helius.xyz',
            'https://*.r2.cloudflarestorage.com',
            'https://*.cloudflare.com',
            'https://*.ipfs.io',
            'https://*.infura-ipfs.io',
            'http://localhost:*',
            'ws://localhost:*',
            'wss://localhost:*',
            'wss://*.solana.com',
            'wss://*.alchemy.com',
            'wss://*.pokt.network',
            'wss://*.publicnode.com',
            'wss://*.helius-rpc.com',
          ],
          objectSrc: ["'none'"],
          upgradeInsecureRequests:
            process.env.FORCE_HTTPS_UPGRADE === 'true' ? [] : null,
        },
      },
    })
  );

  // Targeted 10 MB limits for E2EE base64 image uploads & post-finality self-mint archival
  app.use('/api/upload', express.json({ limit: '40mb' }));
  app.use('/api/mint/prepare', express.json({ limit: '40mb' }));
  app.use('/api/listings', express.json({ limit: '40mb' }));
  app.use('/api/metadata', express.json({ limit: '2mb' }));
  app.use('/api/mint/cosign', express.json({ limit: '512kb' }));
  // Global 128 KB limit for all other API endpoints
  app.use(express.json({ limit: '128kb' }));

  app.use('/api', createApiRouter());
  app.get('/ipfs/devnet/:cid', (req, res) => {
    void handleIpfsGatewayGet(req, res, 'devnet');
  });
  app.head('/ipfs/devnet/:cid', (req, res) => {
    void handleIpfsGatewayGet(req, res, 'devnet');
  });
  app.get('/ipfs/:cid', (req, res) => {
    void handleIpfsGatewayGet(req, res, 'mainnet-beta');
  });
  app.head('/ipfs/:cid', (req, res) => {
    void handleIpfsGatewayGet(req, res, 'mainnet-beta');
  });

  const expressSiteOrigin = normalizeOrigin(
    process.env.SITE_ORIGIN || CANONICAL_SITE_ORIGIN
  );
  const projectId = process.env.FIREBASE_PROJECT_ID || 'mintmarket1';
  const indexNowKey = resolveIndexNowKey(process.env.INDEXNOW_KEY);
  const runtimeEnv = getServerRuntimeEnv();

  app.use((req: Request, res: Response, next: NextFunction) => {
    const rawHost = (req.get('x-forwarded-host') || req.get('host') || '').split(':')[0].toLowerCase();
    if (rawHost === 'www.mintmarket.org') {
      res.redirect(301, `https://mintmarket.org${req.originalUrl}`);
      return;
    }
    if (
      (req.method === 'GET' || req.method === 'HEAD') &&
      !req.path.startsWith('/api/') &&
      !req.path.startsWith('/ipfs/') &&
      !req.path.startsWith('/assets/')
    ) {
      const queryIndex = req.originalUrl.indexOf('?');
      const search = queryIndex >= 0 ? req.originalUrl.slice(queryIndex) : '';
      if (req.path.length > 1 && req.path.endsWith('/')) {
        const clean = req.path.replace(/\/+$/, '') || '/';
        res.redirect(301, `${clean}${search}`);
        return;
      }
      const lowerReqPath = req.path.toLowerCase();
      if (lowerReqPath === '/trust') {
        res.redirect(301, `/docs/trust-and-contracts${search}`);
        return;
      }
      if (lowerReqPath === '/facts') {
        res.redirect(301, `/docs/facts${search}`);
        return;
      }
    }
    next();
  });

  const getCombinedExpressListings = async (limit: number = 200): Promise<MarketplaceEdition[]> => {
    const remote = await fetchEdgeListings(projectId, limit, {
      ...runtimeEnv,
      FIREBASE_PROJECT_ID: projectId,
    });
    const merged = new Map<string, MarketplaceEdition>();
    for (const rec of inMemoryListings.values()) {
      if (rec.status !== 'cancelled') {
        merged.set(rec.voucher.listingId, storedRecordToEdition(rec));
      }
    }
    for (const item of remote) {
      if (!merged.has(item.id) && item.status !== 'cancelled') {
        merged.set(item.id, item);
      }
    }
    return Array.from(merged.values()).slice(0, limit);
  };

  app.get('/robots.txt', (_req: Request, res: Response) => {
    res.setHeader('Content-Signal', CONTENT_SIGNAL_HEADER);
    res.type('text/plain; charset=utf-8').send(buildRobotsTxt(expressSiteOrigin));
  });

  app.get('/.well-known/security.txt', (_req: Request, res: Response) => {
    res.type('text/plain; charset=utf-8').send(buildSecurityTxt(expressSiteOrigin));
  });

  app.get(`/${indexNowKey}.txt`, (_req: Request, res: Response) => {
    res.type('text/plain; charset=utf-8').send(`${indexNowKey}\n`);
  });

  app.get('/llms.txt', (_req: Request, res: Response) => {
    res.setHeader('Content-Signal', CONTENT_SIGNAL_HEADER);
    res.type('text/plain; charset=utf-8').send(buildLlmsTxt(expressSiteOrigin));
  });

  app.get('/llms-full.txt', (_req: Request, res: Response) => {
    res.setHeader('Content-Signal', CONTENT_SIGNAL_HEADER);
    res.type('text/plain; charset=utf-8').send(buildLlmsFullTxt(expressSiteOrigin));
  });

  app.get('/.well-known/mcp.json', (_req: Request, res: Response) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.type('application/json; charset=utf-8').json(buildMcpServerCard(expressSiteOrigin));
  });

  app.get('/.well-known/agent-card.json', (_req: Request, res: Response) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.type('application/json; charset=utf-8').json(buildA2aAgentCard(expressSiteOrigin));
  });

  app.get('/agents.json', (_req: Request, res: Response) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.type('application/json; charset=utf-8').json(buildAgentsJson(expressSiteOrigin));
  });

  app.get('/openapi.json', (_req: Request, res: Response) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.type('application/json; charset=utf-8').json(buildOpenApiSpec(expressSiteOrigin));
  });

  app.get('/sitemap.xml', async (_req: Request, res: Response) => {
    const [listings, creators] = await Promise.all([
      getCombinedExpressListings(200),
      fetchEdgePublicCreators(projectId, 200, runtimeEnv),
    ]);
    const hasListings = listings.some((i) => i.status !== 'cancelled');
    const hasCreators = creators.some((c) => Boolean(c.slug?.trim()));
    const hasImages = listings.some((i) => {
      if (i.status === 'cancelled') return false;
      const raw = (i.permanentImageUri || i.imageUrl || '').trim();
      return raw.length > 0 && !raw.startsWith('data:') && !raw.startsWith('blob:');
    });
    res
      .type('application/xml; charset=utf-8')
      .send(
        buildSitemapIndexXml(expressSiteOrigin, {
          hasListings,
          hasCreators,
          hasImages,
          hasInsights: true,
        })
      );
  });

  app.get('/sitemap-pages.xml', (_req: Request, res: Response) => {
    res
      .type('application/xml; charset=utf-8')
      .send(buildPagesSitemapXml(expressSiteOrigin));
  });

  app.get('/sitemap-categories.xml', (_req: Request, res: Response) => {
    res
      .type('application/xml; charset=utf-8')
      .send(buildCategoriesSitemapXml(expressSiteOrigin));
  });

  app.get('/sitemap-docs.xml', (_req: Request, res: Response) => {
    res
      .type('application/xml; charset=utf-8')
      .send(buildDocsSitemapXml(expressSiteOrigin));
  });

  app.get('/sitemap-insights.xml', (_req: Request, res: Response) => {
    res
      .type('application/xml; charset=utf-8')
      .send(buildInsightsSitemapXml(expressSiteOrigin));
  });

  app.get('/sitemap-listings.xml', async (_req: Request, res: Response) => {
    const listings = await getCombinedExpressListings(200);
    res
      .type('application/xml; charset=utf-8')
      .send(buildListingsSitemapXml(expressSiteOrigin, listings));
  });

  app.get('/sitemap-creators.xml', async (_req: Request, res: Response) => {
    const creators = await fetchEdgePublicCreators(projectId, 200, runtimeEnv);
    res
      .type('application/xml; charset=utf-8')
      .send(buildCreatorsSitemapXml(expressSiteOrigin, creators));
  });

  app.get('/sitemap-images.xml', async (_req: Request, res: Response) => {
    const listings = await getCombinedExpressListings(200);
    res
      .type('application/xml; charset=utf-8')
      .send(buildImageSitemapXml(expressSiteOrigin, listings));
  });

  app.get('/feed.xml', async (_req: Request, res: Response) => {
    const [listings, creators] = await Promise.all([
      getCombinedExpressListings(40),
      fetchEdgePublicCreators(projectId, 20, runtimeEnv),
    ]);
    res
      .type('application/rss+xml; charset=utf-8')
      .send(buildFeedXml(expressSiteOrigin, listings, creators));
  });

  const injectSsrIntoHtml = (
    templateHtml: string,
    seo: ReturnType<typeof resolveRouteSeoAndHtml>,
    isBot: boolean = false
  ): string => {
    const safeJson = JSON.stringify(seo.jsonLd)
      .replace(/</g, '\\u003c')
      .replace(/>/g, '\\u003e')
      .replace(/&/g, '\\u0026');

    return templateHtml
      .replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(seo.title)}</title>`)
      .replace(
        /(<meta\s+name="description"[^>]*\scontent=")[^"]*(")/i,
        `$1${escapeHtml(seo.description)}$2`
      )
      .replace(
        /(<meta\s+name="robots"[^>]*\scontent=")[^"]*(")/i,
        `$1${escapeHtml(seo.robotsContent)}$2`
      )
      .replace(
        /(<link\s+rel="canonical"[^>]*\shref=")[^"]*(")/i,
        `$1${escapeHtml(seo.canonicalUrl)}$2`
      )
      .replace(
        /(<link\s+rel="alternate"\s+type="text\/markdown"[^>]*\shref=")[^"]*(")/i,
        `$1${escapeHtml(seo.markdownUrl)}$2`
      )
      .replace(
        /(<meta\s+property="og:title"[^>]*\scontent=")[^"]*(")/i,
        `$1${escapeHtml(seo.title)}$2`
      )
      .replace(
        /(<meta\s+property="og:description"[^>]*\scontent=")[^"]*(")/i,
        `$1${escapeHtml(seo.description)}$2`
      )
      .replace(
        /(<meta\s+property="og:type"[^>]*\scontent=")[^"]*(")/i,
        `$1${escapeHtml(seo.ogType)}$2`
      )
      .replace(
        /(<meta\s+property="og:url"[^>]*\scontent=")[^"]*(")/i,
        `$1${escapeHtml(seo.canonicalUrl)}$2`
      )
      .replace(
        /(<meta\s+property="og:image"[^>]*\scontent=")[^"]*(")/i,
        `$1${escapeHtml(seo.ogImage)}$2`
      )
      .replace(
        /(<meta\s+property="og:image:alt"[^>]*\scontent=")[^"]*(")/i,
        `$1${escapeHtml(seo.ogImageAlt)}$2`
      )
      .replace(
        /(<meta\s+name="twitter:title"[^>]*\scontent=")[^"]*(")/i,
        `$1${escapeHtml(seo.title)}$2`
      )
      .replace(
        /(<meta\s+name="twitter:description"[^>]*\scontent=")[^"]*(")/i,
        `$1${escapeHtml(seo.description)}$2`
      )
      .replace(
        /(<meta\s+name="twitter:image"[^>]*\scontent=")[^"]*(")/i,
        `$1${escapeHtml(seo.ogImage)}$2`
      )
      .replace(
        '</head>',
        `  <script id="mm-jsonld" type="application/ld+json">${safeJson}</script>\n  </head>`
      )
      .replace(
        '<div id="root"></div>',
        isBot ? `<div id="root">${seo.ssrHtml}</div>` : '<div id="root"></div>'
      )
      .replace(
        '</noscript>',
        `<div class="mm-ssr-noscript">${seo.ssrHtml}</div>\n    </noscript>`
      );
  };

  const BOT_UA_REGEX =
    /bot|crawler|spider|crawling|googlebot|google-inspectiontool|googlebot-image|google-extended|bingbot|oai-searchbot|gptbot|chatgpt-user|claudebot|claude-web|perplexitybot|perplexity-user|applebot|applebot-extended|meta-externalagent|amazonbot|bytespider|cohere-ai|duckassistbot|mistralai-user|youbot|yandex|duckduckbot|slurp|baiduspider|twitterbot|facebookexternalhit|linkedinbot|embedly|quora link preview|pinterest|slackbot|vkshare|w3c_validator|whatsapp|discordbot|telegrambot|ia_archiver/i;

  const isBotUserAgent = (userAgent?: string | null): boolean => {
    if (!userAgent) return false;
    return BOT_UA_REGEX.test(userAgent);
  };

  const acceptsMarkdownHeader = (acceptHeader?: string | null): boolean => {
    if (!acceptHeader) return false;
    const lower = acceptHeader.toLowerCase();
    if (!lower.includes('text/markdown')) return false;
    if (!lower.includes('text/html')) return true;
    return lower.indexOf('text/markdown') < lower.indexOf('text/html');
  };

  const resolveExpressRoutePayload = async (req: Request) => {
    const reqUrl = new URL(req.originalUrl, expressSiteOrigin);
    const strippedMd = stripMarkdownTwinSuffix(reqUrl.pathname);
    const route = parseAppRoute(strippedMd.pathname, reqUrl.search);
    const wantsMarkdown =
      strippedMd.wantsMarkdownTwin || acceptsMarkdownHeader(req.headers.accept);
    let editions: MarketplaceEdition[] = [];
    let listing: MarketplaceEdition | null = null;
    let creatorProfile: CreatorProfile | null = null;
    let creatorWorks: MarketplaceEdition[] = [];
    let creatorSelfMints: MarketplaceEdition[] = [];

    if (route.kind === 'market') {
      editions = await getCombinedExpressListings(100);
    } else if (route.kind === 'listing') {
      const localMatch = Array.from(inMemoryListings.values())
        .map(storedRecordToEdition)
        .find((item) => matchesListingSlug(item, route.slug) || item.id === route.slug);
      listing =
        localMatch ?? (await fetchEdgeListingBySlug(projectId, route.slug, runtimeEnv));
    } else if (route.kind === 'creator') {
      const portfolio = await fetchEdgeCreatorPortfolio(projectId, route.slug, runtimeEnv);
      creatorProfile = portfolio.profile;
      creatorWorks = portfolio.listings;
      creatorSelfMints = portfolio.selfMints;
    }

    const seo = resolveRouteSeoAndHtml({
      route,
      origin: expressSiteOrigin,
      editions,
      listing,
      creatorProfile,
      creatorWorks,
      creatorSelfMints,
    });
    const markdown = wantsMarkdown
      ? buildRouteMarkdown({
          route,
          pathname: strippedMd.pathname,
          search: reqUrl.search,
          origin: expressSiteOrigin,
          editions,
          listing,
          creatorProfile,
          creatorWorks,
          creatorSelfMints,
        })
      : null;

    return { seo, markdown, cleanPath: strippedMd.pathname };
  };

  const applyHtmlDiscoveryHeaders = (
    res: Response,
    cleanPath: string,
    robotsContent: string
  ) => {
    res.setHeader('Vary', 'Accept');
    res.setHeader('Content-Signal', CONTENT_SIGNAL_HEADER);
    res.setHeader('X-Robots-Tag', robotsContent);
    res.setHeader('Link', buildDiscoveryLinkHeader(expressSiteOrigin, cleanPath));
  };

  const sendMarkdownResponse = (
    res: Response,
    cleanPath: string,
    md: NonNullable<Awaited<ReturnType<typeof resolveExpressRoutePayload>>['markdown']>
  ) => {
    res.setHeader('Vary', 'Accept');
    res.setHeader('Content-Signal', CONTENT_SIGNAL_HEADER);
    res.setHeader('x-markdown-tokens', String(estimateMarkdownTokens(md.markdown)));
    res.setHeader('Link', buildDiscoveryLinkHeader(expressSiteOrigin, cleanPath));
    res.status(md.statusCode).type('text/markdown; charset=utf-8').send(md.markdown);
  };

  if (isProd) {
    const distPath =
      path.basename(__dirname) === 'dist'
        ? __dirname
        : path.resolve(__dirname, 'dist');
    const distTemplate = await fs
      .readFile(path.join(distPath, 'index.html'), 'utf8')
      .catch(() => '');
    app.use(express.static(distPath, { index: false, maxAge: '7d' }));
    app.get('*', async (req, res, next) => {
      if (!distTemplate || req.originalUrl.startsWith('/api/') || req.originalUrl.startsWith('/ipfs/')) {
        next();
        return;
      }
      try {
        const { seo, markdown, cleanPath } = await resolveExpressRoutePayload(req);
        if (markdown) {
          sendMarkdownResponse(res, cleanPath, markdown);
          return;
        }
        const isBot = isBotUserAgent(req.headers['user-agent'] as string);
        const html = injectSsrIntoHtml(distTemplate, seo, isBot);
        applyHtmlDiscoveryHeaders(res, cleanPath, seo.robotsContent);
        res.status(seo.statusCode).type('text/html; charset=utf-8').send(html);
      } catch (err) {
        next(err);
      }
    });
  } else {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'custom',
    });
    app.get('/@vite/client', async (req, res, next) => {
      try {
        const mod = await vite.transformRequest(req.url);
        if (mod && mod.code) {
          let patched = mod.code.replace(
            /const createWebSocketModuleRunnerTransport\s*=\s*\([^)]*\)\s*=>\s*\{[\s\S]*?^\};\n/m,
            'const createWebSocketModuleRunnerTransport = () => ({ connect: async () => {}, disconnect: async () => {}, send() {} });\n'
          );
          patched = patched.replace(
            /new WebSocket\([\s\S]*?\)/g,
            '({ readyState: 3, addEventListener(){}, removeEventListener(){}, send(){}, close(){} })'
          );
          res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
          res.setHeader('Cache-Control', 'no-cache');
          res.send(patched);
          return;
        }
      } catch {
        // Fall back to vite.middlewares
      }
      next();
    });
    app.use(vite.middlewares);
    app.get('*', async (req, res, next) => {
      const accept = req.headers.accept ?? '';
      const isMdTwin = stripMarkdownTwinSuffix(req.path).wantsMarkdownTwin;
      const ext = path.extname(req.path);
      const isStaticOrApi =
        req.originalUrl.startsWith('/api/') ||
        req.originalUrl.startsWith('/ipfs/') ||
        req.originalUrl.startsWith('/@') ||
        req.originalUrl.startsWith('/src/') ||
        req.originalUrl.startsWith('/node_modules/') ||
        (ext !== '' && ext !== '.html' && ext !== '.md');

      if (isStaticOrApi) {
        next();
        return;
      }
      try {
        const { seo, markdown, cleanPath } = await resolveExpressRoutePayload(req);
        if (markdown) {
          sendMarkdownResponse(res, cleanPath, markdown);
          return;
        }
        const rawTemplate = await fs.readFile(
          path.resolve(__dirname, 'index.html'),
          'utf8'
        );
        const viteHtml = await vite.transformIndexHtml(req.originalUrl, rawTemplate);
        const isBot = isBotUserAgent(req.headers['user-agent'] as string);
        const finalHtml = injectSsrIntoHtml(viteHtml, seo, isBot);
        applyHtmlDiscoveryHeaders(res, cleanPath, seo.robotsContent);
        res.status(seo.statusCode).type('text/html; charset=utf-8').send(finalHtml);
      } catch (err) {
        vite.ssrFixStacktrace(err as Error);
        next(err);
      }
    });
  }

  // Safe production error boundary: no stack traces or path leaks
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status =
      err && typeof err === 'object' && 'status' in err && typeof (err as { status: unknown }).status === 'number'
        ? (err as { status: number }).status
        : 500;
    const message = err instanceof Error ? err.message : 'Internal Server Error';
    res.status(status).json({ ok: false, error: message });
  });

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[Mint Market Server] Running on http://0.0.0.0:${PORT} (${isProd ? 'production' : 'dev'})`);
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  void startServer();
}

