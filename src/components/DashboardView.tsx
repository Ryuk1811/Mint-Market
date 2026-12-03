import { useMemo, useState } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import { Meter } from '@adobe/react-spectrum';
import { PHeading } from '@porsche-design-system/components-react';
import { ProgressBar } from '@primer/react';
import {
  ArrowUpRightIcon,
  EyeIcon,
  LinkExternalIcon,
  PlusIcon,
} from '@primer/octicons-react';
import { getSolanaExplorerAddressUrl, getSolanaExplorerTxUrl } from '../lib/heliusClient';
import type {
  ActivityEntry,
  AtomicEventEntry,
  MarketplaceEdition,
  NavTabId,
} from '../types/marketplace';
import {
  computeDashboardMetrics,
  formatSol,
  truncateAddress,
} from '../utils/marketplaceLogic';
import { AtomicEventsPanel } from './AtomicEventsPanel';
import { ScopedWalletBar } from './ScopedWalletBar';
import { useSolanaSession } from './SolanaWalletProvider';

interface DashboardViewProps {
  holdings: readonly MarketplaceEdition[];
  activity: readonly ActivityEntry[];
  atomicEvents: readonly AtomicEventEntry[];
  onInspectEdition: (edition: MarketplaceEdition) => void;
  onNavigate: (tab: NavTabId) => void;
  onAtomicEvent: (event: AtomicEventEntry) => void;
}

