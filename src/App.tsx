import { useCallback, useEffect, useMemo, useState } from 'react';
import { Provider as SpectrumProvider, lightTheme } from '@adobe/react-spectrum';
import { auth, logOut, onAuthStateChanged, type User } from './lib/firebaseClient';
import { PorscheDesignSystemProvider } from '@porsche-design-system/components-react';
import { ThemeProvider as PrimerThemeProvider } from '@primer/react';
import './lib/materialWeb';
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
  baseRateUsd: 160,
  notes: '',
};

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTabId>('home');
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isSignedIn, setIsSignedIn] = useState(false);
  const [userName, setUserName] = useState('collector.atelier');
  const [signInModalOpen, setSignInModalOpen] = useState(false);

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

  const [editions, setEditions] = useState<MarketplaceEdition[]>(INITIAL_EDITIONS);
  const [holdings, setHoldings] = useState<MarketplaceEdition[]>(INITIAL_HOLDINGS);
  const [activity, setActivity] = useState<ActivityEntry[]>(INITIAL_ACTIVITY);
  const [studioConfig, setStudioConfig] = useState<MintStudioConfig>(DEFAULT_STUDIO_CONFIG);
  const [quickLookEdition, setQuickLookEdition] = useState<MarketplaceEdition | null>(null);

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

  const handleAcquireEdition = useCallback(
    (edition: MarketplaceEdition) => {
      if (ownedIds.has(edition.id)) return;
      setHoldings((prev) => [edition, ...prev]);
      setActivity((prev) => [
        {
          id: `act-${Date.now()}`,
          action: 'Acquired',
          editionTitle: edition.title,
          editionCode: edition.code,
          amountUsd: edition.priceUsd,
          timestampLabel: 'Just now',
        },
        ...prev,
      ]);
    },
    [ownedIds]
  );

  const handleMintEdition = useCallback((newEdition: MarketplaceEdition) => {
    setEditions((prev) => [newEdition, ...prev]);
    setHoldings((prev) => [newEdition, ...prev]);
    setActivity((prev) => [
      {
        id: `act-mint-${Date.now()}`,
        action: 'Minted',
        editionTitle: newEdition.title,
        editionCode: newEdition.code,
        amountUsd: newEdition.priceUsd,
        timestampLabel: 'Just now',
      },
      ...prev,
    ]);
  }, []);

  const handleCloneToStudio = useCallback((edition: MarketplaceEdition) => {
    setStudioConfig({
      title: `${edition.title} · Remix`,
      series: edition.series,
      finish: edition.finish,
      supplyCap: edition.supplyCap,
      refractionDepth: Math.min(100, Math.max(20, edition.resonanceIndex)),
      baseRateUsd: Math.max(50, Math.round(edition.priceUsd * 0.65)),
      notes: edition.summary,
    });
    setQuickLookEdition(null);
    setActiveTab('mint-machine');
  }, []);

  return (
    <SolanaWalletProvider>
      <PorscheDesignSystemProvider>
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
                    onInspectEdition={setQuickLookEdition}
                    onAcquireEdition={handleAcquireEdition}
                  />
                )}

                {activeTab === 'mint-machine' && (
                  <MintMachineView
                    config={studioConfig}
                    onChangeConfig={setStudioConfig}
                    onMintEdition={handleMintEdition}
                    nextSequenceNumber={editions.length + 1}
                    onNavigate={setActiveTab}
                  />
                )}

                {activeTab === 'dashboard' && (
                  <DashboardView
                    holdings={holdings}
                    activity={activity}
                    onInspectEdition={setQuickLookEdition}
                    onNavigate={setActiveTab}
                  />
                )}
              </main>
            </div>

            <QuickLookDialog
              edition={quickLookEdition}
              isOwned={quickLookEdition ? ownedIds.has(quickLookEdition.id) : false}
              onClose={() => setQuickLookEdition(null)}
              onAcquire={handleAcquireEdition}
              onCloneToStudio={handleCloneToStudio}
            />

            <SignInDialog
              open={signInModalOpen}
              onClose={() => setSignInModalOpen(false)}
              onSuccess={handleAuthSuccess}
            />
          </div>
        </SpectrumProvider>
      </PrimerThemeProvider>
    </PorscheDesignSystemProvider>
    </SolanaWalletProvider>
  );
}
