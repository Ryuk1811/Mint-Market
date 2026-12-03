import { useMemo, useState } from 'react';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import {
  Item,
  Meter,
  NumberField,
  Picker,
  Slider,
  TextField,
} from '@adobe/react-spectrum';
import { PHeading } from '@porsche-design-system/components-react';
import { CheckIcon, LinkExternalIcon, SparklesFillIcon } from '@primer/octicons-react';
import { ASSET_IMAGES } from '../data/marketplaceData';
import { executeCreatorSelfMint, signLazyListingVoucher } from '../lib/atomicBuyAndMint';
import { persistLazyListing } from '../lib/firestoreLedger';
import { getSolanaExplorerAddressUrl, getSolanaExplorerTxUrl } from '../lib/heliusClient';
import type {
  AtomicEventEntry,
  AtomicEventStage,
  EditionSeries,
  MarketplaceEdition,
  MaterialFinish,
  MintStudioConfig,
  NavTabId,
} from '../types/marketplace';
import {
  calculateMintEstimate,
  formatSol,
  truncateAddress,
} from '../utils/marketplaceLogic';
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
}

const SERIES_LIST: EditionSeries[] = [
  'Refraction',
  'Monolith',
  'Botanical',
  'Chrono',
  'Studio Mint',
];

const FINISH_LIST: MaterialFinish[] = [
  'Frosted Mint',
  'Silky Travertine',
  'Magenta Anodized',
];

