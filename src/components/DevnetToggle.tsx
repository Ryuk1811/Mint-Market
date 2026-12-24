/**
 * @license SPDX-License-Identifier: Apache-2.0
 *
 * Devnet / Mainnet network toggle — global, lives in top nav bar.
 * Switches all RPC calls (mainnet-beta <-> devnet) across every provider tier.
 */

import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Network, Check } from 'lucide-react';
import {
  getDevnetMode,
  getNetwork,
  setDevnetModeGlobal,
  subscribeDevnet,
  type DevnetContextValue,
} from '../lib/devnetState';

interface DevnetToggleProps {
  className?: string;
}

/**
 * Standpresentational toggle button. Renders a chip showing current network.
 * Click toggles between mainnet-beta and devnet, persisting to localStorage
 * and notifying all subscribers across the app.
 */
export function DevnetToggle({ className }: DevnetToggleProps) {
  const [devnetMode, setDevnetMode] = useState(getDevnetMode());
  const [mounted, setMounted] = useState(false);
  const [switchedNotice, setSwitchedNotice] = useState<string | null>(null);

  useEffect(() => {
    setMounted(true);
    const unsub = subscribeDevnet((next) => setDevnetMode(next));
    return unsub;
  }, []);

  useEffect(() => {
    if (!switchedNotice) return;
    const t = window.setTimeout(() => setSwitchedNotice(null), 5_500);
    return () => window.clearTimeout(t);
  }, [switchedNotice]);

  const isDevnet = devnetMode;

  const handleClick = useCallback(() => {
    const next = !isDevnet;
    setDevnetModeGlobal(next);
    setSwitchedNotice(
      next
        ? 'Devnet mode active. Switch your wallet extension to Devnet before minting or buying.'
        : 'Mainnet mode active. Switch your wallet extension to Mainnet-Beta.'
    );
  }, [isDevnet]);

  if (!mounted) return null;

  return (
    <div className="relative inline-flex items-center">
      <button
        type="button"
        onClick={handleClick}
        title={`Switch to ${isDevnet ? 'Mainnet' : 'Devnet'} (remember to switch your wallet network too)`}
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-heading text-xs font-semibold transition-all border ${isDevnet
          ? 'bg-[#FDE047]/20 border-[#FDE047]/60 text-[#713F12] hover:bg-[#FDE047]/40'
          : 'mm-glass-mint border border-[#FFF8EE]/60 text-[#1F1916] hover:bg-[#FFF8EE]/40'
        } ${className ?? ''}`}
      >
        <Network size={13} />
        <span>{isDevnet ? 'Devnet' : 'Mainnet'}</span>
        {isDevnet && (
          <span className="w-2 h-2 rounded-full bg-[#D81B80] animate-pulse" aria-hidden="true" />
        )}
      </button>
      {switchedNotice && (
        <div
          role="status"
          className="fixed bottom-4 right-4 z-50 max-w-xs rounded-xl border border-[#1F1916]/15 bg-[#FFF8EE]/95 backdrop-blur-md shadow-lg px-3.5 py-2.5 font-body text-[11px] text-[#1F1916] flex items-start gap-2"
        >
          <AlertTriangle size={14} className="text-[#D81B80] shrink-0 mt-0.5" />
          <span>{switchedNotice}</span>
        </div>
      )}
    </div>
  );
}

/**
 * Hook to consume global devnet state in any component.
 */
export function useDevnet(): DevnetContextValue {
  const [devnetMode, setDevnetMode] = useState(getDevnetMode());

  useEffect(() => {
    const unsub = subscribeDevnet((next) => setDevnetMode(next));
    return unsub;
  }, []);

  return {
    devnetMode,
    setDevnetMode: setDevnetModeGlobal,
    network: getNetwork(),
    rpcLabel: devnetMode ? 'Solana Devnet' : 'Solana Mainnet',
  };
}
