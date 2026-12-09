import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { Provider as SpectrumProvider, lightTheme } from '@adobe/react-spectrum';
import { useWallet } from '@solana/wallet-adapter-react';
import { auth, logOut, onAuthStateChanged, type User } from './lib/firebaseClient';
import {
  cancelAndPurgeListing,
  fetchCreatorListings,
  fetchPersistedListingsAndEvents,
  persistAtomicEvent,
} from './lib/firestoreLedger';
import { PorscheDesignSystemProvider } from '@porsche-design-system/components-react';
import { ThemeProvider as PrimerThemeProvider } from '@primer/react';
import './lib/materialWeb';
import { AtomicCheckoutDialog } from './components/AtomicCheckoutDialog';
import { SolanaWalletProvider, useSolanaSession } from './components/SolanaWalletProvider';
import { TopNavBar } from './components/TopNavBar';
import { HomeView } from './components/HomeView';
import { DocsView } from './components/DocsView';
import { MintMarketView } from './components/MintMarketView';
import { MintMachineView } from './components/MintMachineView';
import { PortfolioView } from './components/PortfolioView';
import { QuickLookDialog } from './components/QuickLookDialog';
import { SignInDialog } from './components/SignInDialog';
import { SiteFooter } from './components/SiteFooter';
import {
  INITIAL_ACTIVITY,
  INITIAL_EDITIONS,
  INITIAL_HOLDINGS,
} from './data/marketplaceData';
import { MIN_LISTING_PRICE_SOL } from './lib/solanaConfig';
import type {
  ActivityEntry,
  AtomicEventEntry,
  MarketplaceEdition,
  MintStudioConfig,
  NavTabId,
  NftType,
} from './types/marketplace';
import { formatSol, isUserMarketListing } from './utils/marketplaceLogic';

const DEFAULT_STUDIO_CONFIG: MintStudioConfig = {
  name: '',
  craftedBy: '',
  nftType: 'Art',
  sidenote: '',
  protocol: 'solana',
  beneficiaryAddress: '',
  priceSol: MIN_LISTING_PRICE_SOL,
  publishMode: 'mintmarket-listing',
  symbol: 'MM1',
  externalUrl: '',
  customTraits: [],
  uploadedMedia: null,
};

