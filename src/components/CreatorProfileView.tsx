import { useEffect, useMemo, useRef, useState } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import {
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  Globe,
  ShoppingBag,
  Sparkles,
} from 'lucide-react';
import { fetchPublicCreatorPortfolioData } from '../lib/firestoreLedger';
import { ExplorerButtonGroup } from './ExplorerButtonGroup';
import { getNftTypeMeta } from '../lib/nftTypes';
import {
  getCreatorPath,
  getDocPath,
  getMarketCategoryPath,
  getMarketFilterPath,
  getMarketListingPath,
} from '../lib/routes';
import type { CreatorProfile, MarketplaceEdition } from '../types/marketplace';
import {
  formatSol,
  resolveEditionActionState,
  truncateAddress,
} from '../utils/marketplaceLogic';
import { NativeArtworkFrame } from './NativeArtworkFrame';
import { useSolanaSession } from './SolanaWalletProvider';

interface CreatorProfileViewProps {
  slug: string;
  cachedEditions: readonly MarketplaceEdition[];
  ownedIds: ReadonlySet<string>;
  onRequestAtomicBuy: (edition: MarketplaceEdition) => void;
  onNavigateUrl: (url: string) => void;
  onDataLoaded?: (data: {
    profile: CreatorProfile | null;
    listings: MarketplaceEdition[];
    selfMints: MarketplaceEdition[];
  }) => void;
}

type CreatorWorkFilter = 'all' | 'listed' | 'sold' | 'self-mint';

