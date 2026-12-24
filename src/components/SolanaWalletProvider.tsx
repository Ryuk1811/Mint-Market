import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  ConnectionProvider,
  useConnection,
  useWallet,
  WalletProvider,
} from '@solana/wallet-adapter-react';
import {
  CoinbaseWalletAdapter,
  LedgerWalletAdapter,
  PhantomWalletAdapter,
  SolflareWalletAdapter,
  TrustWalletAdapter,
} from '@solana/wallet-adapter-wallets';
import bs58 from 'bs58';
import { linkVerifiedWalletToUser } from '../lib/firestoreLedger';
import {
  fetchWalletCoreAssets,
  fetchWalletSolBalance,
  getActiveRpcEndpoint,
  probeAllRpcTiers,
  type RpcStatusInfo,
} from '../lib/rpcClient';
import { verifyWalletMessageSignature } from '../lib/lazyMintVoucher';
import { buildSiwsWalletStatement } from '../lib/walletMessage';
import { DEFAULT_MAINNET_RPC_URL } from '../lib/solanaConfig';
import { resolveRpcUrl } from '../lib/credentials';
import { subscribeDevnet, getNetwork } from '../lib/devnetState';
import { loadPersistedAppState, savePersistedAppState } from '../lib/statePersistence';
import type { AtomicEventEntry, WalletCoreAsset } from '../types/marketplace';
import {
  MINT_MARKET_PLATFORM_NAME,
  MINT_MARKET_PUBLIC_LOGO_URL,
} from './BrandIdentity';
import { WalletConnectModal } from './WalletConnectModal';

interface SolanaSessionContextValue {
  rpcStatus: RpcStatusInfo;
  solBalance: number | null;
  balanceLoading: boolean;
  coreAssets: WalletCoreAsset[];
  assetsLoading: boolean;
  dasSupported: boolean;
  siwsVerifiedAddress: string | null;
  siwsVerifying: boolean;
  walletModalOpen: boolean;
  setWalletModalOpen: (open: boolean) => void;
  walletPromptContext: { title?: string } | null;
  openWalletModal: (context?: { title?: string }) => void;
  closeWalletModal: () => void;
  setCustomHeliusRpc: (url: string) => void;
  resetHeliusRpc: () => Promise<void>;
  refreshWalletData: () => Promise<void>;
  verifyWalletOwnership: (
    onAtomicEvent?: (event: AtomicEventEntry) => void
  ) => Promise<boolean>;
  /** Smart connection state */
  connectionStatus: 'disconnected' | 'connecting' | 'connected' | 'reconnecting';
  isManualDisconnect: boolean;
  attemptReconnect: () => Promise<void>;
}

const SolanaSessionContext = createContext<SolanaSessionContextValue | null>(null);

export function useSolanaSession(): SolanaSessionContextValue {
  const ctx = useContext(SolanaSessionContext);
  if (!ctx) {
    throw new Error('useSolanaSession must be used inside SolanaWalletProvider.');
  }
  return ctx;
}

interface SessionBridgeProps {
  rpcStatus: RpcStatusInfo;
  onSetCustomRpc: (url: string) => void;
  onResetRpc: () => Promise<void>;
  children: ReactNode;
}

