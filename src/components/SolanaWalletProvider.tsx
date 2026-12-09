import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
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
  Connection,
  PublicKey,
  Transaction,
  VersionedTransaction,
} from '@solana/web3.js';
import type { SendTransactionOptions } from '@solana/wallet-adapter-base';
import bs58 from 'bs58';
import type { SolanaSignerLike } from '../lib/atomicBuyAndMint';
import { linkVerifiedWalletToUser } from '../lib/firestoreLedger';
import {
  buildRpcStatusFromCustomUrl,
  fetchWalletCoreAssets,
  fetchWalletSolBalance,
  probeHeliusProxy,
  type RpcStatusInfo,
} from '../lib/heliusClient';
import { buildSiwsStatement, verifyWalletMessageSignature } from '../lib/lazyMintVoucher';
import { DEFAULT_MAINNET_RPC_URL } from '../lib/solanaConfig';
import {
  connectLedgerSolana,
  connectTrezorSolana,
  signMessageWithLedger,
  signMessageWithTrezor,
  signTransactionWithLedger,
  signTransactionWithTrezor,
} from '../lib/solanaHardwareSigners';
import {
  createEncryptedLocalVault,
  deleteEncryptedLocalVault,
  getStoredVaultSummary,
  getUnlockedLocalVaultIdentity,
  importEncryptedLocalVault,
  lockLocalVault,
  signMessageWithLocalVault,
  signTransactionWithLocalVault,
  unlockEncryptedLocalVault,
  type LocalVaultSummary,
} from '../lib/solanaLocalVault';
import {
  classifyConnectedWallet,
  detectWalletCapabilities,
  ensureMwaRegistered,
  probeAuthorizedUsbHardware,
  type DetectedUsbHardwareDevice,
} from '../lib/solanaWalletDiscovery';
import type {
  AtomicEventEntry,
  WalletCapabilities,
  WalletCoreAsset,
  WalletTypeInfo,
} from '../types/marketplace';
import { WalletConnectModal } from './WalletConnectModal';

type CustomWalletSession =
  | {
      kind: 'hardware-ledger' | 'hardware-trezor';
      publicKey: PublicKey;
      deviceModel: string;
      derivationPath: string;
      accountIndex: number;
    }
  | {
      kind: 'local-vault';
      publicKey: PublicKey;
      derivationPath?: string;
      passkeyProtected: boolean;
    };

export type HardwareBridgeVendor = 'ledger' | 'trezor' | null;

interface SolanaSessionContextValue {
  rpcStatus: RpcStatusInfo;
  connected: boolean;
  publicKey: PublicKey | null;
  activeWalletLabel: string | undefined;
  walletTypeInfo: WalletTypeInfo | null;
  signer: SolanaSignerLike;
  solBalance: number | null;
  balanceLoading: boolean;
  coreAssets: WalletCoreAsset[];
  assetsLoading: boolean;
  dasSupported: boolean;
  siwsVerifiedAddress: string | null;
  siwsVerifying: boolean;
  capabilities: WalletCapabilities;
  usbHardwareDevices: DetectedUsbHardwareDevice[];
  vaultSummary: LocalVaultSummary;
  hardwareBridgeVendor: HardwareBridgeVendor;
  setHardwareBridgeVendor: (vendor: HardwareBridgeVendor) => void;
  connectLedgerUsb: (accountIndex?: number) => Promise<void>;
  connectTrezorDevice: (accountIndex?: number) => Promise<void>;
  createAndConnectLocalVault: (params: {
    passphrase: string;
    enablePasskey?: boolean;
  }) => Promise<{ mnemonic: string; address: string; derivationPath: string }>;
  importAndConnectLocalVault: (params: {
    secretInput: string;
    passphrase: string;
    enablePasskey?: boolean;
  }) => Promise<{ address: string }>;
  unlockAndConnectLocalVault: (passphrase: string) => Promise<{ address: string }>;
  lockVaultSession: () => void;
  deleteVaultPermanent: () => Promise<void>;
  disconnectActiveWallet: () => Promise<void>;
  refreshDiscovery: () => Promise<void>;
  walletModalOpen: boolean;
  setWalletModalOpen: (open: boolean) => void;
  walletPromptContext: { title?: string; message?: string } | null;
  openWalletModal: (context?: { title?: string; message?: string }) => void;
  closeWalletModal: () => void;
  setCustomHeliusRpc: (url: string) => void;
  resetHeliusRpc: () => Promise<void>;
  refreshWalletData: () => Promise<void>;
  verifyWalletOwnership: (
    onAtomicEvent?: (event: AtomicEventEntry) => void
  ) => Promise<boolean>;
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
  const extensionWallet = useWallet();

