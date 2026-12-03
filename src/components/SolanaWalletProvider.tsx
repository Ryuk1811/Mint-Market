import { useMemo, type ReactNode } from 'react';
import { ConnectionProvider, WalletProvider } from '@solana/wallet-adapter-react';
import { WalletModalProvider } from '@solana/wallet-adapter-react-ui';
import '@solana/wallet-adapter-react-ui/styles.css';
import { getClientMainnetRpcUrl } from '../lib/solanaConfig';

interface SolanaWalletProviderProps {
  children: ReactNode;
}

/**
 * Initializes live Solana Mainnet-Beta RPC and Wallet Standard auto-discovery
 * (Phantom, Solflare, Backpack, Ledger, etc.) across the entire application.
 */
export function SolanaWalletProvider({ children }: SolanaWalletProviderProps) {
  const endpoint = useMemo(() => getClientMainnetRpcUrl(), []);

  // Empty array relies on Wallet Standard auto-discovery cleanly with zero legacy wallet bloat.
  const wallets = useMemo(() => [], []);

  return (
    <ConnectionProvider endpoint={endpoint} config={{ commitment: 'confirmed' }}>
      <WalletProvider wallets={wallets} autoConnect>
        <WalletModalProvider>{children}</WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}
