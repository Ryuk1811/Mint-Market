/** @license SPDX-License-Identifier: Apache-2.0 */

/**
 * AtomicEventBlock — branded, pump.fun-inspired atomic transaction event block.
 *
 * Displays a single atomic event (NFT mint, purchase, listing, cancel, verify)
 * with:
 *   - Mint Market platform branding (logo chip + name)
 *   - Event type classification (NFT Mint badge, not raw dev code)
 *   - Human-readable stage label (Confirmed / Preparing / Rolled Back / etc.)
 *   - Color-coded status badge
 *   - Transaction signature + explorer links + copy buttons
 *   - Asset address + view collectible + copy button
 *   - Prominent SOL amount + fee split (creator 91.9% / platform 8.1% / gas)
 *   - Relative + absolute timestamps
 *   - Devnet flag when applicable
 */

import {
  Check,
  Clock,
  Copy,
  ExternalLink,
  Receipt,
  ShieldCheck,
  Tag,
  Wallet,
} from 'lucide-react';
import { ExplorerButtonGroup } from './ExplorerButtonGroup';
import {
  MINT_MARKET_PLATFORM_NAME,
  MINT_MARKET_LOGO_SRC,
  MINT_MARKET_PUBLIC_LOGO_URL,
} from './BrandIdentity';
import type { AtomicEventEntry } from '../types/marketplace';
import { formatSol, truncateAddress } from '../utils/marketplaceLogic';
import { LAMPORTS_PER_SOL } from '@solana/web3.js';
import { getDevnetMode } from '../lib/devnetState';

interface AtomicEventBlockProps {
  event: AtomicEventEntry;
}

const KIND_LABELS: Record<AtomicEventEntry['kind'], { label: string; color: string }> = {
  LAZY_LIST: { label: 'Listing', color: 'bg-[#E8D8C3]/55 text-[#6C5E54] border-[#1F1916]/15' },
  ATOMIC_BUY_MINT: { label: 'Purchase', color: 'bg-[#D81B80]/12 text-[#D81B80] border-[#D81B80]/30' },
  SELF_MINT: { label: 'NFT Mint', color: 'bg-[#0E8363]/15 text-[#0E8363] border-[#0E8363]/30' },
  SIWS_VERIFY: { label: 'Wallet Verify', color: 'bg-[#1F1916]/55 text-[#1F1916] border-[#1F1916]/15' },
  CANCEL_LISTING: { label: 'Cancelled', color: 'bg-[#D81B80]/10 text-[#D81B80] border-[#D81B80]/30' },
};

const STAGE_LABELS: Record<AtomicEventEntry['stage'], string> = {
  preparing: 'Preparing',
  locking: 'Locking',
  simulating: 'Simulating',
  signing: 'Signing',
  broadcasting: 'Broadcasting',
  confirming: 'Confirming',
  committed: 'Confirmed',
  rolled_back: 'Rolled Back',
};

const STAGE_COLORS: Record<AtomicEventEntry['stage'], string> = {
  preparing: 'text-[#1F1916] bg-[#E8D8C3]/65 border-[#1F1916]/15',
  locking: 'text-[#1F1916] bg-[#E8D8C3]/65 border-[#1F1916]/15',
  simulating: 'text-[#1F1916] bg-[#E8D8C3]/65 border-[#1F1916]/15',
  signing: 'text-[#1F1916] bg-[#E8D8C3]/65 border-[#1F1916]/15',
  broadcasting: 'text-[#1F1916] bg-[#E8D8C3]/65 border-[#1F1916]/15',
  confirming: 'text-[#1F1916] bg-[#E8D8C3]/65 border-[#1F1916]/15',
  committed: 'text-[#16794F] bg-[#98E2C6]/45 border-[#16794F]/25',
  rolled_back: 'text-[#D81B80] bg-[#D81B80]/10 border-[#D81B80]/30',
};

