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

export function formatCodeLine(code: string, message: string): string {
  return `${code} · ${message}`;
}

export function formatAppError(
  err: unknown,
  fallbackCode: string = 'MM-APP-500',
  fallbackMessage: string = 'Something went wrong. Please try again.'
): FormattedAppError {
  if (err instanceof CodedError) {
    return {
      code: err.code,
      message: err.message,
      display: formatCodeLine(err.code, err.message),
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
      display: formatCodeLine(fallbackCode, fallbackMessage),
    };
  }

  const prefixed = raw.match(/^(?:\[)?(MM-[A-Z]+-\d+)(?:\])?\s*[·:\-]\s*(.+)$/);
  if (prefixed) {
    const cleanMsg = sanitizeUserErrorText(prefixed[2].trim(), fallbackMessage);
    return {
      code: prefixed[1],
      message: cleanMsg,
      display: formatCodeLine(prefixed[1], cleanMsg),
    };
  }

  const lower = raw.toLowerCase();

  if (lower.includes('auth/popup-closed-by-user')) {
    return {
      code: 'MM-AUTH-001',
      message: 'Sign-in was cancelled before completion.',
      display: 'MM-AUTH-001 · Sign-in was cancelled before completion.',
    };
  }
  if (lower.includes('auth/popup-blocked')) {
    return {
      code: 'MM-AUTH-002',
      message: 'Sign-in window was blocked by your browser. Allow popups and try again.',
      display: 'MM-AUTH-002 · Sign-in window was blocked by your browser. Allow popups and try again.',
    };
  }
  if (lower.includes('auth/unauthorized-domain')) {
    return {
      code: 'MM-AUTH-403',
      message: 'Sign-in is unavailable from this domain. Please use mintmarket.org.',
      display: 'MM-AUTH-403 · Sign-in is unavailable from this domain. Please use mintmarket.org.',
    };
  }
  if (
    lower.includes('auth/user-not-found') ||
    lower.includes('auth/wrong-password') ||
    lower.includes('auth/invalid-credential')
  ) {
    return {
      code: 'MM-AUTH-401',
      message: 'Incorrect email or password.',
      display: 'MM-AUTH-401 · Incorrect email or password.',
    };
  }
  if (lower.includes('auth/email-already-in-use')) {
    return {
      code: 'MM-AUTH-409',
      message: 'This email is already registered. Sign in instead.',
      display: 'MM-AUTH-409 · This email is already registered. Sign in instead.',
    };
  }
  if (lower.includes('user rejected') || lower.includes('rejected the request')) {
    return {
      code: 'MM-WAL-400',
      message: 'Wallet approval was declined.',
      display: 'MM-WAL-400 · Wallet approval was declined.',
    };
  }
  if (lower.includes('connect a solana') || lower.includes('wallet does not support')) {
    return {
      code: 'MM-WAL-400',
      message: 'Connect a compatible Solana wallet to continue.',
      display: 'MM-WAL-400 · Connect a compatible Solana wallet to continue.',
    };
  }
  if (lower.includes('insufficient sol balance')) {
    const cleanBalanceMsg = sanitizeUserErrorText(raw, 'Insufficient SOL balance.');
    return {
      code: 'MM-WAL-402',
      message: cleanBalanceMsg,
      display: formatCodeLine('MM-WAL-402', cleanBalanceMsg),
    };
  }
  if (
    lower.includes('duplicate') ||
    lower.includes('already been minted') ||
    lower.includes('already exists') ||
    lower.includes('already claimed')
  ) {
    return {
      code: 'MM-DUP-409',
      message: 'This 1-of-1 artwork already exists on Mint Market.',
      display: 'MM-DUP-409 · This 1-of-1 artwork already exists on Mint Market.',
    };
  }
  if (
    lower.includes('staging') ||
    lower.includes('cloudflare r2') ||
    lower.includes('mediaobjectkey') ||
    lower.includes('cidv1') ||
    lower.includes('archival failed')
  ) {
    return {
      code: 'MM-MED-404',
      message: 'Artwork file is unavailable. Please re-upload your artwork and try again.',
      display: 'MM-MED-404 · Artwork file is unavailable. Please re-upload your artwork and try again.',
    };
  }
  if (lower.includes('sha-256') || lower.includes('sha256')) {
    return {
      code: 'MM-MED-400',
      message: 'Upload a verified PNG, JPG, or SVG artwork before continuing.',
      display: 'MM-MED-400 · Upload a verified PNG, JPG, or SVG artwork before continuing.',
    };
  }
  if (lower.includes('beneficiary') || lower.includes('on-curve')) {
    return {
      code: 'MM-FRM-004',
      message: 'Enter a valid Solana wallet address.',
      display: 'MM-FRM-004 · Enter a valid Solana wallet address.',
    };
  }
  if (lower.includes('simulation failed') || lower.includes('instructionerror')) {
    return {
      code: 'MM-TX-422',
      message: 'Transaction check failed. Verify your SOL balance and try again.',
      display: 'MM-TX-422 · Transaction check failed. Verify your SOL balance and try again.',
    };
  }
  if (
    lower.includes('rpc http') ||
    lower.includes('rpc error') ||
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('helius')
  ) {
    return {
      code: 'MM-NET-503',
      message: 'Network request failed. Check your connection and try again.',
      display: 'MM-NET-503 · Network request failed. Check your connection and try again.',
    };
  }

  const sanitized = sanitizeUserErrorText(raw, fallbackMessage);
  return {
    code: fallbackCode,
    message: sanitized,
    display: formatCodeLine(fallbackCode, sanitized),
  };
}

function sanitizeUserErrorText(raw: string, fallbackMessage: string): string {
  const cleaned = raw
    .replace(/\(price \+ network\/Helius\/Core\/Marker overhead\)/gi, '(including network and minting fees)')
    .replace(/total atomic budget/gi, 'total required')
    .replace(/\bMainnet-Beta\b/gi, 'Solana')
    .replace(/\bCloudflare R2\b|\bR2\b/gi, 'storage')
    .replace(/\bCIDv1\b/gi, 'record')
    .replace(/\bEd25519\b/gi, 'listing')
    .replace(/\bHelius\b/gi, 'network')
    .replace(/\bSIWS\b/gi, 'wallet verification')
    .trim();

  if (!cleaned || /gzip|marker|cosign|program\b/i.test(cleaned)) {
    return fallbackMessage;
  }
  return cleaned;
}
