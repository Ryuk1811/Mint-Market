import { useState } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import {
  CheckIcon,
  CopyIcon,
  ShieldCheckIcon,
  SyncIcon,
  XIcon,
} from '@primer/octicons-react';
import { formatAppError } from '../lib/errorCodes';
import type { AtomicEventEntry } from '../types/marketplace';
import { formatSol, truncateAddress } from '../utils/marketplaceLogic';
import { useSolanaSession } from './SolanaWalletProvider';

interface ScopedWalletBarProps {
  scopeLabel: 'Mint Market' | 'Mint Machine' | 'Dashboard';
  onAtomicEvent?: (event: AtomicEventEntry) => void;
}

export function ScopedWalletBar({
  scopeLabel,
  onAtomicEvent,
}: ScopedWalletBarProps) {
  const { publicKey, connected, wallet, disconnect } = useWallet();
  const {
    solBalance,
    balanceLoading,
    siwsVerifiedAddress,
    siwsVerifying,
    setWalletModalOpen,
    refreshWalletData,
    verifyWalletOwnership,
  } = useSolanaSession();

  const [copied, setCopied] = useState(false);
  const [verifyError, setVerifyError] = useState('');

  const address = publicKey?.toBase58() ?? '';
  const isWalletVerified = Boolean(address && siwsVerifiedAddress === address);

  const handleCopy = async () => {
    if (!address) return;
    await navigator.clipboard.writeText(address);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  const handleVerifyWallet = async () => {
    setVerifyError('');
    try {
      await verifyWalletOwnership(onAtomicEvent);
    } catch (err) {
      setVerifyError(
        formatAppError(err, 'MM-WAL-401', 'Wallet ownership verification was cancelled.').display
      );
    }
  };

  return (
    <section
      aria-label={`${scopeLabel} Wallet`}
      className="mm-glass-card rounded-2xl px-4 py-3 sm:px-5 sm:py-3.5 space-y-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 min-w-0">
          <span className="font-heading text-xs font-bold text-[#1F1916] whitespace-nowrap">
            Solana
          </span>

          {connected && address && (
            <>
              <span className="text-[#6C5E54] text-xs" aria-hidden="true">
                &middot;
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

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {connected && (
            <div className="px-3 py-1.5 rounded-xl mm-glass-mint font-heading text-xs font-bold text-[#1F1916] tabular-nums whitespace-nowrap">
              {balanceLoading
                ? 'Updating...'
                : solBalance === null
                  ? '-- SOL'
                  : formatSol(solBalance, 4)}
            </div>
          )}

          {connected && (
            <button
              type="button"
              onClick={() => void refreshWalletData()}
              aria-label="Refresh wallet balance"
              className="w-8 h-8 rounded-xl bg-[#E8D8C3]/65 hover:bg-[#98E2C6]/45 border border-[#FFF8EE]/60 text-[#1F1916] inline-flex items-center justify-center cursor-pointer shrink-0"
            >
              <SyncIcon size={13} />
            </button>
          )}

          {connected && (
            <button
              type="button"
              onClick={() => void handleVerifyWallet()}
              disabled={siwsVerifying || isWalletVerified}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-heading text-xs font-semibold border transition-all whitespace-nowrap shrink-0 ${
                isWalletVerified
                  ? 'bg-[#98E2C6]/65 text-[#1F1916] border-[#FFF8EE]/75 cursor-default'
                  : 'bg-[#E8D8C3]/70 hover:bg-[#98E2C6]/45 text-[#1F1916] border-[#FFF8EE]/65 cursor-pointer'
              }`}
            >
              <ShieldCheckIcon size={13} />
              <span>
                {isWalletVerified
                  ? 'Verified'
                  : siwsVerifying
                    ? 'Verifying...'
                    : 'Verify Wallet'}
              </span>
            </button>
          )}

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

      {verifyError && (
        <p className="font-body text-xs text-[#D81B80]" role="alert">
          {verifyError}
        </p>
      )}
    </section>
  );
}
