import { useEffect, useRef } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import {
  AlertCircle,
  ArrowUpRight,
  Check,
  Clock,
  Image as ImageIcon,
  Layers,
  Receipt,
  ShieldCheck,
  ShoppingBag,
  Tag,
  Wallet,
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

/** Compact popover sizing — roughly half the footprint of a full detail view. */
const DIALOG_SIZE_CLASS =
  'w-[min(30rem,calc(100vw-2rem))] max-h-[min(30rem,calc(100dvh-2rem))]';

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
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1F1916]/35 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-look-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`mm-glass-card relative ${DIALOG_SIZE_CLASS} overflow-hidden rounded-2xl shadow-lg`}
      >
        {/*
          SINGLE-BOX ARTWORK CANVAS
          One bordered surface only — the artwork frame is the canvas itself,
          with no nested inner box. The column is height-locked to the popover
          and never scrolls; the details column beside it scrolls internally.
        */}
        <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)] h-full">
          {/* ── Artwork canvas ─────────────────────────────────────────── */}
          <div className="relative min-h-0 bg-[#1F1916]/[0.06] border-b sm:border-b-0 sm:border-r border-[#1F1916]/10 flex items-center justify-center overflow-hidden">
            <div className="w-full h-full max-h-[11rem] sm:max-h-[13rem] p-3 flex items-center justify-center">
              <NativeArtworkFrame
                src={edition.imageUrl}
                alt={edition.title}
                initialWidth={edition.imageWidth}
                initialHeight={edition.imageHeight}
                maxHeightPx={208}
                maxViewportHeightRatio={0.3}
                isVectorSvg={edition.imageMimeType === 'image/svg+xml'}
                fallbackTitle={edition.title}
                fillContainer
                frameClassName="border-[#1F1916]/12 shadow-none bg-transparent"
              />
            </div>
            <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-[#1F1916]/70 text-[#FFF8EE] font-heading text-[9px] uppercase tracking-wider">
              <ImageIcon size={9} aria-hidden="true" />
              {fileTypeLabel}
            </span>
          </div>

          {/* ── Details (only scrollable region) ───────────────────────── */}
          <div className="min-h-0 flex flex-col">
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-3 space-y-3">
              {/* Header */}
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5 font-heading text-[10px] text-[#6C5E54]">
                    <span className="font-bold tabular-nums">{edition.code}</span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 font-semibold text-[#1F1916]">
                      <span
                        aria-hidden="true"
                        className="w-2 h-2 rounded-[2px] shrink-0"
                        style={{
                          backgroundColor: typeMeta.indicatorHex,
                          border: typeMeta.borderHex ? `1px solid ${typeMeta.borderHex}` : undefined,
                        }}
                      />
                      {typeMeta.label}
                    </span>
                  </div>
                  <h2
                    id="quick-look-title"
                    className="font-heading text-base font-bold text-[#1F1916] leading-tight line-clamp-2"
                  >
                    {edition.title}
                  </h2>
                  <p className="font-heading text-[11px] font-semibold text-[#4B4039]">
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
                  className="w-7 h-7 rounded-lg mm-glass-mint hover:brightness-95 text-[#1F1916] flex items-center justify-center cursor-pointer transition-all shrink-0"
                >
                  <X size={14} />
                </button>
              </div>

              {/* Description */}
              {edition.sidenote && (
                <p className="font-body text-[11px] leading-relaxed text-[#2A221D] line-clamp-3">
                  {edition.sidenote}
                </p>
              )}

              {/* Status badges */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-heading text-[10px] font-semibold ${
                    actionState.kind === 'owned'
                      ? 'bg-[#98E2C6]/55 text-[#1F1916]'
                      : actionState.kind === 'sold'
                        ? 'bg-[#E8D8C3]/80 text-[#6C5E54]'
                        : actionState.canCollect
                          ? 'bg-[#D81B80]/12 text-[#D81B80]'
                          : 'bg-[#E8D8C3]/80 text-[#6C5E54]'
                  }`}
                >
                  {actionState.kind === 'owned' ? (
                    <Check size={10} aria-hidden="true" />
                  ) : actionState.kind === 'sold' ? (
                    <Clock size={10} aria-hidden="true" />
                  ) : (
                    <Tag size={10} aria-hidden="true" />
                  )}
                  {actionState.statusLabel}
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#E8D8C3]/55 text-[#4B4039] font-heading text-[10px] font-semibold">
                  <Layers size={10} aria-hidden="true" />
                  1 of 1
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#E8D8C3]/55 text-[#4B4039] font-heading text-[10px] font-semibold">
                  <ShieldCheck size={10} aria-hidden="true" />
                  0% Royalty
                </span>
              </div>

              {/* Provenance rows */}
              <div className="space-y-1.5 pt-2 border-t border-[#1F1916]/10 text-[11px] font-heading">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 text-[#6C5E54] font-medium">
                    <Wallet size={11} aria-hidden="true" />
                    Payout
                  </span>
                  <span className="flex items-center gap-1.5 text-[#1F1916] font-semibold tabular-nums">
                    {truncateAddress(edition.beneficiaryAddress, 4, 4)}
                    <ExplorerButtonGroup
                      type="address"
                      target={edition.beneficiaryAddress}
                      variant="compact"
                      titlePrefix="View payout wallet on"
                    />
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 text-[#6C5E54] font-medium">
                    <Clock size={11} aria-hidden="true" />
                    Published
                  </span>
                  <span className="text-[#1F1916] font-semibold">{edition.publishedAtLabel}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 text-[#6C5E54] font-medium">
                    <Receipt size={11} aria-hidden="true" />
                    Protocol
                  </span>
                  <span className="text-[#1F1916] font-semibold">Solana · 1-of-1</span>
                </div>
              </div>

              {/* On-chain receipt */}
              {(edition.mintTxSignature || edition.mintedAssetAddress) && (
                <div className="space-y-1.5 pt-2 border-t border-[#1F1916]/10 text-[11px] font-heading">
                  {edition.mintTxSignature && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#6C5E54] font-medium">Transaction</span>
                      <ExplorerButtonGroup
                        type="tx"
                        target={edition.mintTxSignature}
                        variant="compact"
                        titlePrefix="View transaction on"
                      />
                    </div>
                  )}
                  {edition.mintedAssetAddress && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#6C5E54] font-medium">Collectible</span>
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

              {/* Notices */}
              {actionState.isCreator && (
                <div className="rounded-lg px-2.5 py-1.5 border border-[#98E2C6]/80 bg-[#98E2C6]/30 font-heading text-[11px] text-[#1F1916] flex items-center gap-1.5">
                  <Check size={12} className="text-[#D81B80] shrink-0" />
                  <span>You are the creator of this listing.</span>
                </div>
              )}

              {actionState.isLowBalance && actionState.helperMessage && (
                <div className="rounded-lg px-2.5 py-1.5 border border-[#D81B80]/30 bg-[#D81B80]/10 font-heading text-[11px] text-[#D81B80] flex items-center gap-1.5">
                  <AlertCircle size={12} className="shrink-0" />
                  <span>{actionState.helperMessage}</span>
                </div>
              )}

              {/* Permanent archive link */}
              {edition.permanentMetadataUri && (
                <a
                  href={edition.permanentMetadataUri}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[#D81B80] font-heading text-[11px] font-semibold hover:underline"
                >
                  <Receipt size={11} aria-hidden="true" />
                  <span>View permanent certificate</span>
                  <ArrowUpRight size={11} aria-hidden="true" />
                </a>
              )}
            </div>

            {/* ── Sticky footer: price + CTA ─────────────────────────────── */}
            <div className="shrink-0 px-4 py-2.5 border-t border-[#1F1916]/12 bg-[#E8D8C3]/35 space-y-2">
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-heading text-[10px] font-semibold uppercase tracking-wide text-[#6C5E54]">
                  Price
                </span>
                <span className="font-heading text-base font-bold tabular-nums text-[#D81B80]">
                  {formattedPrice}
                </span>
              </div>

              <button
                type="button"
                onClick={handleActionClick}
                disabled={!actionState.canCollect}
                data-testid="quicklook-collect-btn"
                className={`w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl font-heading text-[11px] font-semibold transition-all ${
                  !actionState.canCollect
                    ? 'bg-[#98E2C6]/60 text-[#1F1916] border border-[#FFF8EE]/70 cursor-default'
                    : 'bg-[#D81B80] text-[#FFF9FB] hover:brightness-105 shadow-sm cursor-pointer'
                }`}
              >
                {actionState.kind === 'owned' ? (
                  <>
                    <Check size={13} />
                    <span>Owned in your wallet</span>
                  </>
                ) : actionState.kind === 'sold' ? (
                  <>
                    <Clock size={13} />
                    <span>Sold</span>
                  </>
                ) : actionState.kind === 'creator' ? (
                  <>
                    <Tag size={13} />
                    <span>Your Listing</span>
                  </>
                ) : actionState.kind === 'unavailable' ? (
                  <>
                    <AlertCircle size={13} />
                    <span>Unavailable</span>
                  </>
                ) : (
                  <>
                    <ShoppingBag size={13} />
                    <span>Buy Now · {formattedPrice}</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  if (!onNavigateUrl) return;
                  onClose();
                  onNavigateUrl(listingHref);
                }}
                className="w-full inline-flex items-center justify-center gap-1 text-[#4B4039] font-heading text-[10px] font-semibold hover:text-[#D81B80] transition-colors cursor-pointer"
              >
                <span>Open full artwork page</span>
                <ArrowUpRight size={11} aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
