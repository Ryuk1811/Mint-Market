import { useEffect, useMemo, useState } from 'react';
import { Item, Picker, SearchField, Slider } from '@adobe/react-spectrum';
import { SlidersIcon } from '@primer/octicons-react';
import type {
  AtomicEventEntry,
  EditionSeries,
  MarketplaceEdition,
  MaterialFinish,
} from '../types/marketplace';
import {
  filterAndSortListings,
  formatSol,
  type FilterCriteria,
} from '../utils/marketplaceLogic';
import { AtomicEventsPanel } from './AtomicEventsPanel';
import { ScopedWalletBar } from './ScopedWalletBar';

interface MintMarketViewProps {
  editions: readonly MarketplaceEdition[];
  ownedIds: ReadonlySet<string>;
  atomicEvents: readonly AtomicEventEntry[];
  onInspectEdition: (edition: MarketplaceEdition) => void;
  onRequestAtomicBuy: (edition: MarketplaceEdition) => void;
  onAtomicEvent: (event: AtomicEventEntry) => void;
}

const SERIES_OPTIONS: Array<EditionSeries | 'All'> = [
  'All',
  'Refraction',
  'Monolith',
  'Botanical',
  'Chrono',
  'Studio Mint',
];

const FINISH_OPTIONS: Array<MaterialFinish | 'All'> = [
  'All',
  'Frosted Mint',
  'Silky Travertine',
  'Magenta Anodized',
];

