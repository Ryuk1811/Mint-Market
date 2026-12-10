import { useEffect, useRef } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import { PHeading, PText } from '@porsche-design-system/components-react';
import {
  AlertCircle,
  ArrowUpRight,
  Check,
  ExternalLink,
  ShoppingBag,
  X,
} from 'lucide-react';
import { getSolanaExplorerAddressUrl, getSolanaExplorerTxUrl } from '../lib/heliusClient';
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

  const handleActionClick = () => {
    if (!actionState.canCollect) return;
    onAcquire(edition);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-[#1F1916]/25 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-look-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="mm-glass-card relative w-full max-w-3xl max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-2xl p-[clamp(1.1rem,2.5vw,1.75rem)]">
        <md-elevation></md-elevation>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
          {/* Left: Snug Native-Ratio Artwork Holder */}
          <div className="md:col-span-6 flex items-center justify-center">
            <NativeArtworkFrame
              src={edition.imageUrl}
              alt={edition.title}
              initialWidth={edition.imageWidth}
              initialHeight={edition.imageHeight}
              maxHeightPx={420}
              maxViewportHeightRatio={0.56}
              isVectorSvg={edition.imageMimeType === 'image/svg+xml'}
              fallbackTitle={edition.title}
            />
          </div>

          {/* Right: Full Details (Code, Type, Title, Creator, Description, Payout, Published, Price & Action) */}
          <div className="md:col-span-6 flex flex-col justify-between gap-5">
            <div className="space-y-3.5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-heading text-[#6C5E54]">
                    <span className="font-bold">{edition.code}</span>
                    <span aria-hidden="true">&middot;</span>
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

                  <PHeading
                    id="quick-look-title"
                    size="large"
                    tag="h2"
                    className="font-heading text-xl sm:text-2xl font-bold text-[#1F1916]"
                  >
                    {edition.title}
                  </PHeading>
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

              <div className="font-body text-sm leading-relaxed text-[#2A221D]">
                <PText>{edition.sidenote}</PText>
              </div>

              <div className="space-y-1 text-xs font-heading text-[#4B4039] pt-1 border-t border-[#1F1916]/10">
                <div>
                  Payout: {truncateAddress(edition.beneficiaryAddress, 6, 6)}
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
                <div className="flex flex-wrap items-center gap-4 font-heading text-xs pt-0.5">
                  {edition.mintTxSignature && (
                    <a
                      href={getSolanaExplorerTxUrl(edition.mintTxSignature)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[#D81B80] hover:underline"
                    >
                      <span>View Transaction</span>
                      <ExternalLink size={12} />
                    </a>
                  )}
                  {edition.mintedAssetAddress && (
                    <a
                      href={getSolanaExplorerAddressUrl(edition.mintedAssetAddress)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[#1F1916] hover:underline"
                    >
                      <span>View Collectible</span>
                      <ExternalLink size={12} />
                    </a>
                  )}
                </div>
              )}
            </div>

            <div className="space-y-3.5 pt-3 border-t border-[#1F1916]/10">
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
                <md-ripple></md-ripple>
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
    </div>
  );
}
