/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as ed25519 from '@noble/ed25519';
import bs58 from 'bs58';
import { z } from 'zod';
import {
  MIN_LISTING_LAMPORTS,
  MIN_LISTING_PRICE_SOL,
  SOLANA_CLUSTER_ID,
  isValidSolanaAddress,
} from './solanaConfig';

export const NFT_TYPE_VALUES = [
  'Art',
  'Photo',
  'Meme',
  'Meta',
  'Aesthetic',
  'Random',
  'Generative',
  '3D',
  'Pixel',
  'Collectible',
  'Animated',
  'Illustration',
  'Glitch',
  'Text',
  'Pop Culture',
  'Steampunk',
] as const;

export const MetadataAttributeSchema = z.object({
  trait_type: z.string().trim().min(1).max(64),
  value: z.union([z.string().trim().min(1).max(128), z.number().finite()]),
});

export const MetadataFileSchema = z.object({
  uri: z
    .string()
    .url()
    .refine((u) => u.startsWith('https://'), 'Asset file URI must use https://'),
  // Every format Mint Market accepts for uploaded artwork must be valid here,
  // otherwise minting a WEBP/GIF/GLB upload fails metadata validation.
  type: z.enum([
    'image/png',
    'image/jpeg',
    'image/webp',
    'image/gif',
    'image/svg+xml',
    'model/gltf-binary',
  ]),
  /** When true, wallets (Phantom) prefer this file as the primary preview media. */
  cdn: z.boolean().optional(),
});

export const MetadataCreatorSchema = z.object({
  address: z
    .string()
    .refine(isValidSolanaAddress, 'Beneficiary creator address must be a valid Solana address'),
  share: z.literal(100),
  /** When true, this creator is verified by the collection/platform (helps avoid "Unverified" wallet status). */
  verified: z.boolean().optional(),
});

export const OriginProvenanceSchema = z.object({
  platform: z.literal('Mint Market'),
  site: z.string().url(),
  listing_id: z.string().min(1).max(128),
  protocol: z.literal('solana'),
  supply: z.literal('1 of 1'),
  royalty: z.literal('0%'),
  sha256: z.string().max(128).optional(),
  storage_state: z.enum(['active_r2', 'purged_sold', 'purged_cancelled']).optional(),
  tx_signature: z.string().max(128).optional(),
  asset_address: z.string().max(128).optional(),
  permanent_image_uri: z.string().url().optional(),
});

export const LazyMintMetadataSchema = z.object({
  name: z.string().trim().min(1).max(32),
  symbol: z.string().trim().min(1).max(10).default('MM1'),
  description: z.string().trim().min(1).max(1000),
  image: z
    .string()
    .url()
    .refine((u) => u.startsWith('https://'), 'Metadata image URL must use https://'),
  /** Optional animation URL for animated/GLB/WEBP artwork — wallets render this as the preview media. */
  animation_url: z
    .string()
    .url()
    .refine((u) => u.startsWith('https://'), 'Animation URL must use https://')
    .optional(),
  external_url: z
    .string()
    .url()
    .refine((u) => u.startsWith('https://') || u.startsWith('http://'), 'External URL must be HTTP(S)')
    .optional(),
  origin_provenance: OriginProvenanceSchema.optional(),
  attributes: z.array(MetadataAttributeSchema).max(32).default([]),
  /** Enforced 0% resale royalty (Solflare/Token Metadata compatible). */
  seller_fee_basis_points: z.number().int().min(0).max(0).optional(),
  properties: z
    .object({
      category: z.enum(['image', 'video', 'audio', 'vr', 'html']).default('image'),
      files: z.array(MetadataFileSchema).min(1).max(8),
      creators: z.array(MetadataCreatorSchema).min(1).max(1).optional(),
    })
    .optional(),
  /**
   * Optional collection grouping metadata in the Solflare/Phantom shape
   * ({ name, family }). The on-chain Metaplex Core Collection holds the address.
   */
  collection: z
    .object({
      name: z.string().trim().min(1).max(32),
      family: z.string().trim().min(1).max(32),
    })
    .optional(),
});

export type LazyMintMetadata = z.infer<typeof LazyMintMetadataSchema>;

