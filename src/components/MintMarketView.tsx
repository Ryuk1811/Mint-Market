import { useEffect, useMemo, useRef, useState } from 'react';
import { Item, Picker, SearchField, Slider } from '@adobe/react-spectrum';
import { useWallet } from '@solana/wallet-adapter-react';
import {
  AlertCircle,
  Check,
  Eye,
  Plus,
  ShoppingBag,
  SlidersHorizontal,
  User as UserIcon,
  X,
} from 'lucide-react';
import { NFT_TYPES, getNftTypeMeta } from '../lib/nftTypes';
import {
  getAboutPath,
  getCreatorPath,
  getInsightDetailPath,
  getInsightsPath,
  getMarketCategoryPath,
  getMarketListingPath,
} from '../lib/routes';
import { MEDIUM_SEO_COPY } from '../lib/seoEngine';
import { getMinListingPriceSol, MIN_LISTING_PRICE_SOL } from '../lib/solanaConfig';
import { loadPersistedAppState, savePersistedAppState } from '../lib/statePersistence';
import type {
  AtomicEventEntry,
  MarketplaceEdition,
  NftType,
} from '../types/marketplace';
import {
  filterAndSortListings,
  formatSol,
  getEditionDisplayPriceSol,
  resolveEditionActionState,
  type DateRangeFilter,
  type SortOption,
  type StatusFilter,
} from '../utils/marketplaceLogic';
import { NativeArtworkFrame } from './NativeArtworkFrame';
import { useSolanaSession } from './SolanaWalletProvider';

interface MintMarketViewProps {
  editions: readonly MarketplaceEdition[];
  ownedIds: ReadonlySet<string>;
  initialCategory?: NftType | null;
  initialCreatorSlug?: string | null;
  onConsumeInitialCategory?: () => void;
  onInspectEdition: (edition: MarketplaceEdition) => void;
  onRequestAtomicBuy: (edition: MarketplaceEdition) => void;
  onAtomicEvent: (event: AtomicEventEntry) => void;
  onNavigateUrl?: (url: string) => void;
}

const DATE_RANGE_OPTIONS: Array<{ key: DateRangeFilter; label: string }> = [
  { key: 'all', label: 'All Time' },
  { key: '24h', label: 'Last 24 Hours' },
  { key: '7d', label: 'Last 7 Days' },
  { key: '30d', label: 'Last 30 Days' },
];

const STATUS_OPTIONS: Array<{ key: StatusFilter; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'listed', label: 'Available' },
  { key: 'minted', label: 'Sold' },
];

