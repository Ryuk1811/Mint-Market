import { useEffect, useState } from 'react';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { PHeading } from '@porsche-design-system/components-react';
import {
  CheckCircleIcon,
  LinkExternalIcon,
  SparklesFillIcon,
  XIcon,
} from '@primer/octicons-react';
import { executeAtomicBuyAndMint } from '../lib/atomicBuyAndMint';
import { formatAppError, formatCodeLine } from '../lib/errorCodes';
import {
  acquireListingSettlementLock,
  commitListingSettlement,
  rollbackListingSettlementLock,
} from '../lib/firestoreLedger';
import { getSolanaExplorerAddressUrl, getSolanaExplorerTxUrl } from '../lib/heliusClient';
import { getNftTypeMeta } from '../lib/nftTypes';
import {
  computeAtomicPriceSplit,
  estimateMarketBuyerOverhead,
  getClientMarketplaceFeeBps,
} from '../lib/solanaConfig';
import type {
  AtomicEventEntry,
  AtomicEventStage,
  MarketplaceEdition,
} from '../types/marketplace';
import { formatSol, truncateAddress } from '../utils/marketplaceLogic';
import { useSolanaSession } from './SolanaWalletProvider';

interface AtomicCheckoutDialogProps {
  edition: MarketplaceEdition | null;
  onClose: () => void;
  onSettled: (
    edition: MarketplaceEdition,
    result: {
      txSignature: string;
      assetAddress: string;
      buyerPubkey: string;
      purgedAtIso?: string;
      permanentMetadataUri?: string;
      originPointerMemo?: string;
    }
  ) => void;
  onAtomicEvent: (event: AtomicEventEntry) => void;
}

const STAGE_STEPS: Array<{ key: AtomicEventStage; label: string }> = [
  { key: 'locking', label: 'Reserving' },
  { key: 'simulating', label: 'Preparing' },
  { key: 'signing', label: 'Approve' },
  { key: 'confirming', label: 'Confirming' },
  { key: 'committed', label: 'Complete' },
];

