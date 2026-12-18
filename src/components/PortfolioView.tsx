import { useCallback, useEffect, useMemo, useState } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import {
  AlertTriangle,
  ArrowUpRight,
  Ban,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  FileCode2,
  Layers,
  Link2,
  LogIn,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Tag,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { formatAppError } from '../lib/errorCodes';
import type { User } from '../lib/firebaseClient';
import {
  fetchCreatorProfileByUid,
  saveCreatorProfileWithSlug,
  verifyListingsParity,
  type ListingParityItemCheck,
} from '../lib/firestoreLedger';
import { ExplorerButtonGroup } from './ExplorerButtonGroup';
import { getNftTypeMeta } from '../lib/nftTypes';
import { getCreatorPath, getMarketListingPath } from '../lib/routes';
import { normalizeCreatorSlug } from '../lib/slugs';
import { loadPersistedAppState, savePersistedAppState } from '../lib/statePersistence';
import type {
  AtomicEventEntry,
  CreatorProfile,
  MarketplaceEdition,
  NavTabId,
} from '../types/marketplace';
import {
  computePortfolioCounts,
  filterPortfolioListings,
  formatSol,
  getEditionDisplayPriceSol,
  truncateAddress,
  type PortfolioStatusFilter,
} from '../utils/marketplaceLogic';
import { useSolanaSession } from './SolanaWalletProvider';

interface PortfolioViewProps {
  currentUser: User | null;
  creatorListings: readonly MarketplaceEdition[];
  selfMints?: readonly MarketplaceEdition[];
  atomicEvents?: readonly AtomicEventEntry[];
  onInspectEdition: (edition: MarketplaceEdition) => void;
  onNavigate: (tab: NavTabId) => void;
  onNavigateUrl?: (url: string) => void;
  onCancelListing: (edition: MarketplaceEdition) => Promise<void>;
  onRequireSignIn: () => void;
  onCreatorProfileUpdated?: (profile: CreatorProfile) => void;
  onAtomicEvent?: (event: AtomicEventEntry) => void;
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
  selfMints: externalSelfMints = [],
  atomicEvents = [],
  onInspectEdition,
  onNavigate,
  onNavigateUrl,
  onCancelListing,
  onRequireSignIn,
  onCreatorProfileUpdated,
  onAtomicEvent,
}: PortfolioViewProps) {
  const { connected, publicKey } = useWallet();
  const {
    coreAssets,
    assetsLoading,
    refreshWalletData,
    verifyWalletOwnership,
    siwsVerifiedAddress,
    siwsVerifying,
  } = useSolanaSession();

  const [initialPersisted] = useState(() => loadPersistedAppState());
  const [statusFilter, setStatusFilter] = useState<PortfolioStatusFilter>(
    () => initialPersisted.portfolioState.statusFilter
  );
  const [searchQuery, setSearchQuery] = useState(
    () => initialPersisted.portfolioState.searchQuery
  );
  const [parityChecks, setParityChecks] = useState<Map<string, ListingParityItemCheck>>(
    () => new Map()
  );
  const [refreshingListings, setRefreshingListings] = useState(false);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [listingsError, setListingsError] = useState('');
  const [walletVerifyError, setWalletVerifyError] = useState('');
  const [copiedWalletId, setCopiedWalletId] = useState<string | null>(null);

  useEffect(() => {
    savePersistedAppState({
      portfolioState: {
        statusFilter,
        searchQuery,
      },
    });
  }, [statusFilter, searchQuery]);

  // Public Sharable Creator Showcase State (/creator/:slug)
  const [profileLoading, setProfileLoading] = useState(false);
  const [savedProfile, setSavedProfile] = useState<CreatorProfile | null>(null);
  const [slugInput, setSlugInput] = useState('');
  const [displayNameInput, setDisplayNameInput] = useState('');
  const [slugCheckState, setSlugCheckState] = useState<{
    checking: boolean;
    available?: boolean;
    message?: string;
  }>({ checking: false });
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMessage, setProfileMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(
    null
  );
  const [copiedShareLink, setCopiedShareLink] = useState(false);

  useEffect(() => {
    if (!currentUser?.uid) {
      setSavedProfile(null);
      return;
    }

    let active = true;
    setProfileLoading(true);
    void fetchCreatorProfileByUid(currentUser.uid).then((prof) => {
      if (!active) return;
      if (prof) {
        setSavedProfile(prof);
        setSlugInput(prof.slug);
        setDisplayNameInput(prof.displayName);
      } else {
        setDisplayNameInput(
          currentUser.displayName || currentUser.email?.split('@')[0] || ''
        );
      }
      setProfileLoading(false);
    });

    return () => {
      active = false;
    };
  }, [currentUser?.uid, currentUser?.displayName, currentUser?.email]);

  const combinedSelfMints = useMemo(() => {
    return [...externalSelfMints].sort(
      (a, b) => Date.parse(b.publishedAtIso) - Date.parse(a.publishedAtIso)
    );
  }, [externalSelfMints]);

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
    const totalVolume = soldItems.reduce(
      (acc, item) => acc + getEditionDisplayPriceSol(item),
      0
    );
    const activeItems = creatorListings.filter(
      (item) => item.status === 'listed' || item.status === 'settling'
    );
    const floor =
      activeItems.length > 0
        ? Math.min(...activeItems.map((item) => getEditionDisplayPriceSol(item)))
        : null;

    return {
      allCount: counts.all,
      listedCount: counts.listed,
      soldCount: counts.sold,
      cancelledCount: counts.cancelled,
      volumeLabel: totalVolume > 0 ? formatSol(totalVolume, 4) : '0.00 SOL',
      floorLabel: floor !== null ? formatSol(floor, 4) : 'None',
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

  const handleSavePublicProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileMessage(null);
    setSavingProfile(true);
    try {
      const normalized = normalizeCreatorSlug(slugInput);
      const fallbackDisplay =
        displayNameInput.trim() ||
        savedProfile?.displayName ||
        (normalized
          ? normalized.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
          : 'Creator');
      const saved = await saveCreatorProfileWithSlug({
        slug: slugInput,
        displayName: fallbackDisplay,
        bio: savedProfile?.bio ?? '',
        walletAddress: savedProfile?.walletAddress || publicKey?.toBase58() || '',
        websiteUrl: savedProfile?.websiteUrl ?? '',
        twitterHandle: savedProfile?.twitterHandle ?? '',
        isPublic: savedProfile?.isPublic ?? true,
      });
      setSavedProfile(saved);
      setSlugInput(saved.slug);
      setSlugCheckState({
        checking: false,
        available: true,
        message: `Live at mintmarket.org${getCreatorPath(saved.slug)}`,
      });
      setProfileMessage({
        kind: 'ok',
        text: saved.isPublic
          ? `Public portfolio saved and live at https://mintmarket.org${getCreatorPath(saved.slug)}.`
          : 'Portfolio settings saved (currently hidden from public view).',
      });
      onCreatorProfileUpdated?.(saved);
    } catch (err) {
      setProfileMessage({
        kind: 'err',
        text: formatAppError(
          err,
          'MM-PRF-500',
          'Could not save public portfolio link.'
        ).display,
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleCopyShareUrl = async () => {
    const activeSlug = savedProfile?.slug || normalizeCreatorSlug(slugInput);
    if (!activeSlug) return;
    const shareUrl =
      typeof window !== 'undefined'
        ? `${window.location.origin}${getCreatorPath(activeSlug)}`
        : `https://mintmarket.org${getCreatorPath(activeSlug)}`;
    await navigator.clipboard.writeText(shareUrl).catch(() => undefined);
    setCopiedShareLink(true);
    window.setTimeout(() => setCopiedShareLink(false), 1800);
  };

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

  const handleLinkClick = (e: React.MouseEvent<HTMLAnchorElement>, url: string) => {
    if (!onNavigateUrl) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigateUrl(url);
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
      {/* Portfolio Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-heading text-2xl sm:text-3xl font-bold text-[#1F1916]">
            Portfolio
          </h1>
          <p className="font-body text-xs sm:text-sm text-[#4B4039]">
            Manage your listed artworks, connected wallet holdings, and public portfolio link.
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
            <Plus size={14} />
            <span>New Listing</span>
          </button>
        </div>
      </div>

      {/* Public Creator Portfolio Page Manager (Signed-In Accounts Only) */}
      <section
        aria-label="Public Portfolio Page"
        data-testid="portfolio-public-link-section"
        className="mm-glass-mint rounded-2xl p-5 sm:p-6 border border-[#FFF8EE]/75 space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-heading text-base font-bold text-[#1F1916] flex items-center gap-2">
              <Link2 size={16} className="text-[#D81B80]" />
              <span>Your Public Portfolio Page</span>
            </h2>
            <p className="font-body text-xs text-[#4B4039]">
              Create a shareable artist page displaying every 1-of-1 artwork you list, sell, or mint to your wallet.
            </p>
          </div>

          {currentUser && savedProfile && savedProfile.isPublic && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void handleCopyShareUrl()}
                data-testid="portfolio-copy-share-url-btn"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1F1916] text-[#FFF9FB] font-heading text-xs font-semibold cursor-pointer hover:brightness-110"
              >
                {copiedShareLink ? (
                  <Check size={13} className="text-[#98E2C6]" />
                ) : (
                  <Copy size={13} />
                )}
                <span>
                  {copiedShareLink
                    ? 'Link Copied'
                    : 'Copy Portfolio Link'}
                </span>
              </button>

              <a
                href={getCreatorPath(savedProfile.slug)}
                onClick={(e) => handleLinkClick(e, getCreatorPath(savedProfile.slug))}
                data-testid="portfolio-open-public-showcase-link"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FFF8EE]/80 border border-[#1F1916]/15 font-heading text-xs font-semibold text-[#D81B80] hover:border-[#D81B80]/55"
              >
                <span>View Public Page</span>
                <ArrowUpRight size={13} />
              </a>
            </div>
          )}
        </div>

        {!currentUser ? (
          <div className="rounded-xl bg-[#FFF8EE]/65 border border-[#1F1916]/12 p-4 flex flex-wrap items-center justify-between gap-3">
            <span className="font-body text-xs text-[#4B4039]">
              Sign in with your Mint Market account to create your personal{' '}
              <code className="font-heading text-[#1F1916]">/creator/your-name</code> portfolio page.
            </span>
            <button
              type="button"
              onClick={onRequireSignIn}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1F1916] text-[#FFF9FB] font-heading text-xs font-semibold cursor-pointer"
            >
              <LogIn size={13} />
              <span>Sign In to Create Page</span>
            </button>
          </div>
        ) : profileLoading ? (
          <p className="font-heading text-xs text-[#4B4039]">Loading public portfolio settings...</p>
        ) : (
          <form onSubmit={(e) => void handleSavePublicProfile(e)} className="space-y-3">
            <div className="space-y-1.5">
              <label
                htmlFor="creator-slug-input"
                className="block font-heading text-xs font-semibold text-[#1F1916]"
              >
                Custom Portfolio Link
              </label>
              <div className="flex items-center gap-2">
                <div className="flex-1 flex items-center rounded-xl bg-[#FFF8EE]/85 border border-[#1F1916]/18 focus-within:border-[#D81B80] overflow-hidden">
                  <span className="pl-3 pr-1 font-heading text-[11px] text-[#6C5E54] select-none shrink-0">
                    mintmarket.org/creator/
                  </span>
                  <input
                    id="creator-slug-input"
                    data-testid="creator-slug-input"
                    type="text"
                    maxLength={32}
                    placeholder="your-studio-name"
                    value={slugInput}
                    onChange={(e) => {
                      const normalized = normalizeCreatorSlug(e.target.value);
                      setSlugInput(normalized);
                      setSlugCheckState({ checking: false });
                      setProfileMessage(null);
                      if (!displayNameInput || displayNameInput === slugInput) {
                        setDisplayNameInput(normalized ? normalized.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase()) : '');
                      }
                    }}
                    className="w-full py-2 pr-3 bg-transparent border-0 font-heading text-xs font-semibold text-[#1F1916] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingProfile}
                  data-testid="save-creator-profile-btn"
                  className="px-5 py-2.5 rounded-xl bg-[#D81B80] text-[#FFF9FB] font-heading text-xs font-semibold cursor-pointer hover:brightness-105 disabled:opacity-60 shadow-sm shrink-0 whitespace-nowrap"
                >
                  {savingProfile
                    ? 'Saving...'
                    : savedProfile
                      ? 'Update Link'
                      : 'Save Link'}
                </button>
              </div>
              {slugCheckState.message && (
                <p
                  className={`font-body text-[11px] ${
                    slugCheckState.available ? 'text-[#16794F]' : 'text-[#D81B80]'
                  }`}
                >
                  {slugCheckState.message}
                </p>
              )}
            </div>

            {profileMessage && (
              <div
                role="status"
                className={`rounded-xl px-4 py-2 font-body text-xs ${
                  profileMessage.kind === 'ok'
                    ? 'bg-[#FFF8EE]/85 border border-[#16794F]/30 text-[#16794F]'
                    : 'bg-[#D81B80]/10 border border-[#D81B80]/30 text-[#D81B80]'
                }`}
              >
                {profileMessage.text}
              </div>
            )}
          </form>
        )}
      </section>

      {/* Main Portfolio Listings */}
      <section
        aria-label="Portfolio Listings"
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

        {/* 6-Stat Summary */}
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

        {/* Status Filter Tabs & Search Toolbar */}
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

        {!currentUser ? (
          <div className="py-8 px-4 text-center space-y-3.5 bg-[#F1E5D5]/40 rounded-xl border border-[#FFF8EE]/60">
            <div className="mx-auto w-10 h-10 rounded-xl bg-[#E8D8C3]/70 border border-[#FFF8EE]/70 flex items-center justify-center text-[#1F1916]">
              <Layers size={18} />
            </div>
            <div className="space-y-1 max-w-md mx-auto">
              <h2 className="font-heading text-sm font-bold text-[#1F1916]">
                Sign in to manage your listings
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
                No market listings yet
              </h2>
              <p className="font-body text-xs text-[#4B4039]">
                Publish a 1-of-1 edition in Mint Machine as a Mint Market Listing to manage its status and payout controls here.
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
                  <th className="py-3 pr-4 font-semibold text-right">Buyer Price</th>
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
                  // Distinguish a missing preview from a genuinely stale listing so
                  // the creator sees an actionable message instead of the vague
                  // "Status update pending" (which read as if the listing itself
                  // was still unconfirmed).
                  const mediaMissing =
                    parity?.parityStatus === 'drift' && parity.r2MediaExists === false;
                  const hasSyncIssue =
                    parity?.parityStatus === 'drift' && !mediaMissing;
                  const awaitingConfirm = confirmCancelId === item.id;
                  const isCancelling = cancellingId === item.id;
                  const isCopied = copiedWalletId === item.id;
                  const listingHref = getMarketListingPath(item);

                  return (
                    <tr
                      key={item.id}
                      data-testid={`portfolio-row-${item.code}`}
                      className="hover:bg-[#98E2C6]/15 transition-colors"
                    >
                      <td className="py-3.5 pr-4">
                        <div className="flex items-center gap-3 min-w-[200px]">
                          {item.status !== 'cancelled' ? (
                            <img
                              src={item.imageUrl}
                              alt={item.title}
                              referrerPolicy="no-referrer"
                              className="w-10 h-10 rounded-lg object-contain p-1 border border-[#FFF8EE]/80 shrink-0 bg-[#FFF8EE]/80"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-lg bg-[#E8D8C3]/70 border border-[#FFF8EE]/70 flex items-center justify-center font-heading text-[10px] font-bold text-[#6C5E54] shrink-0">
                              1/1
                            </div>
                          )}
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex items-center gap-1.5 font-heading font-bold text-[#1F1916]">
                              <span className="text-[#D81B80] shrink-0">{item.code}</span>
                              {item.status !== 'cancelled' ? (
                                <a
                                  href={listingHref}
                                  onClick={(e) => handleLinkClick(e, listingHref)}
                                  className="truncate hover:text-[#D81B80]"
                                >
                                  {item.title}
                                </a>
                              ) : (
                                <span className="truncate">{item.title}</span>
                              )}
                            </div>
                            <div className="font-heading text-[11px] text-[#4B4039]">
                              {typeMeta.label}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 pr-4 whitespace-nowrap">
                        <div className="space-y-1">
                          {renderStatusIndicator(item)}
                          {mediaMissing && (
                            <div
                              className="flex items-center gap-1 font-body text-[11px] text-[#D81B80]"
                              title="The preview image for this listing is missing from cloud storage. Cancel and republish the listing to restore it."
                            >
                              <AlertTriangle size={11} />
                              <span>Preview missing</span>
                            </div>
                          )}
                          {hasSyncIssue && (
                            <div
                              className="flex items-center gap-1 font-body text-[11px] text-[#6C5E54]"
                              title="Storage state is still reconciling. This resolves automatically."
                            >
                              <AlertTriangle size={11} />
                              <span>Status update pending</span>
                            </div>
                          )}
                        </div>
                      </td>

                      <td className="py-3.5 pr-4 font-heading text-xs font-bold text-[#1F1916] text-right tabular-nums whitespace-nowrap">
                        {formatSol(getEditionDisplayPriceSol(item), 4)}
                      </td>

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
                          <ExplorerButtonGroup
                            type="address"
                            target={item.beneficiaryAddress}
                            variant="compact"
                            titlePrefix="View payout wallet on"
                          />
                        </div>
                      </td>

                      <td className="py-3.5 pr-4 font-heading text-xs text-[#4B4039] tabular-nums whitespace-nowrap">
                        {item.publishedAtLabel}
                      </td>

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
                                <span>Certificate</span>
                              </a>
                              {item.mintTxSignature && (
                                <ExplorerButtonGroup
                                  type="tx"
                                  target={item.mintTxSignature}
                                  variant="compact"
                                  titlePrefix="View transaction on"
                                />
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

      {/* Self-Minted Works (Persisted for Signed-In Creator Showcase) */}
      {currentUser && combinedSelfMints.length > 0 && (
        <section className="mm-glass-card rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-heading text-base font-bold text-[#1F1916] flex items-center gap-2">
              <Sparkles size={15} className="text-[#0E8363]" />
              <span>Your Self-Minted Works ({combinedSelfMints.length})</span>
            </h2>
            <span className="font-heading text-[11px] text-[#6C5E54]">
              Shown on your public page
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {combinedSelfMints.map((work) => (
              <div
                key={work.id}
                className="rounded-xl bg-[#F1E5D5]/55 border border-[#FFF8EE]/75 p-3.5 flex items-center gap-3.5"
              >
                <img
                  src={work.imageUrl}
                  alt={work.title}
                  referrerPolicy="no-referrer"
                  className="w-12 h-12 rounded-lg object-contain p-1 border border-[#FFF8EE]/80 bg-[#FFF8EE]/60 shrink-0"
                />
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="font-heading text-xs font-bold text-[#1F1916] truncate">
                    {work.title}
                  </div>
                  <div className="font-heading text-[11px] text-[#4B4039]">
                    {work.code} &middot; {work.nftType}
                  </div>
                  {work.mintTxSignature && (
                    <div className="pt-1 flex items-center gap-1.5">
                      <span className="font-heading text-[10px] text-[#6C5E54]">Receipt:</span>
                      <ExplorerButtonGroup
                        type="tx"
                        target={work.mintTxSignature}
                        variant="compact"
                        titlePrefix="View receipt on"
                      />
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Connected Wallet Holdings */}
      <section
        aria-label="Connected Wallet Holdings"
        data-testid="portfolio-wallet-holdings"
        className="mm-glass-card rounded-2xl p-5 sm:p-6 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-heading text-base font-bold text-[#1F1916] flex items-center gap-2">
            <Wallet size={15} className="text-[#D81B80]" />
            <span>
              Connected Wallet Artworks{' '}
              {connected && publicKey ? `(${coreAssets.length})` : ''}
            </span>
          </h2>

          {connected && publicKey && (
            <div className="flex flex-wrap items-center gap-2">
              <ExplorerButtonGroup
                type="address"
                target={publicKey.toBase58()}
                variant="compact"
                titlePrefix="View connected wallet on"
              />
              <button
                type="button"
                disabled={siwsVerifying}
                onClick={() => {
                  setWalletVerifyError('');
                  void verifyWalletOwnership(onAtomicEvent).catch((err: unknown) => {
                    setWalletVerifyError(
                      formatAppError(
                        err,
                        'MM-WAL-400',
                        'Wallet verification was cancelled.'
                      ).display
                    );
                  });
                }}
                data-testid="portfolio-verify-wallet-btn"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#98E2C6]/60 hover:bg-[#98E2C6]/85 border border-[#FFF8EE]/75 font-heading text-[11px] font-semibold text-[#1F1916] cursor-pointer disabled:opacity-60"
              >
                <CheckCircle2 size={12} />
                <span>
                  {siwsVerifying
                    ? 'Verifying...'
                    : siwsVerifiedAddress === publicKey.toBase58()
                      ? 'Wallet Verified'
                      : 'Verify Wallet'}
                </span>
              </button>
              <button
                type="button"
                disabled={assetsLoading}
                onClick={() => void refreshWalletData()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E8D8C3]/70 hover:bg-[#98E2C6]/45 border border-[#FFF8EE]/70 font-heading text-[11px] font-semibold text-[#1F1916] cursor-pointer"
              >
                <RefreshCw size={12} className={assetsLoading ? 'animate-spin' : undefined} />
                <span>{assetsLoading ? 'Loading...' : 'Refresh Wallet'}</span>
              </button>
            </div>
          )}
        </div>

        {walletVerifyError && (
          <div
            role="alert"
            className="rounded-xl px-4 py-2.5 border border-[#D81B80]/40 bg-[#D81B80]/10 font-body text-xs text-[#D81B80]"
          >
            {walletVerifyError}
          </div>
        )}

        {!connected || !publicKey ? (
          <p className="font-body text-xs text-[#4B4039]">
            Connect a Solana wallet to view artworks you hold.
          </p>
        ) : assetsLoading && coreAssets.length === 0 ? (
          <p className="font-body text-xs text-[#4B4039]">
            Loading artworks owned by {truncateAddress(publicKey.toBase58(), 4, 4)}...
          </p>
        ) : coreAssets.length === 0 ? (
          <p className="font-body text-xs text-[#4B4039]">
            No digital artworks found in wallet {truncateAddress(publicKey.toBase58(), 4, 4)}.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {coreAssets.map((asset) => (
              <div
                key={asset.id}
                className="rounded-xl bg-[#F1E5D5]/55 border border-[#FFF8EE]/75 p-3.5 flex items-center gap-3.5"
              >
                {asset.imageUrl ? (
                  <img
                    src={asset.imageUrl}
                    alt={asset.name}
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 rounded-lg object-contain p-1 border border-[#FFF8EE]/80 bg-[#FFF8EE]/60 shrink-0"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-lg bg-[#E8D8C3]/75 flex items-center justify-center font-heading text-[10px] font-bold text-[#4B4039] shrink-0">
                    ART
                  </div>
                )}
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="font-heading text-xs font-bold text-[#1F1916] truncate">
                    {asset.name}
                  </div>
                  <div className="font-heading text-[11px] text-[#6C5E54] tabular-nums">
                    {truncateAddress(asset.id, 4, 4)}
                  </div>
                  <div className="pt-1">
                    <ExplorerButtonGroup
                      type="address"
                      target={asset.id}
                      variant="compact"
                      titlePrefix="View artwork on"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Atomic Events Ledger */}
      <section
        aria-label="Atomic Events"
        data-testid="portfolio-atomic-events"
        className="mm-glass-card rounded-2xl p-5 sm:p-6 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h2 className="font-heading text-base font-bold text-[#1F1916]">
              Atomic Events
            </h2>
            <p className="font-body text-xs text-[#4B4039]">
              Live journal of your publish, mint, purchase, cancel, and wallet verification events.
            </p>
          </div>
          <span className="font-heading text-xs font-semibold text-[#6C5E54] tabular-nums">
            {atomicEvents.length} {atomicEvents.length === 1 ? 'event' : 'events'}
          </span>
        </div>

        {atomicEvents.length === 0 ? (
          <p className="font-body text-xs text-[#4B4039]">
            No atomic events recorded yet. Publishing a listing, self-minting, buying an edition, or verifying your wallet logs here.
          </p>
        ) : (
          <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
            {atomicEvents.slice(0, 20).map((ev) => {
              const stageLabel =
                ev.stage === 'committed'
                  ? 'Confirmed'
                  : ev.stage === 'rolled_back'
                    ? 'Cancelled'
                    : ev.stage.charAt(0).toUpperCase() + ev.stage.slice(1);
              const stageColor =
                ev.stage === 'committed'
                  ? 'text-[#16794F] bg-[#98E2C6]/45 border-[#16794F]/25'
                  : ev.stage === 'rolled_back'
                    ? 'text-[#D81B80] bg-[#D81B80]/10 border-[#D81B80]/30'
                    : 'text-[#1F1916] bg-[#E8D8C3]/65 border-[#1F1916]/15';

              return (
                <div
                  key={ev.id}
                  data-testid={`atomic-event-row-${ev.id}`}
                  className="rounded-xl bg-[#F1E5D5]/55 border border-[#FFF8EE]/75 p-3.5 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-md border font-heading text-[10px] font-bold uppercase ${stageColor}`}
                      >
                        {stageLabel}
                      </span>
                      <span className="font-heading text-xs font-bold text-[#1F1916] truncate">
                        {ev.editionCode} &middot; {ev.editionTitle}
                      </span>
                      <span className="font-heading text-[11px] text-[#6C5E54]">
                        {ev.kind.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <p className="font-body text-xs text-[#4B4039]">{ev.detail}</p>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    {ev.amountSol > 0 && (
                      <span className="font-heading text-xs font-bold text-[#1F1916] tabular-nums">
                        {formatSol(ev.amountSol, ev.amountSol < 0.1 ? 3 : 2)}
                      </span>
                    )}
                    {ev.txSignature && (
                      <ExplorerButtonGroup
                        type="tx"
                        target={ev.txSignature}
                        variant="compact"
                        titlePrefix="View receipt on"
                      />
                    )}
                    <span className="font-heading text-[11px] text-[#6C5E54] whitespace-nowrap">
                      {ev.timestampLabel || new Date(ev.timestampIso).toLocaleTimeString()}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