export function DashboardView({
  holdings,
  activity,
  atomicEvents,
  onInspectEdition,
  onNavigate,
  onAtomicEvent,
}: DashboardViewProps) {
  const { connected } = useWallet();
  const { coreAssets, assetsLoading, dasSupported } = useSolanaSession();
  const [eventsExpanded, setEventsExpanded] = useState(true);

  const summary = useMemo(
    () => computeDashboardMetrics(holdings, activity),
    [holdings, activity]
  );

  const seriesBreakdown = useMemo(() => {
    const counts = new Map<string, number>();
    holdings.forEach((item) => {
      counts.set(item.series, (counts.get(item.series) ?? 0) + item.priceSol);
    });
    const total = summary.portfolioValueSol || 1;
    return Array.from(counts.entries()).map(([series, value]) => ({
      series,
      value,
      percent: Math.round((value / total) * 100),
    }));
  }, [holdings, summary.portfolioValueSol]);

  return (
    <div className="max-w-[1340px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-20 space-y-6">
      {/* Scoped Solana Mainnet Wallet Connection & Atomic Event Trigger */}
      <ScopedWalletBar
        scopeLabel="Dashboard"
        eventsCount={atomicEvents.length}
        eventsOpen={eventsExpanded}
        onToggleEvents={() => setEventsExpanded((prev) => !prev)}
        onAtomicEvent={onAtomicEvent}
      />

      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <PHeading
          size="x-large"
          tag="h1"
          className="font-heading text-2xl sm:text-3xl font-bold text-[#1F1916]"
        >
          Dashboard
        </PHeading>

        <button
          type="button"
          onClick={() => onNavigate('mint-machine')}
          className="relative overflow-hidden inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#D81B80] text-[#FFF9FB] font-heading text-xs font-semibold cursor-pointer shadow-md"
        >
          <md-ripple></md-ripple>
          <PlusIcon size={14} />
          <span>New Studio Mint</span>
        </button>
      </div>

      {/* Tier 1: 4-Tile Bento KPI Strip (SOL-Only) */}
      <section
        aria-label="Portfolio Metrics"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
      >
        <div className="mm-glass-card rounded-2xl p-5 space-y-2">
          <span className="font-heading text-xs text-[#4B4039]">Portfolio Valuation</span>
          <div
            data-testid="dashboard-portfolio-value"
            className="font-heading text-2xl font-bold text-[#D81B80] tabular-nums"
          >
            {formatSol(summary.portfolioValueSol, 2)}
          </div>
        </div>

        <div className="mm-glass-mint rounded-2xl p-5 space-y-2">
          <span className="font-heading text-xs text-[#4B4039]">
            Editions Held {connected && dasSupported ? '· Core Assets' : ''}
          </span>
          <div
            data-testid="dashboard-editions-count"
            className="font-heading text-2xl font-bold text-[#1F1916] tabular-nums"
          >
            {summary.editionsHeld}
            {connected && dasSupported ? ` · ${coreAssets.length}` : ''}
          </div>
        </div>

        <div className="mm-glass-card rounded-2xl p-5 space-y-2">
          <span className="font-heading text-xs text-[#4B4039]">Average Resonance</span>
          <div className="font-heading text-2xl font-bold text-[#1F1916] tabular-nums">
            {summary.avgResonance} / 100
          </div>
          <ProgressBar progress={summary.avgResonance} aria-label="Average Resonance" />
        </div>

        <div className="mm-glass-card rounded-2xl p-5 space-y-2">
          <span className="font-heading text-xs text-[#4B4039]">Recent Activity Volume</span>
          <div className="font-heading text-2xl font-bold text-[#1F1916] tabular-nums">
            {formatSol(summary.recentVolumeSol, 2)}
          </div>
        </div>
      </section>

      {/* Atomic Event Ledger (Collapsible via Wallet Bar) */}
      {eventsExpanded && (
        <AtomicEventsPanel
          events={atomicEvents}
          title="Atomic Event Ledger"
        />
      )}

      {/* Tier 2: Asymmetric 7/5 Bento Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left 7-col Bento: Allocation Breakdown */}
        <div className="lg:col-span-7 mm-glass-card rounded-2xl p-6 flex flex-col justify-between gap-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-heading text-base font-bold text-[#1F1916]">
              Series Allocation
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('mint-market')}
              className="font-heading text-xs font-semibold text-[#D81B80] inline-flex items-center gap-1 cursor-pointer hover:underline"
            >
              <span>Explore Market</span>
              <ArrowUpRightIcon size={13} />
            </button>
          </div>

          {seriesBreakdown.length === 0 ? (
            <p className="font-body text-sm text-[#4B4039] py-6">
              Acquire or mint an edition to view allocation.
            </p>
          ) : (
            <div className="space-y-4">
              {seriesBreakdown.map((row) => (
                <div key={row.series} className="space-y-1.5">
                  <div className="flex items-center justify-between font-heading text-xs">
                    <span className="font-semibold text-[#1F1916]">{row.series}</span>
                    <span className="tabular-nums text-[#4B4039]">
                      {formatSol(row.value, 2)} · {row.percent}%
                    </span>
                  </div>
                  <Meter
                    aria-label={`${row.series} allocation`}
                    value={row.percent}
                    variant="positive"
                    width="100%"
                  />
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right 5-col Bento: Live Activity Feed */}
        <div className="lg:col-span-5 mm-glass-card rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-heading text-base font-bold text-[#1F1916]">
              Activity Feed
            </h2>
            <span className="font-heading text-xs text-[#D81B80] font-semibold tabular-nums">
              {activity.length}
            </span>
          </div>

          <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
            {activity.map((entry) => (
              <div
                key={entry.id}
                className="mm-glass-well rounded-xl px-4 py-3 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 font-heading text-xs">
                    <span className="text-[#D81B80] font-bold">{entry.action}</span>
                    <span className="text-[#6C5E54]">{entry.editionCode}</span>
                  </div>
                  <div className="font-body text-xs font-medium text-[#1F1916] truncate mt-0.5">
                    {entry.editionTitle}
                  </div>
                  <div className="flex items-center gap-2 font-body text-[11px] text-[#6C5E54]">
                    <span>{entry.timestampLabel}</span>
                    {entry.txSignature && (
                      <a
                        href={getSolanaExplorerTxUrl(entry.txSignature)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-0.5 text-[#D81B80] hover:underline font-heading"
                      >
                        <span>Tx</span>
                        <LinkExternalIcon size={10} />
                      </a>
                    )}
                  </div>
                </div>
                <span className="font-heading text-xs font-bold text-[#1F1916] tabular-nums shrink-0">
                  {formatSol(entry.amountSol, 2)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Tier 3: Live On-Chain Metaplex Core Assets (Helius DAS) */}
      <section className="mm-glass-card rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-heading text-base font-bold text-[#1F1916]">
            On-Chain Mainnet Wallet Assets (Helius DAS)
          </h2>
          <span className="font-heading text-xs text-[#4B4039]">
            {connected
              ? assetsLoading
                ? 'Syncing DAS...'
                : dasSupported
                  ? `${coreAssets.length} assets indexed`
                  : 'Connect Helius RPC for live DAS asset indexing'
              : 'Connect wallet above to inspect live Mainnet Core holdings'}
          </span>
        </div>

        {connected && dasSupported && coreAssets.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {coreAssets.slice(0, 8).map((asset) => (
              <div
                key={asset.id}
                className="mm-glass-well rounded-xl p-3.5 space-y-2 flex flex-col justify-between"
              >
                <div className="flex items-center gap-3">
                  {asset.imageUrl ? (
                    <img
                      src={asset.imageUrl}
                      alt={asset.name}
                      referrerPolicy="no-referrer"
                      className="w-11 h-11 rounded-lg object-cover border border-[#FFF8EE]/65 shrink-0"
                    />
                  ) : (
                    <div className="w-11 h-11 rounded-lg bg-[#98E2C6]/45 flex items-center justify-center font-heading text-xs font-bold text-[#1F1916] shrink-0">
                      NFT
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="font-heading text-xs font-bold text-[#1F1916] truncate">
                      {asset.name}
                    </div>
                    <div className="font-heading text-[11px] text-[#6C5E54] truncate">
                      {truncateAddress(asset.id, 5, 5)}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1 border-t border-[#1F1916]/10 font-heading text-[11px]">
                  <span className="text-[#4B4039]">{asset.interfaceType}</span>
                  <a
                    href={getSolanaExplorerAddressUrl(asset.id)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[#D81B80] font-semibold hover:underline"
                  >
                    <span>Explorer</span>
                    <LinkExternalIcon size={11} />
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Tier 4: Full-Width Bento Holdings Ledger */}
      <section className="mm-glass-card rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-heading text-base font-bold text-[#1F1916]">
            Vault Editions
          </h2>
        </div>

        {holdings.length === 0 ? (
          <div className="mm-glass-well rounded-xl p-8 text-center space-y-3">
            <p className="font-body text-sm text-[#4B4039]">Your collector vault is empty.</p>
            <button
              type="button"
              onClick={() => onNavigate('mint-market')}
              className="px-5 py-2 rounded-xl bg-[#D81B80] text-[#FFF9FB] font-heading text-xs font-semibold cursor-pointer"
            >
              Discover Editions
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#1F1916]/12 font-heading text-xs text-[#4B4039]">
                  <th className="py-3 pr-4 font-semibold">Code</th>
                  <th className="py-3 pr-4 font-semibold">Edition</th>
                  <th className="py-3 pr-4 font-semibold">Series</th>
                  <th className="py-3 pr-4 font-semibold">State</th>
                  <th className="py-3 pr-4 font-semibold text-right">Resonance</th>
                  <th className="py-3 pr-4 font-semibold text-right">Valuation</th>
                  <th className="py-3 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1F1916]/8 font-body text-sm">
                {holdings.map((item) => (
                  <tr key={item.id} className="hover:bg-[#98E2C6]/20 transition-colors">
                    <td className="py-3 pr-4 font-heading text-xs font-semibold text-[#D81B80] whitespace-nowrap">
                      {item.code}
                    </td>
                    <td className="py-3 pr-4">
                      <div className="flex items-center gap-3">
                        <img
                          src={item.imageUrl}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          className="w-10 h-10 rounded-lg object-cover border border-[#FFF8EE]/65 shrink-0"
                        />
                        <span className="font-heading text-xs font-bold text-[#1F1916] whitespace-nowrap">
                          {item.title}
                        </span>
                      </div>
                    </td>
                    <td className="py-3 pr-4 text-xs text-[#4B4039] whitespace-nowrap">
                      {item.series}
                    </td>
                    <td className="py-3 pr-4 font-heading text-xs text-[#4B4039] whitespace-nowrap">
                      {item.mintTxSignature ? (
                        <a
                          href={getSolanaExplorerTxUrl(item.mintTxSignature)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[#D81B80] hover:underline"
                        >
                          <span>On-Chain</span>
                          <LinkExternalIcon size={11} />
                        </a>
                      ) : (
                        item.finish
                      )}
                    </td>
                    <td className="py-3 pr-4 font-heading text-xs text-[#1F1916] text-right tabular-nums whitespace-nowrap">
                      {item.resonanceIndex} RS
                    </td>
                    <td className="py-3 pr-4 font-heading text-xs font-bold text-[#1F1916] text-right tabular-nums whitespace-nowrap">
                      {formatSol(item.priceSol, 2)}
                    </td>
                    <td className="py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onInspectEdition(item)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#98E2C6]/55 hover:bg-[#98E2C6]/85 font-heading text-xs font-semibold text-[#1F1916] cursor-pointer transition-colors border border-[#FFF8EE]/60"
                      >
                        <EyeIcon size={12} />
                        <span>Inspect</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