function MarketplaceShell() {
  const { connected, publicKey } = useWallet();
  const { walletModalOpen, openWalletModal, closeWalletModal } = useSolanaSession();

  const [activeTab, setActiveTab] = useState<NavTabId>('home');
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isSignedIn, setIsSignedIn] = useState(false);
  const [userName, setUserName] = useState('collector.atelier');
  const [signInModalOpen, setSignInModalOpen] = useState(false);

  const [editions, setEditions] = useState<MarketplaceEdition[]>(INITIAL_EDITIONS);
  const [holdings, setHoldings] = useState<MarketplaceEdition[]>(INITIAL_HOLDINGS);
  const [activity, setActivity] = useState<ActivityEntry[]>(INITIAL_ACTIVITY);
  const [, setAtomicEvents] = useState<AtomicEventEntry[]>([]);
  const [studioConfig, setStudioConfig] = useState<MintStudioConfig>(DEFAULT_STUDIO_CONFIG);
  const [quickLookEdition, setQuickLookEdition] = useState<MarketplaceEdition | null>(null);
  const [checkoutEdition, setCheckoutEdition] = useState<MarketplaceEdition | null>(null);
  const [pendingBuyEdition, setPendingBuyEdition] = useState<MarketplaceEdition | null>(null);
  const [marketCategoryFilter, setMarketCategoryFilter] = useState<NftType | null>(null);
  const [requestedDocPageId, setRequestedDocPageId] = useState<string | null>(null);

  const handleSelectTab = useCallback((tab: NavTabId) => {
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleOpenDoc = useCallback((pageId: string) => {
    setRequestedDocPageId(pageId);
    setActiveTab('docs');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleConsumeRequestedDoc = useCallback(() => {
    setRequestedDocPageId(null);
  }, []);

  const handleJumpToCategory = useCallback((nftType: NftType) => {
    setMarketCategoryFilter(nftType);
    setActiveTab('mint-market');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleConsumeInitialCategory = useCallback(() => {
    setMarketCategoryFilter(null);
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
      if (user) {
        setIsSignedIn(true);
        setUserName(user.displayName || user.email?.split('@')[0] || 'Collector');
      } else {
        setIsSignedIn(false);
        setUserName('collector.atelier');
      }
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    let active = true;
    void fetchPersistedListingsAndEvents().then(({ listings, events }) => {
      if (!active) return;
      if (listings.length > 0) {
        const validListings = listings.filter((item) => item.priceSol >= MIN_LISTING_PRICE_SOL);
        if (validListings.length > 0) {
          setEditions((prev) => {
            const seen = new Set(validListings.map((l) => l.id));
            return [...validListings, ...prev.filter((item) => !seen.has(item.id))];
          });
        }
      }
      if (events.length > 0) {
        setAtomicEvents((prev) => {
          const seen = new Set(events.map((e) => e.id));
          return [...events, ...prev.filter((e) => !seen.has(e.id))];
        });
      }
    });

    if (currentUser?.uid) {
      void fetchCreatorListings(currentUser.uid).then((mine) => {
        if (!active || mine.length === 0) return;
        setEditions((prev) => {
          const seen = new Set(mine.map((l) => l.id));
          return [...mine, ...prev.filter((item) => !seen.has(item.id))];
        });
      });
    }

    return () => {
      active = false;
    };
  }, [currentUser?.uid]);

  const ownedIds = useMemo(() => new Set(holdings.map((h) => h.id)), [holdings]);
  const creatorListings = useMemo(() => {
    if (!currentUser) return [];
    return editions.filter((item) => isUserMarketListing(item, currentUser.uid));
  }, [editions, currentUser]);

  // Auto-resume queued purchase intent once user finishes connecting their Solana wallet
  const pubkeyStr = publicKey ? publicKey.toBase58() : null;
  useEffect(() => {
    if (!pendingBuyEdition) return;

    if (connected && pubkeyStr) {
      const target = pendingBuyEdition;
      setPendingBuyEdition(null);
      closeWalletModal();

      const isMinted = target.status === 'minted' || Boolean(target.mintedAssetAddress);
      if (ownedIds.has(target.id) || isMinted || target.beneficiaryAddress === pubkeyStr) {
        setQuickLookEdition(target);
      } else {
        setCheckoutEdition(target);
      }
      return;
    }

    if (!walletModalOpen && !connected) {
      setPendingBuyEdition(null);
    }
  }, [connected, pubkeyStr, walletModalOpen, pendingBuyEdition, ownedIds, closeWalletModal]);

  const handleAuthClick = useCallback(async () => {
    if (isSignedIn) {
      await logOut();
    } else {
      setSignInModalOpen(true);
    }
  }, [isSignedIn]);

  const handleAuthSuccess = useCallback((user: User) => {
    setCurrentUser(user);
    setIsSignedIn(true);
    setUserName(user.displayName || user.email?.split('@')[0] || 'Collector');
    setSignInModalOpen(false);
  }, []);

  const handleAtomicEvent = useCallback((event: AtomicEventEntry) => {
    setAtomicEvents((prev) => {
      const idx = prev.findIndex((item) => item.id === event.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = event;
        return next;
      }
      return [event, ...prev].slice(0, 60);
    });
    void persistAtomicEvent(event);
  }, []);

  const handleRequestAtomicBuy = useCallback(
    (edition: MarketplaceEdition) => {
      setQuickLookEdition(null);

      if (!connected || !publicKey) {
        setPendingBuyEdition(edition);
        openWalletModal({
          title: 'Connect Wallet to Collect',
          message: `Connect your Solana wallet to collect "${edition.title}" (${edition.code}) for ${formatSol(edition.priceSol, 2)}.`,
        });
        return;
      }

      if (edition.beneficiaryAddress === publicKey.toBase58()) {
        setQuickLookEdition(edition);
        return;
      }

      setPendingBuyEdition(null);
      setCheckoutEdition(edition);
    },
    [connected, publicKey, openWalletModal]
  );

  const handleAtomicSettled = useCallback(
    (
      edition: MarketplaceEdition,
      result: {
        txSignature: string;
        assetAddress: string;
        buyerPubkey: string;
        purgedAtIso?: string;
        permanentMetadataUri?: string;
        originPointerMemo?: string;
      }
    ) => {
      const settledEdition: MarketplaceEdition = {
        ...edition,
        listingMode: 'on-chain',
        status: 'minted',
        storageState: 'purged_sold',
        purgedAtIso: result.purgedAtIso ?? new Date().toISOString(),
        permanentMetadataUri: result.permanentMetadataUri ?? edition.permanentMetadataUri,
        originPointerMemo: result.originPointerMemo ?? edition.originPointerMemo,
        mintTxSignature: result.txSignature,
        mintedAssetAddress: result.assetAddress,
        buyerPubkey: result.buyerPubkey,
      };

      setEditions((prev) =>
        prev.map((item) => (item.id === edition.id ? settledEdition : item))
      );
      setHoldings((prev) => [
        settledEdition,
        ...prev.filter((item) => item.id !== settledEdition.id),
      ]);
      setActivity((prev) => [
        {
          id: `act-${Date.now()}`,
          action: 'Acquired',
          editionTitle: edition.title,
          editionCode: edition.code,
          amountSol: edition.priceSol,
          txSignature: result.txSignature,
          assetAddress: result.assetAddress,
          timestampLabel: 'Just now',
        },
        ...prev,
      ]);
    },
    []
  );

  const handleCancelListing = useCallback(
    async (edition: MarketplaceEdition) => {
      const res = await cancelAndPurgeListing(edition);
      setEditions((prev) =>
        prev.map((item) =>
          item.id === edition.id
            ? {
                ...item,
                status: 'cancelled',
                storageState: 'purged_cancelled',
                purgedAtIso: res.purgedAtIso,
              }
            : item
        )
      );
      setActivity((prev) => [
        {
          id: `act-cancel-${Date.now()}`,
          action: 'Cancelled',
          editionTitle: edition.title,
          editionCode: edition.code,
          amountSol: edition.priceSol,
          timestampLabel: 'Just now',
        },
        ...prev,
      ]);
      handleAtomicEvent({
        id: `ev-cancel-${Date.now()}`,
        kind: 'CANCEL_LISTING',
        stage: 'committed',
        editionTitle: edition.title,
        editionCode: edition.code,
        amountSol: edition.priceSol,
        lamports: Math.round(edition.priceSol * 1_000_000_000),
        walletAddress: edition.creatorPubkey ?? edition.beneficiaryAddress,
        detail: `Cancelled listing ${edition.code}.`,
        timestampIso: res.purgedAtIso,
        timestampLabel: 'Just now',
      });
    },
    [handleAtomicEvent]
  );

  const handleLazyListed = useCallback((newEdition: MarketplaceEdition) => {
    setEditions((prev) => [newEdition, ...prev]);
    setActivity((prev) => [
      {
        id: `act-list-${Date.now()}`,
        action: 'Listed',
        editionTitle: newEdition.title,
        editionCode: newEdition.code,
        amountSol: newEdition.priceSol,
        timestampLabel: 'Just now',
      },
      ...prev,
    ]);
  }, []);

  const handleSelfMinted = useCallback(
    (
      newEdition: MarketplaceEdition,
      result: { txSignature: string; assetAddress: string }
    ) => {
      setHoldings((prev) => [newEdition, ...prev]);
      setActivity((prev) => [
        {
          id: `act-mint-${Date.now()}`,
          action: 'Minted',
          editionTitle: newEdition.title,
          editionCode: newEdition.code,
          amountSol: newEdition.priceSol,
          txSignature: result.txSignature,
          assetAddress: result.assetAddress,
          timestampLabel: 'Just now',
        },
        ...prev,
      ]);
    },
    []
  );

  return (
    <PrimerThemeProvider colorMode="light" dayScheme="light">
      <SpectrumProvider
        theme={lightTheme}
        colorScheme="light"
        UNSAFE_className="spectrum-transparent-provider"
        UNSAFE_style={{ background: 'transparent', minHeight: '100vh' }}
      >
        <div className="mm-canvas-backdrop min-h-screen flex flex-col">
          <div
            className="relative z-10 flex-1 flex flex-col"
            style={{ paddingTop: 'var(--mm-nav-clearance, 4.5rem)' }}
          >
            <TopNavBar
              activeTab={activeTab}
              onSelectTab={handleSelectTab}
              isSignedIn={isSignedIn}
              userName={userName}
              onAuthClick={handleAuthClick}
            />

            <main className="flex-1">
              <AnimatePresence mode="wait">
                <motion.div
                  key={activeTab}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                >
                  {activeTab === 'home' && (
                    <HomeView
                      editions={editions}
                      onNavigate={handleSelectTab}
                      onJumpToCategory={handleJumpToCategory}
                      onInspectEdition={setQuickLookEdition}
                    />
                  )}

                  {activeTab === 'docs' && (
                    <DocsView
                      requestedPageId={requestedDocPageId}
                      onConsumeRequestedPage={handleConsumeRequestedDoc}
                    />
                  )}

                  {activeTab === 'mint-market' && (
                    <MintMarketView
                      editions={editions}
                      ownedIds={ownedIds}
                      initialCategory={marketCategoryFilter}
                      onConsumeInitialCategory={handleConsumeInitialCategory}
                      onInspectEdition={setQuickLookEdition}
                      onRequestAtomicBuy={handleRequestAtomicBuy}
                      onAtomicEvent={handleAtomicEvent}
                    />
                  )}

                  {activeTab === 'mint-machine' && (
                    <MintMachineView
                      config={studioConfig}
                      onChangeConfig={setStudioConfig}
                      onLazyListed={handleLazyListed}
                      onSelfMinted={handleSelfMinted}
                      nextSequenceNumber={editions.length + 1}
                      onNavigate={handleSelectTab}
                      onAtomicEvent={handleAtomicEvent}
                      isSignedIn={isSignedIn}
                      onRequireSignIn={() => setSignInModalOpen(true)}
                    />
                  )}

                  {activeTab === 'portfolio' && (
                    <PortfolioView
                      currentUser={currentUser}
                      creatorListings={creatorListings}
                      onInspectEdition={setQuickLookEdition}
                      onNavigate={handleSelectTab}
                      onCancelListing={handleCancelListing}
                      onRequireSignIn={() => setSignInModalOpen(true)}
                    />
                  )}
                </motion.div>
              </AnimatePresence>
            </main>

            <SiteFooter onOpenDoc={handleOpenDoc} />
          </div>

          <QuickLookDialog
            edition={quickLookEdition}
            isOwned={quickLookEdition ? ownedIds.has(quickLookEdition.id) : false}
            onClose={() => setQuickLookEdition(null)}
            onAcquire={handleRequestAtomicBuy}
          />

          <AtomicCheckoutDialog
            edition={checkoutEdition}
            onClose={() => setCheckoutEdition(null)}
            onSettled={handleAtomicSettled}
            onAtomicEvent={handleAtomicEvent}
          />

          <SignInDialog
            open={signInModalOpen}
            onClose={() => setSignInModalOpen(false)}
            onSuccess={handleAuthSuccess}
          />
        </div>
      </SpectrumProvider>
    </PrimerThemeProvider>
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <PorscheDesignSystemProvider>
        <SolanaWalletProvider>
          <MarketplaceShell />
        </SolanaWalletProvider>
      </PorscheDesignSystemProvider>
    </MotionConfig>
  );
}
