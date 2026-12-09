import {
  Cpu,
  KeyRound,
  Puzzle,
  ShieldCheck,
  Smartphone,
  Usb,
} from 'lucide-react';
import type { WalletTypeInfo } from '../types/marketplace';

interface WalletTypeTagProps {
  info: WalletTypeInfo;
  compact?: boolean;
}

export function WalletTypeTag({ info, compact = false }: WalletTypeTagProps) {
  const isHardware = info.category === 'hardware-device' || info.category === 'hardware-bridge';
  const isVault = info.channel === 'local-encrypted-vault';
  const isMobileOrBrowser =
    info.channel === 'mobile-wallet-adapter' || info.channel === 'browser-built-in';

  const Icon =
    info.category === 'hardware-device'
      ? Usb
      : info.category === 'hardware-bridge'
        ? Cpu
        : isVault
          ? KeyRound
          : isMobileOrBrowser
            ? Smartphone
            : Puzzle;

  return (
    <div
      data-testid="wallet-type-tag"
      data-wallet-category={info.category}
      data-wallet-channel={info.channel}
      className={`inline-flex items-center gap-2 rounded-lg border font-heading ${
        compact ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-1.5 text-xs'
      } ${
        isHardware
          ? 'bg-[#98E2C6]/45 border-[#1F1916]/18 text-[#1F1916]'
          : isVault
            ? 'bg-[#E8D8C3]/75 border-[#1F1916]/18 text-[#1F1916]'
            : 'bg-[#FFF8EE]/80 border-[#1F1916]/15 text-[#1F1916]'
      }`}
    >
      <Icon
        size={compact ? 12 : 13}
        className={isHardware ? 'text-[#D81B80] shrink-0' : 'text-[#1F1916] shrink-0'}
        aria-hidden="true"
      />
      <span className="font-bold">{info.tagLabel}</span>
      {!compact && info.providerName && (
        <>
          <span className="text-[#6C5E54]" aria-hidden="true">
            &middot;
          </span>
          <span className="font-medium text-[#4B4039] truncate max-w-[16rem]">
            {info.providerName}
          </span>
        </>
      )}
      {!compact && info.derivationPath && (
        <>
          <span className="text-[#6C5E54]" aria-hidden="true">
            &middot;
          </span>
          <span className="font-mono text-[10px] text-[#6C5E54]">
            {info.derivationPath}
          </span>
        </>
      )}
      {!compact && isHardware && (
        <ShieldCheck size={12} className="text-[#16794F] shrink-0" aria-hidden="true" />
      )}
    </div>
  );
}