function SolanaSessionBridge({
  rpcStatus,
  onSetCustomRpc,
  onResetRpc,
  children,
}: SessionBridgeProps) {
  const { connection } = useConnection();
  const { publicKey, connected, wallet, signMessage, connect, disconnect } =
    useWallet();

  const [solBalance, setSolBalance] = useState<number | null>(null);
  const [balanceLoading, setBalanceLoading] = useState(false);
  const [coreAssets, setCoreAssets] = useState<WalletCoreAsset[]>([]);
  const [assetsLoading, setAssetsLoading] = useState(false);
  const [dasSupported, setDasSupported] = useState(false);
  const [siwsVerifiedAddress, setSiwsVerifiedAddress] = useState<string | null>(null);
  const [siwsVerifying, setSiwsVerifying] = useState(false);
  const [walletModalOpen, setWalletModalOpen] = useState(false);
  const [walletPromptContext, setWalletPromptContext] = useState<{
    title?: string;
  } | null>(null);

  /** Smart connection state: auto-reconnect on non-manual disconnect, never stall indefinitely */
  const [connectionStatus, setConnectionStatus] = useState<
    'disconnected' | 'connecting' | 'connected' | 'reconnecting'
  >('disconnected');
  const [isManualDisconnect, setIsManualDisconnect] = useState(false);
  const reconnectAttemptsRef = useRef(0);
  const MAX_RECONNECT_ATTEMPTS = 5;
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastWalletRef = useRef<string | null>(null);

  const clearReconnectTimer = useCallback(() => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
  }, []);

  const attemptReconnect = useCallback(async () => {
    if (!wallet?.adapter) {
      setConnectionStatus('disconnected');
      return;
    }
    if (reconnectAttemptsRef.current >= MAX_RECONNECT_ATTEMPTS) {
      setConnectionStatus('disconnected');
      clearReconnectTimer();
      return;
    }

    reconnectAttemptsRef.current += 1;
    const isReconnect = reconnectAttemptsRef.current > 1;
    setConnectionStatus(isReconnect ? 'reconnecting' : 'connecting');
    clearReconnectTimer();

    try {
      await connect();
      setConnectionStatus('connected');
      setIsManualDisconnect(false);
      reconnectAttemptsRef.current = 0;
    } catch {
      setConnectionStatus('disconnected');
      if (reconnectAttemptsRef.current < MAX_RECONNECT_ATTEMPTS && !isManualDisconnect) {
        const backoffMs = Math.min(1000 * 2 ** reconnectAttemptsRef.current, 15000);
        reconnectTimerRef.current = setTimeout(() => {
          void attemptReconnect();
        }, backoffMs);
      } else {
        clearReconnectTimer();
      }
    }
  }, [wallet?.adapter, connect, clearReconnectTimer, isManualDisconnect]);

  const handleManualDisconnect = useCallback(() => {
    setIsManualDisconnect(true);
    setConnectionStatus('disconnected');
    reconnectAttemptsRef.current = 0;
    clearReconnectTimer();
    void disconnect();
  }, [disconnect]);

  const handleAutoDisconnect = useCallback(() => {
    // Non-manual disconnect (extension closed, page reload, network blip):
    // attempt intelligent auto-reconnect without surfacing a prompt immediately.
    if (isManualDisconnect) return;
    setConnectionStatus('reconnecting');
    reconnectAttemptsRef.current = 0;
    clearReconnectTimer();
    void attemptReconnect();
  }, [isManualDisconnect, attemptReconnect]);

  const openWalletModal = useCallback((context?: { title?: string }) => {
    setWalletPromptContext(context || null);
    setWalletModalOpen(true);
  }, []);

  const closeWalletModal = useCallback(() => {
    setWalletModalOpen(false);
    setWalletPromptContext(null);
  }, []);

  const refreshWalletData = useCallback(async () => {
    if (!publicKey || !connected) {
      setSolBalance((prev) => (prev === null ? prev : null));
      setCoreAssets((prev) => (prev.length === 0 ? prev : []));
      return;
    }

    const address = publicKey.toBase58();
    setBalanceLoading(true);
    setAssetsLoading(true);

    try {
      const [bal, dasRes] = await Promise.all([
        fetchWalletSolBalance(connection, publicKey).catch(() => null),
        fetchWalletCoreAssets(rpcStatus.endpoint, address),
      ]);
      setSolBalance(bal);
      setCoreAssets(dasRes.assets);
      setDasSupported(dasRes.dasSupported);
    } finally {
      setBalanceLoading(false);
      setAssetsLoading(false);
    }
  }, [connection, connected, publicKey, rpcStatus.endpoint]);

  const lastWalletRefreshRef = useRef<number>(0);

  useEffect(() => {
    if (!connected || !publicKey) {
      setSolBalance((prev) => (prev === null ? prev : null));
      setCoreAssets((prev) => (prev.length === 0 ? prev : []));
      setDasSupported(false);
      setSiwsVerifiedAddress((prev) => (prev === null ? prev : null));
      return;
    }

    lastWalletRefreshRef.current = Date.now();
    void refreshWalletData();

    let active = true;
    let accountSubId: number | null = null;
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;

    const triggerThrottledRefresh = (minGapMs = 10_000) => {
      if (!active) return;
      const now = Date.now();
      if (now - lastWalletRefreshRef.current < minGapMs) return;
      lastWalletRefreshRef.current = now;
      void refreshWalletData();
    };

    try {
      accountSubId = connection.onAccountChange(
        publicKey,
        () => {
          if (!active) return;
          if (debounceTimer) clearTimeout(debounceTimer);
          debounceTimer = setTimeout(() => {
            triggerThrottledRefresh(2_500);
          }, 700);
        },
        'confirmed'
      );
    } catch {
      // HTTP-only RPC endpoints without WebSocket gracefully fall back to focus/visibility sync
    }

    const onVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        triggerThrottledRefresh(10_000);
      }
    };

    window.addEventListener('focus', onVisibilityOrFocus);
    document.addEventListener('visibilitychange', onVisibilityOrFocus);

    return () => {
      active = false;
      if (debounceTimer) clearTimeout(debounceTimer);
      window.removeEventListener('focus', onVisibilityOrFocus);
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
      if (accountSubId !== null) {
        try {
          void connection.removeAccountChangeListener(accountSubId);
        } catch {
          // ignore cleanup error
        }
      }
    };
  }, [connected, publicKey, connection, refreshWalletData]);

  // Real-time wallet disconnect listener (ensures immediate state sync if disconnected inside extension)
  useEffect(() => {
    const adapter = wallet?.adapter;
    if (!adapter || typeof adapter.on !== 'function') return;

    const handleDisconnect = () => {
      setSolBalance(null);
      setCoreAssets([]);
      setDasSupported(false);
      setSiwsVerifiedAddress(null);
      setConnectionStatus('disconnected');
      if (!isManualDisconnect) {
        void handleAutoDisconnect();
      }
    };

    adapter.on('disconnect', handleDisconnect);
    return () => {
      adapter.off('disconnect', handleDisconnect);
    };
  }, [wallet, isManualDisconnect, handleAutoDisconnect]);

  // Clear stale balances immediately whenever the user toggles Devnet <-> Mainnet,
  // then let the updated Connection endpoint trigger a fresh fetch.
  useEffect(() => {
    return subscribeDevnet(() => {
      setSolBalance(null);
      setCoreAssets([]);
      setDasSupported(false);
    });
  }, []);

  // Keep local connectionStatus aligned with wallet-adapter's built-in autoConnect
  // without issuing duplicate connect() popups on mount.
  useEffect(() => {
    if (connected && publicKey) {
      setConnectionStatus('connected');
      setIsManualDisconnect(false);
      reconnectAttemptsRef.current = 0;
      clearReconnectTimer();
    } else if (!connected) {
      setConnectionStatus('disconnected');
    }
    return () => {
      clearReconnectTimer();
    };
  }, [connected, publicKey, clearReconnectTimer]);

  const verifyWalletOwnership = useCallback(
    async (onAtomicEvent?: (event: AtomicEventEntry) => void): Promise<boolean> => {
      if (!publicKey) {
        throw new Error('Connect a Solana wallet first.');
      }

      setSiwsVerifying(true);
      const address = publicKey.toBase58();
      const eventId = `ev-verify-${Date.now()}`;
      const emit = (
        stage: AtomicEventEntry['stage'],
        detail: string
      ) => {
        onAtomicEvent?.({
          id: eventId,
          kind: 'SIWS_VERIFY',
          stage,
          platformName: MINT_MARKET_PLATFORM_NAME,
          platformLogoUrl: MINT_MARKET_PUBLIC_LOGO_URL,
          editionTitle: 'Wallet Ownership',
          editionCode: 'VERIFY',
          amountSol: 0,
          lamports: 0,
          walletAddress: address,
          detail,
          timestampIso: new Date().toISOString(),
          timestampLabel: 'Just now',
        });
      };

      try {
        emit('preparing', 'Preparing wallet verification...');
        const nonceBytes = new Uint8Array(12);
        crypto.getRandomValues(nonceBytes);
        const nonce = bs58.encode(nonceBytes);
        const domain =
          typeof window !== 'undefined' ? window.location.host : 'mintmarket.org';

        const adapterWithFeatures = wallet?.adapter as unknown as {
          features?: Record<string, unknown>;
          signIn?: (input: Record<string, unknown>) => Promise<{
            signedMessage: Uint8Array;
            signature: Uint8Array;
          }>;
        };

        let verified = false;
        let sigBase58 = '';

        emit('signing', 'Approve verification in your wallet...');

        if (
          adapterWithFeatures?.features &&
          'solana:signIn' in adapterWithFeatures.features &&
          typeof adapterWithFeatures.signIn === 'function'
        ) {
          const out = await adapterWithFeatures.signIn({
            domain,
            address,
            statement: 'Mint Market: Sign in to verify your Solana wallet ownership.',
            uri: typeof window !== 'undefined' ? window.location.origin : 'https://mintmarket.org',
            version: '1',
            chainId: getNetwork() === 'devnet' ? 'devnet' : 'mainnet',
            nonce,
          });
          sigBase58 = bs58.encode(out.signature);
          const msgText = new TextDecoder().decode(out.signedMessage);
          verified = await verifyWalletMessageSignature(address, msgText, sigBase58);
        } else if (signMessage) {
          const statement = buildSiwsWalletStatement({
            address,
            nonce,
            statement: 'Signing in verifies that you control this Solana wallet on Mint Market.',
          });
          void domain;
          const rawSig = await signMessage(new TextEncoder().encode(statement));
          sigBase58 = bs58.encode(rawSig);
          verified = await verifyWalletMessageSignature(address, statement, sigBase58);
        } else {
          throw new Error('Connected wallet does not support message signing.');
        }

        if (!verified) {
          emit('rolled_back', 'Wallet signature could not be verified.');
          return false;
        }

        setSiwsVerifiedAddress(address);
        await linkVerifiedWalletToUser(address, sigBase58);
        emit('committed', 'Wallet ownership verified.');
        return true;
      } catch (err) {
        emit(
          'rolled_back',
          err instanceof Error ? err.message : 'Wallet verification was cancelled.'
        );
        throw err;
      } finally {
        setSiwsVerifying(false);
      }
    },
    [publicKey, signMessage, wallet]
  );

  const value = useMemo<SolanaSessionContextValue>(
    () => ({
      rpcStatus,
      solBalance,
      balanceLoading,
      coreAssets,
      assetsLoading,
      dasSupported,
      siwsVerifiedAddress,
      siwsVerifying,
      walletModalOpen,
      setWalletModalOpen,
      walletPromptContext,
      openWalletModal,
      closeWalletModal,
      setCustomHeliusRpc: onSetCustomRpc,
      resetHeliusRpc: onResetRpc,
      refreshWalletData,
      verifyWalletOwnership,
      connectionStatus,
      isManualDisconnect,
      attemptReconnect,
    }),
    [
      rpcStatus,
      solBalance,
      balanceLoading,
      coreAssets,
      assetsLoading,
      dasSupported,
      siwsVerifiedAddress,
      siwsVerifying,
      walletModalOpen,
      walletPromptContext,
      openWalletModal,
      closeWalletModal,
      onSetCustomRpc,
      onResetRpc,
      refreshWalletData,
      verifyWalletOwnership,
      connectionStatus,
      isManualDisconnect,
      attemptReconnect,
    ]
  );

  return (
    <SolanaSessionContext.Provider value={value}>
      {children}
      <WalletConnectModal
        open={walletModalOpen}
        onClose={closeWalletModal}
        contextTitle={walletPromptContext?.title}
      />
    </SolanaSessionContext.Provider>
  );
}