export function AtomicEventBlock({ event }: AtomicEventBlockProps) {
  const devnet = getDevnetMode();
  const kindKey = event.kind ?? 'SELF_MINT';
  const stageKey = event.stage ?? 'committed';
  const kindMeta = KIND_LABELS[kindKey] ?? {
    label: String(kindKey).replace(/_/g, ' '),
    color: 'bg-[#E8D8C3]/55 text-[#6C5E54] border-[#1F1916]/15',
  };
  const stageLabel =
    STAGE_LABELS[stageKey] ??
    String(stageKey).charAt(0).toUpperCase() + String(stageKey).slice(1);
  const stageColor =
    STAGE_COLORS[stageKey] ??
    'text-[#1F1916] bg-[#E8D8C3]/65 border-[#1F1916]/15';

  const isNftMint =
    (event.nftMint ?? false) ||
    event.kind === 'SELF_MINT' ||
    event.kind === 'ATOMIC_BUY_MINT';
  const creatorPayout = event.creatorPayoutLamports ?? 0;
  const platformFee = event.platformFeeLamports ?? 0;
  const gasFee = event.gasFeeLamports ?? 0;
  const totalLamports = event.totalLamports ?? event.lamports;
  const showFeeSplit = event.kind === 'ATOMIC_BUY_MINT';

  return (
    <div
      data-testid={`atomic-event-block-${event.id}`}
      className="rounded-xl bg-[#F1E5D5]/55 border border-[#FFF8EE]/75 p-4 flex flex-wrap items-start justify-between gap-3"
    >
      {/* ── Left: Platform branding + event identity ── */}
      <div className="flex items-start gap-3 min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <img
            src={MINT_MARKET_LOGO_SRC}
            alt="Mint Market"
            width={24}
            height={24}
            className="rounded-full shrink-0"
            decoding="async"
          />
          <span className="font-heading font-bold text-[11px] text-[#1F1916]">
            {MINT_MARKET_PLATFORM_NAME}
          </span>
          {devnet && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#D81B80]/12 text-[#D81B80] text-[10px] font-semibold border border-[#D81B80]/30">
              <Clock size={10} aria-hidden="true" />
              Devnet
            </span>
          )}
        </div>

        <div className="mt-1.5 flex items-center gap-2">
          <span
            className={`px-2 py-0.5 rounded-md border font-heading text-[9px] font-bold uppercase ${kindMeta.color}`}
          >
            {kindMeta.label}
          </span>
          {isNftMint && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#0E8363]/15 text-[#0E8363] text-[10px] font-semibold border border-[#0E8363]/30">
              <Tag size={10} aria-hidden="true" />
              NFT Mint
            </span>
          )}
        </div>

        <div className="mt-1.5 flex items-center justify-between gap-2">
          <span
            className={`px-2 py-0.5 rounded-md border font-heading text-[10px] font-bold uppercase ${stageColor}`}
          >
            {stageLabel}
          </span>
          <span className="font-heading text-[10px] text-[#6C5E54] truncate">
            {event.editionCode} &middot; {event.editionTitle}
          </span>
        </div>

        <p className="mt-1 font-body text-[11px] text-[#4B4039] leading-relaxed">
          {event.detail}
        </p>
      </div>

      {/* ── Right: Transaction data, explorer, amount, timestamp ── */}
      <div className="flex flex-col items-end gap-2 shrink-0 min-w-[150px]">
        {/* Amount + fee split (purchase events only; self-mint shows whole 0.025 SOL) */}
        <div className="flex flex-col items-end gap-0.5">
          <span
            className={`font-heading text-xs font-bold tabular-nums ${
              event.kind === 'SELF_MINT'
                ? 'text-[#16794F]' // incoming NFT mint — green +
                : event.kind === 'ATOMIC_BUY_MINT'
                  ? 'text-[#D81B80]' // outgoing purchase — red -
                  : 'text-[#1F1916]'
            }`}
          >
            {event.kind === 'SELF_MINT' ? '+' : event.kind === 'ATOMIC_BUY_MINT' ? '-' : ''}{formatSol(
              event.amountSol,
              event.amountSol < 0.1 ? 3 : 2
            )}
          </span>
          {showFeeSplit && totalLamports > 0 && (
            <div className="flex items-center gap-1 text-[9px]">
              <ShieldCheck size={9} className="text-[#6C5E54] shrink-0" />
              <span className="text-[#6C5E54]">
                Creator {formatSol(creatorPayout / LAMPORTS_PER_SOL, 2)} SOL · Platform {formatSol(
                  platformFee / LAMPORTS_PER_SOL,
                  2
                )} SOL
              </span>
            </div>
          )}
        </div>

        {/* Transaction signature + explorer + copy */}
        {event.txSignature && (
          <div className="flex items-center gap-1.5 shrink-0">
            <ExplorerButtonGroup
              type="tx"
              target={event.txSignature}
              variant="compact"
              titlePrefix="View receipt on"
            />
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(event.txSignature ?? '');
              }}
              title="Copy transaction signature"
              aria-label="Copy transaction signature"
              className="p-1.5 rounded-md text-[#6C5E54] hover:bg-[#E8D8C3]/50 hover:text-[#1F1916] transition-colors shrink-0"
            >
              <Copy size={12} aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Asset address + explorer + copy */}
        {event.assetAddress && (
          <div className="flex items-center gap-1.5 shrink-0">
            <ExplorerButtonGroup
              type="address"
              target={event.assetAddress}
              variant="compact"
              titlePrefix="View collectible on"
            />
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(event.assetAddress ?? '');
              }}
              title="Copy asset address"
              aria-label="Copy asset address"
              className="p-1.5 rounded-md text-[#6C5E54] hover:bg-[#E8D8C3]/50 hover:text-[#1F1916] transition-colors shrink-0"
            >
              <Copy size={12} aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Timestamp */}
        <span className="font-heading text-[10px] text-[#6C5E54] whitespace-nowrap">
          {event.timestampLabel ||
            (event.timestampIso
              ? new Date(event.timestampIso).toLocaleTimeString()
              : '—')}
        </span>

        {/* Wallet payout address + copy (for purchase/self-mint) */}
        {(event.kind === 'ATOMIC_BUY_MINT' || event.kind === 'SELF_MINT') && event.walletAddress && (
          <div className="flex items-center gap-1.5 shrink-0">
            <Wallet size={11} className="text-[#6C5E54] shrink-0" aria-hidden="true" />
            <span className="font-heading text-[10px] text-[#1F1916] truncate max-w-[120px]">
              {truncateAddress(event.walletAddress, 4, 4)}
            </span>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(event.walletAddress);
              }}
              title="Copy wallet address"
              aria-label="Copy wallet address"
              className="p-1.5 rounded-md text-[#6C5E54] hover:bg-[#E8D8C3]/50 hover:text-[#1F1916] transition-colors shrink-0"
            >
              <Copy size={11} aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
