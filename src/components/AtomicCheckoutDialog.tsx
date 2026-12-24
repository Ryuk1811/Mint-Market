import { useEffect, useState } from 'react';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  Wallet,
  X,
} from 'lucide-react';
import { executeAtomicBuyAndMint } from '../lib/atomicBuyAndMint';
import { formatAppError } from '../lib/errorCodes';
import {
  acquireListingSettlementLock,
  commitListingSettlement,
  reconcileSettlementStorage,
  recordOnChainSettlementReceipt,
  rollbackListingSettlementLock,
} from '../lib/firestoreLedger';
import { ExplorerButtonGroup } from './ExplorerButtonGroup';
import { getNftTypeMeta } from '../lib/nftTypes';
import {
  computeAllInclusiveBuyerPrice,
  computeAtomicPriceSplit,
  getClientMarketplaceFeeBps,
} from '../lib/solanaConfig';
import { getDevnetMode } from '../lib/devnetState';
import type {
  AtomicEventEntry,
  AtomicEventStage,
  MarketplaceEdition,
} from '../types/marketplace';
import { formatSol, truncateAddress } from '../utils/marketplaceLogic';
import {
  BrandSignature,
  MINT_MARKET_PLATFORM_NAME,
  MINT_MARKET_PUBLIC_LOGO_URL,
} from './BrandIdentity';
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
  const inclusivePricing = computeAllInclusiveBuyerPrice(edition.priceSol, {
    feeBps,
    hasArtworkSha256: Boolean(edition.sha256 || edition.voucher?.sha256),
  });
  const totalBuyerSol = inclusivePricing.finalBuyerSol;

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
        title: 'Connect Solana Wallet',
      });
      return;
    }

    if (isCreatorWallet) {
      setErrorMsg('You are connected with the creator wallet and cannot purchase your own listing.');
      return;
    }

    if (isInsufficientFunds && solBalance !== null) {
      setErrorMsg(
        `Insufficient SOL: Your wallet has ${solBalance.toFixed(4)} SOL, but ${formatSol(totalBuyerSol, 4)} is required.`
      );
      return;
    }

    if (!hasLiveVoucher || !edition.voucher || !edition.creatorSignatureBase58) {
      setErrorMsg('This artwork cannot be settled right now.');
      return;
    }

    const buyerAddress = activeWalletAddress;
    const eventId = `ev-buy-${Date.now()}`;
    const feeSplit = computeAtomicPriceSplit(edition.priceSol, getClientMarketplaceFeeBps());
    const emitEvent = (
      stage: AtomicEventStage,
      detail: string,
      extra?: { txSignature?: string; assetAddress?: string; gasFeeLamports?: number }
    ) => {
      setActiveStage(stage);
      setStageMessage(detail);
      onAtomicEvent({
        id: eventId,
        kind: 'ATOMIC_BUY_MINT',
        nftMint: true,
        stage,
        platformName: MINT_MARKET_PLATFORM_NAME,
        platformLogoUrl: MINT_MARKET_PUBLIC_LOGO_URL,
        editionTitle: edition.title,
        editionCode: edition.code,
        amountSol: edition.priceSol,
        lamports: edition.voucher!.priceLamports,
        creatorPayoutLamports: feeSplit.creatorPayoutLamports,
        platformFeeLamports: feeSplit.marketplaceFeeLamports,
        gasFeeLamports: extra?.gasFeeLamports,
        totalLamports: feeSplit.totalLamports + (extra?.gasFeeLamports ?? 0),
        walletAddress: buyerAddress,
        detail,
        txSignature: extra?.txSignature,
        assetAddress: extra?.assetAddress,
        timestampIso: new Date().toISOString(),
        timestampLabel: 'Just now',
        network: getDevnetMode() ? 'devnet' : 'mainnet-beta',
        rpcTier: 1,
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
      }).catch(async (settleErr) => {
        // The purchase ALREADY LANDED on Solana — the buyer owns the artwork
        // and it cannot be un-minted. Record the on-chain receipt so the
        // listing is never left advertised as available, then retry the
        // storage settlement (archive promotion + staging purge) in the
        // background.
        await recordOnChainSettlementReceipt(edition.id, {
          buyerPubkey: buyerAddress,
          mintedAssetAddress: execRes.assetAddress,
          mintTxSignature: execRes.txSignature,
          originSite,
          permanentMetadataUri: execRes.permanentMetadataUri,
          permanentImageUri: execRes.permanentImageUri,
          originPointerMemo: execRes.originPointerMemo,
          sha256: edition.sha256,
          kind: 'ATOMIC_BUY_MINT',
        }).catch(() => false);

        void reconcileSettlementStorage(edition.id, {
          buyerPubkey: buyerAddress,
          mintedAssetAddress: execRes.assetAddress,
          mintTxSignature: execRes.txSignature,
          originSite,
          mediaObjectKey: edition.mediaObjectKey,
          permanentMetadataUri: execRes.permanentMetadataUri,
          permanentImageUri: execRes.permanentImageUri,
          sha256: edition.sha256,
        }).catch(() => undefined);

        throw settleErr;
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
      // Only roll the settlement lock back when the transaction never landed.
      // If the purchase succeeded on-chain we must NOT re-open the listing for
      // sale — the receipt path above has already marked it minted.
      const purchaseLanded = Boolean(
        (err as { purchaseLandedOnChain?: boolean } | null)?.purchaseLandedOnChain
      );
      if (locked && !purchaseLanded) {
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
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-[#1F1916]/35 backdrop-blur-xs"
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
            <BrandSignature logoSizeClassName="w-6 h-6" wordmarkSizeClassName="text-xs" className="mb-1" />
            <span className="flex flex-wrap items-center gap-2 font-heading text-xs font-bold text-[#D81B80]">
              <span>
                {edition.code} &middot; 1-of-1 Edition &middot;{' '}
                {getDevnetMode() ? 'Solana Devnet' : 'Solana Mainnet'}
              </span>
              {getDevnetMode() && (
                <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-[#FDE047]/40 border border-[#FDE047]/80 text-[#713F12]">
                  DEVNET
                </span>
              )}
            </span>
            <h2
              id="atomic-checkout-title"
              className="font-heading text-xl font-bold text-[#1F1916]"
            >
              Complete Purchase
            </h2>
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
            {formatSol(totalBuyerSol, 4)}
          </div>
        </div>

        {/* Single All-Inclusive Settlement Summary */}
        <div className="rounded-xl border border-[#1F1916]/12 bg-[#E8D8C3]/45 p-4 space-y-2 font-heading text-xs">
          <div className="flex items-center justify-between">
            <span className="text-[#1F1916] font-bold">Total Price</span>
            <span className="text-[#D81B80] font-bold tabular-nums text-sm">
              {formatSol(totalBuyerSol, 4)}
            </span>
          </div>
          <div className="flex items-center justify-between text-[11px] text-[#4B4039] pt-1.5 border-t border-[#1F1916]/10">
            <span>
              Single wallet approval &middot; {getDevnetMode() ? 'Devnet' : 'Solana Mainnet'}
            </span>
            <span>
              {activeWalletAddress
                ? `${truncateAddress(activeWalletAddress, 4, 4)}${
                    solBalance !== null ? ` · Balance: ${solBalance.toFixed(4)} SOL` : ''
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
              Insufficient SOL: Balance is {solBalance.toFixed(4)} SOL ({formatSol(totalBuyerSol, 4)} required).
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
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-heading text-xs font-bold text-[#1F1916]">
                <CheckCircle2 size={15} />
                <span>Purchase Confirmed on Solana</span>
              </div>
              <BrandSignature logoSizeClassName="w-5 h-5" wordmarkSizeClassName="text-[11px]" />
            </div>
            <div className="space-y-2 pt-1 font-heading text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 py-1 border-b border-[#1F1916]/8">
                <span className="text-[#4B4039] font-medium">Receipt:</span>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] text-[#1F1916] tabular-nums">
                    {truncateAddress(confirmedTx.txSignature, 4, 4)}
                  </span>
                  <ExplorerButtonGroup
                    type="tx"
                    target={confirmedTx.txSignature}
                    variant="compact"
                    titlePrefix="View transaction on"
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 py-1">
                <span className="text-[#4B4039] font-medium">Collected Artwork:</span>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] text-[#1F1916] tabular-nums">
                    {truncateAddress(confirmedTx.assetAddress, 4, 4)}
                  </span>
                  <ExplorerButtonGroup
                    type="address"
                    target={confirmedTx.assetAddress}
                    variant="compact"
                    titlePrefix="View collectible on"
                  />
                </div>
              </div>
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
                          : `Buy Now · ${formatSol(totalBuyerSol, 4)}`}
                </span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
