import { useCallback, useEffect, useMemo, useState } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import { PHeading } from '@porsche-design-system/components-react';
import {
  AlertIcon,
  ArrowUpRightIcon,
  EyeIcon,
  LinkExternalIcon,
  PlusIcon,
  SyncIcon,
  TrashIcon,
} from '@primer/octicons-react';
import { formatAppError, formatCodeLine } from '../lib/errorCodes';
import type { User } from '../lib/firebaseClient';
import {
  verifyListingsParity,
  type ListingParityItemCheck,
} from '../lib/firestoreLedger';
import { getSolanaExplorerAddressUrl, getSolanaExplorerTxUrl } from '../lib/heliusClient';
import { getNftTypeMeta } from '../lib/nftTypes';
import type {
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
import { ScopedWalletBar } from './ScopedWalletBar';
import { useSolanaSession } from './SolanaWalletProvider';

interface DashboardViewProps {
  holdings: readonly MarketplaceEdition[];
  activity: readonly ActivityEntry[];
  currentUser: User | null;
  creatorListings: readonly MarketplaceEdition[];
  onInspectEdition: (edition: MarketplaceEdition) => void;
  onNavigate: (tab: NavTabId) => void;
  onAtomicEvent: (event: AtomicEventEntry) => void;
  onCancelListing: (edition: MarketplaceEdition) => Promise<void>;
  onRequireSignIn: () => void;
}

import type { ActivityEntry } from '../types/marketplace';

export function DashboardView({
  holdings,
  activity,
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
  const [parityChecks, setParityChecks] = useState<Map<string, ListingParityItemCheck>>(
    () => new Map()
  );
  const [refreshingListings, setRefreshingListings] = useState(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [listingsError, setListingsError] = useState('');

  const syncCreatorListings = useCallback(async () => {
    if (!currentUser || creatorListings.length === 0) {
      setParityChecks(new Map());
      return;
    }
    setRefreshingListings(true);
    setListingsError('');
    try {
      const res = await verifyListingsParity(creatorListings);
      setParityChecks(res.checks);
    } catch (err) {
      setListingsError(
        formatAppError(err, 'MM-LST-500', 'Could not refresh your listings.').display
      );
    } finally {
      setRefreshingListings(false);
    }
  }, [currentUser, creatorListings]);

  useEffect(() => {
    void syncCreatorListings();
  }, [syncCreatorListings]);

  const handleCancelClick = async (edition: MarketplaceEdition) => {
    setCancellingId(edition.id);
    setListingsError('');
    try {
      await onCancelListing(edition);
      await syncCreatorListings();
    } catch (err) {
      setListingsError(
        formatAppError(err, 'MM-LST-500', 'Could not cancel this listing.').display
      );
    } finally {
      setCancellingId(null);
    }
  };

  const summary = useMemo(
    () => computeDashboardMetrics(holdings, activity),
    [holdings, activity]
  );

  const activeListingsCount = useMemo(
    () =>
      creatorListings.filter(
        (item) => item.status === 'listed' || item.status === 'settling'
      ).length,
    [creatorListings]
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
      <ScopedWalletBar scopeLabel="Dashboard" onAtomicEvent={onAtomicEvent} />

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
          <span>New Listing</span>
        </button>
      </div>

      {/* Portfolio Summary */}
      <section
        aria-label="Collection Summary"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
      >
        <div className="mm-glass-card rounded-2xl p-5 space-y-2">
          <span className="font-heading text-xs text-[#4B4039]">Collection Value</span>
          <div
            data-testid="dashboard-portfolio-value"
            className="font-heading text-2xl font-bold text-[#D81B80] tabular-nums"
          >
            {formatSol(summary.portfolioValueSol, 2)}
          </div>
        </div>

        <div className="mm-glass-mint rounded-2xl p-5 space-y-2">
          <span className="font-heading text-xs text-[#4B4039]">Artworks Owned</span>
          <div
            data-testid="dashboard-editions-count"
            className="font-heading text-2xl font-bold text-[#1F1916] tabular-nums"
          >
            {summary.editionsHeld}
          </div>
        </div>

        <div className="mm-glass-card rounded-2xl p-5 space-y-2">
          <span className="font-heading text-xs text-[#4B4039]">Active Listings</span>
          <div className="font-heading text-2xl font-bold text-[#1F1916] tabular-nums">
            {activeListingsCount}
          </div>
        </div>

        <div className="mm-glass-card rounded-2xl p-5 space-y-2">
          <span className="font-heading text-xs text-[#4B4039]">Recent Volume</span>
          <div className="font-heading text-2xl font-bold text-[#1F1916] tabular-nums">
            {formatSol(summary.recentVolumeSol, 2)}
          </div>
        </div>
      </section>

      {/* Creator Listings */}
      <section
        aria-label="My Listings"
        data-testid="dashboard-creator-listings"
        className="mm-glass-card rounded-2xl p-6 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-heading text-base font-bold text-[#1F1916]">
            My Listings
          </h2>

          {currentUser && creatorListings.length > 0 && (
            <button
              type="button"
              disabled={refreshingListings}
              onClick={() => void syncCreatorListings()}
              data-testid="dashboard-refresh-listings-btn"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#E8D8C3]/65 hover:bg-[#98E2C6]/45 border border-[#FFF8EE]/65 text-[#1F1916] font-heading text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              <SyncIcon size={13} />
              <span>{refreshingListings ? 'Refreshing...' : 'Refresh'}</span>
            </button>
          )}
        </div>

        {listingsError && (
          <div
            role="alert"
            className="rounded-xl px-4 py-2.5 border border-[#D81B80]/40 bg-[#D81B80]/10 font-body text-xs text-[#D81B80] font-medium"
          >
            {listingsError}
          </div>
        )}

        {!currentUser ? (
          <div className="mm-glass-well rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
            <p className="font-body text-xs text-[#4B4039]">
              Sign in to view and manage your published Mint Market listings.
            </p>
            <button
              type="button"
              onClick={onRequireSignIn}
              data-testid="dashboard-signin-listings-btn"
              className="px-4 py-2 rounded-xl bg-[#D81B80] text-[#FFF9FB] font-heading text-xs font-semibold cursor-pointer shadow-sm"
            >
              Sign In
            </button>
          </div>
        ) : creatorListings.length === 0 ? (
          <div className="mm-glass-well rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
            <p className="font-body text-xs text-[#4B4039]">
              You have not published any listings yet.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('mint-machine')}
              className="px-4 py-2 rounded-xl bg-[#D81B80] text-[#FFF9FB] font-heading text-xs font-semibold cursor-pointer"
            >
              Create Listing
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#1F1916]/12 font-heading text-xs text-[#4B4039]">
                  <th className="py-3 pr-4 font-semibold">Artwork</th>
                  <th className="py-3 pr-4 font-semibold">Status</th>
                  <th className="py-3 pr-4 font-semibold text-right">Price</th>
                  <th className="py-3 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1F1916]/8 font-body text-xs">
                {creatorListings.map((item) => {
                  const typeMeta = getNftTypeMeta(item.nftType);
                  const parity = parityChecks.get(item.id);
                  const isActive = item.status === 'listed' || item.status === 'settling';
                  const hasSyncIssue = parity?.parityStatus === 'drift';

                  const statusLabel =
                    item.status === 'minted'
                      ? 'Sold'
                      : item.status === 'cancelled'
                        ? 'Cancelled'
                        : 'Listed';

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

                      <td className="py-3 pr-4 whitespace-nowrap">
                        <div className="space-y-1">
                          <span
                            className={`inline-flex items-center px-2.5 py-1 rounded-lg font-heading text-[11px] font-semibold border ${
                              item.status === 'minted'
                                ? 'bg-[#98E2C6]/50 border-[#FFF8EE]/75 text-[#1F1916]'
                                : item.status === 'cancelled'
                                  ? 'bg-[#E8D8C3]/75 border-[#1F1916]/15 text-[#4B4039]'
                                  : 'bg-[#FFF8EE]/80 border-[#1F1916]/15 text-[#1F1916]'
                            }`}
                          >
                            {statusLabel}
                          </span>
                          {hasSyncIssue && (
                            <div className="flex items-center gap-1 font-body text-[11px] text-[#D81B80]">
                              <AlertIcon size={11} />
                              <span>{formatCodeLine('MM-LST-409', 'Listing state out of sync')}</span>
                            </div>
                          )}
                        </div>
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
                                {cancellingId === item.id ? 'Cancelling...' : 'Cancel Listing'}
                              </span>
                            </button>
                          ) : (
                            <>
                              {item.status === 'minted' && (
                                <a
                                  href={
                                    item.permanentMetadataUri ||
                                    `/api/metadata?id=${encodeURIComponent(item.id)}`
                                  }
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#98E2C6]/45 text-[#1F1916] font-heading text-[11px] font-semibold hover:underline"
                                >
                                  <span>Metadata</span>
                                  <LinkExternalIcon size={11} />
                                </a>
                              )}
                              {item.mintTxSignature && (
                                <a
                                  href={getSolanaExplorerTxUrl(item.mintTxSignature)}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 font-heading text-[11px] font-semibold text-[#D81B80] hover:underline"
                                >
                                  <span>Transaction</span>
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

      {/* Categories & Activity */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 mm-glass-card rounded-2xl p-6 flex flex-col justify-between gap-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-heading text-base font-bold text-[#1F1916]">
              Collection Categories ({summary.uniqueTypesCount})
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('mint-market')}
              className="font-heading text-xs font-semibold text-[#D81B80] inline-flex items-center gap-1 cursor-pointer hover:underline"
            >
              <span>Browse Market</span>
              <ArrowUpRightIcon size={13} />
            </button>
          </div>

          {typeBreakdown.length === 0 ? (
            <p className="font-body text-sm text-[#4B4039] py-6">
              Collect or mint an artwork to view category distribution.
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
                  <div className="h-2 rounded-md bg-[#E8D8C3]/70 overflow-hidden">
                    <div
                      className="h-full rounded-md bg-[#98E2C6]"
                      style={{ width: `${Math.max(4, row.percent)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 mm-glass-card rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-heading text-base font-bold text-[#1F1916]">
              Recent Activity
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
                        <span>Transaction</span>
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

      {/* Connected Wallet On-Chain Assets */}
      {connected && (assetsLoading || (dasSupported && coreAssets.length > 0)) && (
        <section className="mm-glass-card rounded-2xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-heading text-base font-bold text-[#1F1916]">
              Wallet Assets
            </h2>
            <span className="font-heading text-xs text-[#4B4039]">
              {assetsLoading
                ? 'Loading...'
                : `${coreAssets.length} ${coreAssets.length === 1 ? 'artwork' : 'artworks'}`}
            </span>
          </div>

          {!assetsLoading && coreAssets.length > 0 && (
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
                        1/1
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
                    <span className="text-[#4B4039]">Solana 1-of-1</span>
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
      )}

      {/* Your Collection */}
      <section className="mm-glass-card rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-heading text-base font-bold text-[#1F1916]">
            Your Collection
          </h2>
        </div>

        {holdings.length === 0 ? (
          <div className="mm-glass-well rounded-xl p-8 text-center space-y-3">
            <p className="font-body text-sm text-[#4B4039]">Your collection is empty.</p>
            <button
              type="button"
              onClick={() => onNavigate('mint-market')}
              className="px-5 py-2 rounded-xl bg-[#D81B80] text-[#FFF9FB] font-heading text-xs font-semibold cursor-pointer"
            >
              Browse Mint Market
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#1F1916]/12 font-heading text-xs text-[#4B4039]">
                  <th className="py-3 pr-4 font-semibold">Edition</th>
                  <th className="py-3 pr-4 font-semibold">Artwork</th>
                  <th className="py-3 pr-4 font-semibold">Category</th>
                  <th className="py-3 pr-4 font-semibold">Creator</th>
                  <th className="py-3 pr-4 font-semibold text-right">Status</th>
                  <th className="py-3 pr-4 font-semibold text-right">Value</th>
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
                            <span>Collected</span>
                            <LinkExternalIcon size={11} />
                          </a>
                        ) : (
                          'Owned'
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
