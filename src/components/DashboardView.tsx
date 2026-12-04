import { useCallback, useEffect, useMemo, useState } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import { Meter } from '@adobe/react-spectrum';
import { PHeading } from '@porsche-design-system/components-react';
import { ProgressBar } from '@primer/react';
import {
  AlertIcon,
  ArrowUpRightIcon,
  CheckCircleIcon,
  DatabaseIcon,
  EyeIcon,
  LinkExternalIcon,
  PlusIcon,
  ShieldCheckIcon,
  SyncIcon,
  TrashIcon,
} from '@primer/octicons-react';
import type { User } from '../lib/firebaseClient';
import {
  verifyListingsParity,
  type ListingParityItemCheck,
  type R2BucketUsageReport,
} from '../lib/firestoreLedger';
import { getSolanaExplorerAddressUrl, getSolanaExplorerTxUrl } from '../lib/heliusClient';
import { formatBytesCompact } from '../lib/mediaValidation';
import { getNftTypeMeta } from '../lib/nftTypes';
import type {
  ActivityEntry,
  AtomicEventEntry,
  MarketplaceEdition,
  NavTabId,
  NftType,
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
  currentUser: User | null;
  creatorListings: readonly MarketplaceEdition[];
  onInspectEdition: (edition: MarketplaceEdition) => void;
  onNavigate: (tab: NavTabId) => void;
  onAtomicEvent: (event: AtomicEventEntry) => void;
  onCancelListing: (edition: MarketplaceEdition) => Promise<void>;
  onRequireSignIn: () => void;
}

