import { useEffect, useMemo, useRef, useState } from 'react';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { NumberField, TextArea, TextField } from '@adobe/react-spectrum';
import { PHeading } from '@porsche-design-system/components-react';
import {
  CheckIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  LinkExternalIcon,
  PlusIcon,
  SparklesFillIcon,
  TrashIcon,
  UploadIcon,
} from '@primer/octicons-react';
import { ASSET_IMAGES } from '../data/marketplaceData';
import { executeCreatorSelfMint, signLazyListingVoucher } from '../lib/atomicBuyAndMint';
import {
  commitListingSettlement,
  getFirebaseIdToken,
  persistLazyListing,
} from '../lib/firestoreLedger';
import { getSolanaExplorerAddressUrl, getSolanaExplorerTxUrl } from '../lib/heliusClient';
import {
  formatBytesCompact,
  validateMediaFileInBrowser,
} from '../lib/mediaValidation';
import { NFT_TYPES, getNftTypeMeta } from '../lib/nftTypes';
import {
  MIN_LISTING_PRICE_SOL,
  computeAtomicPriceSplit,
  getClientMarketplaceFeeBps,
  getClientTreasuryAddress,
  isValidSolanaAddress,
} from '../lib/solanaConfig';
import type {
  AtomicEventEntry,
  AtomicEventStage,
  MarketplaceEdition,
  MintStudioConfig,
  NavTabId,
} from '../types/marketplace';
import { formatSol, truncateAddress } from '../utils/marketplaceLogic';
import { AtomicEventsPanel } from './AtomicEventsPanel';
import { ScopedWalletBar } from './ScopedWalletBar';
import { useSolanaSession } from './SolanaWalletProvider';

interface MintMachineViewProps {
  config: MintStudioConfig;
  onChangeConfig: (next: MintStudioConfig) => void;
  onLazyListed: (edition: MarketplaceEdition) => void;
  onSelfMinted: (
    edition: MarketplaceEdition,
    result: { txSignature: string; assetAddress: string }
  ) => void;
  nextSequenceNumber: number;
  onNavigate: (tab: NavTabId) => void;
  atomicEvents: readonly AtomicEventEntry[];
  onAtomicEvent: (event: AtomicEventEntry) => void;
  isSignedIn: boolean;
  onRequireSignIn: () => void;
}

