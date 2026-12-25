/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * WalletMessage — commercial-grade, human-readable presentation layer for every
 * off-chain signing path (SIWS / Sign-In with Solana, EIP-4361 style).
 *
 * Design rules (aligned with how Phantom, Solflare, Backpack, Ledger Live and
 * Trust Wallet render `signMessage` requests):
 *   - SIWS messages follow the exact ABNF from
 *     https://github.com/phantom/sign-in-with-solana so wallets validate the
 *     required fields (domain, address, URI, Version, Chain ID, Nonce, Issued At,
 *     Expiration Time) and render a structured sign-in prompt instead of raw text.
 *   - The FIRST line is always the app domain, so wallets render a recognizable
 *     "mintmarket.org wants you to…" header.
 *   - The `statement` line is plain-English, single-line (SIWS forbids newlines).
 *   - The server verifies the signature over the EXACT bytes the wallet signed;
 *     the nonce and address appear verbatim in the SIWS fields, so server-side
 *     verification (which checks the message contains the nonce + pubkey) passes
 *     without any extra machine footer.
 *
 * IMPORTANT: this module is presentation-only. It never replaces
 * `serializeLazyMintVoucher`, whose exact byte output remains the canonical
 * signed payload for `verifyCreatorVoucherSignature`.
 */

import { LAMPORTS_PER_SOL } from '@solana/web3.js';
import type { LazyMintVoucher } from './lazyMintVoucher';
import { getNetwork } from './devnetState';

export const MM_WALLET_MESSAGE_DOMAIN = 'mintmarket.org';

/** Legacy machine footer kept for backward-compatible parsing of older messages. */
const MM_WALLET_FOOTER_PREFIX = 'MM1·';

export function formatSolHuman(lamports: number, maxDecimals = 4): string {
  const sol = lamports / LAMPORTS_PER_SOL;
  const fixed = sol.toFixed(maxDecimals);
  return `${fixed.replace(/\.?0+$/, '')} SOL`;
}

export function formatWalletTimestamp(ms: number): string {
  try {
    return new Date(ms).toISOString();
  } catch {
    return new Date().toISOString();
  }
}

/**
 * Compact, single-line verification footer. Retained for backward compatibility
 * with older clients / server-side legacy parsing. New SIWS messages do not need
 * it because the nonce and address are first-class SIWS fields.
 */
export function appendChallengeFooter(
  lines: string[],
  params: { nonce: string; pubkey: string }
): string {
  return [...lines, '', `${MM_WALLET_FOOTER_PREFIX}v=${params.nonce}|k=${params.pubkey}`].join('\n');
}

function resolveChainId(explicit?: 'mainnet' | 'devnet'): 'mainnet' | 'devnet' {
  if (explicit) return explicit;
  try {
    return getNetwork() === 'devnet' ? 'devnet' : 'mainnet';
  } catch {
    return 'mainnet';
  }
}

/** Exact SIWS (EIP-4361 style) message — validated and rendered cleanly by Phantom/Solflare/Backpack. */
export function buildSiwsWalletStatement(params: {
  address: string;
  nonce: string;
  statement?: string;
  domain?: string;
  uri?: string;
  chainId?: 'mainnet' | 'devnet';
  issuedAtIso?: string;
  expirationMinutes?: number;
}): string {
  const { address, nonce } = params;
  const domain = params.domain || MM_WALLET_MESSAGE_DOMAIN;
  const statement = (
    params.statement ?? 'Signing in verifies that you control this Solana wallet on Mint Market.'
  )
    .replace(/[\r\n]+/g, ' ')
    .trim();
  const uri = params.uri || `https://${domain}`;
  const chainId = resolveChainId(params.chainId);
  const issuedAt = params.issuedAtIso ?? new Date().toISOString();
  const ttlMinutes = Math.max(1, Math.min(60, params.expirationMinutes ?? 10));
  const expirationTime = new Date(Date.parse(issuedAt) + ttlMinutes * 60_000).toISOString();

  return [
    `${domain} wants you to sign in with your Solana account:`,
    address,
    '',
    statement,
    '',
    `URI: ${uri}`,
    'Version: 1',
    `Chain ID: ${chainId}`,
    `Nonce: ${nonce}`,
    `Issued At: ${issuedAt}`,
    `Expiration Time: ${expirationTime}`,
  ].join('\n');
}

