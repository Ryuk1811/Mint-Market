import { useCallback, useEffect, useMemo, useState } from 'react';
import { Provider as SpectrumProvider, lightTheme } from '@adobe/react-spectrum';
import { auth, logOut, onAuthStateChanged, type User } from './lib/firebaseClient';
import { fetchPersistedListingsAndEvents, persistAtomicEvent } from './lib/firestoreLedger';
import { PorscheDesignSystemProvider } from '@porsche-design-system/components-react';
import { ThemeProvider as PrimerThemeProvider } from '@primer/react';
import './lib/materialWeb';
import { AtomicCheckoutDialog } from './components/AtomicCheckoutDialog';
import { SolanaWalletProvider } from './components/SolanaWalletProvider';
import { TopNavBar } from './components/TopNavBar';
import { HomeView } from './components/HomeView';
import { DocsView } from './components/DocsView';
import { MintMarketView } from './components/MintMarketView';
import { MintMachineView } from './components/MintMachineView';
import { DashboardView } from './components/DashboardView';
import { QuickLookDialog } from './components/QuickLookDialog';
import { SignInDialog } from './components/SignInDialog';
import {
  INITIAL_ACTIVITY,
  INITIAL_EDITIONS,
  INITIAL_HOLDINGS,
} from './data/marketplaceData';
import type {
  ActivityEntry,
  AtomicEventEntry,
  MarketplaceEdition,
  MintStudioConfig,
  NavTabId,
} from './types/marketplace';

const DEFAULT_STUDIO_CONFIG: MintStudioConfig = {
  title: 'Lucent Mint Study #01',
  series: 'Refraction',
  finish: 'Frosted Mint',
  supplyCap: 25,
  refractionDepth: 75,
  baseRateSol: 0.85,
  royaltyBps: 500,
  publishMode: 'lazy-list',
  notes: '',
};

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTabId>('home');
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isSignedIn, setIsSignedIn] = useState(false);
  const [userName, setUserName] = useState('collector.atelier');
  const [signInModalOpen, setSignInModalOpen] = useState(false);

  const [editions, setEditions] = useState<MarketplaceEdition[]>(INITIAL_EDITIONS);
  const [holdings, setHoldings] = useState<MarketplaceEdition[]>(INITIAL_HOLDINGS);
  const [activity, setActivity] = useState<ActivityEntry[]>(INITIAL_ACTIVITY);
  const [atomicEvents, setAtomicEvents] = useState<AtomicEventEntry[]>([]);
  const [studioConfig, setStudioConfig] = useState<MintStudioConfig>(DEFAULT_STUDIO_CONFIG);
  const [quickLookEdition, setQuickLookEdition] = useState<MarketplaceEdition | null>(null);
  const [checkoutEdition, setCheckoutEdition] = useState<MarketplaceEdition | null>(null);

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
        setEditions((prev) => {
          const seen = new Set(listings.map((l) => l.id));
          const merged = [...listings, ...prev.filter((item) => !seen.has(item.id))];
          return merged;
        });
      }
      if (events.length > 0) {
        setAtomicEvents((prev) => {
          const seen = new Set(events.map((e) => e.id));
          return [...events, ...prev.filter((e) => !seen.has(e.id))];
        });
      }
    });
    return () => {
      active = false;
    };
  }, [currentUser?.uid]);

  const ownedIds = useMemo(() => new Set(holdings.map((h) => h.id)), [holdings]);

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

  const handleRequestAtomicBuy = useCallback((edition: MarketplaceEdition) => {
    setQuickLookEdition(null);
    setCheckoutEdition(edition);
  }, []);

  const handleAtomicSettled = useCallback(
    (
      edition: MarketplaceEdition,
      result: { txSignature: string; assetAddress: string; buyerPubkey: string }
    ) => {
      const settledEdition: MarketplaceEdition = {
        ...edition,
        listingMode: 'on-chain',
        status: 'minted',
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

  const handleCloneToStudio = useCallback((edition: MarketplaceEdition) => {
    setStudioConfig({
      title: `${edition.title} · Remix`,
      series: edition.series,
      finish: edition.finish,
      supplyCap: edition.supplyCap,
      refractionDepth: Math.min(100, Math.max(20, edition.resonanceIndex)),
      baseRateSol: Math.max(0.1, Number((edition.priceSol * 0.65).toFixed(2))),
      royaltyBps: edition.royaltyBps,
      publishMode: 'lazy-list',
      notes: edition.summary,
    });
    setQuickLookEdition(null);
    setActiveTab('mint-machine');
  }, []);

  return (
    <PorscheDesignSystemProvider>
      <SolanaWalletProvider>
        <PrimerThemeProvider colorMode="light" dayScheme="light">
          <SpectrumProvider
            theme={lightTheme}
            colorScheme="light"
            UNSAFE_className="spectrum-transparent-provider"
            UNSAFE_style={{ background: 'transparent', minHeight: '100vh' }}
          >
            <div className="mm-canvas-backdrop min-h-screen flex flex-col">
              <div className="relative z-10 flex-1 flex flex-col">
                <TopNavBar
                  activeTab={activeTab}
                  onSelectTab={setActiveTab}
                  isSignedIn={isSignedIn}
                  userName={userName}
                  onAuthClick={handleAuthClick}
                />

                <main className="flex-1">
                  {activeTab === 'home' && (
                    <HomeView
                      editions={editions}
                      onNavigate={setActiveTab}
                      onInspectEdition={setQuickLookEdition}
                    />
                  )}

                  {activeTab === 'docs' && <DocsView />}

                  {activeTab === 'mint-market' && (
                    <MintMarketView
                      editions={editions}
                      ownedIds={ownedIds}
                      atomicEvents={atomicEvents}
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
                      onNavigate={setActiveTab}
                      atomicEvents={atomicEvents}
                      onAtomicEvent={handleAtomicEvent}
                    />
                  )}

                  {activeTab === 'dashboard' && (
                    <DashboardView
                      holdings={holdings}
                      activity={activity}
                      atomicEvents={atomicEvents}
                      onInspectEdition={setQuickLookEdition}
                      onNavigate={setActiveTab}
                      onAtomicEvent={handleAtomicEvent}
                    />
                  )}
                </main>
              </div>

              <QuickLookDialog
                edition={quickLookEdition}
                isOwned={quickLookEdition ? ownedIds.has(quickLookEdition.id) : false}
                onClose={() => setQuickLookEdition(null)}
                onAcquire={handleRequestAtomicBuy}
                onCloneToStudio={handleCloneToStudio}
              />

              <AtomicCheckoutDialog
                edition={checkoutEdition}
                onClose={() => setCheckoutEdition(null)}
                onSettled={handleAtomicSettled}
                onCloneToStudio={handleCloneToStudio}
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
      </SolanaWalletProvider>
    </PorscheDesignSystemProvider>
  );
}