export function AtomicCheckoutDialog({
  edition,
  onClose,
  onSettled,
  onAtomicEvent,
}: AtomicCheckoutDialogProps) {
  const { connection } = useConnection();
  const wallet = useWallet();
  const { setWalletModalOpen, refreshWalletData } = useSolanaSession();

  const [busy, setBusy] = useState(false);
  const [activeStage, setActiveStage] = useState<AtomicEventStage | null>(null);
  const [stageMessage, setStageMessage] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [confirmedTx, setConfirmedTx] = useState<{
    txSignature: string;
    assetAddress: string;
  } | null>(null);

  useEffect(() => {
    setBusy(false);
    setActiveStage(null);
    setStageMessage('');
    setErrorMsg('');
    setConfirmedTx(null);
  }, [edition?.id]);

  useEffect(() => {
    if (!edition) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [edition, busy, onClose]);

  if (!edition) return null;

  const hasLiveVoucher = Boolean(edition.voucher && edition.creatorSignatureBase58);
  const feeBps = getClientMarketplaceFeeBps();
  const split = computeAtomicPriceSplit(edition.priceSol, feeBps, true);
  const overheadEstimate = estimateMarketBuyerOverhead(split.totalLamports, {
    markerCount: 1,
    signerCount: 3,
  });
  const typeMeta = getNftTypeMeta(edition.nftType);

  const creatorSol = split.creatorPayoutLamports / 1_000_000_000;
  const feeSol = split.marketplaceFeeLamports / 1_000_000_000;
  const overheadSol = overheadEstimate.totalOverheadLamports / 1_000_000_000;
  const totalBuyerSol = overheadEstimate.estimatedTotalBuyerLamports / 1_000_000_000;

  const handleCheckout = async () => {
    if (!wallet.connected || !wallet.publicKey) {
      setWalletModalOpen(true);
      return;
    }
    if (!edition.voucher || !edition.creatorSignatureBase58) {
      setErrorMsg(
        formatCodeLine('MM-CHK-404', 'This artwork is an exhibition piece and is not available for purchase.')
      );
      return;
    }

    const buyerAddress = wallet.publicKey.toBase58();
    const eventId = `ev-buy-${Date.now()}`;
    const emitEvent = (
      stage: AtomicEventStage,
      detail: string,
      extra?: { txSignature?: string; assetAddress?: string }
    ) => {
      setActiveStage(stage);
      setStageMessage(detail);
      onAtomicEvent({
        id: eventId,
        kind: 'ATOMIC_BUY_MINT',
        stage,
        editionTitle: edition.title,
        editionCode: edition.code,
        amountSol: edition.priceSol,
        lamports: edition.voucher!.priceLamports,
        walletAddress: buyerAddress,
        detail,
        txSignature: extra?.txSignature,
        assetAddress: extra?.assetAddress,
        timestampIso: new Date().toISOString(),
        timestampLabel: 'Just now',
      });
    };

    setBusy(true);
    setErrorMsg('');
    let locked = false;

    try {
      emitEvent('locking', 'Reserving 1-of-1 artwork...');
      await acquireListingSettlementLock(edition.id, buyerAddress);
      locked = true;

      const originSite =
        typeof window !== 'undefined' ? window.location.origin : 'https://mintmarket.org';

      const execRes = await executeAtomicBuyAndMint({
        connection,
        wallet,
        voucher: edition.voucher,
        creatorSignatureBase58: edition.creatorSignatureBase58,
        metadataPayload: edition.metadataPayload,
        imageUrl: edition.imageUrl,
        imageMimeType: edition.imageMimeType,
        mediaObjectKey: edition.mediaObjectKey,
        sha256: edition.sha256,
        originSite,
        onStage: (stage, detail) => emitEvent(stage, detail),
      });

      const settlement = await commitListingSettlement(edition.id, {
        buyerPubkey: buyerAddress,
        mintedAssetAddress: execRes.assetAddress,
        mintTxSignature: execRes.txSignature,
        originSite,
        mediaObjectKey: edition.mediaObjectKey,
        originPointerMemo: execRes.originPointerMemo,
        permanentMetadataUri: execRes.permanentMetadataUri,
        permanentImageUri: execRes.permanentImageUri,
        sha256: edition.sha256,
      });

      emitEvent(
        'committed',
        'Purchase complete. Artwork minted to your wallet.',
        { txSignature: execRes.txSignature, assetAddress: execRes.assetAddress }
      );

      setConfirmedTx({
        txSignature: execRes.txSignature,
        assetAddress: execRes.assetAddress,
      });
      onSettled(edition, {
        txSignature: execRes.txSignature,
        assetAddress: execRes.assetAddress,
        buyerPubkey: buyerAddress,
        purgedAtIso: settlement.purgedAtIso,
        permanentMetadataUri: settlement.permanentMetadataUri ?? execRes.permanentMetadataUri,
        originPointerMemo: execRes.originPointerMemo,
      });
      void refreshWalletData();
    } catch (err) {
      if (locked) {
        await rollbackListingSettlementLock(edition.id);
      }
      const formatted = formatAppError(err, 'MM-CHK-500', 'Checkout failed or was cancelled.');
      setErrorMsg(formatted.display);
      emitEvent('rolled_back', formatted.display);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-[#1F1916]/25 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="atomic-checkout-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className="mm-glass-card relative w-full max-w-xl rounded-2xl p-6 sm:p-7 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <span className="font-heading text-xs font-bold text-[#D81B80]">
              {edition.code} &middot; 1-of-1 Edition
            </span>
            <PHeading
              id="atomic-checkout-title"
              size="large"
              tag="h2"
              className="font-heading text-xl font-bold text-[#1F1916]"
            >
              Complete Purchase
            </PHeading>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Close checkout dialog"
            className="w-9 h-9 rounded-xl mm-glass-mint hover:brightness-95 text-[#1F1916] flex items-center justify-center cursor-pointer shrink-0 disabled:opacity-50"
          >
            <XIcon size={16} />
          </button>
        </div>

        {/* Summary Card */}
        <div className="mm-glass-well rounded-xl p-4 flex items-center gap-4">
          <img
            src={edition.imageUrl}
            alt={edition.title}
            referrerPolicy="no-referrer"
            className="w-16 h-16 rounded-lg object-cover border border-[#FFF8EE]/65 shrink-0"
          />
          <div className="min-w-0 flex-1 space-y-1">
            <div className="font-heading text-sm font-bold text-[#1F1916] truncate">
              {edition.title}
            </div>
            <div className="font-body text-xs text-[#4B4039] flex items-center gap-1.5">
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
              <span aria-hidden="true">&middot;</span>
              <span>0% Royalty</span>
            </div>
          </div>
          <div className="font-heading text-lg font-bold text-[#D81B80] tabular-nums shrink-0">
            {formatSol(edition.priceSol, 2)}
          </div>
        </div>

        {/* Price Breakdown */}
        <div className="rounded-xl border border-[#1F1916]/12 bg-[#E8D8C3]/45 p-4 space-y-2 font-heading text-xs">
          <div className="flex items-center justify-between">
            <span className="text-[#4B4039]">Creator Proceeds (91.9%)</span>
            <span className="text-[#1F1916] font-bold tabular-nums">
              {formatSol(creatorSol, 4)}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#4B4039]">Platform Fee (8.1%)</span>
            <span className="text-[#1F1916] tabular-nums">{formatSol(feeSol, 4)}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#4B4039]">Network &amp; Minting Fees</span>
            <span className="text-[#4B4039] tabular-nums">~{formatSol(overheadSol, 5)}</span>
          </div>
          <div className="flex items-center justify-between pt-1.5 border-t border-[#1F1916]/10">
            <span className="text-[#1F1916] font-bold">Estimated Total</span>
            <span className="text-[#D81B80] font-bold tabular-nums">
              ~{formatSol(totalBuyerSol, 5)}
            </span>
          </div>
          <div className="flex items-center justify-between text-[11px] text-[#4B4039]">
            <span>Delivered directly to your wallet</span>
            <span>
              {wallet.publicKey ? truncateAddress(wallet.publicKey.toBase58(), 4, 4) : ''}
            </span>
          </div>
        </div>

        {activeStage && (
          <div className="space-y-2.5">
            <div className="grid grid-cols-5 gap-1.5">
              {STAGE_STEPS.map((step, idx) => {
                const currentIdx = STAGE_STEPS.findIndex((s) => s.key === activeStage);
                const passed =
                  activeStage === 'committed' ||
                  (currentIdx >= 0 && idx <= currentIdx);
                return (
                  <div
                    key={step.key}
                    className={`rounded-lg px-2 py-1.5 text-center font-heading text-[10px] font-semibold border ${
                      activeStage === 'rolled_back'
                        ? 'bg-[#D81B80]/15 border-[#D81B80]/40 text-[#D81B80]'
                        : passed
                          ? 'bg-[#98E2C6]/70 border-[#FFF8EE]/75 text-[#1F1916]'
                          : 'bg-[#E8D8C3]/50 border-[#FFF8EE]/45 text-[#6C5E54]'
                    }`}
                  >
                    {step.label}
                  </div>
                );
              })}
            </div>
            <p className="font-body text-xs text-[#2A221D]">{stageMessage}</p>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="rounded-xl px-4 py-3 border border-[#D81B80]/40 bg-[#D81B80]/10 font-body text-xs text-[#D81B80] font-medium"
          >
            {errorMsg}
          </div>
        )}

        {confirmedTx && (
          <div className="mm-glass-mint rounded-xl p-4 space-y-2">
            <div className="flex items-center gap-2 font-heading text-xs font-bold text-[#1F1916]">
              <CheckCircleIcon size={15} />
              <span>Purchase Confirmed</span>
            </div>
            <div className="flex flex-wrap items-center gap-4 font-heading text-xs">
              <a
                href={getSolanaExplorerTxUrl(confirmedTx.txSignature)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[#D81B80] font-semibold hover:underline"
              >
                <span>View Transaction</span>
                <LinkExternalIcon size={12} />
              </a>
              <a
                href={getSolanaExplorerAddressUrl(confirmedTx.assetAddress)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[#1F1916] font-semibold hover:underline"
              >
                <span>View Artwork on Explorer</span>
                <LinkExternalIcon size={12} />
              </a>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-[#1F1916]/10">
          {!hasLiveVoucher ? (
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 rounded-xl bg-[#1F1916] text-[#FFF9FB] font-heading text-xs font-semibold cursor-pointer"
            >
              Close
            </button>
          ) : confirmedTx ? (
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 rounded-xl bg-[#1F1916] text-[#FFF9FB] font-heading text-xs font-semibold cursor-pointer"
            >
              Done
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-[#E8D8C3]/70 font-heading text-xs font-semibold text-[#4B4039] cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleCheckout()}
                className="relative overflow-hidden inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#D81B80] text-[#FFF9FB] font-heading text-xs font-semibold cursor-pointer shadow-md disabled:opacity-60"
              >
                <md-ripple></md-ripple>
                <SparklesFillIcon size={14} />
                <span>
                  {!wallet.connected
                    ? 'Connect Wallet to Pay'
                    : busy
                      ? 'Processing Purchase...'
                      : `Confirm & Pay · ${formatSol(edition.priceSol, 2)}`}
                </span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
