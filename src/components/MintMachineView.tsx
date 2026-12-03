import { useMemo, useState } from 'react';
import {
  Item,
  Meter,
  NumberField,
  Picker,
  Slider,
  TextField,
} from '@adobe/react-spectrum';
import { PHeading } from '@porsche-design-system/components-react';
import { CheckIcon, SparklesFillIcon } from '@primer/octicons-react';
import { ASSET_IMAGES } from '../data/marketplaceData';
import type {
  EditionSeries,
  MarketplaceEdition,
  MaterialFinish,
  MintStudioConfig,
  NavTabId,
} from '../types/marketplace';
import { calculateMintEstimate } from '../utils/marketplaceLogic';

interface MintMachineViewProps {
  config: MintStudioConfig;
  onChangeConfig: (next: MintStudioConfig) => void;
  onMintEdition: (edition: MarketplaceEdition) => void;
  nextSequenceNumber: number;
  onNavigate: (tab: NavTabId) => void;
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
  onMintEdition,
  nextSequenceNumber,
  onNavigate,
}: MintMachineViewProps) {
  const [mintConfirmation, setMintConfirmation] = useState<string | null>(null);
  const [titleError, setTitleError] = useState('');

  const estimate = useMemo(() => calculateMintEstimate(config), [config]);
  const previewImage = resolveSeriesArtwork(config.series);

  const handleMintSubmit = () => {
    const cleanTitle = config.title.trim();
    if (!cleanTitle) {
      setTitleError('Enter an edition title before minting.');
      return;
    }
    setTitleError('');
    const code = `MM-${String(nextSequenceNumber).padStart(3, '0')}`;
    const newEdition: MarketplaceEdition = {
      id: `ed-minted-${nextSequenceNumber}`,
      code,
      title: cleanTitle,
      series: config.series,
      finish: config.finish,
      creator: 'Studio Workbench',
      priceUsd: estimate.unitMintPriceUsd,
      editionNumber: 1,
      supplyCap: config.supplyCap,
      resonanceIndex: estimate.rarityScore,
      imageUrl: previewImage,
      aspect: config.series === 'Monolith' || config.series === 'Chrono' ? '3:4' : '4:3',
      summary:
        config.notes.trim() ||
        `Calibrated in Mint Machine with ${config.finish} surface finish and ${config.refractionDepth}% optical refraction depth.`,
    };

    onMintEdition(newEdition);
    setMintConfirmation(`Minted ${newEdition.title} (${code}) at $${estimate.unitMintPriceUsd.toFixed(2)}`);
  };

  const refractionOpacity = Math.min(0.65, 0.12 + (config.refractionDepth / 100) * 0.48);

  return (
    <div className="max-w-[1340px] mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-20 space-y-6">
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

      {/* Option A: 60/40 Modular Bento Workbench */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left Bento Stage (7/12): Live Optical Preview Pedestal + Telemetry Bento */}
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

            {/* 4-Cell Bento Telemetry Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="mm-glass-mint rounded-xl p-3.5">
                <div className="font-heading text-[11px] text-[#4B4039] mb-1">Unit Valuation</div>
                <div
                  data-testid="mint-unit-price"
                  className="font-heading text-lg font-bold text-[#D81B80] tabular-nums"
                >
                  ${estimate.unitMintPriceUsd.toFixed(2)}
                </div>
              </div>

              <div className="mm-glass-well rounded-xl p-3.5">
                <div className="font-heading text-[11px] text-[#4B4039] mb-1">Studio Fee</div>
                <div className="font-heading text-lg font-bold text-[#1F1916] tabular-nums">
                  ${estimate.studioFeeUsd.toFixed(2)}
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
              02. Material &amp; Optical Parameters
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
                label="Base Rate ($)"
                minValue={25}
                maxValue={1000}
                step={5}
                value={config.baseRateUsd}
                onChange={(val) =>
                  onChangeConfig({
                    ...config,
                    baseRateUsd: Number.isFinite(val) ? val : 100,
                  })
                }
                width="100%"
              />
            </div>

            <Meter
              label="Rarity Calibration"
              valueLabel={`${estimate.rarityScore}%`}
              value={estimate.rarityScore}
              variant={estimate.rarityScore > 85 ? 'positive' : 'informative'}
              width="100%"
            />
          </div>

          {/* Bento Tile 3: Commit Action */}
          <div className="mm-glass-mint rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between text-xs font-heading">
              <span className="text-[#4B4039]">Initial 10-Unit Reserve</span>
              <span className="font-bold text-[#1F1916] tabular-nums">
                ${estimate.totalReserveUsd.toFixed(2)}
              </span>
            </div>

            <button
              type="button"
              onClick={handleMintSubmit}
              className="relative overflow-hidden w-full py-3 px-5 rounded-xl bg-[#D81B80] text-[#FFF9FB] font-heading text-xs sm:text-[13px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer shadow-lg hover:brightness-105 transition-all"
            >
              <md-ripple></md-ripple>
              <SparklesFillIcon size={15} />
              <span>Mint Edition to Market</span>
            </button>

            {mintConfirmation && (
              <div
                role="status"
                className="rounded-xl mm-glass-card px-4 py-3 space-y-2"
              >
                <div className="flex items-center gap-2 font-heading text-xs font-semibold text-[#1F1916]">
                  <span className="text-[#D81B80]">
                    <CheckIcon size={14} />
                  </span>
                  <span>{mintConfirmation}</span>
                </div>
                <div className="flex items-center gap-3 font-heading text-xs">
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
