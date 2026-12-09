import { useCallback, useEffect, useMemo, useState } from 'react';
import { PHeading } from '@porsche-design-system/components-react';
import {
  AlertTriangle,
  Ban,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  FileCode2,
  Layers,
  LogIn,
  Plus,
  RefreshCw,
  Search,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { formatAppError } from '../lib/errorCodes';
import type { User } from '../lib/firebaseClient';
import {
  verifyListingsParity,
  type ListingParityItemCheck,
} from '../lib/firestoreLedger';
import { getSolanaExplorerTxUrl } from '../lib/heliusClient';
import { getNftTypeMeta } from '../lib/nftTypes';
import type { MarketplaceEdition, NavTabId } from '../types/marketplace';
import {
  computePortfolioCounts,
  filterPortfolioListings,
  formatSol,
  truncateAddress,
  type PortfolioStatusFilter,
} from '../utils/marketplaceLogic';

interface PortfolioViewProps {
  currentUser: User | null;
  creatorListings: readonly MarketplaceEdition[];
  onInspectEdition: (edition: MarketplaceEdition) => void;
  onNavigate: (tab: NavTabId) => void;
  onCancelListing: (edition: MarketplaceEdition) => Promise<void>;
  onRequireSignIn: () => void;
}

const STATUS_TABS: Array<{ key: PortfolioStatusFilter; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'listed', label: 'Listed' },
  { key: 'sold', label: 'Sold' },
  { key: 'cancelled', label: 'Cancelled' },
];