function resolveSeriesArtwork(series: EditionSeries): string {
  switch (series) {
    case 'Refraction':
      return ASSET_IMAGES.prism;
    case 'Monolith':
      return ASSET_IMAGES.wave;
    case 'Botanical':
      return ASSET_IMAGES.medallion;
    case 'Chrono':
      return ASSET_IMAGES.chrono;
    case 'Studio Mint':
    default:
      return ASSET_IMAGES.orb;
  }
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
}: MintMachineViewProps) {
  const { connection } = useConnection();
  const wallet = useWallet();
  const { setWalletModalOpen, refreshWalletData } = useSolanaSession();

  const [eventsOpen, setEventsOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [titleError, setTitleError] = useState('');
  const [actionError, setActionError] = useState('');
  const [liveStageMsg, setLiveStageMsg] = useState('');
  const [mintConfirmation, setMintConfirmation] = useState<{
    message: string;
    mode: 'lazy-list' | 'self-mint';
    txSignature?: string;
    assetAddress?: string;
  } | null>(null);

  const estimate = useMemo(() => calculateMintEstimate(config), [config]);
  const previewImage = resolveSeriesArtwork(config.series);

  const handlePublishSubmit = async () => {
    const cleanTitle = config.title.trim();
    if (!cleanTitle) {
      setTitleError('Enter an edition title before continuing.');
      return;
    }
    setTitleError('');
    setActionError('');

    if (!wallet.connected || !wallet.publicKey) {
      setWalletModalOpen(true);
      return;
    }

    const creatorPubkey = wallet.publicKey.toBase58();
    const listingId = crypto.randomUUID();
    const code = `MM-${String(nextSequenceNumber).padStart(3, '0')}`;
    const origin =
      typeof window !== 'undefined' ? window.location.origin : 'https://mintmarket.pages.dev';
    const summaryText =
      config.notes.trim() ||
      `Calibrated in Mint Machine with ${config.finish} surface finish and ${config.refractionDepth}% optical refraction depth.`;

    const eventId = `ev-studio-${Date.now()}`;
    const kind = config.publishMode === 'lazy-list' ? 'LAZY_LIST' : 'SELF_MINT';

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
        editionTitle: cleanTitle,
        editionCode: code,
        amountSol: config.publishMode === 'lazy-list' ? estimate.unitMintPriceSol : 0,
        lamports:
          config.publishMode === 'lazy-list'
            ? Math.round(estimate.unitMintPriceSol * 1_000_000_000)
            : 0,
        walletAddress: creatorPubkey,
        detail,
        txSignature: extra?.txSignature,
        assetAddress: extra?.assetAddress,
        timestampIso: new Date().toISOString(),
        timestampLabel: 'Just now',
      });
    };

    setSubmitting(true);
    setMintConfirmation(null);

    try {
      if (config.publishMode === 'lazy-list') {
        const signed = await signLazyListingVoucher({
          wallet,
          listingId,
          name: cleanTitle,
          description: summaryText,
          imagePathOrUrl: previewImage,
          series: config.series,
          finish: config.finish,
          priceSol: estimate.unitMintPriceSol,
          royaltyBps: config.royaltyBps,
          origin,
          onStage: (stage, detail) => pushStageEvent(stage, detail),
        });

        const newEdition: MarketplaceEdition = {
          id: listingId,
          code,
          title: cleanTitle,
          series: config.series,
          finish: config.finish,
          creator: truncateAddress(creatorPubkey, 4, 4),
          creatorPubkey,
          priceSol: estimate.unitMintPriceSol,
          royaltyBps: config.royaltyBps,
          editionNumber: 1,
          supplyCap: config.supplyCap,
          resonanceIndex: estimate.rarityScore,
          imageUrl: previewImage,
          aspect: config.series === 'Monolith' || config.series === 'Chrono' ? '3:4' : '4:3',
          summary: summaryText,
          listingMode: 'lazy-voucher',
          status: 'listed',
          metadataUri: signed.voucher.metadataUri,
          metadataPayload: signed.metadata,
          voucher: signed.voucher,
          creatorSignatureBase58: signed.creatorSignatureBase58,
        };

        await persistLazyListing(newEdition);
        onLazyListed(newEdition);
        setMintConfirmation({
          mode: 'lazy-list',
          message: `Listed ${newEdition.title} (${code}) off-chain at ${formatSol(
            estimate.unitMintPriceSol,
            3
          )} with 0 creator gas.`,
        });
      } else {
        const minted = await executeCreatorSelfMint({
          connection,
          wallet,
          listingId,
          name: cleanTitle,
          series: config.series,
          finish: config.finish,
          imagePathOrUrl: previewImage,
          royaltyBps: config.royaltyBps,
          origin,
          onStage: (stage, detail) => pushStageEvent(stage, detail),
        });

        pushStageEvent('committed', 'Self-minted Metaplex Core NFT directly into creator wallet.', {
          txSignature: minted.txSignature,
          assetAddress: minted.assetAddress,
        });

        const newEdition: MarketplaceEdition = {
          id: listingId,
          code,
          title: cleanTitle,
          series: config.series,
          finish: config.finish,
          creator: truncateAddress(creatorPubkey, 4, 4),
          creatorPubkey,
          buyerPubkey: creatorPubkey,
          priceSol: estimate.unitMintPriceSol,
          royaltyBps: config.royaltyBps,
          editionNumber: 1,
          supplyCap: config.supplyCap,
          resonanceIndex: estimate.rarityScore,
          imageUrl: previewImage,
          aspect: config.series === 'Monolith' || config.series === 'Chrono' ? '3:4' : '4:3',
          summary: summaryText,
          listingMode: 'on-chain',
          status: 'minted',
          mintedAssetAddress: minted.assetAddress,
          mintTxSignature: minted.txSignature,
        };

        onSelfMinted(newEdition, {
          txSignature: minted.txSignature,
          assetAddress: minted.assetAddress,
        });
        void refreshWalletData();
        setMintConfirmation({
          mode: 'self-mint',
          message: `Self-minted ${newEdition.title} (${code}) to your Mainnet wallet.`,
          txSignature: minted.txSignature,
          assetAddress: minted.assetAddress,
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Studio operation failed or was cancelled.';
      setActionError(msg);
      pushStageEvent('rolled_back', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const refractionOpacity = Math.min(0.65, 0.12 + (config.refractionDepth / 100) * 0.48);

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
      <div className="flex items-center justify-between gap-4">
        <PHeading
          size="x-large"
          tag="h1"
          className="font-heading text-2xl sm:text-3xl font-bold text-[#1F1916]"
        >
          Mint Machine
        </PHeading>
      </div>

      {/* 60/40 Modular Bento Workbench */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left Bento Stage (7/12) */}
        <div className="lg:col-span-7 flex flex-col gap-5">
          <div className="mm-glass-card rounded-2xl p-5 sm:p-6 flex-1 flex flex-col justify-between gap-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="px-2.5 py-1 rounded-lg bg-[#1F1916] text-[#FFF9FB] font-heading text-xs font-bold">
                  MM-{String(nextSequenceNumber).padStart(3, '0')}
                </span>
                <span className="font-heading text-sm font-bold text-[#1F1916]">
                  {config.title.trim() || 'Untitled Studio Edition'}
                </span>
              </div>
              <span className="font-heading text-xs font-semibold text-[#D81B80]">
                {config.finish} · #01 / {config.supplyCap}
              </span>
            </div>

            {/* Live Optical Preview Well */}
            <div
              className="mm-glass-well relative rounded-2xl p-4 sm:p-6 flex items-center justify-center overflow-hidden min-h-[320px]"
              style={{
                background:
                  config.finish === 'Magenta Anodized'
                    ? `radial-gradient(circle at 50% 45%, rgba(216, 27, 128, ${refractionOpacity}) 0%, rgba(232, 216, 195, 0.45) 75%)`
                    : config.finish === 'Frosted Mint'
                      ? `radial-gradient(circle at 50% 45%, rgba(152, 226, 198, ${refractionOpacity}) 0%, rgba(232, 216, 195, 0.45) 75%)`
                      : `radial-gradient(circle at 50% 45%, rgba(232, 216, 195, ${refractionOpacity}) 0%, rgba(232, 216, 195, 0.58) 75%)`,
              }}
            >
              <img
                src={previewImage}
                alt={`Preview of ${config.title || 'Studio Edition'}`}
                referrerPolicy="no-referrer"
                className="w-full max-w-md h-72 sm:h-80 object-cover rounded-xl shadow-lg border border-[#FFF8EE]/70"
              />
            </div>

            {/* 4-Cell Bento Telemetry Strip (SOL-Only) */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="mm-glass-mint rounded-xl p-3.5">
                <div className="font-heading text-[11px] text-[#4B4039] mb-1">Unit Valuation</div>
                <div
                  data-testid="mint-unit-price"
                  className="font-heading text-lg font-bold text-[#D81B80] tabular-nums"
                >
                  {formatSol(estimate.unitMintPriceSol, 3)}
                </div>
              </div>

              <div className="mm-glass-well rounded-xl p-3.5">
                <div className="font-heading text-[11px] text-[#4B4039] mb-1">Protocol Fee</div>
                <div className="font-heading text-lg font-bold text-[#1F1916] tabular-nums">
                  {formatSol(estimate.studioFeeSol, 4)}
                </div>
              </div>

              <div className="mm-glass-well rounded-xl p-3.5">
                <div className="font-heading text-[11px] text-[#4B4039] mb-1">Scarcity Mult</div>
                <div className="font-heading text-lg font-bold text-[#1F1916] tabular-nums">
                  {estimate.scarcityMultiplier}x
                </div>
              </div>

              <div className="mm-glass-mint rounded-xl p-3.5">
                <div className="font-heading text-[11px] text-[#4B4039] mb-1">Rarity Score</div>
                <div className="font-heading text-lg font-bold text-[#1F1916] tabular-nums">
                  {estimate.rarityScore} / 100
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Bento Parameter Stack (5/12) */}
        <div className="lg:col-span-5 flex flex-col gap-5">
          {/* Bento Tile 1: Identity & Series */}
          <div className="mm-glass-card rounded-2xl p-5 space-y-4">
            <h2 className="font-heading text-sm font-bold text-[#1F1916]">
              01. Edition Identity
            </h2>

            <TextField
              label="Edition Title"
              value={config.title}
              onChange={(val) => {
                setTitleError('');
                onChangeConfig({ ...config, title: val });
              }}
              width="100%"
            />
            {titleError && (
              <p className="font-body text-xs text-[#D81B80] font-medium" role="alert">
                {titleError}
              </p>
            )}

            <Picker
              label="Collection Series"
              selectedKey={config.series}
              onSelectionChange={(key) =>
                onChangeConfig({
                  ...config,
                  series: (key as EditionSeries) ?? 'Studio Mint',
                })
              }
              width="100%"
            >
              {SERIES_LIST.map((s) => (
                <Item key={s}>{s}</Item>
              ))}
            </Picker>
          </div>

          {/* Bento Tile 2: Surface & Optical Calibration */}
          <div className="mm-glass-card rounded-2xl p-5 space-y-4">
            <h2 className="font-heading text-sm font-bold text-[#1F1916]">
              02. Material &amp; SOL Parameters
            </h2>

            <div className="space-y-2">
              <span className="block font-body text-xs font-medium text-[#4B4039]">
                Surface Finish
              </span>
              <div className="flex flex-wrap gap-2">
                {FINISH_LIST.map((fin) => {
                  const selected = config.finish === fin;
                  return (
                    <button
                      key={fin}
                      type="button"
                      onClick={() => onChangeConfig({ ...config, finish: fin })}
                      className={`px-3.5 py-2 rounded-xl font-heading text-xs font-medium cursor-pointer border transition-all ${
                        selected
                          ? 'bg-[#98E2C6]/65 text-[#1F1916] border-[#FFF8EE]/75 font-semibold shadow-xs'
                          : 'bg-[#E8D8C3]/55 text-[#4B4039] border-[#FFF8EE]/50 hover:bg-[#98E2C6]/35'
                      }`}
                    >
                      {fin}
                    </button>
                  );
                })}
              </div>
            </div>

            <Slider
              label="Optical Refraction Depth (%)"
              minValue={10}
              maxValue={100}
              step={5}
              value={config.refractionDepth}
              onChange={(val) => onChangeConfig({ ...config, refractionDepth: val })}
              width="100%"
            />

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <NumberField
                label="Supply Cap"
                minValue={1}
                maxValue={500}
                value={config.supplyCap}
                onChange={(val) =>
                  onChangeConfig({
                    ...config,
                    supplyCap: Number.isFinite(val) ? val : 10,
                  })
                }
                width="100%"
              />
              <NumberField
                label="Base Rate (SOL)"
                minValue={0.05}
                maxValue={25}
                step={0.05}
                value={config.baseRateSol}
                onChange={(val) =>
                  onChangeConfig({
                    ...config,
                    baseRateSol: Number.isFinite(val) ? val : 0.85,
                  })
                }
                width="100%"
              />
              <Picker
                label="Royalty"
                selectedKey={String(config.royaltyBps)}
                onSelectionChange={(key) =>
                  onChangeConfig({
                    ...config,
                    royaltyBps: Number(key ?? 500),
                  })
                }
                width="100%"
              >
                <Item key="0">0%</Item>
                <Item key="250">2.5%</Item>
                <Item key="500">5%</Item>
                <Item key="750">7.5%</Item>
                <Item key="1000">10%</Item>
              </Picker>
            </div>

            <Meter
              label="Rarity Calibration"
              valueLabel={`${estimate.rarityScore}%`}
              value={estimate.rarityScore}
              variant={estimate.rarityScore > 85 ? 'positive' : 'informative'}
              width="100%"
            />
          </div>

          {/* Bento Tile 3: Dual Publishing Mode (List Off-Chain 0 Gas vs Self Mint Pays Gas) */}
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
                  aria-selected={config.publishMode === 'lazy-list'}
                  onClick={() => onChangeConfig({ ...config, publishMode: 'lazy-list' })}
                  className={`py-2 px-3 rounded-lg font-heading text-xs font-semibold cursor-pointer transition-all ${
                    config.publishMode === 'lazy-list'
                      ? 'bg-[#1F1916] text-[#FFF9FB] shadow-xs'
                      : 'text-[#4B4039] hover:text-[#1F1916]'
                  }`}
                >
                  List (0 Gas)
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
                  Self Mint (Gas)
                </button>
              </div>
              <p className="font-body text-xs text-[#2A221D] leading-relaxed">
                {config.publishMode === 'lazy-list'
                  ? 'Signs an off-chain Ed25519 metadata voucher with 0 SOL gas. Minting executes atomically when a buyer purchases on Mint Market.'
                  : 'Mints a live Metaplex Core NFT directly into your connected wallet right now. Standard Solana rent and Helius priority fees apply.'}
              </p>
            </div>

            <div className="flex items-center justify-between text-xs font-heading">
              <span className="text-[#4B4039]">
                {config.publishMode === 'lazy-list'
                  ? 'Initial 10-Unit Reserve'
                  : 'Estimated Network + Rent'}
              </span>
              <span className="font-bold text-[#1F1916] tabular-nums">
                {config.publishMode === 'lazy-list'
                  ? formatSol(estimate.totalReserveSol, 3)
                  : '~0.0038 SOL'}
              </span>
            </div>

            <button
              type="button"
              disabled={submitting}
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
                    : config.publishMode === 'lazy-list'
                      ? 'Sign & List Voucher to Market'
                      : 'Self Mint NFT to Wallet'}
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
                    View in Mint Market →
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('dashboard')}
                    className="text-[#1F1916] font-semibold hover:underline cursor-pointer"
                  >
                    Open Dashboard →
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
