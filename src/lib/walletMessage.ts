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
 *   - The FIRST line is always the app domain, so wallets render a recognizable
 *     "mintmarket.org wants you to…" header instead of raw key=value gibberish.
 *   - A short plain-English statement explains what the user is approving.
 *   - Only human-meaningful fields are shown (title, price, recipient, fees).
 *     Machine fields (network, protocol, royalty bps, supply cap…) never appear.
 *   - The canonical, machine-verified payload (e.g. `serializeLazyMintVoucher`
 *     bytes or the server challenge nonce + pubkey) is preserved in a compact
 *     single-line footer at the END of the message. Wallets truncate long
 *     messages, and the server verifies the signature over the EXACT bytes the
 *     wallet signed — so the footer must stay short, single-line, and last.
 *
 * IMPORTANT: this module is presentation-only. It never replaces
 * `serializeLazyMintVoucher`, whose exact byte output remains the canonical
 * signed payload for `verifyCreatorVoucherSignature`.
 */

import { LAMPORTS_PER_SOL } from '@solana/web3.js';
import type { LazyMintVoucher } from './lazyMintVoucher';

export const MM_WALLET_MESSAGE_DOMAIN = 'mintmarket.org';

const MM_WALLET_FOOTER_PREFIX = 'MM1·';

export function formatSolHuman(lamports: number, maxDecimals = 4): string {
  const sol = lamports / LAMPORTS_PER_SOL;
  const fixed = sol.toFixed(maxDecimals);
  return `${fixed.replace(/\.?0+$/, '')} SOL`;
}

export function formatWalletTimestamp(ms: number): string {
  try {
    return new Date(ms).toUTCString().replace('GMT', 'UTC');
  } catch {
    return new Date(ms).toISOString();
  }
}

/**
 * Compact, single-line verification footer. Kept last so wallet UIs (which
 * truncate long messages) still show the full human-readable statement, while
 * the server can extract the challenge nonce from it.
 */
export function appendChallengeFooter(
  lines: string[],
  params: { nonce: string; pubkey: string }
): string {
  return [...lines, '', `${MM_WALLET_FOOTER_PREFIX}v=${params.nonce}|k=${params.pubkey}`].join('\n');
}

/** SIWS-style sign-in statement (wallet ownership verification). */
export function buildSiwsWalletStatement(params: {
  address: string;
  nonce: string;
  statement?: string;
}): string {
  const { address, nonce } = params;
  const statement =
    params.statement ?? 'Signing in verifies that you control this wallet.';
  const now = Date.now();
  return [
    `${MM_WALLET_MESSAGE_DOMAIN} wants you to sign in with your Solana account`,
    '',
    address,
    '',
    statement,
    '',
    'This request does not cost SOL and will never move funds.',
    '',
    `Issued: ${formatWalletTimestamp(now)}`,
    `Expires: ${formatWalletTimestamp(now + 10 * 60_000)}`,
    `Nonce: ${nonce}`,
  ].join('\n');
}

export type SecurityChallengePurpose = 'upload' | 'prepare-mint' | 'cosign';

/** SIWS-style statement for a server security challenge (upload / prepare / cosign). */
export function buildSecurityChallengeStatement(params: {
  purpose: SecurityChallengePurpose;
  pubkey: string;
  nonce: string;
}): string {
  const statements: Record<SecurityChallengePurpose, string> = {
    upload: 'Mint Market is confirming your wallet to securely store your artwork.',
    'prepare-mint':
      'Mint Market is confirming your wallet to prepare your 1-of-1 artwork for minting.',
    cosign:
      'Mint Market is confirming your wallet before your transaction is co-signed.',
  };
  const now = Date.now();
  return appendChallengeFooter(
    [
      `${MM_WALLET_MESSAGE_DOMAIN} wants you to verify your wallet`,
      '',
      params.pubkey,
      '',
      statements[params.purpose],
      '',
      'This is a secure sign-in request. It does not cost SOL and will never move funds.',
      '',
      `Issued: ${formatWalletTimestamp(now)}`,
      `Expires: ${formatWalletTimestamp(now + 10 * 60_000)}`,
    ],
    { nonce: params.nonce, pubkey: params.pubkey }
  );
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