import { useEffect, useState } from 'react';
import { WalletReadyState } from '@solana/wallet-adapter-base';
import { useWallet } from '@solana/wallet-adapter-react';
import { PHeading } from '@porsche-design-system/components-react';
import { CheckCircleIcon, LinkExternalIcon, PlugIcon, XIcon } from '@primer/octicons-react';
import { useSolanaSession } from './SolanaWalletProvider';

interface WalletConnectModalProps {
  open: boolean;
  onClose: () => void;
}

export function WalletConnectModal({ open, onClose }: WalletConnectModalProps) {
  const { wallets, wallet: activeWallet, select, connect, disconnect, connecting, connected } =
    useWallet();
  const { rpcStatus, setCustomHeliusRpc, resetHeliusRpc } = useSolanaSession();

  const [rpcInput, setRpcInput] = useState('');
  const [rpcError, setRpcError] = useState('');
  const [connectError, setConnectError] = useState('');

  useEffect(() => {
    if (!open) return;
    setRpcError('');
    setConnectError('');
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const detectedWallets = wallets.filter(
    (w) =>
      w.readyState === WalletReadyState.Installed ||
      w.readyState === WalletReadyState.Loadable
  );

  const handleWalletPick = async (walletName: string) => {
    setConnectError('');
    try {
      const target = wallets.find((w) => w.adapter.name === walletName);
      if (!target) return;
      select(target.adapter.name);
      if (
        target.readyState === WalletReadyState.Installed ||
        target.readyState === WalletReadyState.Loadable
      ) {
        await target.adapter.connect();
        onClose();
      }
    } catch (err) {
      setConnectError(
        err instanceof Error ? err.message : 'Wallet connection was rejected.'
      );
    }
  };

  const handleApplyRpc = () => {
    setRpcError('');
    const trimmed = rpcInput.trim();
    if (!trimmed) {
      setRpcError('Paste a Helius Mainnet RPC URL (https://mainnet.helius-rpc.com/?api-key=...).');
      return;
    }
    try {
      setCustomHeliusRpc(trimmed);
      setRpcInput('');
    } catch (err) {
      setRpcError(err instanceof Error ? err.message : 'Invalid Mainnet RPC URL.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-[#1F1916]/25 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="wallet-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="mm-glass-card relative w-full max-w-lg rounded-2xl p-6 sm:p-7 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <PHeading
              id="wallet-modal-title"
              size="large"
              tag="h2"
              className="font-heading text-xl font-bold text-[#1F1916]"
            >
              Connect Solana Wallet
            </PHeading>
            <p className="font-body text-xs text-[#4B4039]">
              Mainnet-Beta · {rpcStatus.label}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close wallet dialog"
            className="w-9 h-9 rounded-xl mm-glass-mint hover:brightness-95 text-[#1F1916] flex items-center justify-center cursor-pointer transition-all shrink-0"
          >
            <XIcon size={16} />
          </button>
        </div>

        {connectError && (
          <div
            role="alert"
            className="rounded-xl px-4 py-3 border border-[#D81B80]/40 bg-[#D81B80]/10 font-body text-xs text-[#1F1916]"
          >
            {connectError}
          </div>
        )}

        {/* Detected Browser Wallets */}
        <div className="space-y-2.5">
          <div className="font-heading text-xs font-semibold text-[#4B4039]">
            Available Wallets ({detectedWallets.length})
          </div>

          {detectedWallets.length === 0 ? (
            <div className="mm-glass-well rounded-xl p-4 space-y-2.5">
              <p className="font-body text-xs text-[#2A221D] leading-relaxed">
                No Solana Wallet Standard browser extension detected in this browser window.
                Install Phantom, Solflare, or Backpack to sign lazy-mint vouchers and atomic
                Mainnet-Beta transactions.
              </p>
              <div className="flex flex-wrap gap-2">
                <a
                  href="https://phantom.app/"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#98E2C6]/50 hover:bg-[#98E2C6]/80 font-heading text-xs font-semibold text-[#1F1916] border border-[#FFF8EE]/60"
                >
                  <span>Phantom</span>
                  <LinkExternalIcon size={12} />
                </a>
                <a
                  href="https://solflare.com/"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#98E2C6]/50 hover:bg-[#98E2C6]/80 font-heading text-xs font-semibold text-[#1F1916] border border-[#FFF8EE]/60"
                >
                  <span>Solflare</span>
                  <LinkExternalIcon size={12} />
                </a>
                <a
                  href="https://backpack.app/"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#98E2C6]/50 hover:bg-[#98E2C6]/80 font-heading text-xs font-semibold text-[#1F1916] border border-[#FFF8EE]/60"
                >
                  <span>Backpack</span>
                  <LinkExternalIcon size={12} />
                </a>
              </div>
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
                    className={`w-full px-4 py-3 rounded-xl flex items-center justify-between gap-3 border transition-all cursor-pointer ${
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
                        <PlugIcon size={18} />
                      )}
                      <span className="font-heading text-sm font-bold truncate">
                        {w.adapter.name}
                      </span>
                    </div>
                    <span className="font-heading text-xs font-semibold text-[#D81B80] inline-flex items-center gap-1 shrink-0">
                      {isSelected ? (
                        <>
                          <CheckCircleIcon size={14} />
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

        {/* Helius Mainnet RPC Configuration */}
        <div className="pt-3 border-t border-[#1F1916]/10 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-heading text-xs font-semibold text-[#4B4039]">
              Helius Mainnet RPC
            </span>
            <span className="font-heading text-[11px] text-[#D81B80] font-semibold">
              {rpcStatus.heliusActive ? 'Helius Active' : 'Proxy / Fallback'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="url"
              value={rpcInput}
              onChange={(e) => setRpcInput(e.target.value)}
              placeholder="https://mainnet.helius-rpc.com/?api-key=..."
              aria-label="Custom Helius Mainnet RPC URL"
              className="flex-1 px-3 py-2 rounded-xl border border-[#1F1916]/16 bg-[#E8D8C3]/55 text-[#1F1916] placeholder-[#6C5E54] font-heading text-xs focus:outline-2 focus:outline-[#D81B80]"
            />
            <button
              type="button"
              onClick={handleApplyRpc}
              className="px-3.5 py-2 rounded-xl bg-[#98E2C6]/65 hover:bg-[#98E2C6]/90 border border-[#FFF8EE]/65 font-heading text-xs font-semibold text-[#1F1916] cursor-pointer shrink-0"
            >
              Use RPC
            </button>
            {rpcStatus.mode === 'helius-direct' || rpcStatus.mode === 'custom-mainnet' ? (
              <button
                type="button"
                onClick={() => void resetHeliusRpc()}
                className="px-3 py-2 rounded-xl bg-[#E8D8C3]/70 hover:bg-[#E8D8C3] border border-[#FFF8EE]/65 font-heading text-xs text-[#4B4039] cursor-pointer shrink-0"
              >
                Proxy
              </button>
            ) : null}
          </div>
          {rpcError && (
            <p className="font-body text-xs text-[#D81B80]" role="alert">
              {rpcError}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
