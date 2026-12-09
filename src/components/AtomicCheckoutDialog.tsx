import { useEffect, useState } from 'react';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { PHeading } from '@porsche-design-system/components-react';
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Wallet,
  X,
} from 'lucide-react';
import { executeAtomicBuyAndMint } from '../lib/atomicBuyAndMint';
import { formatAppError } from '../lib/errorCodes';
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
  const { openWalletModal, solBalance, refreshWalletData } = useSolanaSession();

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
  const solSplit = computeAtomicPriceSplit(edition.priceSol, feeBps, true);
  const solOverhead = estimateMarketBuyerOverhead(solSplit.totalLamports, {
    markerCount: 1,
    signerCount: 3,
  });

  const creatorSolAmount = solSplit.creatorPayoutLamports / 1_000_000_000;
  const feeSolAmount = solSplit.marketplaceFeeLamports / 1_000_000_000;
  const overheadSolAmount = solOverhead.totalOverheadLamports / 1_000_000_000;
  const totalBuyerSol = solOverhead.estimatedTotalBuyerLamports / 1_000_000_000;

  const typeMeta = getNftTypeMeta(edition.nftType);
  const isWalletConnected = Boolean(wallet.connected && wallet.publicKey);
  const activeWalletAddress = wallet.publicKey?.toBase58() ?? null;
  const isCreatorWallet = Boolean(
    activeWalletAddress && edition.beneficiaryAddress === activeWalletAddress
  );
  const isInsufficientFunds = Boolean(
    isWalletConnected && solBalance !== null && solBalance < totalBuyerSol
  );

  const handleCheckout = async () => {
    if (!isWalletConnected || !activeWalletAddress) {
      openWalletModal({
        title: 'Connect Solana Wallet to Pay',
        message: `Connect your Solana wallet to collect "${edition.title}" (${edition.code}) for ${formatSol(edition.priceSol, 2)}.`,
      });
      return;
    }

    if (isCreatorWallet) {
      setErrorMsg('You are connected with the creator wallet and cannot purchase your own listing.');
      return;
    }

    if (isInsufficientFunds && solBalance !== null) {
      setErrorMsg(
        `Insufficient SOL: Your wallet has ${solBalance.toFixed(4)} SOL, but ~${totalBuyerSol.toFixed(4)} SOL is required.`
      );
      return;
    }

    if (!hasLiveVoucher || !edition.voucher || !edition.creatorSignatureBase58) {
      setErrorMsg('This artwork cannot be settled right now.');
      return;
    }

    const buyerAddress = activeWalletAddress;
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
      emitEvent('locking', 'Reserving 1-of-1 artwork on Solana...');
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
        'Purchase complete. Artwork minted to your Solana wallet.',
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
      <div className="mm-glass-card relative w-full max-w-xl max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-2xl p-[clamp(1.1rem,2.5vw,1.75rem)] space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <span className="font-heading text-xs font-bold text-[#D81B80]">
              {edition.code} &middot; 1-of-1 Edition &middot; Solana Mainnet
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
            <X size={16} />
          </button>
        </div>

        {/* Summary Card */}
        <div className="mm-glass-well rounded-xl p-4 flex items-center gap-4">
          <img
            src={edition.imageUrl}
            alt={edition.title}
            referrerPolicy="no-referrer"
            className="w-16 h-16 rounded-lg object-contain p-1 border border-[#FFF8EE]/80 bg-[#FFF8EE]/55 shrink-0"
          />
          <div className="min-w-0 flex-1 space-y-1">
            <div className="font-heading text-sm font-bold text-[#1F1916] truncate">
              {edition.title}
            </div>
            <div className="font-body text-xs text-[#4B4039] flex flex-wrap items-center gap-1.5">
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
            <span className="text-[#4B4039]">
              Creator Proceeds (91.9% to {truncateAddress(edition.beneficiaryAddress, 4, 4)})
            </span>
            <span className="text-[#1F1916] font-bold tabular-nums">
              {formatSol(creatorSolAmount, 4)}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#4B4039]">Platform Fee (8.1%)</span>
            <span className="text-[#1F1916] tabular-nums">
              {formatSol(feeSolAmount, 4)}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#4B4039]">Network &amp; Minting Fees</span>
            <span className="text-[#4B4039] tabular-nums">~{formatSol(overheadSolAmount, 5)}</span>
          </div>
          <div className="flex items-center justify-between pt-1.5 border-t border-[#1F1916]/10">
            <span className="text-[#1F1916] font-bold">Estimated Total</span>
            <span className="text-[#D81B80] font-bold tabular-nums">
              ~{formatSol(totalBuyerSol, 5)}
            </span>
          </div>
          <div className="flex items-center justify-between text-[11px] text-[#4B4039]">
            <span>Minted on Solana Mainnet</span>
            <span>
              {activeWalletAddress
                ? `${truncateAddress(activeWalletAddress, 4, 4)}${
                    solBalance !== null ? ` · Bal: ${solBalance.toFixed(4)} SOL` : ''
                  }`
                : 'Wallet not connected'}
            </span>
          </div>
        </div>

        {isCreatorWallet && (
          <div className="rounded-xl px-4 py-2.5 border border-[#98E2C6]/80 bg-[#98E2C6]/30 font-heading text-xs text-[#1F1916] flex items-center gap-2">
            <AlertCircle size={14} className="text-[#D81B80] shrink-0" />
            <span>You are connected with the creator wallet for this listing.</span>
          </div>
        )}

        {isInsufficientFunds && solBalance !== null && !confirmedTx && (
          <div className="rounded-xl px-4 py-2.5 border border-[#D81B80]/35 bg-[#D81B80]/10 font-heading text-xs text-[#D81B80] flex items-center gap-2">
            <AlertCircle size={14} className="shrink-0" />
            <span>
              Insufficient SOL: Balance is {solBalance.toFixed(4)} SOL (~{totalBuyerSol.toFixed(4)} SOL required).
            </span>
          </div>
        )}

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
              <CheckCircle2 size={15} />
              <span>Purchase Confirmed on Solana</span>
            </div>
            <div className="flex flex-wrap items-center gap-4 font-heading text-xs">
              <a
                href={getSolanaExplorerTxUrl(confirmedTx.txSignature)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[#D81B80] font-semibold hover:underline"
              >
                <span>View Transaction</span>
                <ExternalLink size={12} />
              </a>
              <a
                href={getSolanaExplorerAddressUrl(confirmedTx.assetAddress)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[#1F1916] font-semibold hover:underline"
              >
                <span>View Artwork on Explorer</span>
                <ExternalLink size={12} />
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
                disabled={busy || isCreatorWallet || isInsufficientFunds}
                onClick={() => void handleCheckout()}
                data-testid="checkout-confirm-btn"
                className={`relative overflow-hidden inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-heading text-xs font-semibold cursor-pointer shadow-md disabled:opacity-60 ${
                  !isWalletConnected
                    ? 'bg-[#1F1916] text-[#FFF9FB]'
                    : 'bg-[#D81B80] text-[#FFF9FB]'
                }`}
              >
                <md-ripple></md-ripple>
                {!isWalletConnected ? <Wallet size={14} /> : <CreditCard size={14} />}
                <span>
                  {!isWalletConnected
                    ? 'Connect Wallet'
                    : isCreatorWallet
                      ? 'Your Listing'
                      : isInsufficientFunds
                        ? 'Insufficient SOL'
                        : busy
                          ? 'Settling on Solana...'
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
