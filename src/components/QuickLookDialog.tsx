import { useEffect, useRef } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import {
  AlertCircle,
  ArrowUpRight,
  Check,
  ShoppingBag,
  X,
} from 'lucide-react';
import { ExplorerButtonGroup } from './ExplorerButtonGroup';
import { getNftTypeMeta } from '../lib/nftTypes';
import { getCreatorPath, getMarketListingPath } from '../lib/routes';
import type { MarketplaceEdition } from '../types/marketplace';
import {
  formatSol,
  resolveEditionActionState,
  truncateAddress,
} from '../utils/marketplaceLogic';
import { NativeArtworkFrame } from './NativeArtworkFrame';
import { useSolanaSession } from './SolanaWalletProvider';

interface QuickLookDialogProps {
  edition: MarketplaceEdition | null;
  isOwned: boolean;
  onClose: () => void;
  onAcquire: (edition: MarketplaceEdition) => void;
  onNavigateUrl?: (url: string) => void;
}

export function QuickLookDialog({
  edition,
  isOwned,
  onClose,
  onAcquire,
  onNavigateUrl,
}: QuickLookDialogProps) {
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const { connected, publicKey } = useWallet();
  const { solBalance } = useSolanaSession();

  useEffect(() => {
    if (!edition) return;
    closeBtnRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [edition, onClose]);

  if (!edition) return null;

  const actionState = resolveEditionActionState(edition, {
    isOwned,
    connected,
    walletAddress: publicKey?.toBase58() ?? null,
    solBalance,
  });
  const formattedPrice = formatSol(actionState.finalPriceSol, 4);
  const typeMeta = getNftTypeMeta(edition.nftType);
  const listingHref = getMarketListingPath(edition);
  const creatorHref = edition.creatorSlug ? getCreatorPath(edition.creatorSlug) : null;

  const mimeType = edition.imageMimeType ?? '';
  const fileTypeLabel =
    mimeType === 'image/png' ? 'PNG' :
    mimeType === 'image/jpeg' ? 'JPG' :
    mimeType === 'image/webp' ? 'WEBP' :
    mimeType === 'image/gif' ? 'GIF' :
    mimeType === 'image/svg+xml' ? 'SVG' :
    mimeType === 'model/gltf-binary' ? 'GLB' :
    edition.imageUrl?.split('.').pop()?.toUpperCase() ?? '';

  const handleActionClick = () => {
    if (!actionState.canCollect) return;
    onAcquire(edition);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-[#1F1916]/35 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-look-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="mm-glass-card relative w-full max-w-6xl h-[min(46rem,calc(100dvh-1.5rem))] sm:h-[min(52rem,calc(100dvh-3rem))] overflow-hidden rounded-2xl p-[clamp(0.9rem,2vw,1.5rem)] flex flex-col lg:flex-row gap-4 sm:gap-6">
        {/*
          CANVAS-LOCKED IMAGE PANEL
          Mirrors the Mint Machine layout: the image column owns its own height,
          never scrolls, and never grows past the viewport. The details column
          beside it is the only scrollable region.
        */}
        <div className="lg:w-[46%] lg:shrink-0 lg:h-full lg:min-h-0 flex flex-col items-center justify-center gap-2 sm:gap-3 overflow-hidden">
          <div className="relative w-full max-w-md flex-1 min-h-0 flex items-center justify-center overflow-hidden rounded-xl border border-[#FFF8EE]/75 shadow-sm bg-[#1F1916]/5">
            <NativeArtworkFrame
              src={edition.imageUrl}
              alt={edition.title}
              initialWidth={edition.imageWidth}
              initialHeight={edition.imageHeight}
              maxHeightPx={520}
              maxViewportHeightRatio={0.62}
              isVectorSvg={edition.imageMimeType === 'image/svg+xml'}
              fallbackTitle={edition.title}
              fillContainer
            />
          </div>
          <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#1F1916]/40 border border-[#FFF8EE]/50 font-heading text-[10px] text-[#4B4039] uppercase tracking-wider shrink-0">
            {fileTypeLabel}
          </div>
        </div>

        {/* DETAILS COLUMN — the only internally scrollable region */}
        <div className="flex-1 min-h-0 min-w-0 flex flex-col lg:overflow-y-auto overscroll-contain">
          <div className="space-y-3.5 pb-3 lg:pb-0">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs font-heading text-[#6C5E54]">
                  <span className="font-bold">{edition.code}</span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1.5 text-[#1F1916] font-semibold">
                    <span
                      aria-hidden="true"
                      className="w-2.5 h-2.5 rounded-[3px] shrink-0"
                      style={{
                        backgroundColor: typeMeta.indicatorHex,
                        border: typeMeta.borderHex ? `1px solid ${typeMeta.borderHex}` : undefined,
                      }}
                    />
                    <span>{typeMeta.label}</span>
                  </span>
                </div>

                <h2
                  id="quick-look-title"
                  className="font-heading text-xl sm:text-2xl font-bold text-[#1F1916]"
                >
                  {edition.title}
                </h2>
                <p className="font-heading text-xs font-semibold text-[#4B4039]">
                  by{' '}
                  {creatorHref ? (
                    <a
                      href={creatorHref}
                      onClick={(e) => {
                        if (!onNavigateUrl) return;
                        e.preventDefault();
                        onClose();
                        onNavigateUrl(creatorHref);
                      }}
                      className="text-[#D81B80] hover:underline"
                    >
                      {edition.craftedBy}
                    </a>
                  ) : (
                    edition.craftedBy
                  )}
                </p>
              </div>

              <button
                ref={closeBtnRef}
                type="button"
                onClick={onClose}
                aria-label="Close Quick Look"
                className="w-9 h-9 rounded-xl mm-glass-mint hover:brightness-95 text-[#1F1916] flex items-center justify-center cursor-pointer transition-all shrink-0"
              >
                <X size={16} />
              </button>
            </div>

            <p className="font-body text-sm leading-relaxed text-[#2A221D]">
              {edition.sidenote}
            </p>

            <div className="space-y-1.5 text-xs font-heading text-[#4B4039] pt-1 border-t border-[#1F1916]/10">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>Payout: {truncateAddress(edition.beneficiaryAddress, 6, 6)}</span>
                <ExplorerButtonGroup
                  type="address"
                  target={edition.beneficiaryAddress}
                  variant="compact"
                  titlePrefix="View payout wallet on"
                />
              </div>
              <div>Published: {edition.publishedAtLabel}</div>
              <div>
                <a
                  href={listingHref}
                  onClick={(e) => {
                    if (!onNavigateUrl) return;
                    e.preventDefault();
                    onClose();
                    onNavigateUrl(listingHref);
                  }}
                  className="inline-flex items-center gap-1 text-[#D81B80] font-semibold hover:underline"
                >
                  <span>View Artwork Page</span>
                  <ArrowUpRight size={12} />
                </a>
              </div>
            </div>

            {actionState.isCreator && (
              <div className="rounded-xl px-3 py-2 border border-[#98E2C6]/80 bg-[#98E2C6]/30 font-heading text-xs text-[#1F1916] flex items-center gap-2">
                <Check size={14} className="text-[#D81B80] shrink-0" />
                <span>You are the creator of this 1-of-1 listing.</span>
              </div>
            )}

            {actionState.isLowBalance && actionState.helperMessage && (
              <div className="rounded-xl px-3 py-2 border border-[#D81B80]/30 bg-[#D81B80]/10 font-heading text-xs text-[#D81B80] flex items-center gap-2">
                <AlertCircle size={14} className="shrink-0" />
                <span>{actionState.helperMessage}</span>
              </div>
            )}

            {(edition.mintTxSignature || edition.mintedAssetAddress) && (
              <div className="space-y-1.5 font-heading text-xs pt-1 border-t border-[#1F1916]/10">
                {edition.mintTxSignature && (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[#4B4039] font-medium">Transaction:</span>
                    <ExplorerButtonGroup
                      type="tx"
                      target={edition.mintTxSignature}
                      variant="compact"
                      titlePrefix="View transaction on"
                    />
                  </div>
                )}
                {edition.mintedAssetAddress && (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[#4B4039] font-medium">Collectible:</span>
                    <ExplorerButtonGroup
                      type="address"
                      target={edition.mintedAssetAddress}
                      variant="compact"
                      titlePrefix="View collectible on"
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="space-y-3.5 pt-3 mt-auto border-t border-[#1F1916]/10 lg:sticky lg:bottom-0 lg:bg-[#EFDFC9]/95 lg:backdrop-blur-sm lg:py-3">
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-heading text-xs font-semibold text-[#4B4039]">
                Price
              </span>
              <span className="font-heading text-xl font-bold tabular-nums text-[#D81B80]">
                {formattedPrice}
              </span>
            </div>

            <button
              type="button"
              onClick={handleActionClick}
              disabled={!actionState.canCollect}
              data-testid="quicklook-collect-btn"
              className={`relative overflow-hidden w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl font-heading text-xs font-semibold transition-all ${
                !actionState.canCollect
                  ? 'bg-[#98E2C6]/65 text-[#1F1916] border border-[#FFF8EE]/70 cursor-default'
                  : 'bg-[#D81B80] text-[#FFF9FB] hover:brightness-105 shadow-md cursor-pointer'
              }`}
            >
              {actionState.kind === 'owned' ? (
                <>
                  <Check size={14} />
                  <span>Owned in your wallet</span>
                </>
              ) : actionState.kind === 'sold' ? (
                <span>Sold</span>
              ) : actionState.kind === 'creator' ? (
                <span>Your Listing</span>
              ) : actionState.kind === 'unavailable' ? (
                <span>Unavailable</span>
              ) : (
                <>
                  <ShoppingBag size={14} />
                  <span>Buy Now &middot; {formattedPrice}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
