import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { Provider as SpectrumProvider, lightTheme } from '@adobe/react-spectrum';
import { useWallet } from '@solana/wallet-adapter-react';
import { auth, logOut, onAuthStateChanged, type User } from './lib/firebaseClient';
import {
  cancelAndPurgeListing,
  fetchCreatorListings,
  fetchCreatorSelfMints,
  fetchListingBySlug,
  fetchPersistedListingsAndEvents,
  persistAtomicEvent,
} from './lib/firestoreLedger';
import { PorscheDesignSystemProvider } from '@porsche-design-system/components-react';
import { ThemeProvider as PrimerThemeProvider } from '@primer/react';
import './lib/materialWeb';
import { AtomicCheckoutDialog } from './components/AtomicCheckoutDialog';
import { CreatorProfileView } from './components/CreatorProfileView';
import { DocsView } from './components/DocsView';
import { HomeView } from './components/HomeView';
import { ListingDetailView } from './components/ListingDetailView';
import { MintMachineView } from './components/MintMachineView';
import { MintMarketView } from './components/MintMarketView';
import { PortfolioView } from './components/PortfolioView';
import { QuickLookDialog } from './components/QuickLookDialog';
import { SignInDialog } from './components/SignInDialog';
import { SiteFooter } from './components/SiteFooter';
import { SolanaWalletProvider, useSolanaSession } from './components/SolanaWalletProvider';
import { TopNavBar } from './components/TopNavBar';
import {
  INITIAL_ACTIVITY,
  INITIAL_EDITIONS,
  INITIAL_HOLDINGS,
} from './data/marketplaceData';
import {
  getDocPath,
  getMarketFilterPath,
  getNavTabPath,
  parseAppRoute,
  routeToActiveNavTab,
  type AppRoute,
} from './lib/routes';
import { resolveRouteSeoAndHtml } from './lib/seoEngine';
import { matchesListingSlug } from './lib/slugs';
import {
  computeAllInclusiveBuyerPrice,
  MIN_LISTING_PRICE_SOL,
} from './lib/solanaConfig';
import type {
  ActivityEntry,
  AtomicEventEntry,
  CreatorProfile,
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

function upsertHeadMeta(
  selector: string,
  createAttr: 'name' | 'property',
  attrValue: string,
  content: string
): void {
  let el = document.head.querySelector<HTMLMetaElement>(selector);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(createAttr, attrValue);
    document.head.appendChild(el);
  }
  el.content = content;
}

function upsertHeadLink(rel: string, href: string): void {
  let el = document.head.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
  if (!el) {
    el = document.createElement('link');
    el.rel = rel;
    document.head.appendChild(el);
  }
  el.href = href;
}

function upsertJsonLdScript(data: Record<string, unknown>): void {
  let el = document.head.querySelector<HTMLScriptElement>('#mm-jsonld');
  if (!el) {
    el = document.createElement('script');
    el.id = 'mm-jsonld';
    el.type = 'application/ld+json';
    document.head.appendChild(el);
  }
  el.textContent = JSON.stringify(data);
}

function getRouteRenderKey(route: AppRoute): string {
  if (route.kind === 'listing') return `listing:${route.slug}`;
  if (route.kind === 'creator') return `creator:${route.slug}`;
  if (route.kind === 'docs') return `docs:${route.docSlug ?? 'about'}`;
  if (route.kind === 'market') {
    return `market:${route.category ?? 'all'}:${route.creatorSlug ?? 'all'}`;
  }
  return route.kind;
}