  const [customSession, setCustomSession] = useState<CustomWalletSession | null>(null);
  const [bridgeByAdapterKey, setBridgeByAdapterKey] = useState<
    Record<string, HardwareBridgeVendor>
  >({});

  const [capabilities, setCapabilities] = useState<WalletCapabilities>(() =>
    detectWalletCapabilities()
  );
  const [usbHardwareDevices, setUsbHardwareDevices] = useState<DetectedUsbHardwareDevice[]>(
    []
  );
  const [vaultSummary, setVaultSummary] = useState<LocalVaultSummary>({
    exists: false,
    publicKeyBase58: null,
    passkeyProtected: false,
  });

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
    message?: string;
  } | null>(null);

  const refreshDiscovery = useCallback(async () => {
    setCapabilities(detectWalletCapabilities());
    const [usb, vault] = await Promise.all([
      probeAuthorizedUsbHardware(),
      getStoredVaultSummary(),
    ]);
    setUsbHardwareDevices(usb);
    setVaultSummary(vault);
  }, []);

  useEffect(() => {
    ensureMwaRegistered();
    void refreshDiscovery();
  }, [refreshDiscovery]);

  // If browser extension or MWA connects while a custom hardware/vault session was active,
  // defer to the newly connected Wallet Standard adapter and wipe unlocked local seed state.
  useEffect(() => {
    if (extensionWallet.connected && extensionWallet.publicKey) {
      setCustomSession((prev) => {
        if (!prev) return prev;
        if (prev.kind === 'local-vault') {
          lockLocalVault();
        }
        return null;
      });
    }
  }, [extensionWallet.connected, extensionWallet.publicKey]);

  const activePublicKey = useMemo(
    () => (customSession ? customSession.publicKey : extensionWallet.publicKey),
    [customSession, extensionWallet.publicKey]
  );
  const activeConnected = useMemo(
    () => (customSession ? true : extensionWallet.connected),
    [customSession, extensionWallet.connected]
  );

  const extensionAdapterKey = useMemo(() => {
    if (customSession || !extensionWallet.wallet || !extensionWallet.publicKey) return '';
    return `${extensionWallet.wallet.adapter.name}:${extensionWallet.publicKey.toBase58()}`;
  }, [customSession, extensionWallet.wallet, extensionWallet.publicKey]);

  const hardwareBridgeVendor: HardwareBridgeVendor = extensionAdapterKey
    ? (bridgeByAdapterKey[extensionAdapterKey] ?? null)
    : null;

  const setHardwareBridgeVendor = useCallback(
    (vendor: HardwareBridgeVendor) => {
      if (!extensionAdapterKey) return;
      setBridgeByAdapterKey((prev) => ({
        ...prev,
        [extensionAdapterKey]: vendor,
      }));
    },
    [extensionAdapterKey]
  );

  const walletTypeInfo = useMemo<WalletTypeInfo | null>(() => {
    if (!activeConnected || !activePublicKey) return null;
    if (customSession) {
      if (customSession.kind === 'local-vault') {
        return classifyConnectedWallet({
          kind: 'local-vault',
          derivationPath: customSession.derivationPath,
          passkeyProtected: customSession.passkeyProtected,
          capabilities,
        });
      }
      return classifyConnectedWallet({
        kind: customSession.kind,
        deviceModel: customSession.deviceModel,
        derivationPath: customSession.derivationPath,
        capabilities,
        usbHardwareDevices,
      });
    }

    return classifyConnectedWallet({
      kind: 'extension',
      adapterName: extensionWallet.wallet?.adapter.name,
      hardwareBridgeVendor,
      capabilities,
      usbHardwareDevices,
    });
  }, [
    activeConnected,
    activePublicKey,
    customSession,
    extensionWallet.wallet?.adapter.name,
    hardwareBridgeVendor,
    capabilities,
    usbHardwareDevices,
  ]);

  const activeWalletLabel = useMemo(() => {
    if (!activeConnected) return undefined;
    if (customSession) {
      return customSession.kind === 'local-vault'
        ? 'Local Vault'
        : customSession.kind === 'hardware-trezor'
          ? 'Trezor'
          : customSession.deviceModel;
    }
    if (walletTypeInfo?.channel === 'hardware-extension-bridge') {
      return walletTypeInfo.shortTag;
    }
    return extensionWallet.wallet?.adapter.name;
  }, [activeConnected, customSession, walletTypeInfo, extensionWallet.wallet?.adapter.name]);

  const signer = useMemo<SolanaSignerLike>(() => {
    if (!customSession) {
      return {
        publicKey: extensionWallet.publicKey,
        connected: extensionWallet.connected,
        signTransaction: extensionWallet.signTransaction,
        signAllTransactions: extensionWallet.signAllTransactions,
        signMessage: extensionWallet.signMessage,
        sendTransaction: extensionWallet.sendTransaction,
      };
    }

    const signSingle = async <T extends Transaction | VersionedTransaction>(tx: T): Promise<T> => {
      if (customSession.kind === 'hardware-ledger') {
        return await signTransactionWithLedger(
          tx,
          customSession.accountIndex,
          customSession.publicKey
        );
      }
      if (customSession.kind === 'hardware-trezor') {
        return await signTransactionWithTrezor(
          tx,
          customSession.accountIndex,
          customSession.publicKey
        );
      }
      return await signTransactionWithLocalVault(tx);
    };

    const signMany = async <T extends Transaction | VersionedTransaction>(
      txs: T[]
    ): Promise<T[]> => {
      const signed: T[] = [];
      for (const tx of txs) {
        signed.push(await signSingle(tx));
      }
      return signed;
    };

    const signMsg = async (msgBytes: Uint8Array): Promise<Uint8Array> => {
      if (customSession.kind === 'hardware-ledger') {
        return await signMessageWithLedger(msgBytes, customSession.accountIndex);
      }
      if (customSession.kind === 'hardware-trezor') {
        return await signMessageWithTrezor(msgBytes, customSession.accountIndex);
      }
      return await signMessageWithLocalVault(msgBytes);
    };

    const sendTx = async (
      tx: Transaction | VersionedTransaction,
      conn: Connection,
      options?: SendTransactionOptions
    ): Promise<string> => {
      const signed = await signSingle(tx);
      return await conn.sendRawTransaction(signed.serialize(), {
        skipPreflight: options?.skipPreflight ?? false,
        maxRetries: options?.maxRetries ?? 3,
      });
    };

    return {
      publicKey: customSession.publicKey,
      connected: true,
      signTransaction: signSingle,
      signAllTransactions: signMany,
      signMessage: signMsg,
      sendTransaction: sendTx,
    };
  }, [
    customSession,
    extensionWallet.publicKey,
    extensionWallet.connected,
    extensionWallet.signTransaction,
    extensionWallet.signAllTransactions,
    extensionWallet.signMessage,
    extensionWallet.sendTransaction,
  ]);

  const openWalletModal = useCallback(
    (context?: { title?: string; message?: string }) => {
      setWalletPromptContext(context || null);
      setWalletModalOpen(true);
      void refreshDiscovery();
    },
    [refreshDiscovery]
  );

  const closeWalletModal = useCallback(() => {
    setWalletModalOpen(false);
    setWalletPromptContext(null);
  }, []);

  const connectLedgerUsb = useCallback(
    async (accountIndex = 0) => {
      if (extensionWallet.connected) {
        await extensionWallet.disconnect().catch(() => undefined);
      }
      lockLocalVault();
      const hw = await connectLedgerSolana(accountIndex);
      setCustomSession({
        kind: 'hardware-ledger',
        publicKey: hw.publicKey,
        deviceModel: hw.deviceModel,
        derivationPath: hw.derivationPath,
        accountIndex: hw.accountIndex,
      });
      await refreshDiscovery();
    },
    [extensionWallet, refreshDiscovery]
  );

  const connectTrezorDevice = useCallback(
    async (accountIndex = 0) => {
      if (extensionWallet.connected) {
        await extensionWallet.disconnect().catch(() => undefined);
      }
      lockLocalVault();
      const hw = await connectTrezorSolana(accountIndex);
      setCustomSession({
        kind: 'hardware-trezor',
        publicKey: hw.publicKey,
        deviceModel: hw.deviceModel,
        derivationPath: hw.derivationPath,
        accountIndex: hw.accountIndex,
      });
      await refreshDiscovery();
    },
    [extensionWallet, refreshDiscovery]
  );

  const createAndConnectLocalVault = useCallback(
    async (params: { passphrase: string; enablePasskey?: boolean }) => {
      if (extensionWallet.connected) {
        await extensionWallet.disconnect().catch(() => undefined);
      }
      const res = await createEncryptedLocalVault(params);
      setCustomSession({
        kind: 'local-vault',
        publicKey: res.publicKey,
        derivationPath: res.derivationPath,
        passkeyProtected: res.passkeyProtected,
      });
      await refreshDiscovery();
      return {
        mnemonic: res.mnemonic,
        address: res.publicKey.toBase58(),
        derivationPath: res.derivationPath,
      };
    },
    [extensionWallet, refreshDiscovery]
  );

  const importAndConnectLocalVault = useCallback(
    async (params: {
      secretInput: string;
      passphrase: string;
      enablePasskey?: boolean;
    }) => {
      if (extensionWallet.connected) {
        await extensionWallet.disconnect().catch(() => undefined);
      }
      const res = await importEncryptedLocalVault(params);
      setCustomSession({
        kind: 'local-vault',
        publicKey: res.publicKey,
        derivationPath: res.derivationPath,
        passkeyProtected: res.passkeyProtected,
      });
      await refreshDiscovery();
      return { address: res.publicKey.toBase58() };
    },
    [extensionWallet, refreshDiscovery]
  );

  const unlockAndConnectLocalVault = useCallback(
    async (passphrase: string) => {
      if (extensionWallet.connected) {
        await extensionWallet.disconnect().catch(() => undefined);
      }
      const res = await unlockEncryptedLocalVault(passphrase);
      setCustomSession({
        kind: 'local-vault',
        publicKey: res.publicKey,
        derivationPath: res.derivationPath,
        passkeyProtected: res.passkeyProtected,
      });
      await refreshDiscovery();
      return { address: res.publicKey.toBase58() };
    },
    [extensionWallet, refreshDiscovery]
  );

  const lockVaultSession = useCallback(() => {
    lockLocalVault();
    setCustomSession((prev) => (prev?.kind === 'local-vault' ? null : prev));
  }, []);

  const deleteVaultPermanent = useCallback(async () => {
    await deleteEncryptedLocalVault();
    setCustomSession((prev) => (prev?.kind === 'local-vault' ? null : prev));
    await refreshDiscovery();
  }, [refreshDiscovery]);

  const disconnectActiveWallet = useCallback(async () => {
    lockLocalVault();
    setCustomSession(null);
    if (extensionWallet.connected) {
      await extensionWallet.disconnect().catch(() => undefined);
    }
  }, [extensionWallet]);

  // Keep local vault identity re-synced if unlocked already inside same window
  useEffect(() => {
    const unlocked = getUnlockedLocalVaultIdentity();
    if (!unlocked && customSession?.kind === 'local-vault') {
      setCustomSession(null);
    }
  }, [customSession?.kind]);

  const refreshWalletData = useCallback(async () => {
    if (!activePublicKey || !activeConnected) {
      setSolBalance((prev) => (prev === null ? prev : null));
      setCoreAssets((prev) => (prev.length === 0 ? prev : []));
      return;
    }

    const address = activePublicKey.toBase58();
    setBalanceLoading(true);
    setAssetsLoading(true);

    try {
      const [bal, dasRes] = await Promise.all([
        fetchWalletSolBalance(connection, activePublicKey).catch(() => null),
        fetchWalletCoreAssets(rpcStatus.endpoint, address),
      ]);
      setSolBalance(bal);
      setCoreAssets(dasRes.assets);
      setDasSupported(dasRes.dasSupported);
    } finally {
      setBalanceLoading(false);
      setAssetsLoading(false);
    }
  }, [connection, activeConnected, activePublicKey, rpcStatus.endpoint]);

  useEffect(() => {
    if (!activeConnected || !activePublicKey) {
      setSolBalance((prev) => (prev === null ? prev : null));
      setCoreAssets((prev) => (prev.length === 0 ? prev : []));
      setSiwsVerifiedAddress((prev) => (prev === null ? prev : null));
      return;
    }
    void refreshWalletData();
  }, [activeConnected, activePublicKey, refreshWalletData]);

  const verifyWalletOwnership = useCallback(
    async (onAtomicEvent?: (event: AtomicEventEntry) => void): Promise<boolean> => {
      if (!activePublicKey) {
        throw new Error('Connect a Solana wallet first.');
      }

      setSiwsVerifying(true);
      const address = activePublicKey.toBase58();
      const eventId = `ev-verify-${Date.now()}`;
      const emit = (stage: AtomicEventEntry['stage'], detail: string) => {
        onAtomicEvent?.({
          id: eventId,
          kind: 'SIWS_VERIFY',
          stage,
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

        const adapterWithFeatures = !customSession
          ? (extensionWallet.wallet?.adapter as unknown as {
              features?: Record<string, unknown>;
              signIn?: (input: Record<string, unknown>) => Promise<{
                signedMessage: Uint8Array;
                signature: Uint8Array;
              }>;
            })
          : undefined;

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
            statement: 'Verify wallet ownership on Mint Market.',
            uri: typeof window !== 'undefined' ? window.location.origin : 'https://mintmarket.org',
            version: '1',
            chainId: 'mainnet',
            nonce,
          });
          sigBase58 = bs58.encode(out.signature);
          const msgText = new TextDecoder().decode(out.signedMessage);
          verified = await verifyWalletMessageSignature(address, msgText, sigBase58);
        } else if (signer.signMessage) {
          const statement = buildSiwsStatement({ domain, address, nonce });
          const rawSig = await signer.signMessage(new TextEncoder().encode(statement));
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
    [activePublicKey, customSession, extensionWallet.wallet, signer]
  );

  const value = useMemo<SolanaSessionContextValue>(
    () => ({
      rpcStatus,
      connected: activeConnected,
      publicKey: activePublicKey,
      activeWalletLabel,
      walletTypeInfo,
      signer,
      solBalance,
      balanceLoading,
      coreAssets,
      assetsLoading,
      dasSupported,
      siwsVerifiedAddress,
      siwsVerifying,
      capabilities,
      usbHardwareDevices,
      vaultSummary,
      hardwareBridgeVendor,
      setHardwareBridgeVendor,
      connectLedgerUsb,
      connectTrezorDevice,
      createAndConnectLocalVault,
      importAndConnectLocalVault,
      unlockAndConnectLocalVault,
      lockVaultSession,
      deleteVaultPermanent,
      disconnectActiveWallet,
      refreshDiscovery,
      walletModalOpen,
      setWalletModalOpen,
      walletPromptContext,
      openWalletModal,
      closeWalletModal,
      setCustomHeliusRpc: onSetCustomRpc,
      resetHeliusRpc: onResetRpc,
      refreshWalletData,
      verifyWalletOwnership,
    }),
    [
      rpcStatus,
      activeConnected,
      activePublicKey,
      activeWalletLabel,
      walletTypeInfo,
      signer,
      solBalance,
      balanceLoading,
      coreAssets,
      assetsLoading,
      dasSupported,
      siwsVerifiedAddress,
      siwsVerifying,
      capabilities,
      usbHardwareDevices,
      vaultSummary,
      hardwareBridgeVendor,
      setHardwareBridgeVendor,
      connectLedgerUsb,
      connectTrezorDevice,
      createAndConnectLocalVault,
      importAndConnectLocalVault,
      unlockAndConnectLocalVault,
      lockVaultSession,
      deleteVaultPermanent,
      disconnectActiveWallet,
      refreshDiscovery,
      walletModalOpen,
      walletPromptContext,
      openWalletModal,
      closeWalletModal,
      onSetCustomRpc,
      onResetRpc,
      refreshWalletData,
      verifyWalletOwnership,
    ]
  );

  return (
    <SolanaSessionContext.Provider value={value}>
      {children}
      <WalletConnectModal
        open={walletModalOpen}
        onClose={closeWalletModal}
        contextTitle={walletPromptContext?.title}
        contextMessage={walletPromptContext?.message}
      />
    </SolanaSessionContext.Provider>
  );
}

interface SolanaWalletProviderProps {
  children: ReactNode;
}

/**
 * Initializes live Solana Mainnet-Beta RPC (Helius Proxy / Direct) and
 * multi-channel Solana wallet discovery (Extensions, MWA, Hardware USB, Encrypted Local Vault).
 */
const STATIC_CONNECTION_CONFIG = { commitment: 'confirmed' as const };

export function SolanaWalletProvider({ children }: SolanaWalletProviderProps) {
  const [rpcStatus, setRpcStatus] = useState<RpcStatusInfo>({
    endpoint: DEFAULT_MAINNET_RPC_URL,
    mode: 'mainnet-fallback',
    label: 'Public Mainnet-Beta RPC',
    heliusActive: false,
  });

  useEffect(() => {
    let active = true;
    void probeHeliusProxy().then((detected) => {
      if (active) setRpcStatus(detected);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleSetCustomRpc = useCallback((url: string) => {
    setRpcStatus(buildRpcStatusFromCustomUrl(url));
  }, []);

  const handleResetRpc = useCallback(async () => {
    const detected = await probeHeliusProxy();
    setRpcStatus(detected);
  }, []);

  const wallets = useMemo(() => [], []);

  return (
    <ConnectionProvider endpoint={rpcStatus.endpoint} config={STATIC_CONNECTION_CONFIG}>
      <WalletProvider wallets={wallets} autoConnect>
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