export function MintMachineView({
  config,
  onChangeConfig,
  onLazyListed,
  onSelfMinted,
  nextSequenceNumber,
  onNavigate,
  atomicEvents,
  onAtomicEvent,
  isSignedIn,
  onRequireSignIn,
}: MintMachineViewProps) {
  const { connection } = useConnection();
  const wallet = useWallet();
  const { setWalletModalOpen, refreshWalletData } = useSolanaSession();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [eventsOpen, setEventsOpen] = useState(false);
  const [optionalOpen, setOptionalOpen] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [mediaError, setMediaError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{
    media?: string;
    name?: string;
    craftedBy?: string;
    sidenote?: string;
    beneficiaryAddress?: string;
    priceSol?: string;
  }>({});
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState('');
  const [liveStageMsg, setLiveStageMsg] = useState('');
  const [mintConfirmation, setMintConfirmation] = useState<{
    message: string;
    mode: 'mintmarket-listing' | 'self-mint';
    txSignature?: string;
    assetAddress?: string;
  } | null>(null);

  // Auto-populate Beneficiary Address when creator first connects wallet if field is blank
  useEffect(() => {
    if (wallet.publicKey && !config.beneficiaryAddress.trim()) {
      onChangeConfig({
        ...config,
        beneficiaryAddress: wallet.publicKey.toBase58(),
      });
    }
  }, [wallet.publicKey, config, onChangeConfig]);

  const activeTypeMeta = useMemo(() => getNftTypeMeta(config.nftType), [config.nftType]);
  const previewImageUrl = config.uploadedMedia?.url ?? ASSET_IMAGES.prism;
  const safePriceSol =
    Number.isFinite(config.priceSol) && config.priceSol >= MIN_LISTING_PRICE_SOL
      ? config.priceSol
      : MIN_LISTING_PRICE_SOL;

  const hasTreasury = Boolean(getClientTreasuryAddress());
  const feeBps = getClientMarketplaceFeeBps();
  const payoutSplit = useMemo(
    () => computeAtomicPriceSplit(safePriceSol, feeBps, hasTreasury),
    [safePriceSol, feeBps, hasTreasury]
  );

  const beneficiaryValid = useMemo(
    () =>
      config.beneficiaryAddress.trim().length > 0 &&
      isValidSolanaAddress(config.beneficiaryAddress.trim()),
    [config.beneficiaryAddress]
  );

  const handleSelectedFile = async (file: File) => {
    setMediaError('');
    setFieldErrors((prev) => ({ ...prev, media: undefined }));

    const clientCheck = await validateMediaFileInBrowser(file);
    if (!clientCheck.valid || !clientCheck.mimeType) {
      setMediaError(clientCheck.reason ?? 'Artwork failed validation.');
      return;
    }

    setUploadingMedia(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const idToken = await getFirebaseIdToken();

      const resp = await fetch('/api/upload', {
        method: 'POST',
        headers: idToken ? { Authorization: `Bearer ${idToken}` } : undefined,
        body: formData,
      });
      const payload = (await resp.json()) as {
        ok?: boolean;
        error?: string;
        url?: string;
        objectKey?: string;
        storageBucket?: string;
        mimeType?: 'image/png' | 'image/jpeg' | 'image/svg+xml';
        byteSize?: number;
        rawBytes?: number;
        storedBytes?: number;
        compressionCodec?: 'gzip' | 'none';
        savingsPercent?: number;
        sha256?: string;
        width?: number;
        height?: number;
        aspectRatioLabel?: string;
        aspectHint?: '4:3' | '3:4' | '1:1';
      };

      if (!resp.ok || !payload.ok || !payload.url || !payload.mimeType) {
        throw new Error(payload.error || 'Server rejected artwork upload.');
      }

      onChangeConfig({
        ...config,
        uploadedMedia: {
          url: payload.url,
          objectKey: payload.objectKey,
          storageBucket: payload.storageBucket,
          mimeType: payload.mimeType,
          byteSize: payload.byteSize ?? file.size,
          rawBytes: payload.rawBytes ?? payload.byteSize ?? file.size,
          storedBytes: payload.storedBytes ?? payload.byteSize ?? file.size,
          compressionCodec: payload.compressionCodec ?? 'none',
          savingsPercent: payload.savingsPercent ?? 0,
          sha256: payload.sha256,
          width: payload.width ?? clientCheck.width ?? 1080,
          height: payload.height ?? clientCheck.height ?? 1080,
          aspectRatioLabel:
            payload.aspectRatioLabel ?? clientCheck.aspectRatioLabel ?? '1:1',
          aspectHint: payload.aspectHint ?? clientCheck.aspectHint ?? '1:1',
          fileName: file.name,
        },
      });
    } catch (err) {
      setMediaError(err instanceof Error ? err.message : 'Artwork upload failed.');
    } finally {
      setUploadingMedia(false);
    }
  };

  const handlePublishSubmit = async () => {
    const errors: typeof fieldErrors = {};
    const cleanName = config.name.trim();
    const cleanCraftedBy = config.craftedBy.trim();
    const cleanSidenote = config.sidenote.trim();
    const cleanBeneficiary = config.beneficiaryAddress.trim();

    if (!config.uploadedMedia) {
      errors.media = 'Upload verified PNG, JPG, or SVG artwork (max 2 MB, >= 720p) before publishing.';
    }
    if (!cleanName) {
      errors.name = 'Enter an artwork Name (1-32 characters).';
    }
    if (!cleanCraftedBy) {
      errors.craftedBy = 'Enter the creator alias under Crafted by.';
    }
    if (!cleanSidenote) {
      errors.sidenote = 'Add a Sidenote describing the piece.';
    }
    if (!cleanBeneficiary || !isValidSolanaAddress(cleanBeneficiary)) {
      errors.beneficiaryAddress = 'Paste a valid on-curve Solana Mainnet Beneficiary Address.';
    }
    if (
      config.publishMode === 'mintmarket-listing' &&
      (!Number.isFinite(config.priceSol) || config.priceSol < MIN_LISTING_PRICE_SOL)
    ) {
      errors.priceSol = `Minimum listing price is strictly ${MIN_LISTING_PRICE_SOL.toFixed(2)} SOL.`;
    }

    setFieldErrors(errors);
    setActionError('');
    if (Object.keys(errors).length > 0) {
      return;
    }

    if (config.publishMode === 'mintmarket-listing' && !isSignedIn) {
      setActionError(
        'Sign in with your account first so this Mint Market listing is linked to your Dashboard parity & cancel controls.'
      );
      onRequireSignIn();
      return;
    }

    if (!wallet.connected || !wallet.publicKey) {
      setWalletModalOpen(true);
      return;
    }

    const authToken = await getFirebaseIdToken();
    const media = config.uploadedMedia!;
    const creatorSignerPubkey = wallet.publicKey.toBase58();
    const listingId = crypto.randomUUID();
    const code = `MM-${String(nextSequenceNumber).padStart(3, '0')}`;
    const origin =
      typeof window !== 'undefined' ? window.location.origin : 'https://mintmarket.pages.dev';
    const listingPriceSol = Math.max(MIN_LISTING_PRICE_SOL, Number(config.priceSol.toFixed(3)));
    const publishedAtIso = new Date().toISOString();

    const eventId = `ev-studio-${Date.now()}`;
    const kind = config.publishMode === 'mintmarket-listing' ? 'LAZY_LIST' : 'SELF_MINT';

    const pushStageEvent = (
      stage: AtomicEventStage,
      detail: string,
      extra?: { txSignature?: string; assetAddress?: string }
    ) => {
      setLiveStageMsg(detail);
      onAtomicEvent({
        id: eventId,
        kind,
        stage,
        editionTitle: cleanName,
        editionCode: code,
        amountSol: config.publishMode === 'mintmarket-listing' ? listingPriceSol : 0,
        lamports:
          config.publishMode === 'mintmarket-listing'
            ? Math.round(listingPriceSol * 1_000_000_000)
            : 0,
        walletAddress: creatorSignerPubkey,
        detail,
        txSignature: extra?.txSignature,
        assetAddress: extra?.assetAddress,
        timestampIso: publishedAtIso,
        timestampLabel: 'Just now',
      });
    };

    setSubmitting(true);
    setMintConfirmation(null);

    try {
      if (config.publishMode === 'mintmarket-listing') {
        const signed = await signLazyListingVoucher({
          wallet,
          listingId,
          name: cleanName,
          craftedBy: cleanCraftedBy,
          nftType: config.nftType,
          sidenote: cleanSidenote,
          beneficiaryAddress: cleanBeneficiary,
          imageUrl: media.url,
          imageMimeType: media.mimeType,
          priceSol: listingPriceSol,
          symbol: config.symbol,
          externalUrl: config.externalUrl,
          customTraits: config.customTraits,
          sha256: media.sha256,
          authToken,
          origin,
          onStage: (stage, detail) => pushStageEvent(stage, detail),
        });

        const newEdition: MarketplaceEdition = {
          id: listingId,
          code,
          title: cleanName,
          nftType: config.nftType,
          craftedBy: cleanCraftedBy,
          sidenote: cleanSidenote,
          protocol: 'solana',
          beneficiaryAddress: cleanBeneficiary,
          priceSol: listingPriceSol,
          supplyCap: 1,
          royaltyBps: 0,
          publishedAtIso,
          publishedAtLabel: 'Just now',
          imageUrl: media.url,
          imageMimeType: media.mimeType,
          imageWidth: media.width,
          imageHeight: media.height,
          aspect: media.aspectHint,
          optionalSymbol: config.symbol.trim() || 'MM1',
          externalUrl: config.externalUrl.trim() || undefined,
          attributes: signed.metadata.attributes.map((a) => ({
            trait_type: a.trait_type,
            value: String(a.value),
          })),
          curatorScore: 93,
          listingMode: 'lazy-voucher',
          status: 'listed',
          creatorPubkey: creatorSignerPubkey,
          metadataUri: signed.voucher.metadataUri,
          metadataPayload: signed.metadata,
          voucher: signed.voucher,
          creatorSignatureBase58: signed.creatorSignatureBase58,
          storageBucket: media.storageBucket ?? 'mintmarket',
          mediaObjectKey: media.objectKey,
          metadataObjectKey: `metadata/${listingId}.json`,
          storageState: 'active_r2',
          rawBytes: media.rawBytes,
          storedBytes: media.storedBytes,
          compressionCodec: media.compressionCodec,
          savingsPercent: media.savingsPercent,
          sha256: media.sha256,
        };

        const persistedEdition = await persistLazyListing(newEdition);
        onLazyListed(persistedEdition);
        setMintConfirmation({
          mode: 'mintmarket-listing',
          message: `Published ${persistedEdition.title} (${code}) to Mint Market at ${formatSol(
            listingPriceSol,
            2
          )} with 0 creator gas.`,
        });
      } else {
        const minted = await executeCreatorSelfMint({
          connection,
          wallet,
          listingId,
          name: cleanName,
          craftedBy: cleanCraftedBy,
          nftType: config.nftType,
          sidenote: cleanSidenote,
          beneficiaryAddress: cleanBeneficiary,
          imageUrl: media.url,
          imageMimeType: media.mimeType,
          symbol: config.symbol,
          externalUrl: config.externalUrl,
          customTraits: config.customTraits,
          sha256: media.sha256,
          authToken,
          origin,
          onStage: (stage, detail) => pushStageEvent(stage, detail),
        });

        // Mint Market R2 bucket is strictly for active listings — purge temp self-mint blobs immediately
        const purgeInfo = await commitListingSettlement(listingId, {
          buyerPubkey: creatorSignerPubkey,
          mintedAssetAddress: minted.assetAddress,
          mintTxSignature: minted.txSignature,
          originSite: origin,
          mediaObjectKey: media.objectKey,
          originPointerMemo: minted.originPointerMemo,
        });

        pushStageEvent('committed', 'Self-minted immutable 1-of-1 Metaplex Core NFT directly to wallet.', {
          txSignature: minted.txSignature,
          assetAddress: minted.assetAddress,
        });

        const newEdition: MarketplaceEdition = {
          id: listingId,
          code,
          title: cleanName,
          nftType: config.nftType,
          craftedBy: cleanCraftedBy,
          sidenote: cleanSidenote,
          protocol: 'solana',
          beneficiaryAddress: cleanBeneficiary,
          priceSol: listingPriceSol,
          supplyCap: 1,
          royaltyBps: 0,
          publishedAtIso,
          publishedAtLabel: 'Just now',
          imageUrl: media.url,
          imageMimeType: media.mimeType,
          imageWidth: media.width,
          imageHeight: media.height,
          aspect: media.aspectHint,
          optionalSymbol: config.symbol.trim() || 'MM1',
          externalUrl: config.externalUrl.trim() || undefined,
          attributes: minted.metadata.attributes.map((a) => ({
            trait_type: a.trait_type,
            value: String(a.value),
          })),
          curatorScore: 93,
          listingMode: 'on-chain',
          status: 'minted',
          creatorPubkey: creatorSignerPubkey,
          buyerPubkey: creatorSignerPubkey,
          metadataUri: minted.metadataUri,
          metadataPayload: minted.metadata,
          mintedAssetAddress: minted.assetAddress,
          mintTxSignature: minted.txSignature,
          storageBucket: media.storageBucket ?? 'mintmarket',
          mediaObjectKey: media.objectKey,
          metadataObjectKey: `metadata/${listingId}.json`,
          storageState: 'purged_sold',
          purgedAtIso: purgeInfo.purgedAtIso ?? new Date().toISOString(),
          originPointerMemo: minted.originPointerMemo,
          permanentMetadataUri: purgeInfo.permanentMetadataUri,
          sha256: media.sha256,
        };

        onSelfMinted(newEdition, {
          txSignature: minted.txSignature,
          assetAddress: minted.assetAddress,
        });
        void refreshWalletData();
        setMintConfirmation({
          mode: 'self-mint',
          message: `Self-minted ${newEdition.title} (${code}) to your Solana Mainnet wallet.`,
          txSignature: minted.txSignature,
          assetAddress: minted.assetAddress,
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Mint Machine operation failed or was cancelled.';
      setActionError(msg);
      pushStageEvent('rolled_back', msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-[1340px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-20 space-y-6">
      {/* Scoped Solana Mainnet Wallet Connection & Atomic Event Trigger */}
      <ScopedWalletBar
        scopeLabel="Mint Machine"
        eventsCount={atomicEvents.length}
        eventsOpen={eventsOpen}
        onToggleEvents={() => setEventsOpen((prev) => !prev)}
        onAtomicEvent={onAtomicEvent}
      />

      {eventsOpen && (
        <AtomicEventsPanel
          events={atomicEvents}
          title="Mint Machine Atomic Events"
        />
      )}

      {/* Studio Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <PHeading
            size="x-large"
            tag="h1"
            className="font-heading text-2xl sm:text-3xl font-bold text-[#1F1916]"
          >
            Mint Machine
          </PHeading>
          <p className="font-body text-xs sm:text-sm text-[#4B4039]">
            No-code Solana Mainnet creation bench · PNG / JPG / SVG up to 2 MB · &ge; 720p baseline
          </p>
        </div>
      </div>

      {/* 60/40 Asymmetric Bento Creation Workbench */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Bento Stage: Artwork Upload & Live Canvas Preview (7/12) */}
        <div className="lg:col-span-7 flex flex-col gap-5">
          <div className="mm-glass-card rounded-2xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="px-2.5 py-1 rounded-lg bg-[#1F1916] text-[#FFF9FB] font-heading text-xs font-bold">
                  MM-{String(nextSequenceNumber).padStart(3, '0')}
                </span>
                <span className="font-heading text-sm font-bold text-[#1F1916]">
                  {config.name.trim() || 'Untitled Artwork'}
                </span>
              </div>
              <div className="flex items-center gap-2 font-heading text-xs font-semibold text-[#1F1916]">
                <span
                  aria-hidden="true"
                  className="w-2.5 h-2.5 rounded-[3px] shrink-0"
                  style={{
                    backgroundColor: activeTypeMeta.indicatorHex,
                    border: activeTypeMeta.borderHex ? `1px solid ${activeTypeMeta.borderHex}` : undefined,
                  }}
                />
                <span>{activeTypeMeta.label}</span>
              </div>
            </div>

            {/* Artwork Dropzone & Aspect-Safe Preview Well */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                const dropped = e.dataTransfer.files?.[0];
                if (dropped) {
                  void handleSelectedFile(dropped);
                }
              }}
              className={`mm-glass-well relative rounded-2xl p-4 sm:p-6 flex flex-col items-center justify-center gap-4 min-h-[340px] border-2 border-dashed transition-colors ${
                dragActive ? 'border-[#D81B80] bg-[#98E2C6]/25' : 'border-[#1F1916]/15'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".png,.jpg,.jpeg,.svg,image/png,image/jpeg,image/svg+xml"
                className="sr-only"
                aria-label="Upload NFT Artwork"
                onChange={(e) => {
                  const chosen = e.target.files?.[0];
                  if (chosen) {
                    void handleSelectedFile(chosen);
                  }
                }}
              />

              <img
                src={previewImageUrl}
                alt={config.name.trim() || 'Uploaded artwork preview'}
                referrerPolicy="no-referrer"
                className={`max-h-72 max-w-full object-contain rounded-xl shadow-md border border-[#FFF8EE]/70 ${
                  config.uploadedMedia ? 'opacity-100' : 'opacity-80'
                }`}
              />

              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  disabled={uploadingMedia}
                  onClick={() => fileInputRef.current?.click()}
                  data-testid="mint-machine-upload-btn"
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#1F1916] text-[#FFF9FB] font-heading text-xs font-semibold cursor-pointer hover:brightness-110 transition-all disabled:opacity-60"
                >
                  <UploadIcon size={14} />
                  <span>
                    {uploadingMedia
                      ? 'Verifying & Uploading...'
                      : config.uploadedMedia
                        ? 'Replace Artwork'
                        : 'Upload PNG / JPG / SVG'}
                  </span>
                </button>
                <span className="font-heading text-[11px] text-[#4B4039]">
                  Max 2 MB · Any aspect ratio · &ge; 720p baseline
                </span>
              </div>

              {config.uploadedMedia && (
                <div
                  data-testid="uploaded-media-stats"
                  className="font-heading text-[11px] text-[#1F1916] bg-[#98E2C6]/45 border border-[#FFF8EE]/75 rounded-lg px-3 py-1.5 tabular-nums text-center space-y-0.5"
                >
                  <div>
                    {config.uploadedMedia.fileName} &middot; {config.uploadedMedia.width}&times;
                    {config.uploadedMedia.height} ({config.uploadedMedia.aspectRatioLabel}) &middot;{' '}
                    {formatBytesCompact(config.uploadedMedia.byteSize)}
                  </div>
                  {config.uploadedMedia.storageBucket && (
                    <div className="text-[10px] text-[#4B4039]">
                      R2: {config.uploadedMedia.storageBucket} &middot;{' '}
                      {config.uploadedMedia.compressionCodec === 'gzip' ? 'compressed gzip' : 'stripped'}{' '}
                      ({formatBytesCompact(config.uploadedMedia.storedBytes ?? config.uploadedMedia.byteSize)}, saved{' '}
                      {config.uploadedMedia.savingsPercent ?? 0}%)
                    </div>
                  )}
                </div>
              )}

              {(mediaError || fieldErrors.media) && (
                <p role="alert" className="font-body text-xs text-[#D81B80] font-semibold text-center">
                  {mediaError || fieldErrors.media}
                </p>
              )}
            </div>

            {/* Live Economic Summary Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="mm-glass-mint rounded-xl p-3.5">
                <div className="font-heading text-[11px] text-[#4B4039] mb-1">Listing Price</div>
                <div
                  data-testid="mint-unit-price"
                  className="font-heading text-lg font-bold text-[#D81B80] tabular-nums"
                >
                  {formatSol(safePriceSol, 2)}
                </div>
              </div>

              <div className="mm-glass-well rounded-xl p-3.5">
                <div className="font-heading text-[11px] text-[#4B4039] mb-1">Beneficiary Net</div>
                <div className="font-heading text-lg font-bold text-[#1F1916] tabular-nums">
                  {formatSol(payoutSplit.creatorPayoutLamports / 1_000_000_000, 3)}
                </div>
              </div>

              <div className="mm-glass-well rounded-xl p-3.5">
                <div className="font-heading text-[11px] text-[#4B4039] mb-1">Platform Fee</div>
                <div className="font-heading text-lg font-bold text-[#1F1916] tabular-nums">
                  {hasTreasury
                    ? formatSol(payoutSplit.marketplaceFeeLamports / 1_000_000_000, 4)
                    : '0.00 SOL (0%)'}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Bento Parameter Stack (5/12) */}
        <div className="lg:col-span-5 flex flex-col gap-5">
          {/* 01. Required & Optional Metadata */}
          <div className="mm-glass-card rounded-2xl p-5 space-y-4">
            <h2 className="font-heading text-sm font-bold text-[#1F1916]">
              01. NFT Metadata &amp; Type
            </h2>

            <div>
              <TextField
                label="Name"
                maxLength={32}
                value={config.name}
                onChange={(val) => {
                  setFieldErrors((prev) => ({ ...prev, name: undefined }));
                  onChangeConfig({ ...config, name: val });
                }}
                width="100%"
              />
              {fieldErrors.name && (
                <p className="mt-1 font-body text-xs text-[#D81B80]" role="alert">
                  {fieldErrors.name}
                </p>
              )}
            </div>

            <div>
              <TextField
                label="Crafted by"
                maxLength={64}
                value={config.craftedBy}
                onChange={(val) => {
                  setFieldErrors((prev) => ({ ...prev, craftedBy: undefined }));
                  onChangeConfig({ ...config, craftedBy: val });
                }}
                width="100%"
              />
              {fieldErrors.craftedBy && (
                <p className="mt-1 font-body text-xs text-[#D81B80]" role="alert">
                  {fieldErrors.craftedBy}
                </p>
              )}
            </div>

            {/* Curated NFT Type Selector with Unique Palette Color Indicators */}
            <div className="space-y-2">
              <span className="block font-heading text-xs font-semibold text-[#1F1916]">
                NFT Type
              </span>
              <div
                role="radiogroup"
                aria-label="NFT Type"
                className="grid grid-cols-2 sm:grid-cols-3 gap-2"
              >
                {NFT_TYPES.map((typeItem) => {
                  const selected = config.nftType === typeItem.id;
                  return (
                    <button
                      key={typeItem.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => onChangeConfig({ ...config, nftType: typeItem.id })}
                      className={`px-3 py-2 rounded-xl border text-left font-heading text-xs flex items-center gap-2 cursor-pointer transition-all ${
                        selected
                          ? 'bg-[#1F1916] text-[#FFF9FB] border-[#1F1916] shadow-xs font-semibold'
                          : 'bg-[#E8D8C3]/55 text-[#1F1916] border-[#FFF8EE]/65 hover:bg-[#98E2C6]/35'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className="w-2.5 h-2.5 rounded-[3px] shrink-0"
                        style={{
                          backgroundColor: typeItem.indicatorHex,
                          border: typeItem.borderHex
                            ? `1px solid ${selected ? '#FFF9FB' : typeItem.borderHex}`
                            : selected
                              ? '1px solid rgba(255,249,251,0.4)'
                              : undefined,
                        }}
                      />
                      <span className="truncate">{typeItem.label}</span>
                    </button>
                  );
                })}
              </div>
              <p className="font-body text-[11px] text-[#4B4039]">{activeTypeMeta.tagline}</p>
            </div>

            <div>
              <TextArea
                label="Sidenote"
                maxLength={1000}
                value={config.sidenote}
                onChange={(val) => {
                  setFieldErrors((prev) => ({ ...prev, sidenote: undefined }));
                  onChangeConfig({ ...config, sidenote: val });
                }}
                width="100%"
              />
              {fieldErrors.sidenote && (
                <p className="mt-1 font-body text-xs text-[#D81B80]" role="alert">
                  {fieldErrors.sidenote}
                </p>
              )}
            </div>

            {/* Optional Standard Metaplex Fields */}
            <div className="pt-2 border-t border-[#1F1916]/10">
              <button
                type="button"
                onClick={() => setOptionalOpen((prev) => !prev)}
                aria-expanded={optionalOpen}
                className="w-full flex items-center justify-between font-heading text-xs font-semibold text-[#4B4039] hover:text-[#1F1916] cursor-pointer py-1"
              >
                <span>Optional Metadata (Symbol, External Link, Traits)</span>
                {optionalOpen ? <ChevronUpIcon size={14} /> : <ChevronDownIcon size={14} />}
              </button>

              {optionalOpen && (
                <div className="mt-3 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <TextField
                      label="Symbol (Optional)"
                      maxLength={10}
                      value={config.symbol}
                      onChange={(val) => onChangeConfig({ ...config, symbol: val })}
                      width="100%"
                    />
                    <TextField
                      label="External URL (Optional)"
                      value={config.externalUrl}
                      onChange={(val) => onChangeConfig({ ...config, externalUrl: val })}
                      width="100%"
                    />
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-heading text-[11px] font-semibold text-[#4B4039]">
                        Custom Traits
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onChangeConfig({
                            ...config,
                            customTraits: [
                              ...config.customTraits,
                              { trait_type: '', value: '' },
                            ].slice(0, 8),
                          })
                        }
                        className="inline-flex items-center gap-1 font-heading text-[11px] font-semibold text-[#D81B80] cursor-pointer hover:underline"
                      >
                        <PlusIcon size={12} />
                        <span>Add Trait</span>
                      </button>
                    </div>

                    {config.customTraits.map((trait, index) => (
                      <div key={index} className="flex items-center gap-2">
                        <input
                          type="text"
                          placeholder="Trait name"
                          value={trait.trait_type}
                          onChange={(e) => {
                            const next = [...config.customTraits];
                            next[index] = { ...next[index], trait_type: e.target.value };
                            onChangeConfig({ ...config, customTraits: next });
                          }}
                          className="flex-1 min-w-0 px-3 py-1.5 rounded-lg bg-[#FFF8EE]/70 border border-[#1F1916]/15 font-body text-xs text-[#1F1916]"
                        />
                        <input
                          type="text"
                          placeholder="Value"
                          value={trait.value}
                          onChange={(e) => {
                            const next = [...config.customTraits];
                            next[index] = { ...next[index], value: e.target.value };
                            onChangeConfig({ ...config, customTraits: next });
                          }}
                          className="flex-1 min-w-0 px-3 py-1.5 rounded-lg bg-[#FFF8EE]/70 border border-[#1F1916]/15 font-body text-xs text-[#1F1916]"
                        />
                        <button
                          type="button"
                          aria-label="Remove trait"
                          onClick={() =>
                            onChangeConfig({
                              ...config,
                              customTraits: config.customTraits.filter((_, idx) => idx !== index),
                            })
                          }
                          className="p-1.5 rounded-lg text-[#6C5E54] hover:text-[#D81B80] cursor-pointer"
                        >
                          <TrashIcon size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 02. Protocol Selector (Directly Above Beneficiary Address) & Price */}
          <div className="mm-glass-card rounded-2xl p-5 space-y-4">
            <h2 className="font-heading text-sm font-bold text-[#1F1916]">
              02. Protocol &amp; Beneficiary Address
            </h2>

            {/* Protocol UI Selection Control Directly Above Beneficiary Address */}
            <div className="space-y-1.5">
              <span className="block font-heading text-xs font-semibold text-[#1F1916]">
                Protocol
              </span>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  aria-pressed="true"
                  data-testid="protocol-solana-btn"
                  onClick={() => onChangeConfig({ ...config, protocol: 'solana' })}
                  className="inline-flex items-center gap-2.5 px-4 py-2.5 rounded-xl bg-[#1F1916] text-[#FFF9FB] border border-[#FFF8EE]/35 font-heading text-xs font-semibold cursor-pointer shadow-sm"
                >
                  {/* Solana Three-Bar Emblem */}
                  <svg
                    width="16"
                    height="14"
                    viewBox="0 0 397.7 311.7"
                    fill="none"
                    aria-hidden="true"
                  >
                    <linearGradient id="mm-sol-grad" x1="0%" y1="100%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor="#98E2C6" />
                      <stop offset="50%" stopColor="#5EEAD4" />
                      <stop offset="100%" stopColor="#D81B80" />
                    </linearGradient>
                    <path
                      d="M64.6 237.9c2.4-2.4 5.7-3.8 9.2-3.8h317.4c5.8 0 8.7 7 4.6 11.1l-62.7 62.7c-2.4 2.4-5.7 3.8-9.2 3.8H6.5c-5.8 0-8.7-7-4.6-11.1l62.7-62.7z"
                      fill="url(#mm-sol-grad)"
                    />
                    <path
                      d="M64.6 3.8C67.1 1.4 70.4 0 73.8 0h317.4c5.8 0 8.7 7 4.6 11.1l-62.7 62.7c-2.4 2.4-5.7 3.8-9.2 3.8H6.5c-5.8 0-8.7-7-4.6-11.1L64.6 3.8z"
                      fill="url(#mm-sol-grad)"
                    />
                    <path
                      d="M333.1 120.1c-2.4-2.4-5.7-3.8-9.2-3.8H6.5c-5.8 0-8.7 7-4.6 11.1l62.7 62.7c2.4 2.4 5.7 3.8 9.2 3.8h317.4c5.8 0 8.7-7 4.6-11.1l-62.7-62.7z"
                      fill="url(#mm-sol-grad)"
                    />
                  </svg>
                  <span>Solana</span>
                </button>
              </div>
            </div>

            {/* Beneficiary Address Input */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="beneficiary-address-input"
                  className="font-heading text-xs font-semibold text-[#1F1916]"
                >
                  Beneficiary Address
                </label>
                {wallet.publicKey && (
                  <button
                    type="button"
                    onClick={() => {
                      setFieldErrors((prev) => ({ ...prev, beneficiaryAddress: undefined }));
                      onChangeConfig({
                        ...config,
                        beneficiaryAddress: wallet.publicKey!.toBase58(),
                      });
                    }}
                    className="font-heading text-[11px] font-semibold text-[#D81B80] hover:underline cursor-pointer"
                  >
                    Use Connected ({truncateAddress(wallet.publicKey.toBase58(), 4, 4)})
                  </button>
                )}
              </div>
              <input
                id="beneficiary-address-input"
                type="text"
                placeholder="Paste Solana Mainnet-Beta wallet address..."
                value={config.beneficiaryAddress}
                onChange={(e) => {
                  setFieldErrors((prev) => ({ ...prev, beneficiaryAddress: undefined }));
                  onChangeConfig({ ...config, beneficiaryAddress: e.target.value });
                }}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#FFF8EE]/80 border border-[#1F1916]/18 font-heading text-xs text-[#1F1916] focus:outline-none focus:border-[#D81B80]"
              />
              {config.beneficiaryAddress.trim() && (
                <p
                  className={`font-body text-[11px] ${
                    beneficiaryValid ? 'text-[#0F766E]' : 'text-[#D81B80]'
                  }`}
                >
                  {beneficiaryValid
                    ? 'Valid on-curve Solana Mainnet payout destination.'
                    : 'Enter a valid on-curve Solana Mainnet Base58 public key.'}
                </p>
              )}
              {fieldErrors.beneficiaryAddress && (
                <p className="font-body text-xs text-[#D81B80]" role="alert">
                  {fieldErrors.beneficiaryAddress}
                </p>
              )}
            </div>

            {/* Strict >= 1.00 SOL Listing Price */}
            <div>
              <NumberField
                label="Listing Price (SOL · Min 1.00 SOL)"
                minValue={MIN_LISTING_PRICE_SOL}
                step={0.05}
                value={config.priceSol}
                onChange={(val) => {
                  setFieldErrors((prev) => ({ ...prev, priceSol: undefined }));
                  onChangeConfig({
                    ...config,
                    priceSol: Number.isFinite(val) ? val : MIN_LISTING_PRICE_SOL,
                  });
                }}
                width="100%"
              />
              {fieldErrors.priceSol && (
                <p className="mt-1 font-body text-xs text-[#D81B80]" role="alert">
                  {fieldErrors.priceSol}
                </p>
              )}
            </div>
          </div>

          {/* 03. Execution Mode */}
          <div className="mm-glass-mint rounded-2xl p-5 space-y-4">
            <div className="space-y-2">
              <span className="block font-heading text-xs font-bold text-[#1F1916]">
                03. Execution Mode
              </span>
              <div
                role="tablist"
                aria-label="Mint Machine Publishing Mode"
                className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#E8D8C3]/65 border border-[#FFF8EE]/60"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={config.publishMode === 'mintmarket-listing'}
                  onClick={() => onChangeConfig({ ...config, publishMode: 'mintmarket-listing' })}
                  className={`py-2 px-3 rounded-lg font-heading text-xs font-semibold cursor-pointer transition-all ${
                    config.publishMode === 'mintmarket-listing'
                      ? 'bg-[#1F1916] text-[#FFF9FB] shadow-xs'
                      : 'text-[#4B4039] hover:text-[#1F1916]'
                  }`}
                >
                  MintMarket Listing
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={config.publishMode === 'self-mint'}
                  onClick={() => onChangeConfig({ ...config, publishMode: 'self-mint' })}
                  className={`py-2 px-3 rounded-lg font-heading text-xs font-semibold cursor-pointer transition-all ${
                    config.publishMode === 'self-mint'
                      ? 'bg-[#1F1916] text-[#FFF9FB] shadow-xs'
                      : 'text-[#4B4039] hover:text-[#1F1916]'
                  }`}
                >
                  Self Mint
                </button>
              </div>
              <p className="font-body text-xs text-[#2A221D] leading-relaxed">
                {config.publishMode === 'mintmarket-listing'
                  ? 'Signs an off-chain Ed25519 voucher with 0 SOL creator gas. When collected, one atomic Solana transaction pays your Beneficiary Address, deducts the platform fee, and mints directly to the buyer.'
                  : 'Compiles a Metaplex Core transaction with ImmutableMetadata & 0% royalties, minting directly to your connected Solana wallet.'}
              </p>
            </div>

            {config.publishMode === 'mintmarket-listing' && !isSignedIn && (
              <div className="rounded-xl px-3.5 py-2.5 bg-[#FFF8EE]/75 border border-[#1F1916]/15 flex items-center justify-between gap-3">
                <span className="font-body text-xs text-[#4B4039]">
                  Sign in to link this Mint Market listing to your Dashboard &amp; purge controls.
                </span>
                <button
                  type="button"
                  onClick={onRequireSignIn}
                  className="px-3 py-1.5 rounded-lg bg-[#1F1916] text-[#FFF9FB] font-heading text-[11px] font-semibold cursor-pointer shrink-0"
                >
                  Sign In
                </button>
              </div>
            )}

            <button
              type="button"
              disabled={submitting || uploadingMedia}
              onClick={() => void handlePublishSubmit()}
              data-testid="mint-machine-submit"
              className="relative overflow-hidden w-full py-3 px-5 rounded-xl bg-[#D81B80] text-[#FFF9FB] font-heading text-xs sm:text-[13px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer shadow-lg hover:brightness-105 transition-all disabled:opacity-60"
            >
              <md-ripple></md-ripple>
              <SparklesFillIcon size={15} />
              <span>
                {!wallet.connected
                  ? 'Connect Wallet to Continue'
                  : submitting
                    ? 'Processing...'
                    : config.publishMode === 'mintmarket-listing'
                      ? 'Publish MintMarket Listing (0 Gas)'
                      : 'Execute Self Mint'}
              </span>
            </button>

            {liveStageMsg && submitting && (
              <p className="font-body text-xs text-[#1F1916]">{liveStageMsg}</p>
            )}

            {actionError && (
              <div
                role="alert"
                className="rounded-xl px-4 py-3 border border-[#D81B80]/40 bg-[#D81B80]/10 font-body text-xs text-[#1F1916]"
              >
                {actionError}
              </div>
            )}

            {mintConfirmation && (
              <div
                role="status"
                className="rounded-xl mm-glass-card px-4 py-3 space-y-2"
              >
                <div className="flex items-center gap-2 font-heading text-xs font-semibold text-[#1F1916]">
                  <span className="text-[#D81B80]">
                    <CheckIcon size={14} />
                  </span>
                  <span>{mintConfirmation.message}</span>
                </div>
                <div className="flex flex-wrap items-center gap-3 font-heading text-xs">
                  {mintConfirmation.txSignature && (
                    <a
                      href={getSolanaExplorerTxUrl(mintConfirmation.txSignature)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[#D81B80] font-semibold hover:underline"
                    >
                      <span>Explorer Tx</span>
                      <LinkExternalIcon size={12} />
                    </a>
                  )}
                  {mintConfirmation.assetAddress && (
                    <a
                      href={getSolanaExplorerAddressUrl(mintConfirmation.assetAddress)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[#1F1916] font-semibold hover:underline"
                    >
                      <span>Core Asset</span>
                      <LinkExternalIcon size={12} />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => onNavigate('mint-market')}
                    className="text-[#D81B80] font-semibold hover:underline cursor-pointer"
                  >
                    View in Mint Market &rarr;
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('dashboard')}
                    className="text-[#1F1916] font-semibold hover:underline cursor-pointer"
                  >
                    Open Dashboard &rarr;
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
