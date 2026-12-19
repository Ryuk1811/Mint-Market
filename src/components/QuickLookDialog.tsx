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
  ExternalLink,
} from 'lucide-react';
import { ExplorerButtonGroup } from './ExplorerButtonGroup';
import { getNftTypeMeta } from '../lib/nftTypes';
import { getCreatorPath, getMarketListingPath } from '../lib/routes';
import { getDevnetMode } from '../lib/devnetState';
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

/** Wider popover — ~2.4x of the previous compact size, commercial-grade proportions. */
const DIALOG_WIDTH = 'min(72rem, calc(100vw - 2rem))';
const DIALOG_HEIGHT = 'min(36rem, calc(100dvh - 2rem))';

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
  const devnet = getDevnetMode();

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
        className="mm-glass-card relative overflow-hidden rounded-2xl shadow-lg"
        style={{ width: DIALOG_WIDTH, height: DIALOG_HEIGHT }}
      >
        {/* ── Layout: image locked left | scrollable details right ── */}
        <div className="flex h-full w-full overflow-hidden">
          {/* Left: tidally-locked image column ── */}
          <div className="relative min-w-0 bg-[#1F1916]/[0.04] border-r border-[#1F1916]/10 flex items-center justify-center overflow-hidden h-full w-full max-w-[20rem]">
            <NativeArtworkFrame
              src={edition.imageUrl}
              alt={edition.title}
              initialWidth={edition.imageWidth}
              initialHeight={edition.imageHeight}
              maxHeightPx={260}
              maxViewportHeightRatio={0.34}
              isVectorSvg={edition.imageMimeType === 'image/svg+xml'}
              fallbackTitle={edition.title}
              fillContainer
              borderless
              frameClassName="shadow-none bg-transparent rounded-none"
            />
            <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-[#1F1916]/70 text-[#FFF8EE] font-heading text-[9px] uppercase tracking-wider">
              <ImageIcon size={9} aria-hidden="true" />
              {fileTypeLabel}
            </span>
          </div>

          {/* Right: details in internal scroll box ── */}
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            {/* Scrollable details region ── */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-6 py-5 space-y-5">
              {/* Header */}
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center gap-2 font-heading text-[11px] text-[#6C5E54]">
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
                    {edition.optionalSymbol && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#E8D8C3]/55 text-[#4B4039] font-heading text-[10px] font-semibold">
                        <Tag size={10} aria-hidden="true" />
                        {edition.optionalSymbol}
                      </span>
                    )}
                    {devnet && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#D81B80]/12 text-[#D81B80] font-heading text-[10px] font-semibold border border-[#D81B80]/30">
                        <Clock size={10} aria-hidden="true" />
                        Devnet
                      </span>
                    )}
                  </div>
                  <h2
                    id="quick-look-title"
                    className="font-heading text-xl font-bold text-[#1F1916] leading-tight line-clamp-2"
                  >
                    {edition.title}
                  </h2>
                  <p className="font-heading text-[12px] font-semibold text-[#4B4039]">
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
                  className="w-10 h-10 rounded-xl mm-glass-mint hover:brightness-95 text-[#1F1916] flex items-center justify-center cursor-pointer transition-all shrink-0"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Description */}
              {edition.sidenote && (
                <p className="font-body text-[12px] leading-relaxed text-[#2A221D] line-clamp-4">
                  {edition.sidenote}
                </p>
              )}

              {/* Status badges */}
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md font-heading text-[11px] font-semibold ${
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
                    <Check size={11} aria-hidden="true" />
                  ) : actionState.kind === 'sold' ? (
                    <Clock size={11} aria-hidden="true" />
                  ) : (
                    <Tag size={11} aria-hidden="true" />
                  )}
                  {actionState.statusLabel}
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-[#E8D8C3]/55 text-[#4B4039] font-heading text-[11px] font-semibold">
                  <Layers size={11} aria-hidden="true" />
                  1 of 1
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-[#E8D8C3]/55 text-[#4B4039] font-heading text-[11px] font-semibold">
                  <ShieldCheck size={11} aria-hidden="true" />
                  0% Royalty
                </span>
              </div>

              {/* Provenance rows */}
              <div className="space-y-2 pt-3 border-t border-[#1F1916]/10 text-[12px] font-heading">
                <div className="flex items-center justify-between gap-3">
                  <span className="inline-flex items-center gap-1 text-[#6C5E54] font-medium">
                    <Wallet size={12} aria-hidden="true" />
                    Payout
                  </span>
                  <span className="flex items-center gap-1.5 text-[#1F1916] font-semibold tabular-nums">
                    {truncateAddress(edition.beneficiaryAddress, 4, 4)}
                    <ExplorerButtonGroup
                      type="address"
                      target={edition.beneficiaryAddress}
                      variant="expanded"
                      titlePrefix="View payout wallet on"
                    />
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="inline-flex items-center gap-1 text-[#6C5E54] font-medium">
                    <Clock size={12} aria-hidden="true" />
                    Published
                  </span>
                  <span className="text-[#1F1916] font-semibold">{edition.publishedAtLabel}</span>
                </div>
                {edition.updatedAtIso && edition.updatedAtIso !== edition.publishedAtIso && (
                  <div className="flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-1 text-[#6C5E54] font-medium">
                      <Clock size={12} aria-hidden="true" />
                      Last Updated
                    </span>
                    <span className="text-[#1F1916] font-semibold">
                      {new Date(edition.updatedAtIso).toLocaleDateString(undefined, {
                        month: 'short', day: 'numeric', year: 'numeric',
                      })}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between gap-3">
                  <span className="inline-flex items-center gap-1 text-[#6C5E54] font-medium">
                    <Receipt size={12} aria-hidden="true" />
                    Protocol
                  </span>
                  <span className="text-[#1F1916] font-semibold">Solana · 1-of-1</span>
                </div>
              </div>

              {/* Custom traits / attributes */}
              {edition.attributes && edition.attributes.length > 0 && (
                <div className="space-y-1 pt-3 border-t border-[#1F1916]/10 text-[12px] font-heading">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[#6C5E54] font-medium">Traits</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {edition.attributes.map((trait, i) => (
                      <span
                        key={i}
                        className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-[#E8D8C3]/55 text-[#4B4039] font-heading text-[11px] font-semibold"
                      >
                        {trait.trait_type}
                        <span className="text-[#6C5E54]">·</span>
                        {trait.value}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* On-chain receipt (successful purchases & self mints) */}
              {(edition.mintTxSignature || edition.mintedAssetAddress || edition.buyerPubkey) && (
                <div className="space-y-2 pt-3 border-t border-[#1F1916]/10 text-[12px] font-heading">
                  {edition.mintTxSignature && (
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[#6C5E54] font-medium">Transaction</span>
                      <ExplorerButtonGroup
                        type="tx"
                        target={edition.mintTxSignature}
                        variant="expanded"
                        titlePrefix="View transaction on"
                      />
                    </div>
                  )}
                  {edition.mintedAssetAddress && (
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[#6C5E54] font-medium">Collectible</span>
                      <ExplorerButtonGroup
                        type="address"
                        target={edition.mintedAssetAddress}
                        variant="expanded"
                        titlePrefix="View collectible on"
                      />
                    </div>
                  )}
                  {edition.buyerPubkey && actionState.kind !== 'creator' && (
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[#6C5E54] font-medium">Buyer</span>
                      <span className="flex items-center gap-1.5 text-[#1F1916] font-semibold tabular-nums">
                        {truncateAddress(edition.buyerPubkey, 4, 4)}
                        <ExplorerButtonGroup
                          type="address"
                          target={edition.buyerPubkey}
                          variant="expanded"
                          titlePrefix="View buyer wallet on"
                        />
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* External URL */}
              {edition.externalUrl && (
                <a
                  href={edition.externalUrl}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="inline-flex items-center gap-1.5 text-[#D81B80] font-heading text-[12px] font-semibold hover:underline transition-colors"
                >
                  <ExternalLink size={12} aria-hidden="true" />
                  View external listing
                  <ArrowUpRight size={12} aria-hidden="true" />
                </a>
              )}

              {/* Permanent archive link */}
              {edition.permanentMetadataUri && (
                <a
                  href={edition.permanentMetadataUri}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="inline-flex items-center gap-1.5 text-[#D81B80] font-heading text-[12px] font-semibold hover:underline transition-colors"
                >
                  <Receipt size={12} aria-hidden="true" />
                  <span>View permanent certificate</span>
                  <ArrowUpRight size={12} aria-hidden="true" />
                </a>
              )}

              {/* Curator score */}
              {edition.curatorScore != null && edition.curatorScore > 0 && (
                <div className="flex items-center justify-between gap-3">
                  <span className="inline-flex items-center gap-1 text-[#6C5E54] font-medium">
                    <ShieldCheck size={12} aria-hidden="true" />
                    Curator Score
                  </span>
                  <span className="text-[#1F1916] font-semibold tabular-nums">
                    {edition.curatorScore}
                  </span>
                </div>
              )}
            </div>

            {/* Buy button pinned at bottom of scroll box ── */}
            <div className="shrink-0 px-6 py-4 border-t border-[#1F1916]/12 bg-[#E8D8C3]/35 space-y-2">
              <div className="flex items-baseline justify-between gap-3">
                <span className="font-heading text-[11px] font-semibold uppercase tracking-wide text-[#6C5E54]">
                  Price
                </span>
                <span className="font-heading text-xl font-bold tabular-nums text-[#D81B80]">
                  {formattedPrice}
                </span>
                {actionState.kind === 'creator' && (
                  <span className="font-heading text-[11px] font-semibold text-[#6C5E54]">Your Listing</span>
                )}
              </div>

              <button
                type="button"
                onClick={handleActionClick}
                disabled={!actionState.canCollect}
                data-testid="quicklook-collect-btn"
                className={`w-full inline-flex items-center justify-center gap-1.5 px-5 py-3 rounded-xl font-heading text-[12px] font-semibold transition-all ${
                  !actionState.canCollect
                    ? 'bg-[#98E2C6]/60 text-[#1F1916] border border-[#FFF8EE]/70 cursor-default'
                    : 'bg-[#D81B80] text-[#FFF9FB] hover:brightness-105 shadow-sm cursor-pointer'
                }`}
              >
                {actionState.kind === 'owned' ? (
                  <>
                    <Check size={14} />
                    <span>Owned in your wallet</span>
                  </>
                ) : actionState.kind === 'sold' ? (
                  <>
                    <Clock size={14} />
                    <span>Sold</span>
                  </>
                ) : actionState.kind === 'creator' ? (
                  <>
                    <Tag size={14} />
                    <span>Your Listing</span>
                  </>
                ) : actionState.kind === 'unavailable' ? (
                  <>
                    <AlertCircle size={14} />
                    <span>Unavailable</span>
                  </>
                ) : (
                  <>
                    <ShoppingBag size={14} />
                    <span>Buy Now · {formattedPrice}</span>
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