export const LazyMintVoucherSchema = z
  .object({
    version: z.literal(1),
    network: z.enum(['mainnet-beta', 'devnet']),
    protocol: z.literal('solana'),
    listingId: z.string().uuid(),
    creator: z
      .string()
      .refine(isValidSolanaAddress, 'Creator signer must be a valid Solana public key'),
    beneficiary: z
      .string()
      .refine(isValidSolanaAddress, 'Beneficiary address must be a valid Solana public key'),
    nftType: z.enum(NFT_TYPE_VALUES),
    craftedBy: z.string().trim().min(1).max(64),
    metadataUri: z
      .string()
      .url()
      .refine((u) => u.startsWith('https://'), 'Metadata URI must use https://'),
    name: z.string().trim().min(1).max(32),
    priceLamports: z.number().int().nonnegative('Listing price cannot be negative.'),
    royaltyBps: z.literal(0),
    supplyCap: z.literal(1),
    nonce: z.string().trim().min(12).max(64),
    expiresAtUnix: z.number().int().positive(),
    issuerRole: z.enum(['creator', 'platform']).optional(),
    sha256: z.string().max(128).optional(),
  })
  .superRefine((voucher, ctx) => {
    const mainnetMinLamports = Math.max(MIN_LISTING_LAMPORTS, 1_000_000_000);
    if (voucher.network === 'mainnet-beta' && voucher.priceLamports < mainnetMinLamports) {
      const minSol =
        SOLANA_CLUSTER_ID === 'devnet' ? 1.0 : Math.max(MIN_LISTING_PRICE_SOL, 1.0);
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['priceLamports'],
        message: `Minimum listing price is ${minSol.toFixed(2)} SOL.`,
      });
    }
  });

export type LazyMintVoucher = z.infer<typeof LazyMintVoucherSchema>;

export interface SignedLazyMintListing {
  voucher: LazyMintVoucher;
  metadata: LazyMintMetadata;
  creatorSignatureBase58: string;
}

export function buildOriginPointerMemoText(params: {
  originSite: string;
  listingId: string;
  name: string;
  nftType: string;
  craftedBy: string;
  beneficiaryAddress: string;
  sha256?: string;
  metadataUri: string;
}): string {
  // Human-readable compact on-chain memo so wallets/explorers display a clear
  // description instead of a machine ID. Kept <= ~60 bytes so every V0 atomic
  // transaction stays well below Solana's 1,232-byte raw MTU (1,644 base64).
  // Full provenance attributes, origin site, SHA-256, and traits live in the
  // immutable IPFS JSON referenced by `uri`.
  const cleanName = params.name.trim().replace(/\s+/g, ' ').slice(0, 24) || 'Untitled';
  const idPrefix = params.listingId.trim().replace(/[^a-zA-Z0-9]/g, '').slice(0, 8) || 'mint';
  return `Mint Market · ${cleanName} · 1-of-1 · ${idPrefix}`;
}

/**
 * Produces a deterministic canonical UTF-8 payload for Ed25519 off-chain voucher signing
 * and on-chain Ed25519SigVerify atomic verification.
 */
export function serializeLazyMintVoucher(voucher: LazyMintVoucher): Uint8Array {
  const validated = LazyMintVoucherSchema.parse(voucher);
  const canonical = [
    'MINT_MARKET_LAZY_MINT_V1',
    `network:${validated.network}`,
    `protocol:${validated.protocol}`,
    `listing:${validated.listingId}`,
    `creator:${validated.creator}`,
    `beneficiary:${validated.beneficiary}`,
    `nft_type:${validated.nftType}`,
    `crafted_by:${validated.craftedBy}`,
    `name:${validated.name}`,
    `uri:${validated.metadataUri}`,
    `price_lamports:${validated.priceLamports}`,
    `royalty_bps:${validated.royaltyBps}`,
    `supply_cap:${validated.supplyCap}`,
    `nonce:${validated.nonce}`,
    `expires_at:${validated.expiresAtUnix}`,
    ...(validated.sha256 ? [`sha256:${validated.sha256}`] : []),
    ...(validated.issuerRole ? [`issuer:${validated.issuerRole}`] : []),
  ].join('\n');

  return new TextEncoder().encode(canonical);
}

