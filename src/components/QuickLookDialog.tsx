import { useEffect, useRef } from 'react';
import { PButton, PHeading, PText } from '@porsche-design-system/components-react';
import { CopyIcon, LinkExternalIcon, SparklesFillIcon, XIcon } from '@primer/octicons-react';
import { getSolanaExplorerAddressUrl, getSolanaExplorerTxUrl } from '../lib/heliusClient';
import { getNftTypeMeta } from '../lib/nftTypes';
import type { MarketplaceEdition } from '../types/marketplace';
import { formatSol, truncateAddress } from '../utils/marketplaceLogic';

interface QuickLookDialogProps {
  edition: MarketplaceEdition | null;
  isOwned: boolean;
  onClose: () => void;
  onAcquire: (edition: MarketplaceEdition) => void;
  onCloneToStudio: (edition: MarketplaceEdition) => void;
}

export function QuickLookDialog({
  edition,
  isOwned,
  onClose,
  onAcquire,
  onCloneToStudio,
}: QuickLookDialogProps) {
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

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

  const hasLiveVoucher = Boolean(edition.voucher && edition.creatorSignatureBase58);
  const isMintedOnChain = edition.status === 'minted' || Boolean(edition.mintedAssetAddress);
  const typeMeta = getNftTypeMeta(edition.nftType);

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
      <div className="mm-glass-card relative w-full max-w-3xl rounded-2xl p-5 sm:p-7 overflow-hidden">
        <md-elevation></md-elevation>

        <div className="flex items-start justify-between gap-4 mb-5">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-heading text-[#6C5E54] mb-1">
              <span>{edition.code}</span>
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
              <span aria-hidden="true">&middot;</span>
              <span>Solana 1-of-1</span>
              <span aria-hidden="true">&middot;</span>
              <span>
                {isMintedOnChain
                  ? 'Minted On-Chain'
                  : hasLiveVoucher
                    ? 'Signed Lazy Voucher'
                    : 'Studio Reference'}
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
          </div>

          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close Quick Look"
            className="w-10 h-10 rounded-xl mm-glass-mint hover:brightness-95 text-[#1F1916] flex items-center justify-center cursor-pointer transition-all shrink-0"
          >
            <XIcon size={18} />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-stretch">
          <div className="md:col-span-6 mm-glass-well rounded-xl p-3 flex items-center justify-center">
            <img
              src={edition.imageUrl}
              alt={edition.title}
              referrerPolicy="no-referrer"
              className="w-full h-64 sm:h-72 object-contain rounded-lg shadow-sm"
            />
          </div>

          <div className="md:col-span-6 flex flex-col justify-between gap-5">
            <div className="space-y-4">
              <div className="font-body text-sm sm:text-[15px] leading-relaxed text-[#2A221D]">
                <PText>{edition.sidenote}</PText>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="mm-glass-mint rounded-xl p-3.5">
                  <div className="font-heading text-[11px] text-[#4B4039] mb-1">Price</div>
                  <div className="font-heading text-xl font-bold tabular-nums text-[#D81B80]">
                    {formatSol(edition.priceSol, 2)}
                  </div>
                </div>
                <div className="mm-glass-well rounded-xl p-3.5">
                  <div className="font-heading text-[11px] text-[#4B4039] mb-1">Provenance</div>
                  <div className="font-heading text-sm font-bold text-[#1F1916] truncate">
                    1 of 1 &middot; 0% Royalty
                  </div>
                </div>
              </div>

              <div className="space-y-1 text-xs font-heading text-[#4B4039]">
                <div>Crafted by: {edition.craftedBy}</div>
                <div>Beneficiary: {truncateAddress(edition.beneficiaryAddress, 6, 6)}</div>
                <div>Published: {edition.publishedAtLabel}</div>
              </div>

              {(edition.mintTxSignature || edition.mintedAssetAddress) && (
                <div className="flex flex-wrap items-center gap-4 font-heading text-xs pt-1">
                  {edition.mintTxSignature && (
                    <a
                      href={getSolanaExplorerTxUrl(edition.mintTxSignature)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[#D81B80] hover:underline"
                    >
                      <span>Explorer Tx</span>
                      <LinkExternalIcon size={12} />
                    </a>
                  )}
                  {edition.mintedAssetAddress && (
                    <a
                      href={getSolanaExplorerAddressUrl(edition.mintedAssetAddress)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[#1F1916] hover:underline"
                    >
                      <span>Core Asset</span>
                      <LinkExternalIcon size={12} />
                    </a>
                  )}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-[#1F1916]/10">
              <button
                type="button"
                onClick={() => onAcquire(edition)}
                disabled={isOwned || isMintedOnChain}
                className={`relative overflow-hidden inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-heading text-xs font-semibold cursor-pointer transition-all ${
                  isOwned || isMintedOnChain
                    ? 'bg-[#98E2C6]/65 text-[#1F1916] border border-[#FFF8EE]/70 cursor-default'
                    : 'bg-[#D81B80] text-[#FFF9FB] hover:brightness-105 shadow-md'
                }`}
              >
                <md-ripple></md-ripple>
                <SparklesFillIcon size={14} />
                <span>
                  {isOwned
                    ? 'In Your Vault'
                    : isMintedOnChain
                      ? 'Minted On-Chain'
                      : `Buy & Mint · ${formatSol(edition.priceSol, 2)}`}
                </span>
              </button>

              <PButton
                type="button"
                variant="secondary"
                onClick={() => onCloneToStudio(edition)}
              >
                <span className="inline-flex items-center gap-1.5 font-heading text-xs">
                  <CopyIcon size={13} />
                  Load in Mint Machine
                </span>
              </PButton>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