export function CreatorProfileView({
  slug,
  cachedEditions,
  ownedIds,
  onRequestAtomicBuy,
  onNavigateUrl,
  onDataLoaded,
}: CreatorProfileViewProps) {
  const { connected, publicKey } = useWallet();
  const { solBalance } = useSolanaSession();

  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<CreatorProfile | null>(null);
  const [creatorListings, setCreatorListings] = useState<MarketplaceEdition[]>([]);
  const [selfMints, setSelfMints] = useState<MarketplaceEdition[]>([]);
  const [workFilter, setWorkFilter] = useState<CreatorWorkFilter>('all');
  const [copiedUrl, setCopiedUrl] = useState(false);
  const onDataLoadedRef = useRef(onDataLoaded);
  onDataLoadedRef.current = onDataLoaded;

  useEffect(() => {
    let active = true;
    setLoading(true);
    void fetchPublicCreatorPortfolioData(slug).then((data) => {
      if (!active) return;
      setProfile(data.profile);
      setCreatorListings(data.listings);
      setSelfMints(data.selfMints);
      setLoading(false);
      onDataLoadedRef.current?.(data);
    });
    return () => {
      active = false;
    };
  }, [slug]);

  // Merge live client catalog updates (e.g., recently settled item in current session)
  const mergedMarketWorks = useMemo(() => {
    const byId = new Map<string, MarketplaceEdition>();
    for (const item of creatorListings) {
      byId.set(item.id, item);
    }
    if (profile) {
      for (const item of cachedEditions) {
        if (
          item.status !== 'cancelled' &&
          (item.creatorUid === profile.uid || item.creatorSlug?.toLowerCase() === profile.slug)
        ) {
          byId.set(item.id, item);
        }
      }
    }
    return Array.from(byId.values()).sort(
      (a, b) => Date.parse(b.publishedAtIso) - Date.parse(a.publishedAtIso)
    );
  }, [creatorListings, cachedEditions, profile]);

  const allWorks = useMemo(() => {
    const seen = new Set<string>();
    const combined: Array<{ edition: MarketplaceEdition; isSelfMint: boolean }> = [];
    for (const item of mergedMarketWorks) {
      seen.add(item.id);
      combined.push({ edition: item, isSelfMint: false });
    }
    for (const item of selfMints) {
      if (!seen.has(item.id)) {
        combined.push({ edition: item, isSelfMint: true });
      }
    }
    return combined.sort(
      (a, b) => Date.parse(b.edition.publishedAtIso) - Date.parse(a.edition.publishedAtIso)
    );
  }, [mergedMarketWorks, selfMints]);

  const stats = useMemo(() => {
    const listed = mergedMarketWorks.filter(
      (w) => w.status === 'listed' || w.status === 'settling'
    ).length;
    const sold = mergedMarketWorks.filter((w) => w.status === 'minted').length;
    return {
      all: allWorks.length,
      listed,
      sold,
      selfMint: selfMints.length,
    };
  }, [allWorks.length, mergedMarketWorks, selfMints.length]);

  const filteredWorks = useMemo(() => {
    return allWorks.filter(({ edition, isSelfMint }) => {
      if (workFilter === 'listed') {
        return !isSelfMint && (edition.status === 'listed' || edition.status === 'settling');
      }
      if (workFilter === 'sold') {
        return !isSelfMint && edition.status === 'minted';
      }
      if (workFilter === 'self-mint') {
        return isSelfMint;
      }
      return true;
    });
  }, [allWorks, workFilter]);

  const handleLinkClick = (e: React.MouseEvent<HTMLAnchorElement>, url: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigateUrl(url);
  };

  const handleCopyShareUrl = async () => {
    if (!profile) return;
    const path = getCreatorPath(profile.slug);
    const fullUrl =
      typeof window !== 'undefined'
        ? `${window.location.origin}${path}`
        : `https://mintmarket.org${path}`;
    await navigator.clipboard.writeText(fullUrl).catch(() => undefined);
    setCopiedUrl(true);
    window.setTimeout(() => setCopiedUrl(false), 1800);
  };

  if (loading && !profile) {
    return (
      <div className="mm-page-shell pt-2 pb-12">
        <div className="mm-glass-card rounded-2xl p-10 text-center">
          <p className="font-heading text-sm font-semibold text-[#4B4039]">
            Loading creator showcase...
          </p>
        </div>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="mm-page-shell pt-2 pb-12">
        <div className="mm-glass-card rounded-2xl p-8 sm:p-12 text-center space-y-4">
          <h1 className="font-heading text-xl sm:text-2xl font-bold text-[#1F1916]">
            Creator portfolio not found
          </h1>
          <p className="font-body text-sm text-[#4B4039] max-w-md mx-auto">
            No public creator portfolio is published at /creator/{slug}. Claim your own handle from
            Portfolio once signed in.
          </p>
          <a
            href="/market"
            onClick={(e) => handleLinkClick(e, '/market')}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#D81B80] text-[#FFF9FB] font-heading text-xs font-semibold shadow-sm hover:brightness-105"
          >
            <ArrowLeft size={14} />
            <span>Browse Mint Market</span>
          </a>
        </div>
      </div>
    );
  }

  const shareUrlDisplay = `mintmarket.org${getCreatorPath(profile.slug)}`;
  const marketCreatorHref = getMarketFilterPath({ creatorSlug: profile.slug });

  return (
    <div className="mm-page-shell pt-2 pb-[clamp(2.5rem,6vw,4rem)] space-y-6">
      {/* Creator Header Showcase Banner */}
      <section className="mm-glass-card rounded-3xl p-6 sm:p-8 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-6">
          <div className="space-y-3 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2 font-heading text-xs text-[#6C5E54]">
              <span className="px-2.5 py-1 rounded-lg bg-[#98E2C6]/50 border border-[#FFF8EE]/75 font-semibold text-[#1F1916]">
                1-of-1 Creator Showcase
              </span>
              <span className="font-semibold text-[#D81B80]">@{profile.slug}</span>
            </div>

            <h1 className="font-heading text-2xl sm:text-3xl font-bold text-[#1F1916]">
              {profile.displayName}
            </h1>

            {profile.bio && (
              <p className="font-body text-sm sm:text-[15px] text-[#2A221D] leading-relaxed">
                {profile.bio}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-1 font-heading text-xs text-[#4B4039]">
              {profile.walletAddress && (
                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#E8D8C3]/65 border border-[#FFF8EE]/70 text-[#1F1916] tabular-nums">
                  <span>Solana: {truncateAddress(profile.walletAddress, 4, 4)}</span>
                  <ExplorerButtonGroup
                    type="address"
                    target={profile.walletAddress}
                    variant="compact"
                    titlePrefix="Verify creator wallet on"
                  />
                </div>
              )}
              {profile.websiteUrl && (
                <a
                  href={profile.websiteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FFF8EE]/65 border border-[#1F1916]/12 text-[#1F1916] hover:text-[#D81B80] transition-colors"
                >
                  <Globe size={12} />
                  <span>Website</span>
                </a>
              )}
              {profile.twitterHandle && (
                <a
                  href={`https://x.com/${encodeURIComponent(profile.twitterHandle)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FFF8EE]/65 border border-[#1F1916]/12 text-[#1F1916] hover:text-[#D81B80] transition-colors"
                >
                  <span>@{profile.twitterHandle}</span>
                  <ExternalLink size={11} />
                </a>
              )}
            </div>
          </div>

          {/* Share & Market Quick Actions */}
          <div className="flex flex-wrap lg:flex-col items-stretch sm:items-center lg:items-end gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => void handleCopyShareUrl()}
              data-testid="creator-copy-share-btn"
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#1F1916] text-[#FFF9FB] font-heading text-xs font-semibold cursor-pointer hover:brightness-110 transition-all shadow-sm"
            >
              {copiedUrl ? <Check size={13} className="text-[#98E2C6]" /> : <Copy size={13} />}
              <span>{copiedUrl ? 'Copied Portfolio Link' : shareUrlDisplay}</span>
            </button>

            <a
              href={marketCreatorHref}
              onClick={(e) => handleLinkClick(e, marketCreatorHref)}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl mm-glass-mint border border-[#FFF8EE]/75 font-heading text-xs font-semibold text-[#1F1916] hover:brightness-98 transition-all"
            >
              <span>Browse in Mint Market</span>
            </a>
          </div>
        </div>

        {/* Summary Counters + Filter Tabs */}
        <div className="pt-5 border-t border-[#1F1916]/10 flex flex-wrap items-center justify-between gap-4">
          <div
            role="tablist"
            aria-label="Filter creator works"
            className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-[#E8D8C3]/55 border border-[#FFF8EE]/70"
          >
            {(
              [
                { key: 'all', label: `All Works (${stats.all})` },
                { key: 'listed', label: `Buy Now (${stats.listed})` },
                { key: 'sold', label: `Sold (${stats.sold})` },
                { key: 'self-mint', label: `Self-Minted (${stats.selfMint})` },
              ] as Array<{ key: CreatorWorkFilter; label: string }>
            ).map((tab) => {
              const active = workFilter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setWorkFilter(tab.key)}
                  className={`px-3 py-1.5 rounded-lg font-heading text-xs font-semibold cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#1F1916] text-[#FFF9FB] shadow-xs'
                      : 'text-[#4B4039] hover:text-[#1F1916]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Works Grid */}
      {filteredWorks.length === 0 ? (
        <div className="mm-glass-card rounded-2xl p-12 text-center space-y-2">
          <h2 className="font-heading text-base font-bold text-[#1F1916]">
            No artworks in this view yet
          </h2>
          <p className="font-body text-xs text-[#4B4039]">
            Published Mint Market listings and direct Solana Self-Mints appear here automatically.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,16.25rem),1fr))] gap-[clamp(1rem,1.8vw,1.35rem)] items-stretch">
          {filteredWorks.map(({ edition, isSelfMint }) => {
            const typeMeta = getNftTypeMeta(edition.nftType);
            const listingPath = getMarketListingPath(edition);
            const actionState = resolveEditionActionState(edition, {
              isOwned: ownedIds.has(edition.id),
              connected,
              walletAddress: publicKey?.toBase58() ?? null,
              solBalance,
            });
            const formattedPrice = formatSol(actionState.finalPriceSol, 4);

            return (
              <article
                key={`${isSelfMint ? 'self' : 'mkt'}-${edition.id}`}
                className="mm-glass-card mm-glass-card-interactive rounded-2xl p-4 h-full flex flex-col justify-between gap-4"
              >
                <div className="space-y-3.5">
                  <div className="flex items-center justify-between gap-2 font-heading text-[11px]">
                    <span className="font-bold text-[#6C5E54] tabular-nums">{edition.code}</span>
                    {isSelfMint ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-[#0E8363]">
                        <Sparkles size={11} />
                        <span>Self-Minted</span>
                      </span>
                    ) : (
                      <span
                        className={`font-semibold ${
                          actionState.canCollect ? 'text-[#D81B80]' : 'text-[#16794F]'
                        }`}
                      >
                        {actionState.statusLabel}
                      </span>
                    )}
                  </div>

                  {isSelfMint ? (
                    <NativeArtworkFrame
                      src={edition.imageUrl}
                      alt={edition.title}
                      initialWidth={edition.imageWidth}
                      initialHeight={edition.imageHeight}
                      maxHeightPx={272}
                      maxViewportHeightRatio={0.28}
                      isVectorSvg={edition.imageMimeType === 'image/svg+xml'}
                      fallbackTitle={edition.title}
                    />
                  ) : (
                    <a
                      href={listingPath}
                      onClick={(e) => handleLinkClick(e, listingPath)}
                      aria-label={`View ${edition.title}`}
                      className="block group rounded-xl focus-visible:outline-2 focus-visible:outline-[#D81B80]"
                    >
                      <NativeArtworkFrame
                        src={edition.imageUrl}
                        alt={edition.title}
                        initialWidth={edition.imageWidth}
                        initialHeight={edition.imageHeight}
                        maxHeightPx={272}
                        maxViewportHeightRatio={0.28}
                        isVectorSvg={edition.imageMimeType === 'image/svg+xml'}
                        fallbackTitle={edition.title}
                        frameClassName="group-hover:border-[#D81B80]/55 group-hover:shadow-md"
                      />
                    </a>
                  )}

                  <div className="space-y-1.5 pt-1">
                    <h2 className="font-heading text-sm font-bold text-[#1F1916] leading-snug line-clamp-1">
                      {isSelfMint ? (
                        edition.title
                      ) : (
                        <a
                          href={listingPath}
                          onClick={(e) => handleLinkClick(e, listingPath)}
                          className="hover:text-[#D81B80] transition-colors"
                        >
                          {edition.title}
                        </a>
                      )}
                    </h2>
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        aria-hidden="true"
                        className="w-2 h-2 rounded-[2px] shrink-0"
                        style={{
                          backgroundColor: typeMeta.indicatorHex,
                          border: typeMeta.borderHex ? `1px solid ${typeMeta.borderHex}` : undefined,
                        }}
                      />
                      <span className="font-heading text-[11px] font-semibold text-[#1F1916]">
                        {typeMeta.label}
                      </span>
                      <span aria-hidden="true" className="text-[#6C5E54] text-xs">
                        &middot;
                      </span>
                      <span className="font-body text-xs text-[#4B4039] truncate">
                        1-of-1
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-end justify-between gap-3 pt-2.5 border-t border-[#1F1916]/10">
                  {isSelfMint ? (
                    <>
                      <div className="font-heading text-[11px] text-[#6C5E54]">
                        Direct Wallet Mint
                      </div>
                      {edition.mintTxSignature && (
                        <ExplorerButtonGroup
                          type="tx"
                          target={edition.mintTxSignature}
                          variant="compact"
                          titlePrefix="View transaction on"
                        />
                      )}
                    </>
                  ) : (
                    <>
                      <div className="min-w-0 space-y-0.5">
                        <div className="font-heading text-sm font-bold text-[#1F1916] tabular-nums">
                          {formattedPrice}
                        </div>
                        <div className="font-heading text-[11px] text-[#6C5E54] truncate">
                          {edition.publishedAtLabel}
                        </div>
                      </div>

                      {actionState.canCollect ? (
                        <button
                          type="button"
                          onClick={() => onRequestAtomicBuy(edition)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D81B80] text-[#FFF9FB] font-heading text-[11px] font-semibold cursor-pointer hover:brightness-105 shadow-xs shrink-0"
                        >
                          <ShoppingBag size={12} />
                          <span>Buy Now</span>
                        </button>
                      ) : (
                        <a
                          href={listingPath}
                          onClick={(e) => handleLinkClick(e, listingPath)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E8D8C3]/75 text-[#1F1916] border border-[#FFF8EE]/70 font-heading text-[11px] font-semibold hover:bg-[#98E2C6]/45 shrink-0"
                        >
                          <span>{actionState.ctaLabel}</span>
                        </a>
                      )}
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Cross-Navigation Directory */}
      <nav
        aria-label="Explore Mint Market Pages"
        className="mm-glass-card rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 font-heading text-xs"
      >
        <span className="font-bold text-[#1F1916]">Explore More on Mint Market</span>
        <div className="flex flex-wrap items-center gap-3 font-semibold">
          <a
            href="/"
            onClick={(e) => handleLinkClick(e, '/')}
            className="text-[#4B4039] hover:text-[#D81B80] no-underline hover:underline"
          >
            Home Overview
          </a>
          <span aria-hidden="true" className="text-[#1F1916]/25">&middot;</span>
          <a
            href="/market"
            onClick={(e) => handleLinkClick(e, '/market')}
            className="text-[#D81B80] hover:underline no-underline"
          >
            Browse Full Gallery
          </a>
          <span aria-hidden="true" className="text-[#1F1916]/25">&middot;</span>
          <a
            href={getMarketCategoryPath('Art')}
            onClick={(e) => handleLinkClick(e, getMarketCategoryPath('Art'))}
            className="text-[#4B4039] hover:text-[#D81B80] no-underline hover:underline"
          >
            Art Category
          </a>
          <span aria-hidden="true" className="text-[#1F1916]/25">&middot;</span>
          <a
            href="/mint"
            onClick={(e) => handleLinkClick(e, '/mint')}
            className="text-[#4B4039] hover:text-[#D81B80] no-underline hover:underline"
          >
            Create in Mint Machine
          </a>
          <span aria-hidden="true" className="text-[#1F1916]/25">&middot;</span>
          <a
            href="/portfolio"
            onClick={(e) => handleLinkClick(e, '/portfolio')}
            className="text-[#4B4039] hover:text-[#D81B80] no-underline hover:underline"
          >
            Manage Portfolio
          </a>
          <span aria-hidden="true" className="text-[#1F1916]/25">&middot;</span>
          <a
            href={getDocPath('buyer-guide')}
            onClick={(e) => handleLinkClick(e, getDocPath('buyer-guide'))}
            className="text-[#4B4039] hover:text-[#D81B80] no-underline hover:underline"
          >
            Collector Guide
          </a>
          <span aria-hidden="true" className="text-[#1F1916]/25">&middot;</span>
          <a
            href="/trust"
            onClick={(e) => handleLinkClick(e, '/trust')}
            className="text-[#4B4039] hover:text-[#D81B80] no-underline hover:underline"
          >
            Trust &amp; Safety
          </a>
          <span aria-hidden="true" className="text-[#1F1916]/25">&middot;</span>
          <a
            href="/facts"
            onClick={(e) => handleLinkClick(e, '/facts')}
            className="text-[#4B4039] hover:text-[#D81B80] no-underline hover:underline"
          >
            Key Facts
          </a>
        </div>
      </nav>
    </div>
  );
}
