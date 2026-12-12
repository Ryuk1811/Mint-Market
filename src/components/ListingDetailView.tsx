import { useWallet } from '@solana/wallet-adapter-react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  ChevronRight,
  Share2,
  ShieldCheck,
  ShoppingBag,
  User as UserIcon,
} from 'lucide-react';
import { useState } from 'react';
import { ExplorerButtonGroup } from './ExplorerButtonGroup';
import { getNftTypeMeta } from '../lib/nftTypes';
import {
  getAboutPath,
  getCreatorPath,
  getDocPath,
  getInsightDetailPath,
  getInsightsPath,
  getMarketFilterPath,
  getMarketListingPath,
} from '../lib/routes';
import { MEDIUM_SEO_COPY } from '../lib/seoEngine';
import type { MarketplaceEdition } from '../types/marketplace';
import {
  formatSol,
  resolveEditionActionState,
  truncateAddress,
} from '../utils/marketplaceLogic';
import { NativeArtworkFrame } from './NativeArtworkFrame';
import { useSolanaSession } from './SolanaWalletProvider';

interface ListingDetailViewProps {
  edition: MarketplaceEdition | null;
  loading?: boolean;
  isOwned: boolean;
  onAcquire: (edition: MarketplaceEdition) => void;
  onNavigateUrl: (url: string) => void;
}

