/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export class CodedError extends Error {
  public readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'CodedError';
    this.code = code;
  }
}

export interface PriceValidationResult {
  valid: boolean;
  numericValue?: number;
  errorCode?: string;
  errorMessage?: string;
}

export const MAX_LISTING_PRICE_SOL = 1_000_000;

/**
 * Validates raw text/decimal listing price input with zero browser spinner arrows.
 * Catches empty input, negatives, multiple/dangling decimal points, non-numeric characters,
 * excess decimal precision (> 9 lamport decimals), below-floor prices (< 1.00 SOL), and overflow.
 */
export function validateListingPriceInput(
  rawInput: string,
  minPriceSol: number = 1.0
): PriceValidationResult {
  const trimmed = rawInput.trim();

  if (!trimmed) {
    return {
      valid: false,
      errorCode: 'MM-PRC-001',
      errorMessage: `Enter a listing price in SOL (minimum ${minPriceSol.toFixed(2)} SOL).`,
    };
  }

  if (trimmed.startsWith('-')) {
    return {
      valid: false,
      errorCode: 'MM-PRC-002',
      errorMessage: `Listing price cannot be negative. Enter at least ${minPriceSol.toFixed(2)} SOL.`,
    };
  }

  const decimalCount = (trimmed.match(/\./g) ?? []).length;
  if (decimalCount > 1) {
    return {
      valid: false,
      errorCode: 'MM-PRC-003',
      errorMessage: 'Use a single decimal point only (for example, 1.50).',
    };
  }

  if (!/^[0-9.]+$/.test(trimmed)) {
    return {
      valid: false,
      errorCode: 'MM-PRC-004',
      errorMessage: 'Enter a numeric amount using digits and a decimal point only.',
    };
  }

  if (trimmed === '.') {
    return {
      valid: false,
      errorCode: 'MM-PRC-003',
      errorMessage: 'Enter digits around the decimal point (for example, 1.50).',
    };
  }

  if (trimmed.endsWith('.')) {
    return {
      valid: false,
      errorCode: 'MM-PRC-003',
      errorMessage: 'Complete the decimal digits or remove the trailing decimal point.',
    };
  }

  const dotIdx = trimmed.indexOf('.');
  if (dotIdx >= 0 && trimmed.slice(dotIdx + 1).length > 9) {
    return {
      valid: false,
      errorCode: 'MM-PRC-005',
      errorMessage: 'Listing price supports up to 9 decimal places.',
    };
  }

  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) {
    return {
      valid: false,
      errorCode: 'MM-PRC-007',
      errorMessage: 'Listing price is outside the supported numeric range.',
    };
  }

  if (parsed <= 0) {
    return {
      valid: false,
      errorCode: 'MM-PRC-006',
      errorMessage: `Listing price must be greater than zero (minimum ${minPriceSol.toFixed(2)} SOL).`,
    };
  }

  if (parsed < minPriceSol) {
    return {
      valid: false,
      errorCode: 'MM-PRC-006',
      errorMessage: `Minimum listing price is ${minPriceSol.toFixed(2)} SOL.`,
    };
  }

  if (parsed > MAX_LISTING_PRICE_SOL) {
    return {
      valid: false,
      errorCode: 'MM-PRC-007',
      errorMessage: `Listing price cannot exceed ${MAX_LISTING_PRICE_SOL.toLocaleString('en-US')} SOL.`,
    };
  }

  return {
    valid: true,
    numericValue: parsed,
  };
}

export interface FormattedAppError {
  code: string;
  message: string;
  display: string;
}

export function formatCodeLine(_code: string, message: string): string {
  return message.replace(/^(?:\[)?MM-[A-Z]+-\d+(?:\])?\s*[·:\-]\s*/, '').trim();
}

