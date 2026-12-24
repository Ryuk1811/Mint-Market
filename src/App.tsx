import {
  Component,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ErrorInfo,
  type ReactNode,
} from 'react';
import { MotionConfig } from 'motion/react';
import { Provider as SpectrumProvider, lightTheme } from '@adobe/react-spectrum';
import { useWallet } from '@solana/wallet-adapter-react';
import { auth, logOut, onAuthStateChanged, type User } from './lib/firebaseClient';
import {
  cancelAndPurgeListing,
  fetchBackendCatalogState,
  fetchCreatorListings,
  fetchCreatorSelfMints,
  fetchListingBySlug,
  fetchPersistedListingsAndEvents,
  persistAtomicEvent,
  reconcilePendingSettlements,
} from './lib/firestoreLedger';
import { getDevnetMode, getNetwork, setDevnetModeGlobal, subscribeDevnet } from './lib/devnetState';
import {
  DEFAULT_STUDIO_CONFIG,
  applyCancelledTombstones,
  computeNextEditionSequence,
  hydrateUploadedMediaFromVault,
  loadNetworkScopedCache,
  loadPersistedAppState,
  mergeEditionsNonDestructive,
  saveNetworkScopedCache,
  savePersistedAppState,
  scanHighestEditionSequence,
} from './lib/statePersistence';
import { ThemeProvider as PrimerThemeProvider } from '@primer/react';
import {
  MINT_MARKET_PLATFORM_NAME,
  MINT_MARKET_PUBLIC_LOGO_URL,
} from './components/BrandIdentity';
import { AboutView } from './components/AboutView';
import { AtomicCheckoutDialog } from './components/AtomicCheckoutDialog';
import { CreatorProfileView } from './components/CreatorProfileView';
import { DocsView } from './components/DocsView';
import { HomeView } from './components/HomeView';
import { InsightsView } from './components/InsightsView';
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
import { MIN_LISTING_PRICE_SOL } from './lib/solanaConfig';
import { registerWebMcpTools } from './lib/webMcp';
import type {
  ActivityEntry,
  AtomicEventEntry,
  CreatorProfile,
  MarketplaceEdition,
  MintStudioConfig,
  NavTabId,
  NftType,
} from './types/marketplace';
import { isUserMarketListing } from './utils/marketplaceLogic';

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

