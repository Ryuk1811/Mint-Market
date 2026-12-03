import { LinkExternalIcon } from '@primer/octicons-react';
import { getSolanaExplorerAddressUrl, getSolanaExplorerTxUrl } from '../lib/heliusClient';
import type { AtomicEventEntry, AtomicEventStage } from '../types/marketplace';
import { formatSol, truncateAddress } from '../utils/marketplaceLogic';

interface AtomicEventsPanelProps {
  events: readonly AtomicEventEntry[];
  title?: string;
}

function stageLabel(stage: AtomicEventStage): string {
  switch (stage) {
    case 'preparing':
      return 'Preparing';
    case 'locking':
      return 'Locking State';
    case 'simulating':
      return 'Helius Simulating';
    case 'signing':
      return 'Awaiting Wallet';
    case 'broadcasting':
      return 'Broadcasting';
    case 'confirming':
      return 'Confirming';
    case 'committed':
      return 'Committed';
    case 'rolled_back':
      return 'Rolled Back';
  }
}

function kindLabel(kind: AtomicEventEntry['kind']): string {
  switch (kind) {
    case 'LAZY_LIST':
      return 'Lazy Voucher';
    case 'ATOMIC_BUY_MINT':
      return 'Atomic Buy & Mint';
    case 'SELF_MINT':
      return 'Self Mint';
    case 'SIWS_VERIFY':
      return 'SIWS Auth';
    case 'CANCEL_LISTING':
      return 'Cancel Listing';
  }
}

export function AtomicEventsPanel({
  events,
  title = 'Atomic Event Stream',
}: AtomicEventsPanelProps) {
  return (
    <section
      aria-label={title}
      data-testid="atomic-events-panel"
      className="mm-glass-card rounded-2xl p-5 space-y-3.5"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-heading text-sm font-bold text-[#1F1916]">{title}</h2>
        <span className="font-heading text-xs text-[#D81B80] font-semibold tabular-nums">
          {events.length} events
        </span>
      </div>

      {events.length === 0 ? (
        <div className="mm-glass-well rounded-xl px-4 py-5 font-body text-xs text-[#4B4039]">
          No atomic events recorded in this session yet. List a lazy-mint voucher, execute an
          atomic Buy &amp; Mint, self-mint an asset, or verify SIWS to inspect live Mainnet-Beta
          stage transitions.
        </div>
      ) : (
        <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
          {events.map((ev) => {
            const isCommitted = ev.stage === 'committed';
            const isRolledBack = ev.stage === 'rolled_back';

            return (
              <div
                key={ev.id}
                className="mm-glass-well rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 font-heading text-xs">
                    <span
                      className={`font-bold ${
                        isCommitted
                          ? 'text-[#1F1916]'
                          : isRolledBack
                            ? 'text-[#D81B80]'
                            : 'text-[#D81B80]'
                      }`}
                    >
                      {kindLabel(ev.kind)}
                    </span>
                    <span className="text-[#6C5E54]" aria-hidden="true">
                      ·
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md font-heading text-[11px] font-semibold ${
                        isCommitted
                          ? 'bg-[#98E2C6]/65 text-[#1F1916]'
                          : isRolledBack
                            ? 'bg-[#D81B80]/15 text-[#D81B80]'
                            : 'bg-[#E8D8C3]/80 text-[#1F1916]'
                      }`}
                    >
                      {stageLabel(ev.stage)}
                    </span>
                    <span className="text-[#6C5E54]" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-[#4B4039] tabular-nums">{ev.timestampLabel}</span>
                  </div>

                  <div className="font-heading text-xs font-bold text-[#1F1916] truncate">
                    {ev.editionTitle}{' '}
                    <span className="font-normal text-[#6C5E54]">({ev.editionCode})</span>
                  </div>
                  <p className="font-body text-xs text-[#4B4039] leading-snug">{ev.detail}</p>
                </div>

                <div className="flex flex-col items-end gap-1 shrink-0">
                  <span className="font-heading text-xs font-bold text-[#1F1916] tabular-nums">
                    {ev.amountSol > 0 ? formatSol(ev.amountSol, 3) : '0.00 SOL'}
                  </span>

                  <div className="flex items-center gap-2 font-heading text-[11px]">
                    {ev.txSignature && (
                      <a
                        href={getSolanaExplorerTxUrl(ev.txSignature)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[#D81B80] hover:underline"
                      >
                        <span>Tx {truncateAddress(ev.txSignature, 4, 4)}</span>
                        <LinkExternalIcon size={11} />
                      </a>
                    )}
                    {ev.assetAddress && (
                      <a
                        href={getSolanaExplorerAddressUrl(ev.assetAddress)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[#1F1916] hover:underline"
                      >
                        <span>Asset {truncateAddress(ev.assetAddress, 4, 4)}</span>
                        <LinkExternalIcon size={11} />
                      </a>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