interface SolanaWalletProviderProps {
  children: ReactNode;
}

/**
 * Initializes Solana network connectivity and wallet discovery across the application.
 */
const STATIC_CONNECTION_CONFIG = { commitment: 'confirmed' as const };

export function SolanaWalletProvider({ children }: SolanaWalletProviderProps) {
  const [rpcStatus, setRpcStatus] = useState<RpcStatusInfo>(() => {
    const savedCustomRpc = loadPersistedAppState().uiPrefs.customRpcUrl;
    if (savedCustomRpc) {
      return {
        endpoint: savedCustomRpc,
        mode: 'custom-rpc',
        label: 'Custom RPC',
        tiers: [],
        activeTier: null,
        network: getNetwork(),
        rpcLabel: 'Custom RPC',
      };
    }
    if (typeof window !== 'undefined' && window.location?.origin) {
      return {
        endpoint: getActiveRpcEndpoint(),
        mode: 'rpc-failover',
        label: 'Solana Network',
        tiers: [],
        activeTier: 1,
        network: getNetwork(),
        rpcLabel: 'Solana Network',
      };
    }
    return {
      endpoint: DEFAULT_MAINNET_RPC_URL,
      mode: 'rpc-failover',
      label: 'Solana Network',
      tiers: [],
      activeTier: 1,
      network: 'mainnet-beta',
      rpcLabel: 'Solana Network',
    };
  });

  // Reconfigure the RPC endpoint whenever the global devnet/mainnet toggle changes.
  // Devnet mode routes every provider tier to its devnet endpoint.
  useEffect(() => {
    return subscribeDevnet((isDevnet) => {
      const savedCustomRpc = loadPersistedAppState().uiPrefs.customRpcUrl;
      if (savedCustomRpc) return; // explicit user override wins

      setRpcStatus({
        endpoint: resolveRpcUrl(1, isDevnet ? 'devnet' : 'mainnet-beta'),
        mode: 'rpc-failover',
        label: isDevnet ? 'Solana Devnet' : 'Solana Network',
        tiers: [],
        activeTier: 1,
        network: isDevnet ? 'devnet' : 'mainnet-beta',
        rpcLabel: isDevnet ? 'Solana Devnet' : 'Solana Network',
      });
    });
  }, []);

  useEffect(() => {
    if (loadPersistedAppState().uiPrefs.customRpcUrl) return;
    let active = true;
    void probeAllRpcTiers().then((detected) => {
      if (active) setRpcStatus(detected);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleSetCustomRpc = useCallback((url: string) => {
    savePersistedAppState({ uiPrefs: { customRpcUrl: url } });
    setRpcStatus({
      endpoint: url,
      mode: 'custom-rpc',
      label: 'Custom RPC',
      tiers: [],
      activeTier: null,
      network: getNetwork(),
      rpcLabel: 'Custom RPC',
    });
  }, []);

  const handleResetRpc = useCallback(async () => {
    savePersistedAppState({ uiPrefs: { customRpcUrl: null } });
    setRpcStatus({
      endpoint: getActiveRpcEndpoint(),
      mode: 'rpc-failover',
      label: 'Solana Network',
      tiers: [],
      activeTier: 1,
      network: getNetwork(),
      rpcLabel: 'Solana Network',
    });
    const detected = await probeAllRpcTiers();
    setRpcStatus(detected);
  }, []);

  const handleWalletError = useCallback((error: Error, adapter?: unknown) => {
    const adapterName =
      adapter && typeof adapter === 'object' && 'name' in adapter
        ? String((adapter as { name: unknown }).name)
        : 'wallet';
    console.warn(`[Solana Wallet] (${adapterName})`, error.message);
  }, []);

  // Register major legacy wallet adapters alongside Wallet Standard auto-discovery
  // (Backpack, Phantom, Solflare, etc. automatically deduplicate via Wallet Standard).
  const wallets = useMemo(
    () => [
      new PhantomWalletAdapter(),
      new SolflareWalletAdapter(),
      new CoinbaseWalletAdapter(),
      new TrustWalletAdapter(),
      new LedgerWalletAdapter(),
    ],
    []
  );

  return (
    <ConnectionProvider endpoint={rpcStatus.endpoint} config={STATIC_CONNECTION_CONFIG}>
      <WalletProvider wallets={wallets} autoConnect onError={handleWalletError}>
        <SolanaSessionBridge
          rpcStatus={rpcStatus}
          onSetCustomRpc={handleSetCustomRpc}
          onResetRpc={handleResetRpc}
        >
          {children}
        </SolanaSessionBridge>
      </WalletProvider>
    </ConnectionProvider>
  );
}