export function formatAppError(
  err: unknown,
  fallbackCode: string = 'MM-APP-500',
  fallbackMessage: string = 'Something went wrong. Please try again.'
): FormattedAppError {
  if (err instanceof CodedError) {
    const cleanMsg = sanitizeUserErrorText(err.message, fallbackMessage);
    return {
      code: err.code,
      message: cleanMsg,
      display: cleanMsg,
    };
  }

  const raw =
    err instanceof Error
      ? err.message.trim()
      : typeof err === 'string'
        ? err.trim()
        : '';

  if (!raw) {
    return {
      code: fallbackCode,
      message: fallbackMessage,
      display: fallbackMessage,
    };
  }

  const prefixed = raw.match(/^(?:\[)?(MM-[A-Z]+-\d+)(?:\])?\s*[·:\-]\s*(.+)$/);
  if (prefixed) {
    const cleanMsg = sanitizeUserErrorText(prefixed[2].trim(), fallbackMessage);
    return {
      code: prefixed[1],
      message: cleanMsg,
      display: cleanMsg,
    };
  }

  const lower = raw.toLowerCase();

  if (lower.includes('auth/popup-closed-by-user')) {
    const msg = 'Sign-in was cancelled before completion.';
    return { code: 'MM-AUTH-001', message: msg, display: msg };
  }
  if (lower.includes('auth/popup-blocked')) {
    const msg = 'Sign-in window was blocked by your browser. Allow popups and try again.';
    return { code: 'MM-AUTH-002', message: msg, display: msg };
  }
  if (lower.includes('auth/unauthorized-domain')) {
    const currentHost = typeof window !== 'undefined' ? window.location.hostname : 'mintmarket.org';
    const msg = `Google sign-in requires "${currentHost}" to be added to Authorized Domains in Firebase Console (Authentication > Settings > Authorized domains). You can also sign in with email and password below.`;
    return { code: 'MM-AUTH-403', message: msg, display: msg };
  }
  if (lower.includes('auth/operation-not-allowed')) {
    const msg = 'This sign-in method is not enabled in Firebase Console. Please enable it in Firebase Console under Authentication > Sign-in method.';
    return { code: 'MM-AUTH-403', message: msg, display: msg };
  }
  if (
    lower.includes('auth/user-not-found') ||
    lower.includes('auth/wrong-password') ||
    lower.includes('auth/invalid-credential')
  ) {
    const msg = 'Incorrect email or password.';
    return { code: 'MM-AUTH-401', message: msg, display: msg };
  }
  if (lower.includes('auth/email-already-in-use')) {
    const msg = 'This email is already registered. Sign in instead.';
    return { code: 'MM-AUTH-409', message: msg, display: msg };
  }
  if (lower.includes('user rejected') || lower.includes('rejected the request')) {
    const msg = 'Wallet approval was declined.';
    return { code: 'MM-WAL-400', message: msg, display: msg };
  }
  if (lower.includes('connect a solana') || lower.includes('wallet does not support')) {
    const msg = 'Connect a compatible Solana wallet to continue.';
    return { code: 'MM-WAL-400', message: msg, display: msg };
  }
  if (lower.includes('insufficient sol') || lower.includes('insufficient funds') || lower.includes('insufficient lamports')) {
    const cleanBalanceMsg = sanitizeUserErrorText(raw, 'Insufficient SOL balance.');
    return { code: 'MM-WAL-402', message: cleanBalanceMsg, display: cleanBalanceMsg };
  }
  if (
    lower.includes('encoded data too large') ||
    lower.includes('transaction too large') ||
    lower.includes('exceeds solana') && lower.includes('1,232')
  ) {
    const msg = 'Transaction exceeded Solana\'s 1,232-byte packet limit. Please refresh and try again.';
    return { code: 'MM-TX-413', message: msg, display: msg };
  }
  if (lower.includes('already been processed')) {
    const msg = 'This transaction was already submitted to Solana. Check your wallet activity before retrying.';
    return { code: 'MM-TX-409', message: msg, display: msg };
  }
  if (
    lower.includes('blockhash not found') ||
    lower.includes('blockhash expired') ||
    lower.includes('blockheight exceeded') ||
    lower.includes('expired before confirmation')
  ) {
    const msg = 'Transaction expired before confirmation. Please approve promptly in your wallet and try again.';
    return { code: 'MM-TX-408', message: msg, display: msg };
  }
  if (
    lower.includes('wallet removed a required security signature') ||
    lower.includes('missing required server signature') ||
    lower.includes('co-signature')
  ) {
    const cleanSigMsg = sanitizeUserErrorText(
      raw,
      'Required transaction verification signature was missing. Please try again.'
    );
    return { code: 'MM-TX-502', message: cleanSigMsg, display: cleanSigMsg };
  }
  if (
    lower.includes('cluster mismatch') ||
    lower.includes('network mismatch') ||
    lower.includes('operates on solana mainnet') ||
    lower.includes('operates on solana devnet') ||
    lower.includes('switch your wallet and network toggle')
  ) {
    const cleanNetMsg = sanitizeUserErrorText(raw, 'Wallet or listing network does not match the active Solana cluster.');
    return { code: 'MM-NET-409', message: cleanNetMsg, display: cleanNetMsg };
  }
  if (
    lower.includes('duplicate') ||
    lower.includes('already been minted') ||
    lower.includes('already exists') ||
    lower.includes('already claimed') ||
    lower.includes('already been collected')
  ) {
    const msg = 'This 1-of-1 artwork already exists on Mint Market.';
    return { code: 'MM-DUP-409', message: msg, display: msg };
  }
  if (
    lower.includes('staging') ||
    lower.includes('cloudflare r2') ||
    lower.includes('mediaobjectkey') ||
    lower.includes('cidv1') ||
    lower.includes('archival failed')
  ) {
    const msg = 'Artwork file is unavailable. Please re-upload your artwork and try again.';
    return { code: 'MM-MED-404', message: msg, display: msg };
  }
  if (lower.includes('sha-256') || lower.includes('sha256')) {
    const msg = 'Upload a verified PNG, JPG, WEBP, GIF, SVG, or GLB artwork before continuing.';
    return { code: 'MM-MED-400', message: msg, display: msg };
  }
  if (lower.includes('beneficiary') || lower.includes('on-curve') || lower.includes('payout address')) {
    const msg = sanitizeUserErrorText(raw, 'Enter a valid Solana wallet address.');
    return { code: 'MM-FRM-004', message: msg, display: msg };
  }
  if (
    lower.includes('simulation failed') ||
    lower.includes('instructionerror') ||
    lower.includes('reverted on-chain')
  ) {
    const cleanSimMsg = sanitizeUserErrorText(
      raw,
      'Transaction simulation failed. Verify your SOL balance and wallet network, then try again.'
    );
    return { code: 'MM-TX-422', message: cleanSimMsg, display: cleanSimMsg };
  }
  if (
    lower.includes('rpc http') ||
    lower.includes('rpc error') ||
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('helius')
  ) {
    const msg = 'Network request failed. Check your connection and try again.';
    return { code: 'MM-NET-503', message: msg, display: msg };
  }

  const sanitized = sanitizeUserErrorText(raw, fallbackMessage);
  return {
    code: fallbackCode,
    message: sanitized,
    display: sanitized,
  };
}

function sanitizeUserErrorText(raw: string, fallbackMessage: string): string {
  const cleaned = raw
    .replace(/\(price \+ network\/Helius\/Core\/Marker overhead\)/gi, '(including network and minting fees)')
    .replace(/total atomic budget/gi, 'total required')
    .replace(/\bMainnet-Beta\b/gi, 'Solana Mainnet')
    .replace(/\bCloudflare R2\b|\bR2\b/gi, 'storage')
    .replace(/\bCIDv1\b/gi, 'record')
    .replace(/\bEd25519\b/gi, 'listing')
    .replace(/\bHelius\b/gi, 'network')
    .replace(/\bSIWS\b/gi, 'wallet verification')
    .replace(/\bfirestore\b/gi, 'catalog')
    .replace(/\be2ee\b/gi, 'secure session')
    .trim();

  if (
    !cleaned ||
    /master\s*secret|node_modules|stack\s*trace|private\s*key|jwt\b|process\.env/i.test(
      cleaned
    )
  ) {
    return fallbackMessage;
  }
  return cleaned;
}
