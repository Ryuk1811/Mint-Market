import { ActionButton } from '@adobe/react-spectrum';
import { PButton, PHeading, PText } from '@porsche-design-system/components-react';
import { ArrowRightIcon, EyeIcon, PlusIcon } from '@primer/octicons-react';
import { getNftTypeMeta } from '../lib/nftTypes';
import type { MarketplaceEdition, NavTabId } from '../types/marketplace';
import { formatSol } from '../utils/marketplaceLogic';

interface HomeViewProps {
  editions: readonly MarketplaceEdition[];
  onNavigate: (tab: NavTabId) => void;
  onInspectEdition: (edition: MarketplaceEdition) => void;
}

export function HomeView({ editions, onNavigate, onInspectEdition }: HomeViewProps) {
  const shelfEditions = editions.filter((e) => e.featuredOnShelf).slice(0, 4);
  const waterfallEditions = editions.slice(0, 9);

  return (
    <div className="max-w-[1340px] mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-20 space-y-14">
      {/* Airy Editorial Intro Band */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        <div className="lg:col-span-7 space-y-5">
          <h1 className="font-heading text-3xl sm:text-4xl lg:text-[44px] leading-[1.15] font-bold text-[#1F1916] [text-wrap:balance]">
            Curated 1-of-1 editions, sculpted in{' '}
            <span className="text-[#D81B80]">glass</span> and{' '}
            <span
              className="px-2 py-0.5 rounded-xl inline-block"
              style={{ background: 'rgba(152, 226, 198, 0.52)' }}
            >
              mint light
            </span>.
          </h1>
          <div className="font-body text-[15px] sm:text-base text-[#2A221D] max-w-2xl leading-relaxed">
            <PText>
              Explore verified 1-of-1 digital artworks curated across gallery shelves on Solana,
              browse Mint Market by category and price, or create your own edition inside Mint
              Machine.
            </PText>
          </div>

          <div className="flex flex-wrap items-center gap-3.5 pt-1">
            <button
              type="button"
              onClick={() => onNavigate('mint-market')}
              className="relative overflow-hidden inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#D81B80] text-[#FFF9FB] font-heading text-xs sm:text-[13px] font-semibold cursor-pointer shadow-lg hover:brightness-105 transition-all"
            >
              <md-ripple></md-ripple>
              <span>Browse Mint Market</span>
              <ArrowRightIcon size={15} />
            </button>

            <PButton
              type="button"
              variant="secondary"
              onClick={() => onNavigate('mint-machine')}
            >
              <span className="inline-flex items-center gap-2 font-heading text-xs">
                <PlusIcon size={14} />
                Open Mint Machine
              </span>
            </PButton>
          </div>
        </div>

        {/* Stacked Gallery Preview Card */}
        <div className="lg:col-span-5">
          <div className="mm-glass-card rounded-2xl p-5 relative">
            <md-elevation></md-elevation>
            {shelfEditions[0] && (
              <>
                <div className="mm-glass-well rounded-xl p-2.5 mb-4">
                  <img
                    src={shelfEditions[0].imageUrl}
                    alt={shelfEditions[0].title}
                    referrerPolicy="no-referrer"
                    className="w-full h-56 sm:h-64 object-cover rounded-lg"
                  />
                </div>
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="font-heading text-base font-bold text-[#1F1916]">
                      {shelfEditions[0].title}
                    </h2>
                    <p className="font-body text-xs text-[#4B4039] tabular-nums inline-flex items-center gap-1.5">
                      <span
                        aria-hidden="true"
                        className="w-2 h-2 rounded-[2px] shrink-0"
                        style={{
                          backgroundColor: getNftTypeMeta(shelfEditions[0].nftType).indicatorHex,
                          border: getNftTypeMeta(shelfEditions[0].nftType).borderHex
                            ? `1px solid ${getNftTypeMeta(shelfEditions[0].nftType).borderHex}`
                            : undefined,
                        }}
                      />
                      <span>{shelfEditions[0].nftType}</span>
                      <span aria-hidden="true">&middot;</span>
                      <span>{shelfEditions[0].craftedBy}</span>
                      <span aria-hidden="true">&middot;</span>
                      <span>{formatSol(shelfEditions[0].priceSol, 2)}</span>
                    </p>
                  </div>
                  <ActionButton onPress={() => onInspectEdition(shelfEditions[0])}>
                    <span className="font-heading text-xs">Quick Look</span>
                  </ActionButton>
                </div>
              </>
            )}
          </div>
        </div>
      </section>

      {/* Section 1: Curated Horizontal Gallery Shelves */}
      <section aria-labelledby="curated-shelves-heading" className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <PHeading
            id="curated-shelves-heading"
            size="large"
            tag="h2"
            className="font-heading text-xl sm:text-2xl font-bold text-[#1F1916]"
          >
            Gallery Shelf Highlights
          </PHeading>
          <button
            type="button"
            onClick={() => onNavigate('mint-market')}
            className="font-heading text-xs font-semibold text-[#1F1916] hover:text-[#D81B80] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <span>View Full Catalog</span>
            <ArrowRightIcon size={14} />
          </button>
        </div>

        <div className="mm-shelf-scroll flex gap-5 overflow-x-auto pb-4 pt-1 snap-x">
          {shelfEditions.map((edition) => {
            const typeMeta = getNftTypeMeta(edition.nftType);
            return (
              <article
                key={edition.id}
                className="mm-glass-card mm-glass-card-interactive snap-start shrink-0 w-[290px] sm:w-[330px] rounded-2xl p-4 flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <span className="font-heading text-xs font-semibold text-[#1F1916] truncate">
                      {edition.title}
                    </span>
                    <span className="font-heading text-xs font-bold text-[#D81B80] tabular-nums shrink-0">
                      {formatSol(edition.priceSol, 2)}
                    </span>
                  </div>

                  <div className="mm-glass-well rounded-xl p-2 mb-3">
                    <img
                      src={edition.imageUrl}
                      alt={edition.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-44 object-cover rounded-lg"
                    />
                  </div>

                  <p className="font-body text-xs text-[#4B4039] leading-relaxed line-clamp-2">
                    {edition.sidenote}
                  </p>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-[#1F1916]/10">
                  <span className="inline-flex items-center gap-1.5 font-heading text-[11px] text-[#4B4039]">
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
                    <span>{edition.craftedBy}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => onInspectEdition(edition)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#98E2C6]/50 hover:bg-[#98E2C6]/80 text-[#1F1916] font-heading text-[11px] font-semibold cursor-pointer transition-colors border border-[#FFF8EE]/60"
                  >
                    <EyeIcon size={13} />
                    <span>Inspect</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Section 2: Variable-Height Masonry Waterfall */}
      <section aria-labelledby="masonry-waterfall-heading" className="space-y-5">
        <h2
          id="masonry-waterfall-heading"
          className="font-heading text-xl sm:text-2xl font-bold text-[#1F1916]"
        >
          Masonry Gallery
        </h2>

        <div className="columns-1 md:columns-2 xl:columns-3 gap-6 space-y-6">
          {waterfallEditions.map((edition) => {
            const typeMeta = getNftTypeMeta(edition.nftType);
            const heightClass =
              edition.aspect === '3:4'
                ? 'h-80'
                : edition.aspect === '1:1'
                  ? 'h-64'
                  : 'h-52';

            return (
              <article
                key={edition.id}
                className="break-inside-avoid mm-glass-card mm-glass-card-interactive rounded-2xl p-4 sm:p-5 space-y-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-heading text-[11px] text-[#4B4039]">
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
                  <span className="font-heading text-xs font-bold text-[#D81B80] tabular-nums">
                    {formatSol(edition.priceSol, 2)}
                  </span>
                </div>

                <div className="mm-glass-well rounded-xl p-2">
                  <img
                    src={edition.imageUrl}
                    alt={edition.title}
                    referrerPolicy="no-referrer"
                    className={`w-full ${heightClass} object-cover rounded-lg`}
                  />
                </div>

                <div className="space-y-1.5">
                  <h3 className="font-heading text-base font-bold text-[#1F1916]">
                    {edition.title}
                  </h3>
                  <p className="font-body text-[13px] text-[#4B4039] leading-relaxed">
                    {edition.sidenote}
                  </p>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-[#1F1916]/10">
                  <span className="font-body text-xs text-[#6C5E54]">
                    {edition.craftedBy} &middot; {edition.publishedAtLabel}
                  </span>
                  <button
                    type="button"
                    onClick={() => onInspectEdition(edition)}
                    className="font-heading text-xs font-semibold text-[#D81B80] hover:underline cursor-pointer"
                  >
                    Quick Look &rarr;
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