export function ListingDetailView({
  edition,
  loading = false,
  isOwned,
  onAcquire,
  onNavigateUrl,
}: ListingDetailViewProps) {
  const { connected, publicKey } = useWallet();
  const { solBalance } = useSolanaSession();
  const [copiedLink, setCopiedLink] = useState(false);

  const handleLinkClick = (e: React.MouseEvent<HTMLAnchorElement>, url: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigateUrl(url);
  };

  if (loading && !edition) {
    return (
      <div className="mm-page-shell pt-2 pb-12">
        <div className="mm-glass-card rounded-2xl p-8 sm:p-12 text-center space-y-3">
          <p className="font-heading text-sm font-semibold text-[#4B4039]">
            Loading artwork details...
          </p>
        </div>
      </div>
    );
  }

  if (!edition || edition.status === 'cancelled') {
    return (
      <div className="mm-page-shell pt-2 pb-12">
        <div className="mm-glass-card rounded-2xl p-8 sm:p-12 text-center space-y-4">
          <h1 className="font-heading text-xl sm:text-2xl font-bold text-[#1F1916]">
            Artwork not found
          </h1>
          <p className="font-body text-sm text-[#4B4039] max-w-md mx-auto">
            This 1-of-1 artwork link is unavailable or was removed by its creator before sale.
          </p>
          <a
            href="/market"
            onClick={(e) => handleLinkClick(e, '/market')}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#D81B80] text-[#FFF9FB] font-heading text-xs font-semibold shadow-sm hover:brightness-105"
          >
            <ArrowLeft size={14} />
            <span>Back to Mint Market</span>
          </a>
        </div>
      </div>
    );
  }

  const actionState = resolveEditionActionState(edition, {
    isOwned,
    connected,
    walletAddress: publicKey?.toBase58() ?? null,
    solBalance,
  });
  const formattedPrice = formatSol(actionState.finalPriceSol, 4);
  const typeMeta = getNftTypeMeta(edition.nftType);
  const listingPath = getMarketListingPath(edition);
  const categoryPath = getMarketFilterPath({ category: edition.nftType });
  const creatorHref = edition.creatorSlug ? getCreatorPath(edition.creatorSlug) : null;

  const handleCopyLink = async () => {
    const fullUrl =
      typeof window !== 'undefined'
        ? `${window.location.origin}${listingPath}`
        : `https://mintmarket.org${listingPath}`;
    await navigator.clipboard.writeText(fullUrl).catch(() => undefined);
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 1800);
  };

  return (
    <div className="mm-page-shell pt-2 pb-[clamp(2.5rem,6vw,4rem)] space-y-6">
      {/* Crawlable Breadcrumb Trail */}
      <nav
        aria-label="Breadcrumb"
        className="flex flex-wrap items-center gap-1.5 font-heading text-xs text-[#6C5E54]"
      >
        <a
          href="/"
          onClick={(e) => handleLinkClick(e, '/')}
          className="hover:text-[#D81B80] transition-colors"
        >
          Home
        </a>
        <ChevronRight size={12} aria-hidden="true" />
        <a
          href="/market"
          onClick={(e) => handleLinkClick(e, '/market')}
          className="hover:text-[#D81B80] transition-colors"
        >
          Mint Market
        </a>
        <ChevronRight size={12} aria-hidden="true" />
        <a
          href={categoryPath}
          onClick={(e) => handleLinkClick(e, categoryPath)}
          className="hover:text-[#D81B80] transition-colors"
        >
          {typeMeta.label}
        </a>
        <ChevronRight size={12} aria-hidden="true" />
        <span className="font-semibold text-[#1F1916] truncate">{edition.title}</span>
      </nav>

      {/* Main Artwork Showcase */}
      <article className="mm-glass-card rounded-3xl p-5 sm:p-8 lg:p-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
          {/* Left: Full Native-Aspect Artwork Frame */}
          <div className="lg:col-span-6 flex items-center justify-center">
            <NativeArtworkFrame
              src={edition.imageUrl}
              alt={`${edition.title} — 1-of-1 ${edition.nftType} Solana Digital Artwork by ${edition.craftedBy}`}
              initialWidth={edition.imageWidth}
              initialHeight={edition.imageHeight}
              maxHeightPx={560}
              maxViewportHeightRatio={0.65}
              isVectorSvg={edition.imageMimeType === 'image/svg+xml'}
              fallbackTitle={edition.title}
              fetchPriority="high"
            />
          </div>

          {/* Right: Provenance, Creator & Single-Signature Buy Now Panel */}
          <div className="lg:col-span-6 space-y-6">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 font-heading text-xs text-[#6C5E54]">
                  <span className="font-bold text-[#1F1916]">{edition.code}</span>
                  <span aria-hidden="true">&middot;</span>
                  <a
                    href={categoryPath}
                    onClick={(e) => handleLinkClick(e, categoryPath)}
                    className="inline-flex items-center gap-1.5 text-[#1F1916] font-semibold hover:text-[#D81B80]"
                  >
                    <span
                      aria-hidden="true"
                      className="w-2.5 h-2.5 rounded-[3px] shrink-0"
                      style={{
                        backgroundColor: typeMeta.indicatorHex,
                        border: typeMeta.borderHex ? `1px solid ${typeMeta.borderHex}` : undefined,
                      }}
                    />
                    <span>{typeMeta.label}</span>
                  </a>
                  <span aria-hidden="true">&middot;</span>
                  <span
                    className={`font-semibold ${
                      actionState.canCollect ? 'text-[#D81B80]' : 'text-[#16794F]'
                    }`}
                  >
                    {actionState.statusLabel}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => void handleCopyLink()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#E8D8C3]/65 hover:bg-[#98E2C6]/45 border border-[#FFF8EE]/70 font-heading text-[11px] font-semibold text-[#1F1916] cursor-pointer"
                >
                  {copiedLink ? <Check size={12} className="text-[#16794F]" /> : <Share2 size={12} />}
                  <span>{copiedLink ? 'Link Copied' : 'Share'}</span>
                </button>
              </div>

              <h1 className="font-heading text-2xl sm:text-3xl font-bold text-[#1F1916] leading-tight">
                {edition.title}
              </h1>

              <div className="flex flex-wrap items-center gap-2 font-heading text-xs text-[#4B4039]">
                <span>Crafted by</span>
                {creatorHref ? (
                  <a
                    href={creatorHref}
                    onClick={(e) => handleLinkClick(e, creatorHref)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#98E2C6]/45 border border-[#FFF8EE]/75 font-semibold text-[#1F1916] hover:border-[#D81B80]/60 transition-colors"
                  >
                    <UserIcon size={12} className="text-[#D81B80]" />
                    <span>{edition.craftedBy}</span>
                  </a>
                ) : (
                  <strong className="text-[#1F1916]">{edition.craftedBy}</strong>
                )}
              </div>
            </div>

            <p className="font-body text-sm sm:text-[15px] leading-relaxed text-[#2A221D]">
              {edition.sidenote}
            </p>

            {/* All-Inclusive Price & Action Block */}
            <div className="mm-glass-mint rounded-2xl p-5 border border-[#FFF8EE]/75 space-y-4">
              <div className="flex items-baseline justify-between gap-4">
                <span className="font-heading text-xs font-semibold uppercase tracking-wide text-[#4B4039]">
                  Price
                </span>
                <span
                  data-testid="listing-detail-price"
                  className="font-heading text-2xl sm:text-3xl font-bold text-[#D81B80] tabular-nums"
                >
                  {formattedPrice}
                </span>
              </div>

              {actionState.isCreator && (
                <div className="rounded-xl px-3.5 py-2.5 border border-[#98E2C6]/80 bg-[#FFF8EE]/65 font-heading text-xs text-[#1F1916] flex items-center gap-2">
                  <Check size={14} className="text-[#D81B80] shrink-0" />
                  <span>You are connected with the creator wallet for this 1-of-1 artwork.</span>
                </div>
              )}

              {actionState.isLowBalance && actionState.helperMessage && (
                <div className="rounded-xl px-3.5 py-2.5 border border-[#D81B80]/30 bg-[#D81B80]/10 font-heading text-xs text-[#D81B80] flex items-center gap-2">
                  <AlertCircle size={14} className="shrink-0" />
                  <span>{actionState.helperMessage}</span>
                </div>
              )}

              <button
                type="button"
                disabled={!actionState.canCollect}
                onClick={() => actionState.canCollect && onAcquire(edition)}
                data-testid="listing-detail-buy-btn"
                className={`relative overflow-hidden w-full inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl font-heading text-xs sm:text-sm font-semibold transition-all ${
                  !actionState.canCollect
                    ? 'bg-[#E8D8C3]/75 text-[#1F1916] border border-[#FFF8EE]/75 cursor-default'
                    : 'bg-[#D81B80] text-[#FFF9FB] hover:brightness-105 shadow-md cursor-pointer'
                }`}
              >
                {actionState.kind === 'owned' ? (
                  <>
                    <Check size={15} />
                    <span>Owned in your wallet</span>
                  </>
                ) : actionState.kind === 'sold' ? (
                  <span>Sold on Solana</span>
                ) : actionState.kind === 'creator' ? (
                  <span>Your Listing</span>
                ) : actionState.kind === 'unavailable' ? (
                  <span>Currently Unavailable</span>
                ) : (
                  <>
                    <ShoppingBag size={15} />
                    <span>Buy Now &middot; {formattedPrice}</span>
                  </>
                )}
              </button>
            </div>

            {/* Verifiable Technical Metadata Grid */}
            <div className="rounded-2xl border border-[#1F1916]/12 bg-[#FFF8EE]/50 p-4 sm:p-5 space-y-3">
              <div className="flex items-center gap-2 font-heading text-xs font-bold text-[#1F1916]">
                <ShieldCheck size={14} className="text-[#0E8363]" />
                <span>Artwork Details &amp; Verification</span>
              </div>

              <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 font-heading text-xs">
                <div>
                  <dt className="text-[#6C5E54] text-[11px]">Supply</dt>
                  <dd className="font-semibold text-[#1F1916]">1 of 1 (Unique)</dd>
                </div>
                <div>
                  <dt className="text-[#6C5E54] text-[11px]">Ownership</dt>
                  <dd className="font-semibold text-[#1F1916]">Direct Wallet Control</dd>
                </div>
                <div>
                  <dt className="text-[#6C5E54] text-[11px]">Resale Fee</dt>
                  <dd className="font-semibold text-[#1F1916]">0%</dd>
                </div>
                <div>
                  <dt className="text-[#6C5E54] text-[11px]">Published</dt>
                  <dd className="font-semibold text-[#1F1916]">{edition.publishedAtLabel}</dd>
                </div>
                <div className="col-span-2 flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#1F1916]/8">
                  <div>
                    <dt className="text-[#6C5E54] text-[11px]">Creator Payout Wallet</dt>
                    <dd className="font-semibold text-[#1F1916] tabular-nums">
                      {truncateAddress(edition.beneficiaryAddress, 8, 8)}
                    </dd>
                  </div>
                  <ExplorerButtonGroup
                    type="address"
                    target={edition.beneficiaryAddress}
                    variant="compact"
                    titlePrefix="View payout wallet on"
                  />
                </div>
              </dl>

              {edition.attributes && edition.attributes.length > 0 && (
                <div className="pt-3 border-t border-[#1F1916]/10 flex flex-wrap gap-2">
                  {edition.attributes.slice(0, 10).map((attr, idx) => (
                    <div
                      key={`${attr.trait_type}-${idx}`}
                      className="px-2.5 py-1.5 rounded-lg bg-[#E8D8C3]/55 border border-[#FFF8EE]/75 font-heading text-[11px]"
                    >
                      <span className="text-[#6C5E54]">{attr.trait_type}: </span>
                      <span className="font-semibold text-[#1F1916]">{attr.value}</span>
                    </div>
                  ))}
                </div>
              )}

              {(edition.mintTxSignature || edition.mintedAssetAddress) && (
                <div className="pt-3 border-t border-[#1F1916]/10 space-y-2 font-heading text-xs">
                  {edition.mintTxSignature && (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[#4B4039] font-medium">Transaction Receipt:</span>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] text-[#D81B80] tabular-nums">
                          {truncateAddress(edition.mintTxSignature, 4, 4)}
                        </span>
                        <ExplorerButtonGroup
                          type="tx"
                          target={edition.mintTxSignature}
                          variant="compact"
                          titlePrefix="View transaction on"
                        />
                      </div>
                    </div>
                  )}
                  {edition.mintedAssetAddress && (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[#4B4039] font-medium">Collectible Address:</span>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] text-[#1F1916] tabular-nums">
                          {truncateAddress(edition.mintedAssetAddress, 4, 4)}
                        </span>
                        <ExplorerButtonGroup
                          type="address"
                          target={edition.mintedAssetAddress}
                          variant="compact"
                          titlePrefix="View collectible on"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}
              <div className="pt-3 border-t border-[#1F1916]/10 flex flex-wrap items-center gap-x-3.5 gap-y-1.5 font-heading text-[11px] text-[#4B4039]">
                <a
                  href="/market"
                  onClick={(e) => handleLinkClick(e, '/market')}
                  className="hover:text-[#1F1916] hover:underline"
                >
                  Mint Market Gallery
                </a>
                <span aria-hidden="true">&middot;</span>
                <a
                  href="/mint"
                  onClick={(e) => handleLinkClick(e, '/mint')}
                  className="hover:text-[#1F1916] hover:underline"
                >
                  Mint Machine
                </a>
                <span aria-hidden="true">&middot;</span>
                <a
                  href="/portfolio"
                  onClick={(e) => handleLinkClick(e, '/portfolio')}
                  className="hover:text-[#1F1916] hover:underline"
                >
                  Portfolio
                </a>
                <span aria-hidden="true">&middot;</span>
                <a
                  href={getInsightDetailPath(MEDIUM_SEO_COPY[edition.nftType].relatedInsightSlug)}
                  onClick={(e) =>
                    handleLinkClick(
                      e,
                      getInsightDetailPath(MEDIUM_SEO_COPY[edition.nftType].relatedInsightSlug)
                    )
                  }
                  className="font-semibold text-[#D81B80] hover:underline"
                >
                  {typeMeta.label} Collecting Guide
                </a>
                <span aria-hidden="true">&middot;</span>
                <a
                  href={getInsightsPath()}
                  onClick={(e) => handleLinkClick(e, getInsightsPath())}
                  className="hover:text-[#1F1916] hover:underline"
                >
                  All Insights
                </a>
                <span aria-hidden="true">&middot;</span>
                <a
                  href={getDocPath('buyer-guide')}
                  onClick={(e) => handleLinkClick(e, getDocPath('buyer-guide'))}
                  className="hover:text-[#1F1916] hover:underline"
                >
                  Collector Guide
                </a>
                <span aria-hidden="true">&middot;</span>
                <a
                  href={getDocPath('trust-and-contracts')}
                  onClick={(e) => handleLinkClick(e, getDocPath('trust-and-contracts'))}
                  className="hover:text-[#1F1916] hover:underline"
                >
                  Trust &amp; Verification
                </a>
                <span aria-hidden="true">&middot;</span>
                <a
                  href={getAboutPath()}
                  onClick={(e) => handleLinkClick(e, getAboutPath())}
                  className="hover:text-[#1F1916] hover:underline"
                >
                  About Mint Market
                </a>
              </div>
            </div>
          </div>
        </div>
      </article>
    </div>
  );
}