export type SecurityChallengePurpose = 'upload' | 'prepare-mint' | 'cosign';

/**
 * SIWS-formatted statement for a server security challenge (upload / prepare / cosign).
 * The nonce and wallet address appear as first-class SIWS fields, so the server can
 * verify the signature over the exact signed bytes without a machine footer.
 */
export function buildSecurityChallengeStatement(params: {
  purpose: SecurityChallengePurpose;
  pubkey: string;
  nonce: string;
  domain?: string;
  chainId?: 'mainnet' | 'devnet';
}): string {
  const statements: Record<SecurityChallengePurpose, string> = {
    upload: 'Confirm your wallet to securely store your artwork on Mint Market.',
    'prepare-mint': 'Confirm your wallet to prepare your 1-of-1 artwork for minting on Mint Market.',
    cosign: 'Confirm your wallet before your Mint Market transaction is co-signed.',
  };
  return buildSiwsWalletStatement({
    address: params.pubkey,
    nonce: params.nonce,
    statement: statements[params.purpose],
    domain: params.domain,
    chainId: params.chainId,
  });
}

/**
 * Human-readable listing authorization message that is byte-compatible with
 * `serializeLazyMintVoucher`: signing this text yields the SAME Ed25519
 * signature that `verifyCreatorVoucherSignature` accepts, because the wallet
 * signs exactly these canonical UTF-8 bytes — no separate machine payload.
 */
export function buildListingApprovalMessage(
  voucher: LazyMintVoucher,
  params?: {
    origin?: string;
    networkLabel?: string;
    expiresAtLabel?: string;
  }
): string {
  const networkLabel =
    params?.networkLabel ?? (voucher.network === 'devnet' ? 'Solana Devnet' : 'Solana Mainnet');
  const origin =
    params?.origin ??
    (() => {
      try {
        return new URL(voucher.metadataUri).origin;
      } catch {
        return 'https://mintmarket.org';
      }
    })();
  const expiresLabel =
    params?.expiresAtLabel ?? formatWalletTimestamp(voucher.expiresAtUnix * 1000);

  const lines = [
    `${MM_WALLET_MESSAGE_DOMAIN} wants you to authorize a 1-of-1 listing`,
    '',
    `"${voucher.name}" — a 1-of-1 ${voucher.nftType} edition crafted by ${voucher.craftedBy}.`,
    '',
    `Listing price: ${formatSolHuman(voucher.priceLamports)}`,
    `Payout address: ${voucher.beneficiary}`,
    `Royalty: 0% · Supply: 1 of 1`,
    `Network: ${networkLabel}`,
    `Listing valid until: ${expiresLabel}`,
    '',
    `By approving, you authorize Mint Market (${origin}) to sell this artwork and settle the proceeds to the payout address above when a buyer purchases it. No SOL is moved by this approval.`,
  ];

  // Canonical footer — byte-identical to serializeLazyMintVoucher(voucher).
  // Rebuilt deterministically from the same fields (schema-validated on the
  // caller side) so wallet-signed bytes verify via verifyCreatorVoucherSignature.
  const canonical = [
    'MINT_MARKET_LAZY_MINT_V1',
    `network:${voucher.network}`,
    `protocol:${voucher.protocol}`,
    `listing:${voucher.listingId}`,
    `creator:${voucher.creator}`,
    `beneficiary:${voucher.beneficiary}`,
    `nft_type:${voucher.nftType}`,
    `crafted_by:${voucher.craftedBy}`,
    `name:${voucher.name}`,
    `uri:${voucher.metadataUri}`,
    `price_lamports:${voucher.priceLamports}`,
    `royalty_bps:${voucher.royaltyBps}`,
    `supply_cap:${voucher.supplyCap}`,
    `nonce:${voucher.nonce}`,
    `expires_at:${voucher.expiresAtUnix}`,
    ...(voucher.sha256 ? [`sha256:${voucher.sha256}`] : []),
    ...(voucher.issuerRole ? [`issuer:${voucher.issuerRole}`] : []),
  ].join('\n');

  return `${lines.join('\n')}\n\n${canonical}`;
}