export function MintMarketView({
  editions,
  ownedIds,
  initialCategory = null,
  initialCreatorSlug = null,
  onConsumeInitialCategory,
  onInspectEdition,
  onRequestAtomicBuy,
  onAtomicEvent: _onAtomicEvent,
  onNavigateUrl,
}: MintMarketViewProps) {
  const { connected, publicKey } = useWallet();
  const { solBalance } = useSolanaSession();

  const [initialPersisted] = useState(() => loadPersistedAppState());

  const [query, setQuery] = useState(() => initialPersisted.marketFilters.query);
  const [selectedTypes, setSelectedTypes] = useState<NftType[]>(() =>
    initialCategory ? [initialCategory] : initialPersisted.marketFilters.selectedTypes
  );
  const [creatorSlugFilter, setCreatorSlugFilter] = useState<string | null>(
    initialCreatorSlug ?? null
  );
  const [dateRange, setDateRange] = useState<DateRangeFilter>(
    () => initialPersisted.marketFilters.dateRange
  );
  const minListingPriceSol = getMinListingPriceSol();
  const [minPriceSol, setMinPriceSol] = useState<number>(() =>
    Math.max(minListingPriceSol, initialPersisted.marketFilters.minPriceSol)
  );
  const [maxPriceCapSol, setMaxPriceCapSol] = useState<number>(
    () => initialPersisted.marketFilters.maxPriceCapSol
  );
  const [unboundedMaxPrice, setUnboundedMaxPrice] = useState<boolean>(
    () => initialPersisted.marketFilters.unboundedMaxPrice
  );
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(
    () => initialPersisted.marketFilters.statusFilter
  );
  const [verifiedOnly, setVerifiedOnly] = useState<boolean>(
    () => initialPersisted.marketFilters.verifiedOnly
  );
  const [sortBy, setSortBy] = useState<SortOption>(
    () => initialPersisted.marketFilters.sortBy
  );
  const [filtersExpanded, setFiltersExpanded] = useState<boolean>(
    () => Boolean(initialCategory) || initialPersisted.uiPrefs.marketFiltersExpanded
  );
  const [activeCardId, setActiveCardId] = useState<string | null>(null);

  useEffect(() => {
    savePersistedAppState({
      marketFilters: {
        query,
        selectedTypes,
        dateRange,
        minPriceSol,
        maxPriceCapSol,
        unboundedMaxPrice,
        statusFilter,
        verifiedOnly,
        sortBy,
      },
      uiPrefs: {
        marketFiltersExpanded: filtersExpanded,
      },
    });
  }, [
    query,
    selectedTypes,
    dateRange,
    minPriceSol,
    maxPriceCapSol,
    unboundedMaxPrice,
    statusFilter,
    verifiedOnly,
    sortBy,
    filtersExpanded,
  ]);

  const prevInitialCategoryRef = useRef<NftType | null>(initialCategory);

  useEffect(() => {
    const prev = prevInitialCategoryRef.current;
    prevInitialCategoryRef.current = initialCategory;

    if (initialCategory) {
      setSelectedTypes([initialCategory]);
      setFiltersExpanded(true);
      onConsumeInitialCategory?.();
    } else if (prev !== null) {
      setSelectedTypes([]);
    }
  }, [initialCategory, onConsumeInitialCategory]);

  useEffect(() => {
    setCreatorSlugFilter(initialCreatorSlug ?? null);
  }, [initialCreatorSlug]);

  const catalogMaxPrice = useMemo(() => {
    const peak = editions.reduce(
      (acc, item) => Math.max(acc, getEditionDisplayPriceSol(item)),
      10
    );
    return Math.max(10, Math.ceil(peak));
  }, [editions]);

  const filteredEditions = useMemo(
    () =>
      filterAndSortListings(editions, {
        query,
        selectedTypes,
        dateRange,
        minPriceSol,
        maxPriceSol: unboundedMaxPrice ? null : maxPriceCapSol,
        statusFilter,
        verifiedOnly,
        sortBy,
        creatorSlug: creatorSlugFilter,
      }),
    [
      editions,
      query,
      selectedTypes,
      dateRange,
      minPriceSol,
      unboundedMaxPrice,
      maxPriceCapSol,
      statusFilter,
      verifiedOnly,
      sortBy,
      creatorSlugFilter,
    ]
  );

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'BUTTON' ||
        target?.tagName === 'A' ||
        target?.isContentEditable;
      if (isTyping || e.code !== 'Space' || !activeCardId) return;

      const match = filteredEditions.find((item) => item.id === activeCardId);
      if (match) {
        e.preventDefault();
        onInspectEdition(match);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeCardId, filteredEditions, onInspectEdition]);

  const toggleType = (typeId: NftType) => {
    setSelectedTypes((prev) =>
      prev.includes(typeId) ? prev.filter((item) => item !== typeId) : [...prev, typeId]
    );
  };

  const resetFilters = () => {
    setQuery('');
    setSelectedTypes([]);
    setCreatorSlugFilter(null);
    setDateRange('all');
    setMinPriceSol(getMinListingPriceSol());
    setMaxPriceCapSol(catalogMaxPrice);
    setUnboundedMaxPrice(true);
    setStatusFilter('all');
    setVerifiedOnly(false);
    setSortBy('finest');
    if (creatorSlugFilter && onNavigateUrl) {
      onNavigateUrl('/market');
    }
  };

  const handleLinkClick = (e: React.MouseEvent<HTMLAnchorElement>, url: string) => {
    if (!onNavigateUrl) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigateUrl(url);
  };

  const activeMediumMeta = initialCategory ? getNftTypeMeta(initialCategory) : null;
  const activeMediumSeo = activeMediumMeta ? MEDIUM_SEO_COPY[activeMediumMeta.id] : null;

  return (
    <div className="mm-page-shell pt-2 pb-[clamp(2.5rem,6vw,4rem)] space-y-6">
      {activeMediumMeta && activeMediumSeo ? (
        <section className="mm-glass-card rounded-2xl px-5 py-4 sm:px-6 sm:py-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <div className="flex items-center gap-2 font-heading text-xs text-[#4B4039]">
              <a
                href="/market"
                onClick={(e) => handleLinkClick(e, '/market')}
                className="hover:text-[#D81B80] hover:underline"
              >
                Mint Market
              </a>
              <span aria-hidden="true">/</span>
              <span className="font-semibold text-[#1F1916]">{activeMediumMeta.label}</span>
            </div>
            <h1 className="font-heading text-lg sm:text-xl font-bold text-[#1F1916] flex items-center gap-2">
              <span
                aria-hidden="true"
                className="w-3 h-3 rounded-[3px] shrink-0"
                style={{
                  backgroundColor: activeMediumMeta.indicatorHex,
                  border: activeMediumMeta.borderHex
                    ? `1px solid ${activeMediumMeta.borderHex}`
                    : undefined,
                }}
              />
              <span>{activeMediumSeo.headline}</span>
            </h1>
            <p className="font-body text-xs sm:text-[13px] text-[#4B4039] leading-relaxed">
              {activeMediumSeo.summary}
            </p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-0.5 font-heading text-xs">
              <a
                href={getInsightDetailPath(activeMediumSeo.relatedInsightSlug)}
                onClick={(e) =>
                  handleLinkClick(e, getInsightDetailPath(activeMediumSeo.relatedInsightSlug))
                }
                className="font-semibold text-[#D81B80] hover:underline"
              >
                Read the {activeMediumMeta.label} Collector &amp; Artist Guide &rarr;
              </a>
              <a
                href={getAboutPath()}
                onClick={(e) => handleLinkClick(e, getAboutPath())}
                className="text-[#4B4039] hover:text-[#1F1916] hover:underline"
              >
                0% Resale Fees &middot; Direct Wallet Ownership
              </a>
            </div>
          </div>
          <nav aria-label="Artwork Medium Hubs" className="flex flex-wrap items-center gap-2 text-xs font-heading shrink-0">
            <a
              href="/market"
              onClick={(e) => handleLinkClick(e, '/market')}
              className="px-3 py-1.5 rounded-lg bg-[#E8D8C3]/65 text-[#1F1916] hover:bg-[#98E2C6]/45"
            >
              All Mediums
            </a>
            {NFT_TYPES.filter((t) => t.id !== activeMediumMeta.id)
              .slice(0, 4)
              .map((t) => (
                <a
                  key={t.id}
                  href={getMarketCategoryPath(t.id)}
                  onClick={(e) => handleLinkClick(e, getMarketCategoryPath(t.id))}
                  className="px-2.5 py-1.5 rounded-lg bg-[#E8D8C3]/45 text-[#4B4039] hover:text-[#1F1916] hover:bg-[#98E2C6]/35"
                >
                  {t.label}
                </a>
              ))}
          </nav>
        </section>
      ) : (
        <section className="mm-glass-card rounded-2xl px-5 py-4 sm:px-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="space-y-1">
            <h1 className="font-heading text-lg sm:text-xl font-bold text-[#1F1916]">
              Mint Market &ndash; 1-of-1 Digital Art on Solana
            </h1>
            <p className="font-body text-xs sm:text-[13px] text-[#4B4039]">
              Original 1-of-1 digital artworks on Solana &middot; All-inclusive Buy Now pricing &middot; 0% added resale fees.
            </p>
          </div>
          <nav aria-label="Gallery Guides" className="flex flex-wrap items-center gap-3 font-heading text-xs shrink-0">
            <a
              href={getInsightsPath()}
              onClick={(e) => handleLinkClick(e, getInsightsPath())}
              className="font-semibold text-[#D81B80] hover:underline"
            >
              Collector Insights
            </a>
            <span aria-hidden="true" className="text-[#6C5E54]">&middot;</span>
            <a
              href={getAboutPath()}
              onClick={(e) => handleLinkClick(e, getAboutPath())}
              className="text-[#4B4039] hover:text-[#1F1916] hover:underline"
            >
              About &amp; Verification
            </a>
          </nav>
        </section>
      )}

      {/* Search, Sort & Filter Dock */}
      <div className="mm-glass-card rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3">
          <div className="flex-1">
            <SearchField
              aria-label="Search Mint Market"
              value={query}
              onChange={setQuery}
              width="100%"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <Picker
              aria-label="Sort Catalog"
              selectedKey={sortBy}
              onSelectionChange={(key) => setSortBy((key as SortOption) ?? 'finest')}
              width="size-2400"
            >
              <Item key="finest">Featured</Item>
              <Item key="newest">Newest</Item>
              <Item key="price-asc">Price: Low to High</Item>
              <Item key="price-desc">Price: High to Low</Item>
            </Picker>

            <span
              data-testid="market-result-count"
              className="font-heading text-xs font-medium text-[#4B4039] tabular-nums whitespace-nowrap"
            >
              {filteredEditions.length} {filteredEditions.length === 1 ? 'listing' : 'listings'}
            </span>

            <button
              type="button"
              onClick={() => setFiltersExpanded((prev) => !prev)}
              aria-expanded={filtersExpanded}
              data-testid="market-filters-toggle"
              className={`relative overflow-hidden inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl font-heading text-xs font-semibold cursor-pointer border transition-colors shrink-0 ${
                filtersExpanded
                  ? 'bg-[#D81B80] text-[#FFF9FB] border-transparent shadow-sm'
                  : 'mm-glass-mint text-[#1F1916] border-[#FFF8EE]/65 hover:brightness-98'
              }`}
            >
              <SlidersHorizontal size={14} />
              <span>Filters</span>
            </button>
          </div>
        </div>

        {creatorSlugFilter && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#1F1916]/10 font-heading text-xs">
            <div className="flex items-center gap-2 text-[#1F1916]">
              <UserIcon size={13} className="text-[#D81B80]" />
              <span>
                Showing works by creator <strong>@{creatorSlugFilter}</strong>
              </span>
              <a
                href={getCreatorPath(creatorSlugFilter)}
                onClick={(e) => handleLinkClick(e, getCreatorPath(creatorSlugFilter))}
                className="text-[#D81B80] font-semibold hover:underline"
              >
                View Artist Portfolio
              </a>
            </div>
            <button
              type="button"
              onClick={() => {
                setCreatorSlugFilter(null);
                onNavigateUrl?.('/market');
              }}
              className="inline-flex items-center gap-1 text-[#4B4039] hover:text-[#D81B80] cursor-pointer"
            >
              <X size={12} />
              <span>Clear Creator</span>
            </button>
          </div>
        )}

        {filtersExpanded && (
          <div className="pt-4 border-t border-[#1F1916]/10 space-y-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-heading text-xs font-semibold text-[#4B4039]">
                  Category
                </span>
                {selectedTypes.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedTypes([])}
                    className="font-heading text-[11px] font-semibold text-[#D81B80] hover:underline cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedTypes([])}
                  aria-pressed={selectedTypes.length === 0}
                  data-testid="filter-type-all"
                  className={`px-3.5 py-1.5 rounded-xl font-heading text-xs cursor-pointer border transition-all ${
                    selectedTypes.length === 0
                      ? 'bg-[#1F1916] text-[#FFF9FB] border-[#1F1916] font-semibold shadow-xs'
                      : 'bg-[#E8D8C3]/55 text-[#4B4039] border-[#FFF8EE]/50 hover:bg-[#98E2C6]/35'
                  }`}
                >
                  All
                </button>

                {NFT_TYPES.map((typeItem) => {
                  const active = selectedTypes.includes(typeItem.id);
                  return (
                    <button
                      key={typeItem.id}
                      type="button"
                      onClick={() => toggleType(typeItem.id)}
                      aria-pressed={active}
                      data-testid={`filter-type-${typeItem.id.toLowerCase()}`}
                      className={`px-3 py-1.5 rounded-xl font-heading text-xs cursor-pointer border inline-flex items-center gap-2 transition-all ${
                        active
                          ? 'bg-[#1F1916] text-[#FFF9FB] border-[#1F1916] font-semibold shadow-xs'
                          : 'bg-[#E8D8C3]/55 text-[#1F1916] border-[#FFF8EE]/50 hover:bg-[#98E2C6]/35'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className="w-2.5 h-2.5 rounded-[3px] shrink-0"
                        style={{
                          backgroundColor: typeItem.indicatorHex,
                          border: typeItem.borderHex
                            ? `1px solid ${active ? '#FFF9FB' : typeItem.borderHex}`
                            : active
                              ? '1px solid rgba(255,249,251,0.4)'
                              : undefined,
                        }}
                      />
                      <span>{typeItem.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
              <Picker
                label="Published"
                selectedKey={dateRange}
                onSelectionChange={(key) =>
                  setDateRange((key as DateRangeFilter) ?? 'all')
                }
                width="100%"
              >
                {DATE_RANGE_OPTIONS.map((opt) => (
                  <Item key={opt.key}>{opt.label}</Item>
                ))}
              </Picker>

              <Picker
                label="Availability"
                selectedKey={statusFilter}
                onSelectionChange={(key) =>
                  setStatusFilter((key as StatusFilter) ?? 'all')
                }
                width="100%"
              >
                {STATUS_OPTIONS.map((opt) => (
                  <Item key={opt.key}>{opt.label}</Item>
                ))}
              </Picker>

              <div className="space-y-1.5">
                <Slider
                  label="Min Price (SOL)"
                  minValue={getMinListingPriceSol()}
                  maxValue={catalogMaxPrice}
                  step={0.25}
                  value={minPriceSol}
                  onChange={setMinPriceSol}
                  width="100%"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-heading text-[11px] font-semibold text-[#4B4039]">
                    Max Price ({unboundedMaxPrice ? 'Any SOL' : formatSol(maxPriceCapSol, 2)})
                  </span>
                  <button
                    type="button"
                    onClick={() => setUnboundedMaxPrice((prev) => !prev)}
                    className="font-heading text-[11px] font-semibold text-[#D81B80] hover:underline cursor-pointer"
                  >
                    {unboundedMaxPrice ? 'Set Max' : 'Any Max'}
                  </button>
                </div>
                {!unboundedMaxPrice && (
                  <Slider
                    aria-label="Max Price (SOL)"
                    minValue={Math.max(getMinListingPriceSol(), minPriceSol)}
                    maxValue={catalogMaxPrice}
                    step={0.25}
                    value={Math.max(minPriceSol, maxPriceCapSol)}
                    onChange={setMaxPriceCapSol}
                    width="100%"
                  />
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#1F1916]/10">
              <label className="inline-flex items-center gap-2 cursor-pointer font-heading text-xs text-[#1F1916]">
                <input
                  type="checkbox"
                  checked={verifiedOnly}
                  onChange={(e) => setVerifiedOnly(e.target.checked)}
                  className="accent-[#D81B80] w-4 h-4 rounded"
                />
                <span>Verified Listings Only</span>
              </label>

              <button
                type="button"
                onClick={resetFilters}
                className="px-4 py-2 rounded-xl bg-[#E8D8C3]/65 hover:bg-[#98E2C6]/45 border border-[#FFF8EE]/65 font-heading text-xs font-medium text-[#D81B80] cursor-pointer"
              >
                Reset Filters
              </button>
            </div>
          </div>
        )}
      </div>

      {filteredEditions.length === 0 ? (
        <div className="mm-glass-card rounded-2xl p-12 text-center space-y-3">
          <h2 className="font-heading text-lg font-bold text-[#1F1916]">
            {editions.length === 0
              ? 'No live artworks listed right now'
              : 'No matching artworks found'}
          </h2>
          <p className="font-body text-xs sm:text-sm text-[#4B4039] max-w-md mx-auto">
            {editions.length === 0
              ? 'Publish a verified 1-of-1 artwork in Mint Machine with zero upfront fees to open the live gallery.'
              : 'Try adjusting your category, creator, or price filters.'}
          </p>
          {editions.length === 0 ? (
            <a
              href="/mint"
              onClick={(e) => handleLinkClick(e, '/mint')}
              className="mt-2 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#D81B80] text-[#FFF9FB] font-heading text-xs font-semibold shadow-sm hover:brightness-105"
            >
              <Plus size={14} />
              <span>Publish First 1-of-1 Artwork</span>
            </a>
          ) : (
            <button
              type="button"
              onClick={resetFilters}
              className="mt-2 px-5 py-2.5 rounded-xl bg-[#D81B80] text-[#FFF9FB] font-heading text-xs font-semibold cursor-pointer"
            >
              Reset Filters
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,16.25rem),1fr))] gap-[clamp(1rem,1.8vw,1.35rem)] items-stretch">
          {filteredEditions.map((edition) => {
            const actionState = resolveEditionActionState(edition, {
              isOwned: ownedIds.has(edition.id),
              connected,
              walletAddress: publicKey?.toBase58() ?? null,
              solBalance,
            });
            const formattedPrice = formatSol(actionState.finalPriceSol, 4);
            const typeMeta = getNftTypeMeta(edition.nftType);
            const listingPath = getMarketListingPath(edition);
            const creatorHref = edition.creatorSlug ? getCreatorPath(edition.creatorSlug) : null;

            const statusColorClass =
              actionState.kind === 'owned'
                ? 'text-[#1F1916]'
                : actionState.kind === 'creator'
                  ? 'text-[#1F1916] font-bold'
                  : actionState.canCollect
                    ? 'text-[#D81B80]'
                    : 'text-[#6C5E54]';

            const handleCardAction = (e: React.MouseEvent) => {
              e.stopPropagation();
              if (!actionState.canCollect) {
                if (onNavigateUrl) {
                  onNavigateUrl(listingPath);
                } else {
                  onInspectEdition(edition);
                }
                return;
              }
              onRequestAtomicBuy(edition);
            };

            return (
              <article
                key={edition.id}
                data-testid={`market-card-${edition.id}`}
                onMouseEnter={() => setActiveCardId(edition.id)}
                onFocus={() => setActiveCardId(edition.id)}
                role="group"
                tabIndex={0}
                aria-label={`${edition.title} — open Quick Look`}
                onClick={(e) => {
                  // Clicks on the Buy Now / eye buttons have their own
                  // behaviour and must not also open the popover.
                  const target = e.target as HTMLElement | null;
                  if (target?.closest('button')) return;
                  onInspectEdition(edition);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.code === 'Space') {
                    e.preventDefault();
                    // Stop the window-level Space shortcut from also firing,
                    // so the popover is opened exactly once.
                    e.stopPropagation();
                    onInspectEdition(edition);
                  }
                }}
                className="mm-glass-card mm-glass-card-interactive rounded-2xl p-4 h-full flex flex-col justify-between gap-4 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#D81B80]"
              >
                <div className="space-y-3.5">
                  {/* Top Row: Listing Code + Availability */}
                  <div className="flex items-center justify-between gap-2 font-heading text-[11px]">
                    <span className="font-bold text-[#6C5E54] tabular-nums">
                      {edition.code}
                    </span>
                    <div className="flex items-center gap-2">
                      <span className={`font-semibold ${statusColorClass}`}>
                        {actionState.statusLabel}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onInspectEdition(edition);
                        }}
                        aria-label={`Quick inspect ${edition.title}`}
                        title="Quick Look (Space)"
                        className="p-1 rounded-md text-[#6C5E54] hover:text-[#D81B80] hover:bg-[#98E2C6]/30 cursor-pointer"
                      >
                        <Eye size={12} />
                      </button>
                    </div>
                  </div>

                  {/* Crawlable Link to Dedicated Artwork Page (/market/:slug) */}
                  <a
                    href={listingPath}
                    onClick={(e) => {
                      // Modified clicks (cmd/ctrl/shift/middle) still open the
                      // dedicated artwork page in a new tab.
                      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
                        return;
                      }
                      e.preventDefault();
                      e.stopPropagation();
                      onInspectEdition(edition);
                    }}
                    aria-label={`Quick look at ${edition.title}`}
                    className="block group focus-visible:outline-2 focus-visible:outline-[#D81B80] rounded-xl"
                  >
                    <NativeArtworkFrame
                      src={edition.imageUrl}
                      alt={`${edition.title} — 1-of-1 ${edition.nftType} digital artwork by ${edition.craftedBy} on Solana`}
                      initialWidth={edition.imageWidth}
                      initialHeight={edition.imageHeight}
                      maxHeightPx={272}
                      maxViewportHeightRatio={0.28}
                      isVectorSvg={edition.imageMimeType === 'image/svg+xml'}
                      fallbackTitle={edition.title}
                      frameClassName="group-hover:border-[#D81B80]/55 group-hover:shadow-md"
                    />
                    <span className="sr-only">View {edition.title}</span>
                  </a>

                  {/* Artwork Title & Creator */}
                  <div className="space-y-1.5 pt-1">
                    <h2 className="font-heading text-sm font-bold text-[#1F1916] leading-snug line-clamp-1">
                      <a
                        href={listingPath}
                        onClick={(e) => {
                          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
                            return;
                          }
                          e.preventDefault();
                          e.stopPropagation();
                          onInspectEdition(edition);
                        }}
                        className="hover:text-[#D81B80] transition-colors"
                      >
                        {edition.title}
                      </a>
                    </h2>
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        aria-hidden="true"
                        className="w-2 h-2 rounded-[2px] shrink-0"
                        style={{
                          backgroundColor: typeMeta.indicatorHex,
                          border: typeMeta.borderHex
                            ? `1px solid ${typeMeta.borderHex}`
                            : undefined,
                        }}
                      />
                      <span className="font-heading text-[11px] font-semibold text-[#1F1916] shrink-0">
                        {typeMeta.label}
                      </span>
                      <span aria-hidden="true" className="text-[#6C5E54] text-xs">
                        &middot;
                      </span>
                      {creatorHref ? (
                        <a
                          href={creatorHref}
                          onClick={(e) => handleLinkClick(e, creatorHref)}
                          className="font-body text-xs text-[#D81B80] font-medium truncate hover:underline"
                        >
                          {edition.craftedBy}
                        </a>
                      ) : (
                        <span className="font-body text-xs text-[#4B4039] truncate">
                          {edition.craftedBy}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Footer Row: All-Inclusive Price, Date & Buy Now CTA */}
                <div className="flex items-end justify-between gap-3 pt-2.5 border-t border-[#1F1916]/10">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-1.5">
                      <span className="font-heading text-sm font-bold text-[#1F1916] tabular-nums">
                        {formattedPrice}
                      </span>
                      {actionState.isLowBalance && actionState.helperMessage && (
                        <span
                          title={actionState.helperMessage}
                          className="inline-flex items-center gap-0.5 text-[10px] text-[#D81B80] font-semibold font-heading"
                        >
                          <AlertCircle size={10} />
                          <span>Low SOL</span>
                        </span>
                      )}
                    </div>
                    <div className="font-heading text-[11px] text-[#6C5E54] truncate">
                      {edition.publishedAtLabel}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleCardAction}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-heading text-[11px] font-semibold cursor-pointer transition-colors shrink-0 ${
                      !actionState.canCollect
                        ? 'bg-[#E8D8C3]/75 text-[#1F1916] border border-[#FFF8EE]/70 hover:bg-[#98E2C6]/45'
                        : 'bg-[#D81B80] text-[#FFF9FB] hover:brightness-105 shadow-xs'
                    }`}
                  >
                    {actionState.kind === 'owned' ? (
                      <>
                        <Check size={12} />
                        <span>Owned</span>
                      </>
                    ) : actionState.kind === 'sold' ? (
                      <span>Sold</span>
                    ) : actionState.kind === 'creator' ? (
                      <span>Your Listing</span>
                    ) : actionState.kind === 'unavailable' ? (
                      <span>Unavailable</span>
                    ) : (
                      <>
                        <ShoppingBag size={12} />
                        <span>Buy Now</span>
                      </>
                    )}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