export function MintMarketView({
  editions,
  ownedIds,
  atomicEvents,
  onInspectEdition,
  onRequestAtomicBuy,
  onAtomicEvent,
}: MintMarketViewProps) {
  const [query, setQuery] = useState('');
  const [series, setSeries] = useState<EditionSeries | 'All'>('All');
  const [finish, setFinish] = useState<MaterialFinish | 'All'>('All');
  const [maxPriceSol, setMaxPriceSol] = useState(6);
  const [sortBy, setSortBy] = useState<FilterCriteria['sortBy']>('featured');
  const [filtersExpanded, setFiltersExpanded] = useState(false);
  const [eventsOpen, setEventsOpen] = useState(false);
  const [activeCardId, setActiveCardId] = useState<string | null>(null);

  const filteredEditions = useMemo(
    () =>
      filterAndSortListings(editions, {
        query,
        series,
        finish,
        maxPriceSol,
        sortBy,
      }),
    [editions, query, series, finish, maxPriceSol, sortBy]
  );

  // Spacebar Quick Look trigger on focused/hovered card
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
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

  const resetFilters = () => {
    setQuery('');
    setSeries('All');
    setFinish('All');
    setMaxPriceSol(6);
    setSortBy('featured');
  };

  return (
    <div className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-20 space-y-5">
      {/* Scoped Solana Mainnet Wallet Connection & Atomic Event Trigger */}
      <ScopedWalletBar
        scopeLabel="Mint Market"
        eventsCount={atomicEvents.length}
        eventsOpen={eventsOpen}
        onToggleEvents={() => setEventsOpen((prev) => !prev)}
        onAtomicEvent={onAtomicEvent}
      />

      {eventsOpen && (
        <AtomicEventsPanel
          events={atomicEvents}
          title="Mint Market Atomic Events"
        />
      )}

      {/* Command Search & SOL Filters Dock */}
      <div className="mm-glass-card rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="flex-1">
            <SearchField
              aria-label="Search Mint Market editions"
              value={query}
              onChange={setQuery}
              width="100%"
            />
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span
              data-testid="market-result-count"
              className="font-heading text-xs font-medium text-[#4B4039] tabular-nums whitespace-nowrap"
            >
              {filteredEditions.length} / {editions.length}
            </span>

            <button
              type="button"
              onClick={() => setFiltersExpanded((prev) => !prev)}
              aria-expanded={filtersExpanded}
              className={`relative overflow-hidden inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl font-heading text-xs font-semibold cursor-pointer border transition-colors shrink-0 ${
                filtersExpanded
                  ? 'bg-[#D81B80] text-[#FFF9FB] border-transparent shadow-sm'
                  : 'mm-glass-mint text-[#1F1916] border-[#FFF8EE]/65 hover:brightness-98'
              }`}
            >
              <md-ripple></md-ripple>
              <SlidersIcon size={14} />
              <span>Filters</span>
            </button>
          </div>
        </div>

        {filtersExpanded && (
          <div className="pt-3 border-t border-[#1F1916]/10 space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-heading text-xs font-semibold text-[#4B4039] mr-1">
                Series:
              </span>
              {SERIES_OPTIONS.map((opt) => {
                const isSelected = series === opt;
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setSeries(opt)}
                    className={`px-3.5 py-1.5 rounded-xl font-heading text-xs font-medium cursor-pointer border transition-all ${
                      isSelected
                        ? 'bg-[#98E2C6]/65 text-[#1F1916] border-[#FFF8EE]/75 shadow-xs font-semibold'
                        : 'bg-[#E8D8C3]/55 text-[#4B4039] border-[#FFF8EE]/50 hover:bg-[#98E2C6]/35'
                    }`}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
              <Picker
                label="Material Finish"
                selectedKey={finish}
                onSelectionChange={(key) =>
                  setFinish((key as MaterialFinish | 'All') ?? 'All')
                }
                width="100%"
              >
                {FINISH_OPTIONS.map((opt) => (
                  <Item key={opt}>{opt}</Item>
                ))}
              </Picker>

              <Picker
                label="Sort Catalog"
                selectedKey={sortBy}
                onSelectionChange={(key) =>
                  setSortBy((key as FilterCriteria['sortBy']) ?? 'featured')
                }
                width="100%"
              >
                <Item key="featured">Curated Featured</Item>
                <Item key="price-asc">Price: Low to High (SOL)</Item>
                <Item key="price-desc">Price: High to Low (SOL)</Item>
                <Item key="resonance-desc">Resonance: Highest</Item>
              </Picker>

              <div className="flex items-end gap-3">
                <div className="flex-1">
                  <Slider
                    label="Max Price (SOL)"
                    minValue={0.25}
                    maxValue={6}
                    step={0.25}
                    value={maxPriceSol}
                    onChange={setMaxPriceSol}
                    width="100%"
                  />
                </div>
                <button
                  type="button"
                  onClick={resetFilters}
                  className="px-3.5 py-2 rounded-xl bg-[#E8D8C3]/65 hover:bg-[#98E2C6]/45 border border-[#FFF8EE]/65 font-heading text-xs font-medium text-[#D81B80] cursor-pointer shrink-0"
                >
                  Reset
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Empty State */}
      {filteredEditions.length === 0 ? (
        <div className="mm-glass-card rounded-2xl p-12 text-center space-y-3">
          <h2 className="font-heading text-lg font-bold text-[#1F1916]">
            No matching editions found
          </h2>
          <button
            type="button"
            onClick={resetFilters}
            className="mt-2 px-5 py-2.5 rounded-xl bg-[#D81B80] text-[#FFF9FB] font-heading text-xs font-semibold cursor-pointer"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        /* 5-Column Responsive Discovery Deck */
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4 sm:gap-5">
          {filteredEditions.map((edition) => {
            const isOwned = ownedIds.has(edition.id);
            const isMinted = edition.status === 'minted';
            const hasLiveVoucher = Boolean(edition.voucher && edition.creatorSignatureBase58);
            return (
              <article
                key={edition.id}
                data-testid={`market-card-${edition.id}`}
                onMouseEnter={() => setActiveCardId(edition.id)}
                onFocus={() => setActiveCardId(edition.id)}
                className="mm-glass-card mm-glass-card-interactive rounded-2xl p-3.5 flex flex-col justify-between gap-3"
              >
                {/* Top Card Header Row */}
                <div className="flex items-start justify-between gap-2">
                  <h2 className="font-heading text-[13px] font-bold text-[#1F1916] leading-snug line-clamp-1">
                    {edition.title}
                  </h2>
                  <span className="font-heading text-xs font-bold text-[#D81B80] tabular-nums shrink-0">
                    {edition.resonanceIndex} RS
                  </span>
                </div>

                {/* Recessed Frosted Artwork Well */}
                <button
                  type="button"
                  onClick={() => onInspectEdition(edition)}
                  aria-label={`Quick Look ${edition.title}`}
                  className="mm-glass-well rounded-xl p-1.5 overflow-hidden cursor-pointer border-0 text-left block w-full group focus-visible:outline-2 focus-visible:outline-[#D81B80]"
                >
                  <img
                    src={edition.imageUrl}
                    alt={edition.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-48 object-cover rounded-lg transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                </button>

                {/* Structured Bottom Spec Rows */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="px-2 py-0.5 rounded-md bg-[#1F1916] text-[#FFF9FB] font-heading text-[10px] font-bold shrink-0">
                        #{String(edition.editionNumber).padStart(2, '0')}
                      </span>
                      <span className="font-body text-xs text-[#4B4039] truncate">
                        {edition.series}
                      </span>
                    </div>
                    <span className="font-heading text-sm font-bold text-[#1F1916] tabular-nums shrink-0">
                      {formatSol(edition.priceSol, 2)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#1F1916]/10">
                    <span className="font-heading text-[11px] text-[#6C5E54] truncate">
                      {hasLiveVoucher ? 'Lazy Voucher' : edition.finish}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        isOwned || isMinted
                          ? onInspectEdition(edition)
                          : onRequestAtomicBuy(edition)
                      }
                      className={`font-heading text-[11px] font-semibold cursor-pointer shrink-0 ${
                        isOwned || isMinted
                          ? 'text-[#1F1916]'
                          : 'text-[#D81B80] hover:underline'
                      }`}
                    >
                      {isOwned
                        ? 'Held ✓'
                        : isMinted
                          ? 'Minted'
                          : hasLiveVoucher
                            ? 'Buy & Mint'
                            : 'Acquire'}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
