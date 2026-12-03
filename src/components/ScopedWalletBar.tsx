import { useState } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import {
  CheckIcon,
  CopyIcon,
  PulseIcon,
  ShieldCheckIcon,
  SyncIcon,
  XIcon,
} from '@primer/octicons-react';
import type { AtomicEventEntry } from '../types/marketplace';
import { formatSol, truncateAddress } from '../utils/marketplaceLogic';
import { useSolanaSession } from './SolanaWalletProvider';

interface ScopedWalletBarProps {
  scopeLabel: 'Mint Market' | 'Mint Machine' | 'Dashboard';
  eventsCount: number;
  eventsOpen: boolean;
  onToggleEvents: () => void;
  onAtomicEvent?: (event: AtomicEventEntry) => void;
}

export function ScopedWalletBar({
  scopeLabel,
  eventsCount,
  eventsOpen,
  onToggleEvents,
  onAtomicEvent,
}: ScopedWalletBarProps) {
  const { publicKey, connected, wallet, disconnect } = useWallet();
  const {
    rpcStatus,
    solBalance,
    balanceLoading,
    siwsVerifiedAddress,
    siwsVerifying,
    setWalletModalOpen,
    refreshWalletData,
    verifyWalletOwnership,
  } = useSolanaSession();

  const [copied, setCopied] = useState(false);
  const [siwsError, setSiwsError] = useState('');

  const address = publicKey?.toBase58() ?? '';
  const isSiwsVerified = Boolean(address && siwsVerifiedAddress === address);

  const handleCopy = async () => {
    if (!address) return;
    await navigator.clipboard.writeText(address);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  const handleSiwsVerify = async () => {
    setSiwsError('');
    try {
      await verifyWalletOwnership(onAtomicEvent);
    } catch (err) {
      setSiwsError(err instanceof Error ? err.message : 'Verification cancelled.');
    }
  };

  return (
    <section
      aria-label={`${scopeLabel} Solana Mainnet Wallet Bar`}
      className="mm-glass-card rounded-2xl px-4 py-3 sm:px-5 sm:py-3.5 space-y-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Left: Mainnet RPC & Wallet Identity */}
        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 min-w-0">
          <span className="font-heading text-xs font-bold text-[#1F1916] whitespace-nowrap">
            Solana Mainnet-Beta
          </span>
          <span className="text-[#6C5E54] text-xs" aria-hidden="true">
            ·
          </span>
          <button
            type="button"
            onClick={() => setWalletModalOpen(true)}
            className="font-heading text-xs font-medium text-[#4B4039] hover:text-[#D81B80] cursor-pointer whitespace-nowrap"
          >
            {rpcStatus.label}
          </button>

          {connected && address && (
            <>
              <span className="text-[#6C5E54] text-xs" aria-hidden="true">
                ·
              </span>
              <span className="font-heading text-xs font-bold text-[#D81B80] tabular-nums whitespace-nowrap">
                {wallet?.adapter.name ? `${wallet.adapter.name}: ` : ''}
                {truncateAddress(address, 4, 4)}
              </span>

              <button
                type="button"
                onClick={() => void handleCopy()}
                aria-label="Copy wallet address"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#E8D8C3]/65 hover:bg-[#98E2C6]/45 border border-[#FFF8EE]/60 font-heading text-[11px] text-[#1F1916] cursor-pointer whitespace-nowrap shrink-0"
              >
                {copied ? <CheckIcon size={12} /> : <CopyIcon size={12} />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            </>
          )}
        </div>

        {/* Right: SOL Balance, SIWS Verify, Atomic Events & Connect Action */}
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {connected && (
            <div className="px-3 py-1.5 rounded-xl mm-glass-mint font-heading text-xs font-bold text-[#1F1916] tabular-nums whitespace-nowrap">
              {balanceLoading
                ? 'Syncing SOL...'
                : solBalance === null
                  ? '-- SOL'
                  : formatSol(solBalance, 4)}
            </div>
          )}

          {connected && (
            <button
              type="button"
              onClick={() => void refreshWalletData()}
              aria-label="Refresh wallet balance and Mainnet assets"
              className="w-8 h-8 rounded-xl bg-[#E8D8C3]/65 hover:bg-[#98E2C6]/45 border border-[#FFF8EE]/60 text-[#1F1916] inline-flex items-center justify-center cursor-pointer shrink-0"
            >
              <SyncIcon size={13} />
            </button>
          )}

          {connected && (
            <button
              type="button"
              onClick={() => void handleSiwsVerify()}
              disabled={siwsVerifying || isSiwsVerified}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-heading text-xs font-semibold border transition-all whitespace-nowrap shrink-0 ${
                isSiwsVerified
                  ? 'bg-[#98E2C6]/65 text-[#1F1916] border-[#FFF8EE]/75 cursor-default'
                  : 'bg-[#E8D8C3]/70 hover:bg-[#98E2C6]/45 text-[#1F1916] border-[#FFF8EE]/65 cursor-pointer'
              }`}
            >
              <ShieldCheckIcon size={13} />
              <span>
                {isSiwsVerified
                  ? 'SIWS Verified'
                  : siwsVerifying
                    ? 'Verifying...'
                    : 'Verify SIWS'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleEvents}
            aria-expanded={eventsOpen}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl font-heading text-xs font-semibold border transition-all cursor-pointer whitespace-nowrap shrink-0 ${
              eventsOpen
                ? 'bg-[#1F1916] text-[#FFF9FB] border-transparent'
                : 'bg-[#E8D8C3]/65 hover:bg-[#98E2C6]/45 text-[#1F1916] border-[#FFF8EE]/65'
            }`}
          >
            <PulseIcon size={13} />
            <span>Atomic Events ({eventsCount})</span>
          </button>

          {connected ? (
            <div className="inline-flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setWalletModalOpen(true)}
                className="px-3.5 py-1.5 rounded-xl bg-[#E8D8C3]/70 hover:bg-[#98E2C6]/45 border border-[#FFF8EE]/65 font-heading text-xs font-semibold text-[#1F1916] cursor-pointer whitespace-nowrap shrink-0"
              >
                Switch
              </button>
              <button
                type="button"
                onClick={() => void disconnect()}
                aria-label="Disconnect Solana wallet"
                className="w-8 h-8 rounded-xl bg-[#D81B80]/15 hover:bg-[#D81B80]/25 border border-[#D81B80]/30 text-[#D81B80] inline-flex items-center justify-center cursor-pointer shrink-0"
              >
                <XIcon size={13} />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setWalletModalOpen(true)}
              data-testid={`connect-wallet-${scopeLabel.toLowerCase().replace(/\s+/g, '-')}`}
              className="relative overflow-hidden px-4 py-1.5 rounded-xl bg-[#D81B80] text-[#FFF9FB] font-heading text-xs font-semibold cursor-pointer shadow-sm hover:brightness-105 whitespace-nowrap shrink-0"
            >
              <md-ripple></md-ripple>
              Connect Wallet
            </button>
          )}
        </div>
      </div>

      {siwsError && (
        <p className="font-body text-xs text-[#D81B80]" role="alert">
          {siwsError}
        </p>
      )}
    </section>
  );
}