export function DashboardView({
  holdings,
  activity,
  atomicEvents,
  currentUser,
  creatorListings,
  onInspectEdition,
  onNavigate,
  onAtomicEvent,
  onCancelListing,
  onRequireSignIn,
}: DashboardViewProps) {
  const { connected } = useWallet();
  const { coreAssets, assetsLoading, dasSupported } = useSolanaSession();
  const [eventsExpanded, setEventsExpanded] = useState(true);
  const [bucketUsage, setBucketUsage] = useState<R2BucketUsageReport | null>(null);
  const [parityChecks, setParityChecks] = useState<Map<string, ListingParityItemCheck>>(
    () => new Map()
  );
  const [parityLoading, setParityLoading] = useState(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [parityError, setParityError] = useState('');

  const refreshParity = useCallback(async () => {
    setParityLoading(true);
    setParityError('');
    try {
      if (currentUser && creatorListings.length > 0) {
        const res = await verifyListingsParity(creatorListings);
        setParityChecks(res.checks);
        if (res.bucket) {
          setBucketUsage(res.bucket);
          return;
        }
      } else {
        setParityChecks(new Map());
      }

      const resp = await fetch('/api/storage');
      if (resp.ok) {
        const usage = (await resp.json()) as R2BucketUsageReport;
        if (usage?.bucket) {
          setBucketUsage(usage);
        }
      }
    } catch (err) {
      setParityError(err instanceof Error ? err.message : 'Could not verify R2 parity.');
    } finally {
      setParityLoading(false);
    }
  }, [currentUser, creatorListings]);

  useEffect(() => {
    void refreshParity();
  }, [refreshParity]);

  const handleCancelClick = async (edition: MarketplaceEdition) => {
    setCancellingId(edition.id);
    setParityError('');
    try {
      await onCancelListing(edition);
      await refreshParity();
    } catch (err) {
      setParityError(
        err instanceof Error ? err.message : 'Failed to cancel and purge listing from R2.'
      );
    } finally {
      setCancellingId(null);
    }
  };

  const summary = useMemo(
    () => computeDashboardMetrics(holdings, activity),
    [holdings, activity]
  );

  const typeBreakdown = useMemo(() => {
    const counts = new Map<NftType, number>();
    holdings.forEach((item) => {
      counts.set(item.nftType, (counts.get(item.nftType) ?? 0) + item.priceSol);
    });
    const total = summary.portfolioValueSol || 1;
    return Array.from(counts.entries()).map(([nftType, value]) => ({
      nftType,
      meta: getNftTypeMeta(nftType),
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
          <span>New 1-of-1 Mint</span>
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
            1-of-1s Held {connected && dasSupported ? '· Core Assets' : ''}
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
          <span className="font-heading text-xs text-[#4B4039]">Avg Curation Score</span>
          <div className="font-heading text-2xl font-bold text-[#1F1916] tabular-nums">
            {summary.avgCuratorScore} / 100
          </div>
          <ProgressBar progress={summary.avgCuratorScore} aria-label="Average Curation Score" />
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

      {/* Tier 1.5: Creator 3-Way Parity & Cloudflare R2 Purge Controls */}
      <section
        aria-label="Creator Mint Market Listings and R2 Parity"
        data-testid="dashboard-creator-parity"
        className="mm-glass-card rounded-2xl p-6 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <DatabaseIcon size={16} />
              <h2 className="font-heading text-base font-bold text-[#1F1916]">
                My Mint Market Listings &amp; Cloudflare R2 Parity
              </h2>
            </div>
            <p className="font-body text-xs text-[#4B4039]">
              Active 1-of-1 artwork &amp; metadata stay compressed in Cloudflare R2 and automatically purge on sale or creator cancellation while preserving the Solana Origin Pointer.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {bucketUsage && (
              <div className="px-3 py-1.5 rounded-lg bg-[#98E2C6]/45 border border-[#FFF8EE]/75 font-heading text-[11px] font-semibold text-[#1F1916] tabular-nums">
                R2: {bucketUsage.bucket} &middot; {formatBytesCompact(bucketUsage.usedBytes)} / 10.00 GB &middot;{' '}
                {bucketUsage.objectCount} obj
              </div>
            )}
            <button
              type="button"
              disabled={parityLoading}
              onClick={() => void refreshParity()}
              data-testid="dashboard-verify-parity-btn"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1F1916] text-[#FFF9FB] font-heading text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              <SyncIcon size={13} />
              <span>{parityLoading ? 'Verifying...' : 'Verify 3-Way Parity'}</span>
            </button>
          </div>
        </div>

        {bucketUsage && (
          <div className="max-w-md">
            <Meter
              aria-label="Cloudflare R2 Free Tier Usage"
              label={`Cloudflare R2 Free Tier (${bucketUsage.mode === 'unconfigured' ? 'Not Configured' : bucketUsage.bucket})`}
              value={Math.min(
                100,
                Number(((bucketUsage.usedBytes / Math.max(1, bucketUsage.capacityBytes)) * 100).toFixed(4))
              )}
              variant="positive"
              width="100%"
            />
          </div>
        )}

        {parityError && (
          <div
            role="alert"
            className="rounded-xl px-4 py-2.5 border border-[#D81B80]/40 bg-[#D81B80]/10 font-body text-xs text-[#1F1916]"
          >
            {parityError}
          </div>
        )}

        {!currentUser ? (
          <div className="mm-glass-well rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="font-heading text-xs font-bold text-[#1F1916]">
                Account Sign-In Required for 3-Way Parity
              </div>
              <p className="font-body text-xs text-[#4B4039]">
                Sign in with your Mint Market account to inspect R2 compression savings, verify live HEAD parity, and cancel or purge active listings.
              </p>
            </div>
            <button
              type="button"
              onClick={onRequireSignIn}
              data-testid="dashboard-signin-parity-btn"
              className="px-4 py-2 rounded-xl bg-[#D81B80] text-[#FFF9FB] font-heading text-xs font-semibold cursor-pointer shadow-sm"
            >
              Sign In to Manage Listings
            </button>
          </div>
        ) : creatorListings.length === 0 ? (
          <div className="mm-glass-well rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
            <p className="font-body text-xs text-[#4B4039]">
              No Mint Market listings created by this account yet.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('mint-machine')}
              className="px-4 py-2 rounded-xl bg-[#D81B80] text-[#FFF9FB] font-heading text-xs font-semibold cursor-pointer"
            >
              Create 1-of-1 Listing
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#1F1916]/12 font-heading text-xs text-[#4B4039]">
                  <th className="py-3 pr-4 font-semibold">Listing</th>
                  <th className="py-3 pr-4 font-semibold">Compression</th>
                  <th className="py-3 pr-4 font-semibold">Storage State</th>
                  <th className="py-3 pr-4 font-semibold">3-Way Parity</th>
                  <th className="py-3 pr-4 font-semibold text-right">Price</th>
                  <th className="py-3 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1F1916]/8 font-body text-xs">
                {creatorListings.map((item) => {
                  const typeMeta = getNftTypeMeta(item.nftType);
                  const parity = parityChecks.get(item.id);
                  const isActive = item.status === 'listed' || item.status === 'settling';
                  const isPurged = item.status === 'minted' || item.status === 'cancelled';

                  const parityLabel = parity
                    ? parity.parityStatus === 'synced'
                      ? 'Synced (R2 + Index + Auth)'
                      : parity.parityStatus === 'purged'
                        ? 'Purged (R2 404 Verified)'
                        : 'Drift Detected'
                    : isActive
                      ? 'Pending Check'
                      : 'Purged';

                  return (
                    <tr key={item.id} className="hover:bg-[#98E2C6]/15 transition-colors">
                      <td className="py-3 pr-4">
                        <div className="flex items-center gap-3">
                          {item.status === 'listed' ? (
                            <img
                              src={item.imageUrl}
                              alt={item.title}
                              referrerPolicy="no-referrer"
                              className="w-9 h-9 rounded-lg object-cover border border-[#FFF8EE]/65 shrink-0"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-lg bg-[#E8D8C3]/70 border border-[#FFF8EE]/65 flex items-center justify-center font-heading text-[10px] font-bold text-[#4B4039] shrink-0">
                              1/1
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 font-heading font-bold text-[#1F1916]">
                              <span className="text-[#D81B80]">{item.code}</span>
                              <span className="truncate">{item.title}</span>
                            </div>
                            <div className="flex items-center gap-1.5 text-[11px] text-[#4B4039]">
                              <span
                                aria-hidden="true"
                                className="w-2 h-2 rounded-[2px] shrink-0"
                                style={{
                                  backgroundColor: typeMeta.indicatorHex,
                                  border: typeMeta.borderHex ? `1px solid ${typeMeta.borderHex}` : undefined,
                                }}
                              />
                              <span>{typeMeta.label}</span>
                              <span aria-hidden="true">&middot;</span>
                              <span>{item.publishedAtLabel}</span>
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-3 pr-4 font-heading text-[11px] text-[#4B4039] tabular-nums whitespace-nowrap">
                        {typeof item.rawBytes === 'number' && typeof item.storedBytes === 'number'
                          ? `${item.compressionCodec ?? 'none'} · ${formatBytesCompact(item.rawBytes)} -> ${formatBytesCompact(item.storedBytes)} (${item.savingsPercent ?? 0}%)`
                          : 'Stored in R2'}
                      </td>

                      <td className="py-3 pr-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-heading text-[11px] font-semibold border ${
                            item.status === 'minted'
                              ? 'bg-[#98E2C6]/50 border-[#FFF8EE]/75 text-[#1F1916]'
                              : item.status === 'cancelled'
                                ? 'bg-[#E8D8C3]/75 border-[#1F1916]/15 text-[#4B4039]'
                                : 'bg-[#FFF8EE]/80 border-[#1F1916]/15 text-[#1F1916]'
                          }`}
                        >
                          {item.status === 'minted'
                            ? 'Purged · Sold'
                            : item.status === 'cancelled'
                              ? 'Purged · Cancelled'
                              : 'Active in R2'}
                        </span>
                      </td>

                      <td className="py-3 pr-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 font-heading text-[11px] font-semibold ${
                            parity?.parityStatus === 'drift'
                              ? 'text-[#D81B80]'
                              : 'text-[#0F766E]'
                          }`}
                        >
                          {parity?.parityStatus === 'drift' ? (
                            <AlertIcon size={12} />
                          ) : isPurged ? (
                            <ShieldCheckIcon size={12} />
                          ) : (
                            <CheckCircleIcon size={12} />
                          )}
                          <span>{parityLabel}</span>
                        </span>
                      </td>

                      <td className="py-3 pr-4 font-heading text-xs font-bold text-[#1F1916] text-right tabular-nums whitespace-nowrap">
                        {formatSol(item.priceSol, 2)}
                      </td>

                      <td className="py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          {isActive ? (
                            <button
                              type="button"
                              disabled={cancellingId === item.id}
                              onClick={() => void handleCancelClick(item)}
                              data-testid={`cancel-purge-${item.id}`}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D81B80] text-[#FFF9FB] font-heading text-[11px] font-semibold cursor-pointer hover:brightness-105 disabled:opacity-60"
                            >
                              <TrashIcon size={12} />
                              <span>
                                {cancellingId === item.id ? 'Purging R2...' : 'Cancel & Purge'}
                              </span>
                            </button>
                          ) : (
                            <>
                              <a
                                href={`/api/metadata?id=${encodeURIComponent(item.id)}`}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#98E2C6]/45 text-[#1F1916] font-heading text-[11px] font-semibold hover:underline"
                              >
                                <span>Origin Pointer</span>
                                <LinkExternalIcon size={11} />
                              </a>
                              {item.mintTxSignature && (
                                <a
                                  href={getSolanaExplorerTxUrl(item.mintTxSignature)}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 font-heading text-[11px] font-semibold text-[#D81B80] hover:underline"
                                >
                                  <span>Tx</span>
                                  <LinkExternalIcon size={11} />
                                </a>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Tier 2: Asymmetric 7/5 Bento Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left 7-col Bento: NFT Type Allocation Breakdown */}
        <div className="lg:col-span-7 mm-glass-card rounded-2xl p-6 flex flex-col justify-between gap-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-heading text-base font-bold text-[#1F1916]">
              Type Allocation ({summary.uniqueTypesCount} Types)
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

          {typeBreakdown.length === 0 ? (
            <p className="font-body text-sm text-[#4B4039] py-6">
              Acquire or mint an NFT to view Type allocation.
            </p>
          ) : (
            <div className="space-y-4">
              {typeBreakdown.map((row) => (
                <div key={row.nftType} className="space-y-1.5">
                  <div className="flex items-center justify-between font-heading text-xs">
                    <span className="inline-flex items-center gap-2 font-semibold text-[#1F1916]">
                      <span
                        aria-hidden="true"
                        className="w-2.5 h-2.5 rounded-[3px] shrink-0"
                        style={{
                          backgroundColor: row.meta.indicatorHex,
                          border: row.meta.borderHex ? `1px solid ${row.meta.borderHex}` : undefined,
                        }}
                      />
                      <span>{row.meta.label}</span>
                    </span>
                    <span className="tabular-nums text-[#4B4039]">
                      {formatSol(row.value, 2)} &middot; {row.percent}%
                    </span>
                  </div>
                  <Meter
                    aria-label={`${row.meta.label} allocation`}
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
            Vault Holdings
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
              Discover 1-of-1s
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#1F1916]/12 font-heading text-xs text-[#4B4039]">
                  <th className="py-3 pr-4 font-semibold">Code</th>
                  <th className="py-3 pr-4 font-semibold">Artwork</th>
                  <th className="py-3 pr-4 font-semibold">Type</th>
                  <th className="py-3 pr-4 font-semibold">Crafted by</th>
                  <th className="py-3 pr-4 font-semibold text-right">State</th>
                  <th className="py-3 pr-4 font-semibold text-right">Valuation</th>
                  <th className="py-3 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1F1916]/8 font-body text-sm">
                {holdings.map((item) => {
                  const typeMeta = getNftTypeMeta(item.nftType);
                  return (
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
                      <td className="py-3 pr-4 text-xs text-[#1F1916] whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 font-heading">
                          <span
                            aria-hidden="true"
                            className="w-2 h-2 rounded-[2px] shrink-0"
                            style={{
                              backgroundColor: typeMeta.indicatorHex,
                              border: typeMeta.borderHex ? `1px solid ${typeMeta.borderHex}` : undefined,
                            }}
                          />
                          <span>{typeMeta.label}</span>
                        </span>
                      </td>
                      <td className="py-3 pr-4 text-xs text-[#4B4039] whitespace-nowrap">
                        {item.craftedBy}
                      </td>
                      <td className="py-3 pr-4 font-heading text-xs text-[#4B4039] text-right whitespace-nowrap">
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
                          '1-of-1 Vault'
                        )}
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
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
