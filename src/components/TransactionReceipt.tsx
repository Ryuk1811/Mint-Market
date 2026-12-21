/** @license SPDX-License-Identifier: Apache-2.0 */

/**
 * TransactionReceipt — commercial-grade transaction record.
 *
 * Presentational layer over an AtomicEventEntry. Deliberately shows only what a
 * collector needs (what happened, how much, when, and a verifiable receipt
 * link) and nothing that reads like internal pipeline output.
 *
 * Internal stage-machine vocabulary (preparing / locking / simulating /
 * broadcasting / rolled_back), raw detail strings, lamport figures, fee splits,
 * raw wallet addresses and network chips are intentionally NOT rendered here.
 */

import { Check, Copy, ExternalLink, X } from 'lucide-react';
import { ExplorerButtonGroup } from './ExplorerButtonGroup';
import { MINT_MARKET_LOGO_SRC } from './BrandIdentity';
import type { AtomicEventEntry } from '../types/marketplace';
import { formatSol } from '../utils/marketplaceLogic';

interface TransactionReceiptProps {
  event: AtomicEventEntry;
}

/**
 * Commercial-facing title per action. Anything without a curated label is
 * described generically rather than surfacing an internal enum name.
 */
const ACTION_TITLES: Partial<Record<AtomicEventEntry['kind'], string>> = {
  LAZY_LIST: 'Listing published',
  ATOMIC_BUY_MINT: 'Artwork acquired',
  SELF_MINT: 'Artwork minted',
  SIWS_VERIFY: 'Wallet verified',
  CANCEL_LISTING: 'Listing cancelled',
};

/** Whether the event represents money moving, and in which direction. */
type FlowKind = 'in' | 'out' | 'none';

function resolveFlow(event: AtomicEventEntry): FlowKind {
  if (event.kind === 'SELF_MINT') return 'in';
  if (event.kind === 'ATOMIC_BUY_MINT') return 'out';
  return 'none';
}

/** In-flight stages are collapsed to a single "In progress" state. */
function isSettled(stage: AtomicEventEntry['stage']): boolean {
  return stage === 'committed' || stage === 'rolled_back';
}

function formatRelativeTime(iso?: string, fallback?: string): string {
  if (!iso) return fallback || '';
  const then = Date.parse(iso);
  if (!Number.isFinite(then)) return fallback || '';

  const seconds = Math.round((Date.now() - then) / 1000);
  if (seconds < 45) return 'Just now';
  if (seconds < 3600) return `${Math.max(1, Math.round(seconds / 60))}m ago`;
  if (seconds < 86400) return `${Math.round(seconds / 3600)}h ago`;
  if (seconds < 604800) return `${Math.round(seconds / 86400)}d ago`;
  return new Date(then).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function TransactionReceipt({ event }: TransactionReceiptProps) {
  const settled = isSettled(event.stage);
  const succeeded = settled && event.stage === 'committed';
  const failed = settled && event.stage === 'rolled_back';
  const flow = resolveFlow(event);
  const title = ACTION_TITLES[event.kind] ?? 'Transaction';
  const hasAmount = Number.isFinite(event.amountSol) && event.amountSol > 0;
  const when = formatRelativeTime(event.timestampIso, event.timestampLabel);
  const canCopySignature = Boolean(event.txSignature);
  const canOpenReceipt = Boolean(event.txSignature);

  return (
    <div
      data-testid={`transaction-receipt-${event.id}`}
      className="rounded-xl bg-[#F1E5D5]/55 border border-[#FFF8EE]/75 p-4 flex items-start gap-3.5"
    >
      {/* ── Status glyph ─────────────────────────────────────────────── */}
      <span
        aria-hidden="true"
        className={`mt-0.5 w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
          succeeded
            ? 'bg-[#98E2C6]/60 text-[#0E6B4A]'
            : failed
              ? 'bg-[#D81B80]/12 text-[#D81B80]'
              : 'bg-[#E8D8C3]/70 text-[#6C5E54]'
        }`}
      >
        {succeeded ? (
          <Check size={16} />
        ) : failed ? (
          <X size={16} />
        ) : (
          <img
            src={MINT_MARKET_LOGO_SRC}
            alt=""
            width={20}
            height={20}
            className="rounded-full"
            decoding="async"
          />
        )}
      </span>

      {/* ── Identity ─────────────────────────────────────────────────── */}
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="font-heading text-[13px] font-bold text-[#1F1916] leading-snug">
          {title}
        </p>

        {event.editionTitle && (
          <p className="font-body text-[12px] text-[#4B4039] truncate">
            {event.editionTitle}
          </p>
        )}

        <p className="font-heading text-[11px] text-[#6C5E54]">
          {when}
          {event.editionCode ? ` · ${event.editionCode}` : ''}
        </p>

        {/* Failure reason is shown plainly, without internal codes. */}
        {failed && event.detail && (
          <p className="font-body text-[11px] text-[#B0196E] leading-relaxed pt-1">
            {event.detail}
          </p>
        )}
      </div>

      {/* ── Amount + verification ────────────────────────────────────── */}
      <div className="flex flex-col items-end gap-1.5 shrink-0">
        {hasAmount && (
          <span
            className={`font-heading text-[13px] font-bold tabular-nums whitespace-nowrap ${
              flow === 'out' ? 'text-[#1F1916]' : 'text-[#0E6B4A]'
            }`}
          >
            {flow === 'out' ? '−' : flow === 'in' ? '+' : ''}
            {formatSol(event.amountSol, event.amountSol < 0.1 ? 4 : 2)} SOL
          </span>
        )}

        <div className="flex items-center gap-1">
          {canOpenReceipt && (
            <>
              <ExplorerButtonGroup
                type="tx"
                target={event.txSignature!}
                variant="compact"
                titlePrefix="View receipt on"
              />
              <button
                type="button"
                onClick={() => void navigator.clipboard.writeText(event.txSignature ?? '')}
                title="Copy transaction ID"
                aria-label="Copy transaction ID"
                className="p-1.5 rounded-md text-[#6C5E54] hover:bg-[#E8D8C3]/60 hover:text-[#1F1916] transition-colors"
              >
                <Copy size={12} aria-hidden="true" />
              </button>
            </>
          )}
          {!canOpenReceipt && !canCopySignature && (
            <span className="inline-flex items-center gap-1 font-heading text-[10px] text-[#6C5E54]">
              <ExternalLink size={10} aria-hidden="true" />
              On-chain record pending
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

/** Backwards-compatible alias for the previous component name. */
export const AtomicEventBlock = TransactionReceipt;