function upsertMarkdownAlternateLink(href: string): void {
  let el = document.head.querySelector<HTMLLinkElement>(
    'link[rel="alternate"][type="text/markdown"]'
  );
  if (!el) {
    el = document.createElement('link');
    el.rel = 'alternate';
    el.type = 'text/markdown';
    el.title = 'Markdown Twin';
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
  const nextJson = JSON.stringify(data);
  if (el.textContent !== nextJson) {
    el.textContent = nextJson;
  }
}

interface AppErrorBoundaryState {
  hasError: boolean;
}

class AppErrorBoundary extends Component<{ children: ReactNode }, AppErrorBoundaryState> {
  state: AppErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): AppErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[MintMarket ErrorBoundary]', error.message, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="mm-canvas-backdrop min-h-screen flex items-center justify-center p-6">
          <div className="mm-glass-card rounded-2xl max-w-md w-full p-8 text-center space-y-4">
            <h1 className="font-heading text-xl font-bold text-[#1F1916]">
              Something interrupted this view
            </h1>
            <p className="font-body text-xs sm:text-sm text-[#4B4039] leading-relaxed">
              Your local draft, filters, and settings are safely preserved in your browser.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => this.setState({ hasError: false })}
                className="px-5 py-2.5 rounded-xl bg-[#D81B80] text-[#FFF9FB] font-heading text-xs font-semibold cursor-pointer shadow-sm hover:brightness-105"
              >
                Recover View
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-5 py-2.5 rounded-xl bg-[#1F1916] text-[#FFF9FB] font-heading text-xs font-semibold cursor-pointer"
              >
                Reload Page
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function MarketplaceShell() {
  const { connected, publicKey } = useWallet();
  const { walletModalOpen, openWalletModal, closeWalletModal, coreAssets } =
    useSolanaSession();

  const [initialPersisted] = useState(() => loadPersistedAppState({ reconcileInFlight: true }));
  const [activeNetwork, setActiveNetwork] = useState<'mainnet-beta' | 'devnet'>(() => getNetwork());
  const [initialNetCache] = useState(() => loadNetworkScopedCache(getNetwork()));
  const studioHydratedRef = useRef(false);

  const [route, setRoute] = useState<AppRoute>(() =>
    parseAppRoute(window.location.pathname, window.location.search)
  );
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isSignedIn, setIsSignedIn] = useState(false);
  const [userName, setUserName] = useState('');
  const [signInModalOpen, setSignInModalOpen] = useState(false);

  const [editions, setEditions] = useState<MarketplaceEdition[]>(() =>
    initialNetCache.editions.length > 0
      ? mergeEditionsNonDestructive(INITIAL_EDITIONS, initialNetCache.editions)
      : INITIAL_EDITIONS
  );
  const [holdings, setHoldings] = useState<MarketplaceEdition[]>(INITIAL_HOLDINGS);
  const [selfMints, setSelfMints] = useState<MarketplaceEdition[]>(
    () => initialNetCache.selfMints
  );
  const [, setActivity] = useState<ActivityEntry[]>(INITIAL_ACTIVITY);
  const [atomicEvents, setAtomicEvents] = useState<AtomicEventEntry[]>(
    () => initialNetCache.atomicEvents
  );
  const [highestSequenceSeen, setHighestSequenceSeen] = useState<number>(
    () => initialPersisted.uiPrefs.highestSequenceSeen
  );
  const [studioConfig, setStudioConfig] = useState<MintStudioConfig>(() => ({
    ...DEFAULT_STUDIO_CONFIG,
    ...initialPersisted.studioConfig,
  }));
  const [quickLookEdition, setQuickLookEdition] = useState<MarketplaceEdition | null>(null);
  const [checkoutEdition, setCheckoutEdition] = useState<MarketplaceEdition | null>(null);
  const [pendingBuyEdition, setPendingBuyEdition] = useState<MarketplaceEdition | null>(() => {
    if (!initialPersisted.pendingBuyEditionId) return null;
    return (
      initialPersisted.cachedEditions.find(
        (item) => item.id === initialPersisted.pendingBuyEditionId
      ) ?? null
    );
  });
  const [routeListing, setRouteListing] = useState<MarketplaceEdition | null>(null);
  const [routeListingLoading, setRouteListingLoading] = useState(false);
  const [routeCreatorData, setRouteCreatorData] = useState<{
    slug: string;
    profile: CreatorProfile | null;
    listings: MarketplaceEdition[];
    selfMints: MarketplaceEdition[];
  } | null>(null);

  const activeTab = useMemo(() => routeToActiveNavTab(route), [route]);
  const editionsRef = useRef(editions);
  editionsRef.current = editions;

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

  // Register read-only W3C WebMCP discovery & pricing tools for browser AI agents
  useEffect(() => {
    return registerWebMcpTools({
      getEditions: () => editionsRef.current,
      onNavigateUrl: navigateUrl,
    });
  }, [navigateUrl]);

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

  // Hydrate staged local artwork binary & blob preview from IndexedDB vault on mount
  useEffect(() => {
    const initialMedia = initialPersisted.studioConfig.uploadedMedia;
    if (!initialMedia || studioHydratedRef.current) {
      studioHydratedRef.current = true;
      return;
    }
    let active = true;
    void hydrateUploadedMediaFromVault(initialMedia)
      .then((hydrated) => {
        if (!active) return;
        studioHydratedRef.current = true;
        if (!hydrated) return;
        setStudioConfig((prev) => {
          if (
            prev.uploadedMedia &&
            prev.uploadedMedia.draftMediaId !== initialMedia.draftMediaId
          ) {
            return prev;
          }
          return {
            ...prev,
            uploadedMedia: hydrated,
          };
        });
      })
      .catch(() => {
        studioHydratedRef.current = true;
      });
    return () => {
      active = false;
    };
  }, [initialPersisted.studioConfig.uploadedMedia]);

  // Keep studio draft strictly inside browser storage until Publish or Self Mint
  useEffect(() => {
    savePersistedAppState({ studioConfig });
  }, [studioConfig]);

  // Keep network-scoped editions, self-mints, monotonic sequence watermark, events, and buy intent synced
  useEffect(() => {
    saveNetworkScopedCache(activeNetwork, {
      editions,
      selfMints,
      atomicEvents,
    });
    const scannedMax = scanHighestEditionSequence(editions, selfMints);
    const nextWatermark = Math.max(highestSequenceSeen, scannedMax, editions.length);
    if (activeNetwork === 'mainnet-beta' && nextWatermark > highestSequenceSeen) {
      setHighestSequenceSeen(nextWatermark);
    }
    savePersistedAppState({
      ...(activeNetwork === 'mainnet-beta'
        ? {
            cachedEditions: editions,
            cachedSelfMints: selfMints,
            cachedAtomicEvents: atomicEvents,
            uiPrefs: { highestSequenceSeen: nextWatermark },
          }
        : {}),
      pendingBuyEditionId: pendingBuyEdition?.id ?? null,
    });
  }, [activeNetwork, editions, selfMints, atomicEvents, pendingBuyEdition?.id, highestSequenceSeen]);

  // Swap isolated catalog caches instantly when the user toggles Mainnet <-> Devnet
  useEffect(() => {
    return subscribeDevnet((isDevnet) => {
      const nextNet: 'mainnet-beta' | 'devnet' = isDevnet ? 'devnet' : 'mainnet-beta';
      setActiveNetwork(nextNet);
      const cached = loadNetworkScopedCache(nextNet);
      setEditions(cached.editions);
      setSelfMints(cached.selfMints);
      setAtomicEvents(cached.atomicEvents);
      setHoldings([]);
      setCheckoutEdition(null);
      setQuickLookEdition(null);
      setRouteListing(null);
    });
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
      if (user) {
        setIsSignedIn(true);
        setUserName(user.displayName || user.email?.split('@')[0] || 'Collector');
      } else {
        setIsSignedIn(false);
        setUserName('');
        setSelfMints([]);
      }
    });
    return () => unsubscribe();
  }, []);

  const ledgerSyncInFlightRef = useRef(false);
  const lastLedgerSyncMsRef = useRef(0);

  const reconcileRemoteLedger = useCallback(
    async (force = false) => {
      const now = Date.now();
      if (ledgerSyncInFlightRef.current) return;
      if (!force && now - lastLedgerSyncMsRef.current < 8_000) return;

      ledgerSyncInFlightRef.current = true;
      lastLedgerSyncMsRef.current = now;
      try {
        const [{ listings, events }, backendState, mine, mints] = await Promise.all([
          fetchPersistedListingsAndEvents(),
          fetchBackendCatalogState(),
          currentUser?.uid ? fetchCreatorListings(currentUser.uid) : Promise.resolve([]),
          currentUser?.uid ? fetchCreatorSelfMints(currentUser.uid) : Promise.resolve([]),
        ]);

        const minSol = getDevnetMode() ? 0 : 1;
        const firestoreCancelledIds = listings
          .filter((item) => item.status === 'cancelled')
          .map((item) => item.id);
        const allCancelledIds = Array.from(
          new Set([...backendState.cancelledIds, ...firestoreCancelledIds])
        );
        const cancelledSet = new Set(allCancelledIds);

        const validListings = listings.filter(
          (item) =>
            item.status !== 'cancelled' &&
            !cancelledSet.has(item.id) &&
            item.priceSol >= minSol
        );
        const activeMine = mine.filter((item) => !cancelledSet.has(item.id));
        const combinedRemote = [...backendState.listings, ...validListings, ...activeMine];

        // Always apply cancelled tombstones even when the active remote catalog is empty ([]),
        // so deleting the last listing removes it across every other browser session while
        // preserving user portfolio history, drafts, filters, and sequence watermarks.
        setEditions((prev) => {
          const withTombstones =
            allCancelledIds.length > 0 ? applyCancelledTombstones(prev, allCancelledIds) : prev;
          if (combinedRemote.length === 0) {
            return withTombstones;
          }
          return applyCancelledTombstones(
            mergeEditionsNonDestructive(withTombstones, combinedRemote),
            allCancelledIds
          );
        });

        if (mints.length > 0) {
          setSelfMints((prev) => mergeEditionsNonDestructive(prev, mints));
        }

        if (events.length > 0) {
          setAtomicEvents((prev) => {
            const seen = new Set(events.map((e) => e.id));
            return [...events, ...prev.filter((e) => !seen.has(e.id))].slice(0, 60);
          });
        }
      } finally {
        ledgerSyncInFlightRef.current = false;
      }
    },
    [currentUser?.uid, activeNetwork]
  );

  useEffect(() => {
    void reconcileRemoteLedger(true);

    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        void reconcileRemoteLedger(false);
      }
    };

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void reconcileRemoteLedger(false);
      }
    }, 30_000);

    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [reconcileRemoteLedger]);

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
    upsertMarkdownAlternateLink(seo.markdownUrl);
    upsertHeadMeta('meta[property="og:locale"]', 'property', 'og:locale', 'en_US');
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
    upsertHeadMeta(
      'meta[property="og:image:alt"]',
      'property',
      'og:image:alt',
      seo.ogImageAlt
    );
    upsertHeadMeta('meta[name="twitter:title"]', 'name', 'twitter:title', seo.title);
    upsertHeadMeta(
      'meta[name="twitter:description"]',
      'name',
      'twitter:description',
      seo.description
    );
    upsertHeadMeta('meta[name="twitter:image"]', 'name', 'twitter:image', seo.ogImage);
    upsertJsonLdScript(seo.jsonLd);
  }, [route, editions, matchedRouteEdition, routeListing, routeCreatorData]);

  // Auto-resume queued purchase intent once user finishes connecting their Solana wallet
  const pubkeyStr = publicKey ? publicKey.toBase58() : null;
  const walletModalWasOpenRef = useRef(false);
  useEffect(() => {
    if (walletModalOpen) {
      walletModalWasOpenRef.current = true;
    }

    if (!pendingBuyEdition) {
      if (!walletModalOpen) walletModalWasOpenRef.current = false;
      return;
    }

    if (connected && pubkeyStr) {
      const target = pendingBuyEdition;
      setPendingBuyEdition(null);
      walletModalWasOpenRef.current = false;
      closeWalletModal();

      const isMinted = target.status === 'minted' || Boolean(target.mintedAssetAddress);
      if (ownedIds.has(target.id) || isMinted || target.beneficiaryAddress === pubkeyStr) {
        setQuickLookEdition(target);
      } else {
        setCheckoutEdition(target);
      }
      return;
    }

    if (walletModalWasOpenRef.current && !walletModalOpen && !connected) {
      walletModalWasOpenRef.current = false;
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
      const next =
        idx >= 0
          ? prev.map((item, i) => (i === idx ? event : item))
          : [event, ...prev].slice(0, 60);
      savePersistedAppState({ cachedAtomicEvents: next });
      return next;
    });
    const hasConfirmedChainProof =
      event.kind !== 'ATOMIC_BUY_MINT' && event.kind !== 'SELF_MINT'
        ? true
        : Boolean(event.txSignature);
    if (event.stage === 'committed' && hasConfirmedChainProof) {
      void persistAtomicEvent(event);
    }
  }, []);

  const handleRequestAtomicBuy = useCallback(
    (edition: MarketplaceEdition) => {
      setQuickLookEdition(null);

      if (!connected || !publicKey) {
        setPendingBuyEdition(edition);
        openWalletModal({
          title: 'Connect Solana Wallet',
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
        platformName: MINT_MARKET_PLATFORM_NAME,
        platformLogoUrl: MINT_MARKET_PUBLIC_LOGO_URL,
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

            {activeNetwork === 'devnet' && (
              <div
                role="status"
                aria-live="polite"
                className="w-full border-b border-[#D97706]/35 bg-[#FEF3C7]/90 backdrop-blur-sm text-[#713F12] px-4 py-2"
              >
                <div className="mm-page-shell flex flex-wrap items-center justify-between gap-2 text-xs font-heading">
                  <span className="font-semibold">
                    DEVNET SANDBOX ACTIVE — Isolated listings, R2 devnet/ storage, and test SOL only. Switch your wallet extension to Devnet before signing.
                  </span>
                  <button
                    type="button"
                    onClick={() => setDevnetModeGlobal(false)}
                    className="px-2.5 py-1 rounded-lg bg-[#713F12] text-[#FEF3C7] text-[11px] font-semibold hover:opacity-90 cursor-pointer shrink-0"
                  >
                    Exit to Mainnet
                  </button>
                </div>
              </div>
            )}

            <main className="flex-1">
              {route.kind === 'home' && (
                    <HomeView
                      editions={editions}
                      onNavigate={handleSelectTab}
                      onJumpToCategory={handleJumpToCategory}
                      onInspectEdition={setQuickLookEdition}
                      onNavigateUrl={navigateUrl}
                    />
                  )}

                  {route.kind === 'about' && (
                    <AboutView editions={editions} onNavigateUrl={navigateUrl} />
                  )}

                  {(route.kind === 'insights' || route.kind === 'insight-detail') && (
                    <InsightsView
                      initialCategory={route.kind === 'insights' ? route.category ?? null : null}
                      selectedSlug={route.kind === 'insight-detail' ? route.slug : null}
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
                      nextSequenceNumber={computeNextEditionSequence(
                        editions,
                        selfMints,
                        highestSequenceSeen
                      )}
                      onNavigate={handleSelectTab}
                      onNavigateUrl={navigateUrl}
                      atomicEvents={atomicEvents}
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
                      atomicEvents={atomicEvents}
                      onInspectEdition={setQuickLookEdition}
                      onNavigate={handleSelectTab}
                      onNavigateUrl={navigateUrl}
                      onCancelListing={handleCancelListing}
                      onRequireSignIn={() => setSignInModalOpen(true)}
                      onCreatorProfileUpdated={handleCreatorProfileUpdated}
                      onAtomicEvent={handleAtomicEvent}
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
                      <div className="mm-glass-card rounded-2xl p-8 sm:p-12 text-center space-y-5">
                        <h1 className="font-heading text-2xl sm:text-3xl font-bold text-[#1F1916]">
                          Page not found
                        </h1>
                        <p className="font-body text-sm text-[#4B4039] max-w-md mx-auto">
                          The page <span className="font-semibold text-[#1F1916]">{route.pathname}</span> could not be found on Mint Market.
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
                            Home
                          </a>
                          <a
                            href="/market"
                            onClick={(e) => {
                              e.preventDefault();
                              navigateUrl('/market');
                            }}
                            className="px-5 py-2.5 rounded-xl bg-[#D81B80] text-[#FFF9FB] font-heading text-xs font-semibold no-underline"
                          >
                            Mint Market Gallery
                          </a>
                          <a
                            href="/mint"
                            onClick={(e) => {
                              e.preventDefault();
                              navigateUrl('/mint');
                            }}
                            className="px-4 py-2.5 rounded-xl bg-[#98E2C6]/55 border border-[#FFF8EE]/75 text-[#1F1916] font-heading text-xs font-semibold no-underline"
                          >
                            Mint Machine
                          </a>
                          <a
                            href="/portfolio"
                            onClick={(e) => {
                              e.preventDefault();
                              navigateUrl('/portfolio');
                            }}
                            className="px-4 py-2.5 rounded-xl bg-[#E8D8C3]/70 border border-[#FFF8EE]/75 text-[#1F1916] font-heading text-xs font-semibold no-underline"
                          >
                            Portfolio
                          </a>
                          <a
                            href="/insights"
                            onClick={(e) => {
                              e.preventDefault();
                              navigateUrl('/insights');
                            }}
                            className="px-4 py-2.5 rounded-xl bg-[#E8D8C3]/70 border border-[#FFF8EE]/75 text-[#1F1916] font-heading text-xs font-semibold no-underline"
                          >
                            Insights
                          </a>
                          <a
                            href="/docs"
                            onClick={(e) => {
                              e.preventDefault();
                              navigateUrl('/docs');
                            }}
                            className="px-4 py-2.5 rounded-xl bg-[#E8D8C3]/70 border border-[#FFF8EE]/75 text-[#1F1916] font-heading text-xs font-semibold no-underline"
                          >
                            Docs
                          </a>
                          <a
                            href="/about"
                            onClick={(e) => {
                              e.preventDefault();
                              navigateUrl('/about');
                            }}
                            className="px-4 py-2.5 rounded-xl bg-[#E8D8C3]/70 border border-[#FFF8EE]/75 text-[#1F1916] font-heading text-xs font-semibold no-underline"
                          >
                            About
                          </a>
                        </div>
                      </div>
                    </div>
              )}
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
      <SolanaWalletProvider>
        <AppErrorBoundary>
          <MarketplaceShell />
        </AppErrorBoundary>
      </SolanaWalletProvider>
    </MotionConfig>
  );
}