export function PortfolioView({
  currentUser,
  creatorListings,
  onInspectEdition,
  onNavigate,
  onCancelListing,
  onRequireSignIn,
}: PortfolioViewProps) {
  const [statusFilter, setStatusFilter] = useState<PortfolioStatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [parityChecks, setParityChecks] = useState<Map<string, ListingParityItemCheck>>(
    () => new Map()
  );
  const [refreshingListings, setRefreshingListings] = useState(false);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [listingsError, setListingsError] = useState('');
  const [copiedWalletId, setCopiedWalletId] = useState<string | null>(null);

  const creatorListingsFingerprint = useMemo(
    () => creatorListings.map((l) => `${l.id}:${l.status}`).join(','),
    [creatorListings]
  );

  const syncCreatorListings = useCallback(async () => {
    if (!currentUser || creatorListings.length === 0) {
      setParityChecks((prev) => (prev.size === 0 ? prev : new Map()));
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.uid, creatorListingsFingerprint]);

  useEffect(() => {
    void syncCreatorListings();
  }, [syncCreatorListings]);

  const counts = useMemo(
    () => computePortfolioCounts(creatorListings),
    [creatorListings]
  );

  const stats = useMemo(() => {
    const soldItems = creatorListings.filter((item) => item.status === 'minted');
    const totalVolume = soldItems.reduce((acc, item) => acc + item.priceSol, 0);
    const activeItems = creatorListings.filter(
      (item) => item.status === 'listed' || item.status === 'settling'
    );
    const floor =
      activeItems.length > 0
        ? Math.min(...activeItems.map((item) => item.priceSol))
        : null;

    return {
      allCount: counts.all,
      listedCount: counts.listed,
      soldCount: counts.sold,
      cancelledCount: counts.cancelled,
      volumeLabel: totalVolume > 0 ? formatSol(totalVolume, 2) : '0.00 SOL',
      floorLabel: floor !== null ? formatSol(floor, 2) : 'None',
    };
  }, [creatorListings, counts]);

  const filteredListings = useMemo(
    () =>
      filterPortfolioListings(creatorListings, {
        statusFilter,
        query: searchQuery,
      }),
    [creatorListings, statusFilter, searchQuery]
  );

  const handleConfirmCancel = async (edition: MarketplaceEdition) => {
    setCancellingId(edition.id);
    setListingsError('');
    try {
      await onCancelListing(edition);
      setConfirmCancelId(null);
      await syncCreatorListings();
    } catch (err) {
      setListingsError(
        formatAppError(err, 'MM-LST-500', 'Could not cancel this listing.').display
      );
    } finally {
      setCancellingId(null);
    }
  };

  const handleCopyWallet = async (listingId: string, address: string) => {
    if (!address) return;
    await navigator.clipboard.writeText(address);
    setCopiedWalletId(listingId);
    window.setTimeout(() => {
      setCopiedWalletId((prev) => (prev === listingId ? null : prev));
    }, 1600);
  };

  const renderStatusIndicator = (edition: MarketplaceEdition) => {
    if (edition.status === 'minted') {
      return (
        <span className="inline-flex items-center gap-1.5 font-heading text-xs font-semibold text-[#1F1916]">
          <CheckCircle2 size={13} className="text-[#16794F] shrink-0" />
          <span>Sold</span>
        </span>
      );
    }
    if (edition.status === 'cancelled') {
      return (
        <span className="inline-flex items-center gap-1.5 font-heading text-xs font-semibold text-[#6C5E54]">
          <Ban size={13} className="text-[#6C5E54] shrink-0" />
          <span>Cancelled</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 font-heading text-xs font-semibold text-[#D81B80]">
        <Tag size={13} className="text-[#D81B80] shrink-0" />
        <span>{edition.status === 'settling' ? 'Settling' : 'Listed'}</span>
      </span>
    );
  };

  return (
    <div className="mm-page-shell pt-2 pb-[clamp(2.5rem,6vw,4rem)] space-y-6">
      {/* Control Center Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <PHeading
            size="x-large"
            tag="h1"
            className="font-heading text-2xl sm:text-3xl font-bold text-[#1F1916]"
          >
            Portfolio
          </PHeading>
          <p className="font-body text-xs sm:text-sm text-[#4B4039]">
            Control center for your works listed on Mint Market.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {currentUser && creatorListings.length > 0 && (
            <button
              type="button"
              disabled={refreshingListings}
              onClick={() => void syncCreatorListings()}
              data-testid="portfolio-refresh-listings-btn"
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#E8D8C3]/70 hover:bg-[#98E2C6]/50 border border-[#FFF8EE]/70 text-[#1F1916] font-heading text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60 transition-colors"
            >
              <RefreshCw size={13} className={refreshingListings ? 'animate-spin' : undefined} />
              <span>{refreshingListings ? 'Refreshing...' : 'Refresh'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onNavigate('mint-machine')}
            data-testid="portfolio-new-listing-btn"
            className="relative overflow-hidden inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#D81B80] text-[#FFF9FB] font-heading text-xs font-semibold cursor-pointer shadow-md whitespace-nowrap shrink-0 hover:brightness-105 transition-all"
          >
            <md-ripple></md-ripple>
            <Plus size={14} />
            <span>New Listing</span>
          </button>
        </div>
      </div>

      {/* Main Listings Control Center */}
      <section
        aria-label="Market Listings Control Center"
        data-testid="portfolio-creator-listings"
        className="mm-glass-card rounded-2xl p-5 sm:p-6 space-y-6"
      >
        {listingsError && (
          <div
            role="alert"
            className="rounded-xl px-4 py-3 border border-[#D81B80]/40 bg-[#D81B80]/10 font-body text-xs text-[#D81B80] font-medium flex items-center gap-2"
          >
            <AlertTriangle size={14} className="shrink-0" />
            <span>{listingsError}</span>
          </div>
        )}

        {/* Persistent 6-Stat Metric Dock (Always displayed, values 0 / None when empty) */}
        <div
          data-testid="portfolio-stats-grid"
          className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9.5rem),1fr))] gap-3"
        >
          <div className="rounded-xl bg-[#F1E5D5]/70 border border-[#FFF8EE]/70 p-3.5 space-y-1">
            <span className="font-heading text-[10px] uppercase font-semibold text-[#6C5E54]">
              Total Works
            </span>
            <div className="font-heading text-lg sm:text-xl font-bold text-[#1F1916] tabular-nums">
              {stats.allCount}
            </div>
          </div>
          <div className="rounded-xl bg-[#F1E5D5]/70 border border-[#FFF8EE]/70 p-3.5 space-y-1">
            <span className="font-heading text-[10px] uppercase font-semibold text-[#6C5E54]">
              Active Listed
            </span>
            <div className="font-heading text-lg sm:text-xl font-bold text-[#D81B80] tabular-nums">
              {stats.listedCount}
            </div>
          </div>
          <div className="rounded-xl bg-[#F1E5D5]/70 border border-[#FFF8EE]/70 p-3.5 space-y-1">
            <span className="font-heading text-[10px] uppercase font-semibold text-[#6C5E54]">
              Works Sold
            </span>
            <div className="font-heading text-lg sm:text-xl font-bold text-[#16794F] tabular-nums">
              {stats.soldCount}
            </div>
          </div>
          <div className="rounded-xl bg-[#F1E5D5]/70 border border-[#FFF8EE]/70 p-3.5 space-y-1">
            <span className="font-heading text-[10px] uppercase font-semibold text-[#6C5E54]">
              Cancelled
            </span>
            <div className="font-heading text-lg sm:text-xl font-bold text-[#6C5E54] tabular-nums">
              {stats.cancelledCount}
            </div>
          </div>
          <div className="rounded-xl bg-[#F1E5D5]/70 border border-[#FFF8EE]/70 p-3.5 space-y-1">
            <span className="font-heading text-[10px] uppercase font-semibold text-[#6C5E54]">
              Total Sales
            </span>
            <div className="font-heading text-lg sm:text-xl font-bold text-[#1F1916] tabular-nums">
              {stats.volumeLabel}
            </div>
          </div>
          <div className="rounded-xl bg-[#F1E5D5]/70 border border-[#FFF8EE]/70 p-3.5 space-y-1">
            <span className="font-heading text-[10px] uppercase font-semibold text-[#6C5E54]">
              Floor Listing
            </span>
            <div className="font-heading text-lg sm:text-xl font-bold text-[#1F1916] tabular-nums">
              {stats.floorLabel}
            </div>
          </div>
        </div>

        {/* Persistent Status Filter Tabs & Search Toolbar (Always visible) */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#1F1916]/10">
          <div
            role="tablist"
            aria-label="Filter listings by status"
            className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#E8D8C3]/55 border border-[#FFF8EE]/70"
          >
            {STATUS_TABS.map((tab) => {
              const active = statusFilter === tab.key;
              const count = counts[tab.key];
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setStatusFilter(tab.key);
                    setConfirmCancelId(null);
                  }}
                  data-testid={`portfolio-tab-${tab.key}`}
                  className={`px-3 py-1.5 rounded-lg font-heading text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'bg-[#1F1916] text-[#FFF9FB] shadow-xs'
                      : 'text-[#4B4039] hover:text-[#1F1916]'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`tabular-nums text-[11px] ${
                      active ? 'text-[#98E2C6]' : 'text-[#6C5E54]'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:w-72">
            <Search
              size={14}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#6C5E54] pointer-events-none"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setConfirmCancelId(null);
              }}
              placeholder="Search title, code, or wallet..."
              aria-label="Search listed works"
              data-testid="portfolio-search-input"
              className="w-full pl-9 pr-8 py-2 rounded-xl bg-[#FFF8EE]/80 border border-[#1F1916]/15 font-body text-xs text-[#1F1916] placeholder:text-[#6C5E54] focus:outline-none focus:border-[#D81B80]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#6C5E54] hover:text-[#1F1916] cursor-pointer"
              >
                <X size={13} />
              </button>
            )}
          </div>
        </div>

        {/* Listings Section (Table or clean empty state with 0 / None) */}
        {!currentUser ? (
          <div className="py-8 px-4 text-center space-y-3.5 bg-[#F1E5D5]/40 rounded-xl border border-[#FFF8EE]/60">
            <div className="mx-auto w-10 h-10 rounded-xl bg-[#E8D8C3]/70 border border-[#FFF8EE]/70 flex items-center justify-center text-[#1F1916]">
              <Layers size={18} />
            </div>
            <div className="space-y-1 max-w-md mx-auto">
              <h2 className="font-heading text-sm font-bold text-[#1F1916]">
                Not signed in &middot; Stats initialized to 0 / None
              </h2>
              <p className="font-body text-xs text-[#4B4039]">
                Sign in to view your active market listings, check live status, and manage payout wallets.
              </p>
            </div>
            <button
              type="button"
              onClick={onRequireSignIn}
              data-testid="portfolio-signin-btn"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#D81B80] text-[#FFF9FB] font-heading text-xs font-semibold cursor-pointer shadow-sm whitespace-nowrap"
            >
              <LogIn size={14} />
              <span>Sign In to Sync</span>
            </button>
          </div>
        ) : creatorListings.length === 0 ? (
          <div className="py-8 px-4 text-center space-y-3.5 bg-[#F1E5D5]/40 rounded-xl border border-[#FFF8EE]/60">
            <div className="mx-auto w-10 h-10 rounded-xl bg-[#98E2C6]/45 border border-[#FFF8EE]/70 flex items-center justify-center text-[#1F1916]">
              <Layers size={18} />
            </div>
            <div className="space-y-1 max-w-md mx-auto">
              <h2 className="font-heading text-sm font-bold text-[#1F1916]">
                No market listings yet &middot; Stats at 0 / None
              </h2>
              <p className="font-body text-xs text-[#4B4039]">
                Publish a 1-of-1 edition in Mint Machine as a MintMarket Listing to manage its status and payout controls here.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('mint-machine')}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#D81B80] text-[#FFF9FB] font-heading text-xs font-semibold cursor-pointer shadow-sm whitespace-nowrap"
            >
              <Plus size={14} />
              <span>Create First Listing</span>
            </button>
          </div>
        ) : filteredListings.length === 0 ? (
          <div className="py-8 text-center space-y-3 bg-[#F1E5D5]/40 rounded-xl border border-[#FFF8EE]/60">
            <p className="font-body text-xs sm:text-sm text-[#4B4039]">
              No listings match your current filter.
            </p>
            <button
              type="button"
              onClick={() => {
                setStatusFilter('all');
                setSearchQuery('');
              }}
              className="px-4 py-2 rounded-xl bg-[#E8D8C3]/75 hover:bg-[#98E2C6]/45 border border-[#FFF8EE]/70 font-heading text-xs font-semibold text-[#1F1916] cursor-pointer whitespace-nowrap"
            >
              Reset Filters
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
                      <th className="py-3 pr-4 font-semibold">Payout Wallet</th>
                      <th className="py-3 pr-4 font-semibold">Published</th>
                      <th className="py-3 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1F1916]/10 font-body text-xs">
                    {filteredListings.map((item) => {
                      const typeMeta = getNftTypeMeta(item.nftType);
                      const parity = parityChecks.get(item.id);
                      const isActive = item.status === 'listed' || item.status === 'settling';
                      const hasSyncIssue = parity?.parityStatus === 'drift';
                      const awaitingConfirm = confirmCancelId === item.id;
                      const isCancelling = cancellingId === item.id;
                      const isCopied = copiedWalletId === item.id;

                      return (
                        <tr
                          key={item.id}
                          data-testid={`portfolio-row-${item.code}`}
                          className="hover:bg-[#98E2C6]/15 transition-colors"
                        >
                          {/* Artwork */}
                          <td className="py-3.5 pr-4">
                            <div className="flex items-center gap-3 min-w-[200px]">
                              {item.status !== 'cancelled' ? (
                                <img
                                  src={item.imageUrl}
                                  alt={item.title}
                                  referrerPolicy="no-referrer"
                                  className="w-10 h-10 rounded-lg object-contain p-1 border border-[#FFF8EE]/80 shrink-0 bg-[#FFF8EE]/60 backdrop-blur-sm"
                                />
                              ) : (
                                <div className="w-10 h-10 rounded-lg bg-[#E8D8C3]/70 border border-[#FFF8EE]/70 flex items-center justify-center font-heading text-[10px] font-bold text-[#6C5E54] shrink-0">
                                  1/1
                                </div>
                              )}
                              <div className="min-w-0 space-y-0.5">
                                <div className="flex items-center gap-1.5 font-heading font-bold text-[#1F1916]">
                                  <span className="text-[#D81B80] shrink-0">{item.code}</span>
                                  <span className="truncate">{item.title}</span>
                                </div>
                                <div className="font-heading text-[11px] text-[#4B4039]">
                                  {typeMeta.label}
                                </div>
                              </div>
                            </div>
                          </td>

                          {/* Status */}
                          <td className="py-3.5 pr-4 whitespace-nowrap">
                            <div className="space-y-1">
                              {renderStatusIndicator(item)}
                              {hasSyncIssue && (
                                <div className="flex items-center gap-1 font-body text-[11px] text-[#D81B80]">
                                  <AlertTriangle size={11} />
                                  <span>Storage drift detected</span>
                                </div>
                              )}
                            </div>
                          </td>

                          {/* Price */}
                          <td className="py-3.5 pr-4 font-heading text-xs font-bold text-[#1F1916] text-right tabular-nums whitespace-nowrap">
                            {formatSol(item.priceSol, 2)}
                          </td>

                          {/* Payout Wallet */}
                          <td className="py-3.5 pr-4 whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5 font-heading text-xs text-[#4B4039] tabular-nums">
                              <span>{truncateAddress(item.beneficiaryAddress, 4, 4)}</span>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleCopyWallet(item.id, item.beneficiaryAddress)
                                }
                                aria-label={`Copy payout wallet for ${item.code}`}
                                className="p-1 text-[#6C5E54] hover:text-[#D81B80] cursor-pointer transition-colors"
                              >
                                {isCopied ? (
                                  <Check size={12} className="text-[#16794F]" />
                                ) : (
                                  <Copy size={12} />
                                )}
                              </button>
                            </div>
                          </td>

                          {/* Published Date */}
                          <td className="py-3.5 pr-4 font-heading text-xs text-[#4B4039] tabular-nums whitespace-nowrap">
                            {item.publishedAtLabel}
                          </td>

                          {/* Operational Actions */}
                          <td className="py-3.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-2">
                              {item.status !== 'cancelled' && !awaitingConfirm && (
                                <button
                                  type="button"
                                  onClick={() => onInspectEdition(item)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E8D8C3]/65 hover:bg-[#98E2C6]/45 border border-[#FFF8EE]/70 font-heading text-[11px] font-semibold text-[#1F1916] cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                                >
                                  <Eye size={12} />
                                  <span>Inspect</span>
                                </button>
                              )}

                              {isActive &&
                                (awaitingConfirm ? (
                                  <div className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      disabled={isCancelling}
                                      onClick={() => void handleConfirmCancel(item)}
                                      data-testid={`portfolio-confirm-cancel-${item.id}`}
                                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D81B80] text-[#FFF9FB] font-heading text-[11px] font-semibold cursor-pointer hover:brightness-105 whitespace-nowrap shrink-0 disabled:opacity-60"
                                    >
                                      <Trash2 size={12} />
                                      <span>
                                        {isCancelling ? 'Cancelling...' : 'Confirm Cancel'}
                                      </span>
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isCancelling}
                                      onClick={() => setConfirmCancelId(null)}
                                      data-testid={`portfolio-keep-${item.id}`}
                                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#E8D8C3]/80 hover:bg-[#E8D8C3] text-[#1F1916] font-heading text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
                                    >
                                      <span>Keep</span>
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmCancelId(item.id)}
                                    data-testid={`portfolio-cancel-${item.id}`}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D81B80]/12 hover:bg-[#D81B80] text-[#D81B80] hover:text-[#FFF9FB] border border-[#D81B80]/30 font-heading text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                                  >
                                    <Trash2 size={12} />
                                    <span>Cancel Listing</span>
                                  </button>
                                ))}

                              {item.status === 'minted' && (
                                <>
                                  <a
                                    href={
                                      item.permanentMetadataUri ||
                                      `/api/metadata?id=${encodeURIComponent(item.id)}`
                                    }
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#98E2C6]/45 text-[#1F1916] font-heading text-[11px] font-semibold hover:underline whitespace-nowrap shrink-0"
                                  >
                                    <FileCode2 size={12} />
                                    <span>Metadata</span>
                                  </a>
                                  {item.mintTxSignature && (
                                    <a
                                      href={getSolanaExplorerTxUrl(item.mintTxSignature)}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-heading text-[11px] font-semibold text-[#D81B80] hover:underline whitespace-nowrap shrink-0"
                                    >
                                      <span>Transaction</span>
                                      <ExternalLink size={11} />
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
    </div>
  );
}
