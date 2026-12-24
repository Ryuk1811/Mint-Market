import { useEffect, useMemo, useState } from 'react';
import { WalletReadyState } from '@solana/wallet-adapter-base';
import { useWallet } from '@solana/wallet-adapter-react';
import { CheckCircle2, ExternalLink, Wallet, X } from 'lucide-react';
import { formatAppError } from '../lib/errorCodes';
import { getDevnetMode } from '../lib/devnetState';
import { BrandLogo, BrandSignature, MINT_MARKET_PUBLIC_LOGO_URL } from './BrandIdentity';

interface WalletConnectModalProps {
  open: boolean;
  onClose: () => void;
  contextTitle?: string;
}

export function WalletConnectModal({
  open,
  onClose,
  contextTitle,
}: WalletConnectModalProps) {
  const { wallets, wallet: activeWallet, select, connect, disconnect, connecting, connected } =
    useWallet();

  const [connectError, setConnectError] = useState('');
  const [pendingWalletName, setPendingWalletName] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setPendingWalletName(null);
      return;
    }
    setConnectError('');
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const isEmbeddedIframe =
    typeof window !== 'undefined' && window.self !== window.top;

  useEffect(() => {
    if (connected && open) {
      setPendingWalletName(null);
      onClose();
    }
  }, [connected, open, onClose]);

  useEffect(() => {
    if (!open || !pendingWalletName) return;
    if (activeWallet?.adapter.name !== pendingWalletName) return;

    setPendingWalletName(null);
    if (connected) return;

    let active = true;
    void connect().catch((err: unknown) => {
      if (!active) return;
      setConnectError(
        formatAppError(err, 'MM-WAL-400', 'Wallet connection was declined.').display
      );
    });
    return () => {
      active = false;
    };
  }, [open, pendingWalletName, activeWallet?.adapter.name, connected, connect]);

  const detectedWallets = useMemo(
    () =>
      wallets.filter(
        (w) =>
          w.readyState === WalletReadyState.Installed ||
          w.readyState === WalletReadyState.Loadable
      ),
    [wallets]
  );

  if (!open) return null;

  const handleWalletPick = async (walletName: string) => {
    setConnectError('');
    try {
      const target = wallets.find((w) => w.adapter.name === walletName);
      if (!target) return;

      if (
        target.readyState !== WalletReadyState.Installed &&
        target.readyState !== WalletReadyState.Loadable
      ) {
        setConnectError(
          `${target.adapter.name} is not installed in this browser. Please install the extension first.`
        );
        return;
      }

      if (activeWallet?.adapter.name === walletName) {
        if (!connected) {
          await connect();
        } else {
          onClose();
        }
        return;
      }

      setPendingWalletName(target.adapter.name);
      select(target.adapter.name);
    } catch (err) {
      setPendingWalletName(null);
      setConnectError(
        formatAppError(err, 'MM-WAL-400', 'Wallet connection was declined.').display
      );
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-[#1F1916]/35 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="wallet-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="mm-glass-card relative w-full max-w-lg max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-2xl p-[clamp(1.15rem,2.5vw,1.75rem)] space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <BrandLogo sizeClassName="w-11 h-11 shadow-sm shrink-0" />
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-heading text-[11px] uppercase tracking-wider font-bold text-[#D81B80]">
                  Mint Market
                </span>
                <span className="w-1 h-1 rounded-full bg-[#1F1916]/30" />
                <span className="font-body text-[11px] text-[#4B4039]">
                  {getDevnetMode() ? 'Solana Devnet' : 'Solana Mainnet'}
                </span>
              </div>
              <h2
                id="wallet-modal-title"
                className="font-heading text-lg sm:text-xl font-bold text-[#1F1916] truncate"
              >
                {contextTitle || 'Connect Solana Wallet'}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close wallet dialog"
            className="w-9 h-9 rounded-xl mm-glass-mint hover:brightness-95 text-[#1F1916] flex items-center justify-center cursor-pointer transition-all shrink-0"
          >
            <X size={16} />
          </button>
        </div>

        {connectError && (
          <div
            role="alert"
            className="rounded-xl px-4 py-3 border border-[#D81B80]/40 bg-[#D81B80]/10 font-body text-xs text-[#D81B80] font-medium"
          >
            {connectError}
          </div>
        )}

        <div className="space-y-2.5">
          {detectedWallets.length === 0 ? (
            <div className="mm-glass-well rounded-xl p-4 space-y-3">
              {isEmbeddedIframe ? (
                <>
                  <p className="font-body text-xs text-[#2A221D] leading-relaxed">
                    You are viewing Mint Market inside an embedded preview frame. Browser wallet extensions like Phantom, Solflare, and Backpack are blocked from iframe access by browser security policies.
                  </p>
                  <a
                    href={typeof window !== 'undefined' ? window.location.href : '/'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#98E2C6]/65 hover:bg-[#98E2C6]/90 font-heading text-xs font-semibold text-[#1F1916] border border-[#FFF8EE]/70"
                  >
                    <span>Open in New Tab to Connect</span>
                    <ExternalLink size={13} />
                  </a>
                  <div className="pt-2 border-t border-[#1F1916]/10 space-y-1.5">
                    <p className="font-body text-[11px] text-[#4B4039]">
                      Or install a Solana wallet extension:
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <a
                        href="https://phantom.app/"
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#98E2C6]/50 hover:bg-[#98E2C6]/80 font-heading text-xs font-semibold text-[#1F1916] border border-[#FFF8EE]/60"
                      >
                        <span>Phantom</span>
                        <ExternalLink size={12} />
                      </a>
                      <a
                        href="https://solflare.com/"
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#98E2C6]/50 hover:bg-[#98E2C6]/80 font-heading text-xs font-semibold text-[#1F1916] border border-[#FFF8EE]/60"
                      >
                        <span>Solflare</span>
                        <ExternalLink size={12} />
                      </a>
                      <a
                        href="https://backpack.app/"
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#98E2C6]/50 hover:bg-[#98E2C6]/80 font-heading text-xs font-semibold text-[#1F1916] border border-[#FFF8EE]/60"
                      >
                        <span>Backpack</span>
                        <ExternalLink size={12} />
                      </a>
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <p className="font-body text-xs text-[#2A221D] leading-relaxed">
                    No Solana wallet extension was found in this browser. Install Phantom, Solflare, or
                    Backpack to use Mint Market on Solana.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <a
                      href="https://phantom.app/"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#98E2C6]/50 hover:bg-[#98E2C6]/80 font-heading text-xs font-semibold text-[#1F1916] border border-[#FFF8EE]/60"
                    >
                      <span>Phantom</span>
                      <ExternalLink size={12} />
                    </a>
                    <a
                      href="https://solflare.com/"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#98E2C6]/50 hover:bg-[#98E2C6]/80 font-heading text-xs font-semibold text-[#1F1916] border border-[#FFF8EE]/60"
                    >
                      <span>Solflare</span>
                      <ExternalLink size={12} />
                    </a>
                    <a
                      href="https://backpack.app/"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#98E2C6]/50 hover:bg-[#98E2C6]/80 font-heading text-xs font-semibold text-[#1F1916] border border-[#FFF8EE]/60"
                    >
                      <span>Backpack</span>
                      <ExternalLink size={12} />
                    </a>
                  </div>
                </>
              )}
            </div>
          ) : (
            <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
              {detectedWallets.map((w) => {
                const isSelected = activeWallet?.adapter.name === w.adapter.name && connected;
                return (
                  <button
                    key={w.adapter.name}
                    type="button"
                    disabled={connecting}
                    onClick={() => void handleWalletPick(w.adapter.name)}
                    className={`w-full px-4 py-3 rounded-xl flex items-center justify-between gap-3 border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#98E2C6]/65 border-[#FFF8EE]/80 text-[#1F1916] shadow-xs'
                        : 'bg-[#E8D8C3]/55 hover:bg-[#98E2C6]/35 border-[#FFF8EE]/60 text-[#1F1916]'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {w.adapter.icon ? (
                        <img
                          src={w.adapter.icon}
                          alt={w.adapter.name}
                          className="w-7 h-7 rounded-lg object-contain shrink-0"
                        />
                      ) : (
                        <Wallet size={18} />
                      )}
                      <span className="font-heading text-sm font-bold truncate">
                        {w.adapter.name}
                      </span>
                    </div>
                    <span className="font-heading text-xs font-semibold text-[#D81B80] inline-flex items-center gap-1 shrink-0">
                      {isSelected ? (
                        <>
                          <CheckCircle2 size={14} />
                          <span>Connected</span>
                        </>
                      ) : connecting ? (
                        'Connecting...'
                      ) : (
                        'Connect'
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {connected && (
            <div className="flex items-center justify-between gap-3 pt-1">
              <button
                type="button"
                onClick={() => void connect().catch(() => undefined)}
                className="font-heading text-xs text-[#4B4039] hover:text-[#1F1916] cursor-pointer"
              >
                Reconnect current
              </button>
              <button
                type="button"
                onClick={() => {
                  void disconnect();
                  onClose();
                }}
                className="px-3.5 py-1.5 rounded-xl bg-[#D81B80]/15 hover:bg-[#D81B80]/25 font-heading text-xs font-semibold text-[#D81B80] cursor-pointer"
              >
                Disconnect Wallet
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