export function decodeSolanaSignature(signatureBase58: string): Uint8Array {
  const decoded = bs58.decode(signatureBase58.trim());
  if (decoded.length !== 64) {
    throw new Error('Invalid Ed25519 signature length: expected 64 bytes.');
  }
  return decoded;
}

export async function verifyCreatorVoucherSignature(
  voucher: LazyMintVoucher,
  creatorSignatureBase58: string,
  nowUnixSeconds: number = Math.floor(Date.now() / 1000)
): Promise<{ valid: boolean; reason?: string }> {
  const parsed = LazyMintVoucherSchema.safeParse(voucher);
  if (!parsed.success) {
    return { valid: false, reason: parsed.error.issues[0]?.message ?? 'Invalid voucher payload' };
  }

  if (parsed.data.expiresAtUnix <= nowUnixSeconds) {
    return { valid: false, reason: 'Listing voucher has expired.' };
  }

  let publicKeyBytes: Uint8Array;
  let signatureBytes: Uint8Array;
  try {
    publicKeyBytes = bs58.decode(parsed.data.creator);
    signatureBytes = decodeSolanaSignature(creatorSignatureBase58);
  } catch (err) {
    return {
      valid: false,
      reason: err instanceof Error ? err.message : 'Malformed Base58 key or signature',
    };
  }

  const message = serializeLazyMintVoucher(parsed.data);
  const ok = await ed25519.verifyAsync(signatureBytes, message, publicKeyBytes);
  return ok ? { valid: true } : { valid: false, reason: 'Creator Ed25519 signature mismatch' };
}

export interface SiwsChallengeInput {
  domain: string;
  address: string;
  nonce: string;
  chainId?: 'mainnet' | 'devnet';
  issuedAtIso?: string;
  expirationMinutes?: number;
  statement?: string;
  uri?: string;
}

/**
 * Builds an exact Sign-In With Solana (SIWS / EIP-4361) message that Phantom,
 * Solflare, and Backpack validate and render as a structured sign-in prompt.
 * Spec: https://github.com/phantom/sign-in-with-solana (ABNF).
 */
export function buildSiwsStatement(input: SiwsChallengeInput): string {
  if (!isValidSolanaAddress(input.address)) {
    throw new Error('Invalid Solana wallet address.');
  }
  const issuedAt = input.issuedAtIso ?? new Date().toISOString();
  const ttlMinutes = Math.max(1, Math.min(60, input.expirationMinutes ?? 10));
  const expirationTime = new Date(Date.parse(issuedAt) + ttlMinutes * 60_000).toISOString();
  const chainId = input.chainId ?? (SOLANA_CLUSTER_ID === 'devnet' ? 'devnet' : 'mainnet');
  const clusterLabel = chainId === 'devnet' ? 'Devnet' : 'Mainnet-Beta';
  const statement = (
    input.statement ?? `Mint Market: Verify your Solana wallet on ${clusterLabel}.`
  ).replace(/[\r\n]+/g, ' ').trim();
  const uri = input.uri ?? `https://${input.domain}`;

  return [
    `${input.domain} wants you to sign in with your Solana account:`,
    input.address,
    '',
    statement,
    '',
    `URI: ${uri}`,
    'Version: 1',
    `Chain ID: ${chainId}`,
    `Nonce: ${input.nonce}`,
    `Issued At: ${issuedAt}`,
    `Expiration Time: ${expirationTime}`,
  ].join('\n');
}

export async function verifyWalletMessageSignature(
  addressBase58: string,
  messageText: string,
  signatureBase58: string
): Promise<boolean> {
  if (!isValidSolanaAddress(addressBase58)) {
    return false;
  }
  try {
    const publicKeyBytes = bs58.decode(addressBase58);
    const signatureBytes = decodeSolanaSignature(signatureBase58);
    const messageBytes = new TextEncoder().encode(messageText);
    return await ed25519.verifyAsync(signatureBytes, messageBytes, publicKeyBytes);
  } catch {
    return false;
  }
}

export const verifyUnifiedWalletMessageSignature = verifyWalletMessageSignature;