function MarketplaceShell() {
  const { connected, publicKey } = useWallet();
  const { walletModalOpen, openWalletModal, closeWalletModal, coreAssets } =
    useSolanaSession();

  const [route, setRoute] = useState<AppRoute>(() =>
    parseAppRoute(window.location.pathname, window.location.search)
  );
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isSignedIn, setIsSignedIn] = useState(false);
  const [userName, setUserName] = useState('collector.atelier');
  const [signInModalOpen, setSignInModalOpen] = useState(false);

  const [editions, setEditions] = useState<MarketplaceEdition[]>(INITIAL_EDITIONS);
  const [holdings, setHoldings] = useState<MarketplaceEdition[]>(INITIAL_HOLDINGS);
  const [selfMints, setSelfMints] = useState<MarketplaceEdition[]>([]);
  const [, setActivity] = useState<ActivityEntry[]>(INITIAL_ACTIVITY);
  const [, setAtomicEvents] = useState<AtomicEventEntry[]>([]);
  const [studioConfig, setStudioConfig] = useState<MintStudioConfig>(DEFAULT_STUDIO_CONFIG);
  const [quickLookEdition, setQuickLookEdition] = useState<MarketplaceEdition | null>(null);
  const [checkoutEdition, setCheckoutEdition] = useState<MarketplaceEdition | null>(null);
  const [pendingBuyEdition, setPendingBuyEdition] = useState<MarketplaceEdition | null>(null);
  const [routeListing, setRouteListing] = useState<MarketplaceEdition | null>(null);
  const [routeListingLoading, setRouteListingLoading] = useState(false);
  const [routeCreatorData, setRouteCreatorData] = useState<{
    slug: string;
    profile: CreatorProfile | null;
    listings: MarketplaceEdition[];
    selfMints: MarketplaceEdition[];
  } | null>(null);

  const activeTab = useMemo(() => routeToActiveNavTab(route), [route]);

  const navigateUrl = useCallback((targetUrl: string) => {
    const parsedUrl = new URL(targetUrl, window.location.origin);
    const cleanTarget = `${parsedUrl.pathname}${parsedUrl.search}`;
    const current = `${window.location.pathname}${window.location.search}`;
    if (cleanTarget !== current) {
      window.history.pushState({}, '', cleanTarget);
    }
    setRoute(parseAppRoute(parsedUrl.pathname, parsedUrl.search));
    setQuickLookEdition(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  // Sync browser back/forward history & canonicalize legacy ?page= / ?doc= links
  useEffect(() => {
    const initialParams = new URLSearchParams(window.location.search);
    if (
      window.location.pathname === '/' &&
      (initialParams.has('page') || initialParams.has('doc'))
    ) {
      const normalized = parseAppRoute(window.location.pathname, window.location.search);
      if (normalized.pathname !== '/') {
        window.history.replaceState({}, '', normalized.pathname);
        setRoute(normalized);
      }
    }

    const onPopState = () => {
      setRoute(parseAppRoute(window.location.pathname, window.location.search));
      setQuickLookEdition(null);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const handleSelectTab = useCallback(
    (tab: NavTabId) => {
      navigateUrl(getNavTabPath(tab));
    },
    [navigateUrl]
  );

  const handleOpenDoc = useCallback(
    (pageId: string) => {
      navigateUrl(getDocPath(pageId));
    },
    [navigateUrl]
  );

  const handleJumpToCategory = useCallback(
    (nftType: NftType) => {
      navigateUrl(getMarketFilterPath({ category: nftType }));
    },
    [navigateUrl]
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
      if (user) {
        setIsSignedIn(true);
        setUserName(user.displayName || user.email?.split('@')[0] || 'Collector');
      } else {
        setIsSignedIn(false);
        setUserName('collector.atelier');
        setSelfMints([]);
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
      void fetchCreatorSelfMints(currentUser.uid).then((mints) => {
        if (!active) return;
        setSelfMints(mints);
      });
    }

    return () => {
      active = false;
    };
  }, [currentUser?.uid]);

  // Resolve individual listing detail route (/market/:slug)
  const matchedRouteEdition = useMemo(() => {
    if (route.kind !== 'listing') return null;
    return editions.find((item) => matchesListingSlug(item, route.slug)) ?? null;
  }, [editions, route]);

  useEffect(() => {
    if (route.kind !== 'listing') {
      setRouteListing(null);
      setRouteListingLoading(false);
      return;
    }
    if (matchedRouteEdition) {
      setRouteListing(matchedRouteEdition);
      setRouteListingLoading(false);
      return;
    }
    let active = true;
    setRouteListingLoading(true);
    void fetchListingBySlug(route.slug).then((found) => {
      if (!active) return;
      setRouteListing(found);
      setRouteListingLoading(false);
      if (found) {
        setEditions((prev) =>
          prev.some((item) => item.id === found.id) ? prev : [found, ...prev]
        );
      }
    });
    return () => {
      active = false;
    };
  }, [route, matchedRouteEdition]);

  // Clear stale creator head metadata when leaving /creator/:slug
  useEffect(() => {
    if (route.kind !== 'creator') {
      setRouteCreatorData(null);
    }
  }, [route.kind]);

  const handleCreatorDataLoaded = useCallback(
    (data: {
      profile: CreatorProfile | null;
      listings: MarketplaceEdition[];
      selfMints: MarketplaceEdition[];
    }) => {
      if (route.kind !== 'creator') return;
      setRouteCreatorData({
        slug: route.slug,
        profile: data.profile,
        listings: data.listings,
        selfMints: data.selfMints,
      });
    },
    [route]
  );

  // Owned asset IDs strictly from live connected Solana wallet Core assets + current-session settlements
  const ownedIds = useMemo(() => {
    const ids = new Set<string>(holdings.map((h) => h.id));
    if (coreAssets.length > 0) {
      const walletAssetAddrs = new Set(coreAssets.map((asset) => asset.id));
      for (const item of editions) {
        if (item.mintedAssetAddress && walletAssetAddrs.has(item.mintedAssetAddress)) {
          ids.add(item.id);
        }
      }
    }
    return ids;
  }, [holdings, coreAssets, editions]);

  const creatorListings = useMemo(() => {
    if (!currentUser) return [];
    return editions.filter((item) => isUserMarketListing(item, currentUser.uid));
  }, [editions, currentUser]);

  // Client <head> & JSON-LD synchronization on route / data changes
  useEffect(() => {
    const seo = resolveRouteSeoAndHtml({
      route,
      origin: window.location.origin,
      editions,
      listing:
        route.kind === 'listing' ? matchedRouteEdition ?? routeListing : null,
      creatorProfile:
        route.kind === 'creator' && routeCreatorData?.slug === route.slug
          ? routeCreatorData.profile
          : null,
      creatorWorks:
        route.kind === 'creator' && routeCreatorData?.slug === route.slug
          ? routeCreatorData.listings
          : undefined,
      creatorSelfMints:
        route.kind === 'creator' && routeCreatorData?.slug === route.slug
          ? routeCreatorData.selfMints
          : undefined,
    });

    document.title = seo.title;
    upsertHeadMeta('meta[name="description"]', 'name', 'description', seo.description);
    upsertHeadMeta('meta[name="robots"]', 'name', 'robots', seo.robotsContent);
    upsertHeadLink('canonical', seo.canonicalUrl);
    upsertHeadMeta('meta[property="og:title"]', 'property', 'og:title', seo.title);
    upsertHeadMeta(
      'meta[property="og:description"]',
      'property',
      'og:description',
      seo.description
    );
    upsertHeadMeta('meta[property="og:type"]', 'property', 'og:type', seo.ogType);
    upsertHeadMeta('meta[property="og:url"]', 'property', 'og:url', seo.canonicalUrl);
    upsertHeadMeta('meta[property="og:image"]', 'property', 'og:image', seo.ogImage);
    upsertHeadMeta('meta[name="twitter:title"]', 'name', 'twitter:title', seo.title);
    upsertHeadMeta(
      'meta[name="twitter:description"]',
      'name',
      'twitter:description',
      seo.description
    );
    upsertJsonLdScript(seo.jsonLd);
  }, [route, editions, matchedRouteEdition, routeListing, routeCreatorData]);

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
        const inclusive = computeAllInclusiveBuyerPrice(edition.priceSol, {
          hasArtworkSha256: Boolean(edition.sha256),
        });
        openWalletModal({
          title: 'Connect Wallet to Collect',
          message: `Connect your Solana wallet to buy "${edition.title}" (${edition.code}) for ${formatSol(inclusive.finalBuyerSol, 4)}.`,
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
      const settledIso = result.purgedAtIso ?? new Date().toISOString();
      const settledEdition: MarketplaceEdition = {
        ...edition,
        listingMode: 'on-chain',
        status: 'minted',
        storageState: 'purged_sold',
        purgedAtIso: settledIso,
        updatedAtIso: settledIso,
        permanentMetadataUri: result.permanentMetadataUri ?? edition.permanentMetadataUri,
        originPointerMemo: result.originPointerMemo ?? edition.originPointerMemo,
        mintTxSignature: result.txSignature,
        mintedAssetAddress: result.assetAddress,
        buyerPubkey: result.buyerPubkey,
      };

      setEditions((prev) =>
        prev.map((item) => (item.id === edition.id ? settledEdition : item))
      );
      setRouteListing((prev) =>
        prev && prev.id === edition.id ? settledEdition : prev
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
                updatedAtIso: res.purgedAtIso,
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
      setSelfMints((prev) => [newEdition, ...prev]);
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

  const handleCreatorProfileUpdated = useCallback((profile: CreatorProfile) => {
    setEditions((prev) =>
      prev.map((item) =>
        item.creatorUid === profile.uid
          ? { ...item, creatorSlug: profile.slug }
          : item
      )
    );
  }, []);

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
              onNavigateUrl={navigateUrl}
              isSignedIn={isSignedIn}
              userName={userName}
              onAuthClick={handleAuthClick}
            />

            <main className="flex-1">
              <AnimatePresence mode="wait">
                <motion.div
                  key={getRouteRenderKey(route)}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                >
                  {route.kind === 'home' && (
                    <HomeView
                      editions={editions}
                      onNavigate={handleSelectTab}
                      onJumpToCategory={handleJumpToCategory}
                      onInspectEdition={setQuickLookEdition}
                      onNavigateUrl={navigateUrl}
                    />
                  )}

                  {route.kind === 'docs' && (
                    <DocsView
                      requestedPageId={route.docSlug ?? 'about'}
                      onNavigateUrl={navigateUrl}
                    />
                  )}

                  {route.kind === 'market' && (
                    <MintMarketView
                      editions={editions}
                      ownedIds={ownedIds}
                      initialCategory={route.category ?? null}
                      initialCreatorSlug={route.creatorSlug ?? null}
                      onInspectEdition={setQuickLookEdition}
                      onRequestAtomicBuy={handleRequestAtomicBuy}
                      onAtomicEvent={handleAtomicEvent}
                      onNavigateUrl={navigateUrl}
                    />
                  )}

                  {route.kind === 'listing' && (
                    <ListingDetailView
                      edition={matchedRouteEdition ?? routeListing}
                      loading={routeListingLoading}
                      isOwned={
                        (matchedRouteEdition ?? routeListing)
                          ? ownedIds.has((matchedRouteEdition ?? routeListing)!.id)
                          : false
                      }
                      onAcquire={handleRequestAtomicBuy}
                      onNavigateUrl={navigateUrl}
                    />
                  )}

                  {route.kind === 'mint' && (
                    <MintMachineView
                      config={studioConfig}
                      onChangeConfig={setStudioConfig}
                      onLazyListed={handleLazyListed}
                      onSelfMinted={handleSelfMinted}
                      nextSequenceNumber={editions.length + 1}
                      onNavigate={handleSelectTab}
                      onNavigateUrl={navigateUrl}
                      onAtomicEvent={handleAtomicEvent}
                      isSignedIn={isSignedIn}
                      onRequireSignIn={() => setSignInModalOpen(true)}
                    />
                  )}

                  {route.kind === 'portfolio' && (
                    <PortfolioView
                      currentUser={currentUser}
                      creatorListings={creatorListings}
                      selfMints={selfMints}
                      onInspectEdition={setQuickLookEdition}
                      onNavigate={handleSelectTab}
                      onNavigateUrl={navigateUrl}
                      onCancelListing={handleCancelListing}
                      onRequireSignIn={() => setSignInModalOpen(true)}
                      onCreatorProfileUpdated={handleCreatorProfileUpdated}
                    />
                  )}

                  {route.kind === 'creator' && (
                    <CreatorProfileView
                      slug={route.slug}
                      cachedEditions={editions}
                      ownedIds={ownedIds}
                      onRequestAtomicBuy={handleRequestAtomicBuy}
                      onNavigateUrl={navigateUrl}
                      onDataLoaded={handleCreatorDataLoaded}
                    />
                  )}

                  {route.kind === 'not-found' && (
                    <div className="mm-page-shell pt-4 pb-16">
                      <div className="mm-glass-card rounded-2xl p-8 sm:p-12 text-center space-y-4">
                        <h1 className="font-heading text-2xl sm:text-3xl font-bold text-[#1F1916]">
                          Page not found
                        </h1>
                        <p className="font-body text-sm text-[#4B4039] max-w-md mx-auto">
                          The requested Mint Market route ({route.pathname}) does not exist.
                        </p>
                        <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                          <a
                            href="/"
                            onClick={(e) => {
                              e.preventDefault();
                              navigateUrl('/');
                            }}
                            className="px-5 py-2.5 rounded-xl bg-[#1F1916] text-[#FFF9FB] font-heading text-xs font-semibold no-underline"
                          >
                            Mint Market Home
                          </a>
                          <a
                            href="/market"
                            onClick={(e) => {
                              e.preventDefault();
                              navigateUrl('/market');
                            }}
                            className="px-5 py-2.5 rounded-xl bg-[#D81B80] text-[#FFF9FB] font-heading text-xs font-semibold no-underline"
                          >
                            Browse Mint Market
                          </a>
                        </div>
                      </div>
                    </div>
                  )}
                </motion.div>
              </AnimatePresence>
            </main>

            <SiteFooter onOpenDoc={handleOpenDoc} onNavigateUrl={navigateUrl} />
          </div>

          <QuickLookDialog
            edition={quickLookEdition}
            isOwned={quickLookEdition ? ownedIds.has(quickLookEdition.id) : false}
            onClose={() => setQuickLookEdition(null)}
            onAcquire={handleRequestAtomicBuy}
            onNavigateUrl={navigateUrl}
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
