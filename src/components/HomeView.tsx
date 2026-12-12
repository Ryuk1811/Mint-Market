import { motion, useReducedMotion } from 'motion/react';
import {
  ArrowLeftRight,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  Coins,
  Frame,
  HelpCircle,
  Image as ImageIcon,
  Layers,
  Lock,
  Plus,
  Repeat,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Wallet,
} from 'lucide-react';
import { NFT_TYPES, getNftTypeMeta } from '../lib/nftTypes';
import { getDocPath, getMarketFilterPath, getNavTabPath } from '../lib/routes';
import { computeAllInclusiveBuyerPrice } from '../lib/solanaConfig';
import type { MarketplaceEdition, NavTabId, NftType } from '../types/marketplace';
import {
  AUTHENTIC_NFT_IMAGES,
  getLandingPricingConstants,
} from '../utils/landingArtworks';
import { formatSol } from '../utils/marketplaceLogic';
import { HeroWaterfall } from './HeroWaterfall';

interface HomeViewProps {
  editions: readonly MarketplaceEdition[];
  onNavigate: (tab: NavTabId) => void;
  onJumpToCategory: (nftType: NftType) => void;
  onInspectEdition?: (edition: MarketplaceEdition) => void;
  onNavigateUrl?: (url: string) => void;
}

export function HomeView({
  onNavigate,
  onJumpToCategory,
  onNavigateUrl,
}: HomeViewProps) {
  const handleTabAnchor = (e: React.MouseEvent<HTMLAnchorElement>, tab: NavTabId) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    if (onNavigateUrl) {
      onNavigateUrl(getNavTabPath(tab));
    } else {
      onNavigate(tab);
    }
  };

  const handleCategoryAnchor = (
    e: React.MouseEvent<HTMLAnchorElement>,
    nftType: NftType
  ) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    if (onNavigateUrl) {
      onNavigateUrl(getMarketFilterPath({ category: nftType }));
    } else {
      onJumpToCategory(nftType);
    }
  const handleUrlAnchor = (e: React.MouseEvent<HTMLAnchorElement>, path: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    if (onNavigateUrl) {
      onNavigateUrl(path);
    } else if (path === '/market') {
      onNavigate('mint-market');
    } else if (path === '/mint') {
      onNavigate('mint-machine');
    } else if (path === '/portfolio') {
      onNavigate('portfolio');
    } else if (path.startsWith('/docs') || path === '/trust' || path === '/facts') {
      onNavigate('docs');
    } else {
      onNavigate('home');
    }
  };
  const prefersReducedMotion = useReducedMotion();
  const pricing = getLandingPricingConstants();

  const revealProps = prefersReducedMotion
    ? {}
    : {
        initial: { opacity: 0.92, y: 16 },
        whileInView: { opacity: 1, y: 0 },
        viewport: { once: true, amount: 0.08 },
        transition: { duration: 0.4, ease: [0.22, 1, 0.36, 1] as const },
      };

  return (
    <div className="mm-page-shell pt-4 sm:pt-6 pb-[clamp(3rem,6vw,4.5rem)] space-y-[clamp(2.5rem,5vw,5rem)]">
      {/* ── SECTION 1: HERO (Free-Floating Illustration Left + Text Right) ── */}
      <section
        id="section-hero"
        aria-label="Hero Showcase"
        className="grid grid-cols-1 lg:grid-cols-12 gap-[clamp(1.5rem,3vw,2.5rem)] items-center lg:min-h-[clamp(26rem,58dvh,36rem)] scroll-mt-24"
      >
        {/* Left: Strictly Free-Floating NFT Waterfall (decorative illustration only, zero popovers) */}
        <div className="lg:col-span-6 order-2 lg:order-1 select-none">
          <HeroWaterfall />
        </div>

        {/* Right: Clear Collector Copy & Primary Actions */}
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, x: 18 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          className="lg:col-span-6 order-1 lg:order-2 space-y-6 lg:pl-4"
        >
          <div className="space-y-4">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-[#98E2C6]/40 border border-[#FFF8EE]/70 font-heading text-xs font-semibold text-[#1F1916]">
              <Frame size={13} className="text-[#D81B80]" />
              <span>1-of-1 Digital Art on Solana</span>
            </div>

            <h1 className="font-heading text-[clamp(1.75rem,2.6vw+0.85rem,3rem)] leading-[1.12] font-bold text-[#1F1916] [text-wrap:balance]">
              1-of-1 digital art on{' '}
              <span className="text-[#D81B80]">Solana</span>.
            </h1>

            <div className="space-y-3 font-body text-[14px] sm:text-[15px] text-[#2A221D] max-w-xl leading-relaxed">
              <p>
                Browse and buy original digital artworks created by independent artists on Solana.
                Every work is strictly a single 1-of-1 edition with 0% resale royalties and single-approval
                delivery to your wallet.
              </p>
              <p className="text-[#4B4039] text-xs sm:text-sm">
                View artworks in their original proportions, purchase with all-inclusive Buy Now pricing,
                or publish listings in Mint Machine with zero upfront fees.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3.5 pt-1">
            <a
              href="/market"
              onClick={(e) => handleTabAnchor(e, 'mint-market')}
              data-testid="hero-browse-market"
              className="relative overflow-hidden inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#D81B80] text-[#FFF9FB] font-heading text-xs sm:text-[13px] font-semibold cursor-pointer shadow-lg hover:brightness-105 transition-all no-underline"
            >
              <span>Browse Mint Market</span>
              <ArrowRight size={15} />
            </a>

            <a
              href="/mint"
              onClick={(e) => handleTabAnchor(e, 'mint-machine')}
              data-testid="hero-open-machine"
              className="relative overflow-hidden inline-flex items-center gap-2 px-5 py-3 rounded-xl mm-glass-mint text-[#1F1916] border border-[#FFF8EE]/75 font-heading text-xs sm:text-[13px] font-semibold cursor-pointer hover:brightness-98 transition-all no-underline"
            >
              <Plus size={15} />
              <span>Open Mint Machine</span>
            </a>
          </div>

          {/* Core Highlights & Quick Page Links */}
          <div className="pt-2 space-y-2.5">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 font-heading text-xs text-[#6C5E54]">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck size={14} className="text-[#16794F]" />
                <span>Strictly 1-of-1</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Coins size={14} className="text-[#D81B80]" />
                <span>0 SOL to List</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <ArrowLeftRight size={14} className="text-[#0E8363]" />
                <span>Instant Wallet Payout</span>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 font-heading text-[11px] font-semibold text-[#6C5E54]">
              <a
                href="/portfolio"
                onClick={(e) => handleTabAnchor(e, 'portfolio')}
                className="text-[#4B4039] hover:text-[#D81B80] no-underline hover:underline"
              >
                Artist Portfolio
              </a>
              <span aria-hidden="true">&middot;</span>
              <a
                href="/docs"
                onClick={(e) => handleTabAnchor(e, 'docs')}
                className="text-[#4B4039] hover:text-[#D81B80] no-underline hover:underline"
              >
                Help &amp; Guides
              </a>
              <span aria-hidden="true">&middot;</span>
              <a
                href="/trust"
                onClick={(e) => handleUrlAnchor(e, '/trust')}
                className="text-[#4B4039] hover:text-[#D81B80] no-underline hover:underline"
              >
                Trust &amp; Safety
              </a>
              <span aria-hidden="true">&middot;</span>
              <a
                href="/facts"
                onClick={(e) => handleUrlAnchor(e, '/facts')}
                className="text-[#4B4039] hover:text-[#D81B80] no-underline hover:underline"
              >
                Key Facts
              </a>
            </div>
          </div>
        </motion.div>
      </section>

      {/* ── SECTION 2: CENTERED PAGE-WIDE ETHOS & CATEGORY JUMP BAND ── */}
      <motion.section
        id="section-categories"
        aria-labelledby="centered-ethos-heading"
        {...revealProps}
        className="border-y border-[#1F1916]/12 py-14 sm:py-20 space-y-10 scroll-mt-24"
      >
        <div className="max-w-4xl mx-auto text-center space-y-3.5">
          <p className="font-heading text-[11px] font-bold tracking-[0.18em] uppercase text-[#D81B80]">
            Explore Ten Art Categories
          </p>
          <h2
            id="centered-ethos-heading"
            className="font-heading text-2xl sm:text-3xl font-bold text-[#1F1916] [text-wrap:balance]"
          >
            Every artwork stays strictly one of one.
          </h2>
          <p className="font-body text-sm sm:text-[15px] text-[#4B4039] max-w-2xl mx-auto leading-relaxed">
            Mint Market keeps every piece truly one of a kind. Explore the gallery by style, or
            jump straight into available works across ten creative categories.
          </p>
        </div>

        {/* Breathing Room Category Grid */}
        <div
          className="flex flex-wrap items-center justify-center gap-3.5 sm:gap-4 max-w-5xl mx-auto px-2"
          role="group"
          aria-label="Browse Marketplace by Category"
        >
          {NFT_TYPES.map((typeItem) => (
            <a
              key={typeItem.id}
              href={getMarketFilterPath({ category: typeItem.id })}
              onClick={(e) => handleCategoryAnchor(e, typeItem.id)}
              data-testid={`landing-category-${typeItem.id.toLowerCase()}`}
              className="inline-flex items-center gap-2.5 px-4 sm:px-5 py-2.5 rounded-xl mm-glass-card hover:border-[#D81B80]/70 text-[#1F1916] font-heading text-xs font-semibold cursor-pointer transition-all hover:-translate-y-0.5 shadow-xs no-underline"
            >
              <span
                aria-hidden="true"
                className="w-2.5 h-2.5 rounded-[3px] shrink-0"
                style={{
                  backgroundColor: typeItem.indicatorHex,
                  border: typeItem.borderHex ? `1px solid ${typeItem.borderHex}` : undefined,
                }}
              />
              <span>{typeItem.label}</span>
            </a>
          ))}
        </div>
      </motion.section>

      {/* ── SECTION 3: CORE PROMISES ── */}
      <motion.section
        id="section-promises"
        aria-labelledby="protocol-pillars-heading"
        {...revealProps}
        className="space-y-10 scroll-mt-24"
      >
        <div className="max-w-3xl mx-auto text-center space-y-2.5">
          <p className="font-heading text-xs font-bold tracking-[0.16em] uppercase text-[#D81B80]">
            Why Choose Mint Market
          </p>
          <h2
            id="protocol-pillars-heading"
            className="font-heading text-2xl sm:text-3xl font-bold text-[#1F1916] [text-wrap:balance]"
          >
            Clear rules for artists and collectors.
          </h2>
          <p className="font-body text-sm text-[#4B4039]">
            Three clear promises designed for independent artists and collectors.
          </p>
        </div>

        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,17rem),1fr))] gap-[clamp(1.25rem,2.5vw,2rem)]">
          <div className="mm-glass-card rounded-2xl p-[clamp(1.25rem,2.5vw,2rem)] space-y-3.5">
            <div className="w-10 h-10 rounded-xl bg-[#98E2C6]/50 border border-[#FFF8EE]/80 flex items-center justify-center text-[#1F1916]">
              <Lock size={18} className="text-[#D81B80]" />
            </div>
            <h3 className="font-heading text-base font-bold text-[#1F1916]">
              True 1-of-1 Exclusivity
            </h3>
            <p className="font-body text-xs sm:text-[13px] text-[#4B4039] leading-relaxed">
              Every artwork on Mint Market is strictly unique. No extra copies, no lookalike
              editions, and no surprise reprints—you hold the single authentic original.
            </p>
          </div>

          <div className="mm-glass-card rounded-2xl p-[clamp(1.25rem,2.5vw,2rem)] space-y-3.5">
            <div className="w-10 h-10 rounded-xl bg-[#98E2C6]/50 border border-[#FFF8EE]/80 flex items-center justify-center text-[#1F1916]">
              <Coins size={18} className="text-[#0E8363]" />
            </div>
            <h3 className="font-heading text-base font-bold text-[#1F1916]">
              List Your Art for Free
            </h3>
            <p className="font-body text-xs sm:text-[13px] text-[#4B4039] leading-relaxed">
              Artists publish original artworks to the marketplace at zero upfront cost. Standard
              network creation fees are simply covered by the buyer at checkout.
            </p>
          </div>

          <div className="mm-glass-card rounded-2xl p-[clamp(1.25rem,2.5vw,2rem)] space-y-3.5">
            <div className="w-10 h-10 rounded-xl bg-[#98E2C6]/50 border border-[#FFF8EE]/80 flex items-center justify-center text-[#1F1916]">
              <Send size={18} className="text-[#D81B80]" />
            </div>
            <h3 className="font-heading text-base font-bold text-[#1F1916]">
              Instant Artist Payouts
            </h3>
            <p className="font-body text-xs sm:text-[13px] text-[#4B4039] leading-relaxed">
              The moment an artwork sells, 91.9% goes straight to the artist&apos;s personal wallet
              right away. Mint Market takes a flat, transparent 8.1% fee.
            </p>
          </div>
        </div>
      </motion.section>

      {/* ── SECTION 4: ALTERNATING FEATURE PRESENTATION (Mint Market Card Borders) ── */}
      <section
        id="section-how-it-works"
        aria-labelledby="features-showcase-heading"
        className="space-y-[clamp(4.5rem,8vw,8.5rem)] scroll-mt-24"
      >
        <div className="sr-only">
          <h2 id="features-showcase-heading">How Mint Market Works</h2>
        </div>

        {/* CHAPTER 1: MINT MARKET (Text Left -> Framed Illustration Right) */}
        <motion.div
          {...revealProps}
          className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-16 items-center"
        >
          <div className="lg:col-span-5 space-y-5">
            <div className="space-y-2">
              <p className="font-heading text-xs font-bold tracking-[0.16em] uppercase text-[#D81B80]">
                01 &middot; Mint Market
              </p>
              <h3 className="font-heading text-2xl sm:text-3xl font-bold text-[#1F1916] leading-tight [text-wrap:balance]">
                Browse live artworks with all-inclusive Buy Now prices.
              </h3>
            </div>

            <div className="space-y-3 font-body text-xs sm:text-sm text-[#4B4039] leading-relaxed">
              <p>
                Browse verified one-of-a-kind digital artworks organized across ten creative
                categories. Filter live by style, publish date, and clear SOL prices with no
                surprise charges or hidden bids.
              </p>
              <p>
                Every card shows the complete artwork in its natural dimensions—displaying portrait,
                square, and wide pieces without awkward cropping.
              </p>
            </div>

            <ul className="space-y-2 font-body text-xs text-[#2A221D] pt-1">
              <li className="flex items-center gap-2">
                <CheckCircle2 size={14} className="text-[#0E8363] shrink-0" />
                <span>Full-size framing with zero cropping</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 size={14} className="text-[#0E8363] shrink-0" />
                <span>Filter live across ten art categories</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 size={14} className="text-[#0E8363] shrink-0" />
                <span>Fast, one-step Solana wallet checkout</span>
              </li>
            </ul>

            <div className="pt-2 flex flex-wrap items-center gap-4">
              <a
                href="/market"
                onClick={(e) => handleTabAnchor(e, 'mint-market')}
                className="inline-flex items-center gap-2 font-heading text-xs sm:text-[13px] font-bold text-[#D81B80] hover:underline no-underline"
              >
                <span>Explore Mint Market Gallery</span>
                <ArrowRight size={14} />
              </a>
              <a
                href={getDocPath('buyer-guide')}
                onClick={(e) => handleUrlAnchor(e, getDocPath('buyer-guide'))}
                className="inline-flex items-center gap-1.5 font-heading text-xs font-semibold text-[#4B4039] hover:text-[#D81B80] no-underline hover:underline"
              >
                <BookOpen size={13} />
                <span>Collector Guide</span>
              </a>
            </div>
          </div>

          {/* Mint Market Bordered Illustration with Authentic NFT Artworks */}
          <div className="lg:col-span-7">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              {[
                {
                  code: 'MM-004',
                  title: 'Isagi Meta Vision',
                  creator: 'Mint Market',
                  nftType: 'Meta' as NftType,
                  priceSol: 3.4,
                  width: 731,
                  height: 918,
                  imageUrl: AUTHENTIC_NFT_IMAGES.animeStrike,
                },
                {
                  code: 'MM-003',
                  title: 'Cubist Gentleman #08',
                  creator: 'Mint Market',
                  nftType: 'Art' as NftType,
                  priceSol: 2.75,
                  width: 1047,
                  height: 1143,
                  imageUrl: AUTHENTIC_NFT_IMAGES.cubistPortrait,
                },
              ].map((card) => {
                const typeMeta = getNftTypeMeta(card.nftType);
                return (
                  <article
                    key={card.code}
                    className="mm-glass-card rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-5"
                  >
                    <div className="space-y-4">
                      <div className="flex items-center justify-between gap-2 font-heading text-[11px]">
                        <span className="font-bold text-[#6C5E54] tabular-nums">{card.code}</span>
                        <span className="font-semibold text-[#D81B80]">Available</span>
                      </div>

                      <div
                        style={{ aspectRatio: `${card.width} / ${card.height}` }}
                        className="mm-glass-well rounded-xl p-2.5 border border-[#FFF8EE]/80 bg-[#FFF8EE]/75 flex items-center justify-center w-full"
                      >
                        <img
                          src={card.imageUrl}
                          alt={card.title}
                          width={card.width}
                          height={card.height}
                          className="w-full h-full object-contain rounded-lg block"
                        />
                      </div>

                      <div className="space-y-1.5 pt-1">
                        <h4 className="font-heading text-sm sm:text-base font-bold text-[#1F1916]">
                          {card.title}
                        </h4>
                        <div className="flex items-center gap-1.5 font-body text-xs text-[#4B4039]">
                          <span
                            aria-hidden="true"
                            className="w-2 h-2 rounded-[2px] shrink-0"
                            style={{ backgroundColor: typeMeta.indicatorHex }}
                          />
                          <span className="font-heading text-[11px] font-semibold text-[#1F1916]">
                            {typeMeta.label}
                          </span>
                          <span aria-hidden="true">&middot;</span>
                          <span>{card.creator}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-3 border-t border-[#1F1916]/10">
                      <span className="font-heading text-sm sm:text-base font-bold text-[#1F1916] tabular-nums">
                        {formatSol(computeAllInclusiveBuyerPrice(card.priceSol).finalBuyerSol, 4)}
                      </span>
                      <a
                        href="/market"
                        onClick={(e) => handleTabAnchor(e, 'mint-market')}
                        className="px-3.5 py-1.5 rounded-lg bg-[#D81B80] text-[#FFF9FB] font-heading text-[11px] font-semibold cursor-pointer hover:brightness-105 transition-all shadow-xs no-underline"
                      >
                        Buy Now
                      </a>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </motion.div>

        {/* CHAPTER 2: MINT MACHINE (Framed Illustration Left -> Text Right on desktop) */}
        <motion.div
          {...revealProps}
          className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-16 items-center"
        >
          {/* Left on Desktop: Mint Market Bordered Studio Card with Authentic NFT Artwork */}
          <div className="lg:col-span-7 order-2 lg:order-1">
            <div className="mm-glass-card rounded-2xl p-6 sm:p-8 space-y-6">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#1F1916]/10 font-heading text-xs">
                <span className="font-bold text-[#1F1916] inline-flex items-center gap-2">
                  <ImageIcon size={14} className="text-[#D81B80]" />
                  <span>Live Artwork Preview</span>
                </span>
                <span className="text-[#6C5E54]">1-of-1 Edition &middot; by Mint Market</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-6 sm:gap-8 items-center">
                <div
                  style={{ aspectRatio: '714 / 970' }}
                  className="sm:col-span-5 mm-glass-well rounded-xl p-2.5 border border-[#FFF8EE]/80 bg-[#FFF8EE]/75 flex items-center justify-center w-full"
                >
                  <img
                    src={AUTHENTIC_NFT_IMAGES.tigerFloral}
                    alt="Floral Bengal Tiger preview in Mint Machine"
                    width={714}
                    height={970}
                    className="w-full h-full object-contain rounded-lg block"
                  />
                </div>

                <div className="sm:col-span-7 space-y-4">
                  <div className="space-y-1.5">
                    <div className="font-heading text-[11px] font-bold text-[#D81B80]">
                      Edition &middot; MM-002 &middot; Collectible
                    </div>
                    <h4 className="font-heading text-base sm:text-lg font-bold text-[#1F1916]">
                      Floral Bengal Tiger
                    </h4>
                    <p className="font-body text-xs text-[#4B4039] leading-relaxed">
                      Set your artwork title, artist name, category, and Solana payout wallet while
                      watching your gallery card update live.
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-3 font-heading">
                    <div className="rounded-xl bg-[#98E2C6]/35 border border-[#FFF8EE]/70 p-3.5 space-y-1">
                      <div className="text-[10px] uppercase tracking-wider text-[#4B4039]">
                        Market Listing
                      </div>
                      <div className="text-sm font-bold text-[#1F1916] tabular-nums">
                        0 SOL upfront
                      </div>
                      <div className="text-[10px] text-[#6C5E54]">Collector pays on buy</div>
                    </div>
                    <div className="rounded-xl bg-[#E8D8C3]/70 border border-[#FFF8EE]/70 p-3.5 space-y-1">
                      <div className="text-[10px] uppercase tracking-wider text-[#4B4039]">
                        Direct Self Mint
                      </div>
                      <div className="text-sm font-bold text-[#1F1916] tabular-nums">
                        {formatSol(pricing.selfMintTotalSol, 3)}
                      </div>
                      <div className="text-[10px] text-[#6C5E54]">Straight to wallet</div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Right on Desktop: Text */}
          <div className="lg:col-span-5 order-1 lg:order-2 space-y-5">
            <div className="space-y-2">
              <p className="font-heading text-xs font-bold tracking-[0.16em] uppercase text-[#D81B80]">
                02 &middot; Mint Machine
              </p>
              <h3 className="font-heading text-2xl sm:text-3xl font-bold text-[#1F1916] leading-tight [text-wrap:balance]">
                Publish your original work without paying to list.
              </h3>
            </div>

            <div className="space-y-3 font-body text-xs sm:text-sm text-[#4B4039] leading-relaxed">
              <p>
                Mint Machine removes the upfront hurdle of creating digital collectibles. Upload your
                artwork image and see exactly how collectors will view your piece on the gallery floor.
              </p>
              <p>
                Choose between listing on Mint Market for free upfront, or creating the piece
                directly inside your personal Solana wallet in one quick step.
              </p>
            </div>

            <ul className="space-y-2 font-body text-xs text-[#2A221D] pt-1">
              <li className="flex items-center gap-2">
                <CheckCircle2 size={14} className="text-[#0E8363] shrink-0" />
                <span>Zero upfront listing fees for artists</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 size={14} className="text-[#0E8363] shrink-0" />
                <span>Automatic image quality and duplicate check</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 size={14} className="text-[#0E8363] shrink-0" />
                <span>Custom artwork details and direct wallet payouts</span>
              </li>
            </ul>

            <div className="pt-2 flex flex-wrap items-center gap-4">
              <a
                href="/mint"
                onClick={(e) => handleTabAnchor(e, 'mint-machine')}
                className="inline-flex items-center gap-2 font-heading text-xs sm:text-[13px] font-bold text-[#D81B80] hover:underline no-underline"
              >
                <span>Launch Mint Machine Studio</span>
                <ArrowRight size={14} />
              </a>
              <a
                href={getDocPath('creator-guide')}
                onClick={(e) => handleUrlAnchor(e, getDocPath('creator-guide'))}
                className="inline-flex items-center gap-1.5 font-heading text-xs font-semibold text-[#4B4039] hover:text-[#D81B80] no-underline hover:underline"
              >
                <BookOpen size={13} />
                <span>Artist Guide</span>
              </a>
            </div>
          </div>
        </motion.div>

        {/* CHAPTER 3: PORTFOLIO (Text Left -> Framed Illustration Right) */}
        <motion.div
          {...revealProps}
          className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-16 items-center"
        >
          <div className="lg:col-span-5 space-y-5">
            <div className="space-y-2">
              <p className="font-heading text-xs font-bold tracking-[0.16em] uppercase text-[#D81B80]">
                03 &middot; Portfolio
              </p>
              <h3 className="font-heading text-2xl sm:text-3xl font-bold text-[#1F1916] leading-tight [text-wrap:balance]">
                Manage listings and share your portfolio.
              </h3>
            </div>

            <div className="space-y-3 font-body text-xs sm:text-sm text-[#4B4039] leading-relaxed">
              <p>
                Portfolio gives you a clear overview of every artwork you have listed for sale.
                Filter works by Listed, Sold, or Cancelled status, check your payout wallets at a
                glance, and view live listing updates.
              </p>
              <p>
                Take down unsold listings anytime with a safe, free two-step confirmation. No
                penalties, no waiting periods, and no lock-ins.
              </p>
            </div>

            <ul className="space-y-2 font-body text-xs text-[#2A221D] pt-1">
              <li className="flex items-center gap-2">
                <CheckCircle2 size={14} className="text-[#0E8363] shrink-0" />
                <span>Instant filtering across all your listings</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 size={14} className="text-[#0E8363] shrink-0" />
                <span>One-click payout wallet verification</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 size={14} className="text-[#0E8363] shrink-0" />
                <span>Free two-step listing removal anytime</span>
              </li>
            </ul>

            <div className="pt-2 flex flex-wrap items-center gap-4">
              <a
                href="/portfolio"
                onClick={(e) => handleTabAnchor(e, 'portfolio')}
                className="inline-flex items-center gap-2 font-heading text-xs sm:text-[13px] font-bold text-[#D81B80] hover:underline no-underline"
              >
                <span>Open Portfolio</span>
                <ArrowRight size={14} />
              </a>
              <a
                href={getDocPath('privacy-cookies')}
                onClick={(e) => handleUrlAnchor(e, getDocPath('privacy-cookies'))}
                className="inline-flex items-center gap-1.5 font-heading text-xs font-semibold text-[#4B4039] hover:text-[#D81B80] no-underline hover:underline"
              >
                <BookOpen size={13} />
                <span>Account &amp; Privacy</span>
              </a>
            </div>
          </div>

          {/* Right: Mint Market Bordered Portfolio Snapshot with Authentic NFT Images */}
          <div className="lg:col-span-7">
            <div className="mm-glass-card rounded-2xl p-6 sm:p-8 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#1F1916]/10">
                <span className="font-heading text-xs font-bold text-[#1F1916] inline-flex items-center gap-2">
                  <SlidersHorizontal size={13} className="text-[#D81B80]" />
                  <span>Published Works Control &middot; Mint Market</span>
                </span>
                <div className="flex items-center gap-1.5 font-heading text-[11px]">
                  <span className="px-2.5 py-1 rounded-lg bg-[#1F1916] text-[#FFF9FB] font-semibold">
                    All (2)
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-[#E8D8C3]/65 text-[#4B4039]">
                    Listed (1)
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-[#E8D8C3]/65 text-[#4B4039]">
                    Sold (1)
                  </span>
                </div>
              </div>

              <div className="space-y-3.5">
                {[
                  {
                    title: 'Pixel Ember Dragon',
                    code: 'MM-007',
                    category: 'Pixel',
                    status: 'Listed',
                    statusColor: 'text-[#D81B80]',
                    priceSol: 1.5,
                    payout: '98iB...ZqWa',
                    width: 322,
                    height: 242,
                    imageUrl: AUTHENTIC_NFT_IMAGES.pixelDragon,
                  },
                  {
                    title: 'Bananini Ape Sculpture',
                    code: 'MM-006',
                    category: 'Meme',
                    status: 'Sold',
                    statusColor: 'text-[#16794F]',
                    priceSol: 1.85,
                    payout: '7xKm...4QpV',
                    width: 802,
                    height: 1036,
                    imageUrl: AUTHENTIC_NFT_IMAGES.monkeyBananaMeme,
                  },
                ].map((row) => (
                  <div
                    key={row.code}
                    className="rounded-xl bg-[#F1E5D5]/55 border border-[#FFF8EE]/70 p-4 flex items-center justify-between gap-4"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div
                        style={{ aspectRatio: `${row.width} / ${row.height}` }}
                        className="h-14 rounded-lg overflow-hidden border border-[#FFF8EE]/80 bg-[#FFF8EE]/75 p-1.5 flex items-center justify-center shrink-0"
                      >
                        <img
                          src={row.imageUrl}
                          alt={row.title}
                          width={row.width}
                          height={row.height}
                          className="w-full h-full object-contain block"
                        />
                      </div>
                      <div className="min-w-0 space-y-0.5">
                        <div className="font-heading text-xs sm:text-sm font-bold text-[#1F1916] truncate">
                          {row.title}
                        </div>
                        <div className="font-heading text-[11px] text-[#6C5E54] flex items-center gap-2">
                          <span>{row.code}</span>
                          <span aria-hidden="true">&middot;</span>
                          <span>by Mint Market</span>
                          <span aria-hidden="true">&middot;</span>
                          <span>Payout {row.payout}</span>
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0 space-y-0.5">
                      <div className="font-heading text-xs sm:text-sm font-bold text-[#1F1916] tabular-nums">
                        {formatSol(computeAllInclusiveBuyerPrice(row.priceSol).finalBuyerSol, 4)}
                      </div>
                      <div className={`font-heading text-[11px] font-semibold ${row.statusColor}`}>
                        {row.status}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </motion.div>
      </section>

      {/* ── SECTION 5: BREAKOUT PRICING, CHARGES & MARKETPLACE METRICS ── */}
      <motion.section
        id="section-pricing"
        aria-labelledby="pricing-breakout-heading"
        {...revealProps}
        data-testid="pricing-breakout-section"
        className="mm-glass-mint rounded-3xl p-8 sm:p-12 lg:p-16 border border-[#FFF8EE]/75 shadow-xl space-y-12 scroll-mt-24"
      >
        <div className="max-w-2xl mx-auto text-center space-y-2.5">
          <p className="font-heading text-[11px] font-bold tracking-[0.18em] uppercase text-[#D81B80]">
            Pricing &amp; Marketplace Fees
          </p>
          <h2
            id="pricing-breakout-heading"
            className="font-heading text-2xl sm:text-3xl font-bold text-[#1F1916] [text-wrap:balance]"
          >
            Straightforward pricing with zero hidden fees.
          </h2>
          <p className="font-body text-sm sm:text-[15px] text-[#4B4039]">
            Every charge is clear up front and settled at purchase—nothing stays hidden or locked.
          </p>
        </div>

        {/* Two Comparison Columns */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 sm:gap-8">
          {/* Column 1: List on Mint Market */}
          <div className="mm-glass-card rounded-2xl p-6 sm:p-8 flex flex-col justify-between gap-6">
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-heading text-lg font-bold text-[#1F1916]">
                    List on Mint Market
                  </h3>
                  <p className="font-body text-xs text-[#4B4039]">
                    Publish an artwork for open purchase in the gallery
                  </p>
                </div>
                <Layers size={20} className="text-[#D81B80] shrink-0" />
              </div>

              <div className="flex items-baseline gap-2 pt-1">
                <span className="font-heading text-3xl sm:text-4xl font-bold text-[#1F1916] tabular-nums">
                  0 SOL
                </span>
                <span className="font-body text-xs text-[#6C5E54]">upfront to publish</span>
              </div>

              <ul className="space-y-2.5 pt-2 border-t border-[#1F1916]/10 font-body text-xs sm:text-[13px] text-[#2A221D]">
                <li className="flex items-start gap-2.5">
                  <Check size={15} className="text-[#15803D] shrink-0 mt-0.5" />
                  <span>
                    Artist receives{' '}
                    <strong className="font-heading text-[#1F1916]">
                      {pricing.creatorKeepPercent}%
                    </strong>{' '}
                    of every sale straight to their payout wallet
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Check size={15} className="text-[#15803D] shrink-0 mt-0.5" />
                  <span>
                    Flat{' '}
                    <strong className="font-heading text-[#1F1916]">
                      {pricing.platformFeePercent}%
                    </strong>{' '}
                    marketplace fee applies only when an artwork sells
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Check size={15} className="text-[#15803D] shrink-0 mt-0.5" />
                  <span>
                    Minimum listing price of{' '}
                    <strong className="font-heading text-[#1F1916]">
                      {formatSol(pricing.minListingSol, 2)}
                    </strong>
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Check size={15} className="text-[#15803D] shrink-0 mt-0.5" />
                  <span>Cancel unsold listings anytime from Portfolio at zero charge</span>
                </li>
              </ul>
            </div>

            <a
              href="/mint"
              onClick={(e) => handleTabAnchor(e, 'mint-machine')}
              className="block text-center w-full py-3 px-4 rounded-xl bg-[#D81B80] text-[#FFF9FB] font-heading text-xs font-semibold cursor-pointer hover:brightness-105 transition-all shadow-md no-underline"
            >
              Publish a Listing
            </a>
          </div>

          {/* Column 2: Direct Self Mint */}
          <div className="mm-glass-card rounded-2xl p-6 sm:p-8 flex flex-col justify-between gap-6">
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-heading text-lg font-bold text-[#1F1916]">
                    Direct Self Mint
                  </h3>
                  <p className="font-body text-xs text-[#4B4039]">
                    Create a 1-of-1 artwork directly inside your personal wallet
                  </p>
                </div>
                <Wallet size={20} className="text-[#1F1916] shrink-0" />
              </div>

              <div className="flex items-baseline gap-2 pt-1">
                <span className="font-heading text-3xl sm:text-4xl font-bold text-[#1F1916] tabular-nums">
                  {formatSol(pricing.selfMintTotalSol, 3)}
                </span>
                <span className="font-body text-xs text-[#6C5E54]">flat fee</span>
              </div>

              <ul className="space-y-2.5 pt-2 border-t border-[#1F1916]/10 font-body text-xs sm:text-[13px] text-[#2A221D]">
                <li className="flex items-start gap-2.5">
                  <Check size={15} className="text-[#15803D] shrink-0 mt-0.5" />
                  <span>Artwork delivers straight into your connected Solana wallet</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Check size={15} className="text-[#15803D] shrink-0 mt-0.5" />
                  <span>
                    Single flat 0.025 SOL fee with no variable surcharges
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Check size={15} className="text-[#15803D] shrink-0 mt-0.5" />
                  <span>Ideal for archival studio pieces or private collector gifts</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Check size={15} className="text-[#15803D] shrink-0 mt-0.5" />
                  <span>Confirmed in one simple wallet approval</span>
                </li>
              </ul>
            </div>

            <a
              href="/mint"
              onClick={(e) => handleTabAnchor(e, 'mint-machine')}
              className="block text-center w-full py-3 px-4 rounded-xl bg-[#1F1916] text-[#FFF9FB] font-heading text-xs font-semibold cursor-pointer hover:brightness-110 transition-all shadow-md no-underline"
            >
              Start Direct Self Mint
            </a>
          </div>
        </div>

        {/* Crisp Marketplace Metric Tiles */}
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,11.5rem),1fr))] gap-[clamp(0.875rem,1.6vw,1.25rem)]">
          {[
            {
              label: 'Edition Cap',
              value: `${pricing.supplyCap}-of-${pricing.supplyCap}`,
              note: 'Every piece is singular',
              Icon: ShieldCheck,
            },
            {
              label: 'Marketplace Fee',
              value: `${pricing.platformFeePercent}%`,
              note: 'Paid only upon sale',
              Icon: Coins,
            },
            {
              label: 'Minimum Listing',
              value: formatSol(pricing.minListingSol, 2),
              note: 'Starting gallery price',
              Icon: Layers,
            },
            {
              label: 'Resale Fee',
              value: `${pricing.royaltyPercent}%`,
              note: 'Zero hidden follow-on fees',
              Icon: Repeat,
            },
          ].map((metric) => {
            const IconComponent = metric.Icon;
            return (
              <div
                key={metric.label}
                className="rounded-2xl bg-[#F1E5D5]/72 border border-[#FFF8EE]/75 p-4 sm:p-5 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2 text-[#6C5E54]">
                  <span className="font-heading text-[11px] font-semibold uppercase tracking-wide">
                    {metric.label}
                  </span>
                  <IconComponent size={14} className="text-[#D81B80] shrink-0" />
                </div>
                <div className="font-heading text-xl sm:text-2xl font-bold text-[#1F1916] tabular-nums">
                  {metric.value}
                </div>
                <div className="font-body text-[11px] text-[#4B4039]">{metric.note}</div>
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-center gap-4 pt-2 border-t border-[#1F1916]/10 font-heading text-xs font-semibold">
          <a
            href={getDocPath('pricing')}
            onClick={(e) => handleUrlAnchor(e, getDocPath('pricing'))}
            className="text-[#D81B80] hover:underline no-underline"
          >
            Read Full Pricing Breakdown
          </a>
          <span aria-hidden="true" className="text-[#1F1916]/25">&middot;</span>
          <a
            href={getDocPath('mint-market-vs-alternatives')}
            onClick={(e) => handleUrlAnchor(e, getDocPath('mint-market-vs-alternatives'))}
            className="text-[#1F1916] hover:text-[#D81B80] no-underline hover:underline"
          >
            Compare Mint Market vs Alternatives
          </a>
        </div>
      </motion.section>

      {/* ── SECTION 6: MARKETPLACE OVERVIEW & TERMS (Shifted Below Pricing Section, General Language) ── */}
      <motion.section
        id="section-rules"
        aria-labelledby="marketplace-terms-heading"
        data-testid="marketplace-economics-section"
        {...revealProps}
        className="mm-glass-card rounded-3xl p-8 sm:p-12 lg:p-16 space-y-8 scroll-mt-24"
      >
        <div className="max-w-3xl mx-auto text-center space-y-2.5">
          <p className="font-heading text-xs font-bold tracking-[0.16em] uppercase text-[#D81B80]">
            At a Glance
          </p>
          <h2
            id="marketplace-terms-heading"
            className="font-heading text-2xl sm:text-3xl font-bold text-[#1F1916] [text-wrap:balance]"
          >
            Marketplace Rules &amp; Fee Breakdown
          </h2>
          <p className="font-body text-xs sm:text-sm text-[#4B4039]">
            Clear numbers covering uniqueness, creator payouts, and collector ownership.
          </p>
        </div>

        <div className="overflow-x-auto pt-2">
          <table className="w-full text-left border-collapse font-body text-xs sm:text-[13px]">
            <thead>
              <tr className="border-b border-[#1F1916]/12 font-heading text-xs text-[#4B4039]">
                <th className="py-3 pr-4 font-semibold">Feature</th>
                <th className="py-3 pr-4 font-semibold">Rate / Rule</th>
                <th className="py-3 font-semibold">What It Means for You</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1F1916]/10 text-[#2A221D]">
              <tr>
                <td className="py-3.5 pr-4 font-heading font-semibold text-[#1F1916]">Edition Type</td>
                <td className="py-3.5 pr-4 font-heading font-bold text-[#D81B80]">Strictly 1-of-1</td>
                <td className="py-3.5 text-[#4B4039]">Every piece is completely unique with zero duplicate copies</td>
              </tr>
              <tr>
                <td className="py-3.5 pr-4 font-heading font-semibold text-[#1F1916]">Cost to List</td>
                <td className="py-3.5 pr-4 font-heading font-bold text-[#0E8363]">0.00 SOL</td>
                <td className="py-3.5 text-[#4B4039]">Artists list for free; network creation is covered by the buyer at checkout</td>
              </tr>
              <tr>
                <td className="py-3.5 pr-4 font-heading font-semibold text-[#1F1916]">Artist Payout</td>
                <td className="py-3.5 pr-4 font-heading font-bold text-[#1F1916]">91.9% of Sale</td>
                <td className="py-3.5 text-[#4B4039]">Sent straight to the artist&apos;s personal wallet the moment the work sells</td>
              </tr>
              <tr>
                <td className="py-3.5 pr-4 font-heading font-semibold text-[#1F1916]">Marketplace Fee</td>
                <td className="py-3.5 pr-4 font-heading font-bold text-[#1F1916]">8.1%</td>
                <td className="py-3.5 text-[#4B4039]">Covers gallery hosting, permanent artwork preservation, and delivery</td>
              </tr>
              <tr>
                <td className="py-3.5 pr-4 font-heading font-semibold text-[#1F1916]">Direct Wallet Mint</td>
                <td className="py-3.5 pr-4 font-heading font-bold text-[#1F1916]">0.025 SOL</td>
                <td className="py-3.5 text-[#4B4039]">Fee to place a new 1-of-1 artwork directly into your wallet</td>
              </tr>
              <tr>
                <td className="py-3.5 pr-4 font-heading font-semibold text-[#1F1916]">Resale Fees</td>
                <td className="py-3.5 pr-4 font-heading font-bold text-[#1F1916]">0% Added Fee</td>
                <td className="py-3.5 text-[#4B4039]">Full freedom to transfer or resell your artwork with zero extra charges</td>
              </tr>
              <tr>
                <td className="py-3.5 pr-4 font-heading font-semibold text-[#1F1916]">Supported Network</td>
                <td className="py-3.5 pr-4 font-heading font-bold text-[#1F1916]">Solana</td>
                <td className="py-3.5 text-[#4B4039]">Fast, low-cost confirmation directly through your Solana wallet</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-4 pt-3 border-t border-[#1F1916]/10 font-heading text-xs font-semibold">
          <a
            href="/trust"
            onClick={(e) => handleUrlAnchor(e, '/trust')}
            className="text-[#D81B80] hover:underline no-underline"
          >
            Trust &amp; Safety Overview
          </a>
          <span aria-hidden="true" className="text-[#1F1916]/25">&middot;</span>
          <a
            href="/facts"
            onClick={(e) => handleUrlAnchor(e, '/facts')}
            className="text-[#1F1916] hover:text-[#D81B80] no-underline hover:underline"
          >
            Key Platform Facts
          </a>
          <span aria-hidden="true" className="text-[#1F1916]/25">&middot;</span>
          <a
            href="/docs"
            onClick={(e) => handleTabAnchor(e, 'docs')}
            className="text-[#1F1916] hover:text-[#D81B80] no-underline hover:underline"
          >
            Read All Documentation Guides
          </a>
        </div>
      </motion.section>

      {/* ── SECTION 7: COLLECTOR & CREATOR FAQ (9 Items, Common Language & Deep Cross-Links) ── */}
      <motion.section
        id="section-faq"
        aria-labelledby="faq-section-heading"
        data-testid="home-faq-section"
        {...revealProps}
        className="space-y-10 pb-8 scroll-mt-24"
      >
        <div className="max-w-2xl mx-auto text-center space-y-2.5">
          <p className="font-heading text-xs font-bold tracking-[0.16em] uppercase text-[#D81B80]">
            Questions &amp; Answers
          </p>
          <h2
            id="faq-section-heading"
            className="font-heading text-2xl sm:text-3xl font-bold text-[#1F1916]"
          >
            Frequently Asked Questions
          </h2>
          <p className="font-body text-xs sm:text-sm text-[#4B4039]">
            Clear answers about artwork ownership, listing for free, getting paid, and platform safety.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-[clamp(1rem,2vw,1.5rem)] max-w-6xl mx-auto">
          <article className="mm-glass-card rounded-2xl p-[clamp(1.25rem,2.4vw,1.75rem)] flex flex-col justify-between gap-3" data-testid="faq-item-1">
            <div className="space-y-2.5">
              <h3 className="font-heading text-sm sm:text-base font-bold text-[#1F1916] flex items-center gap-2">
                <ShieldCheck size={15} className="text-[#D81B80] shrink-0" />
                <span>How is 1-of-1 exclusivity guaranteed?</span>
              </h3>
              <p className="font-body text-xs sm:text-[13px] text-[#4B4039] leading-relaxed">
                Every artwork on Mint Market is created as a single, unique item on Solana. Duplicate
                copies or extra editions are never issued, ensuring each collector owns the one and
                only original.
              </p>
            </div>
            <a
              href="/market"
              onClick={(e) => handleTabAnchor(e, 'mint-market')}
              className="font-heading text-[11px] font-bold text-[#D81B80] hover:underline no-underline inline-flex items-center gap-1 pt-1"
            >
              <span>Browse 1-of-1 artworks</span>
              <ArrowRight size={12} />
            </a>
          </article>

          <article className="mm-glass-card rounded-2xl p-[clamp(1.25rem,2.4vw,1.75rem)] flex flex-col justify-between gap-3" data-testid="faq-item-2">
            <div className="space-y-2.5">
              <h3 className="font-heading text-sm sm:text-base font-bold text-[#1F1916] flex items-center gap-2">
                <Tag size={15} className="text-[#D81B80] shrink-0" />
                <span>How does listing for free work?</span>
              </h3>
              <p className="font-body text-xs sm:text-[13px] text-[#4B4039] leading-relaxed">
                When you publish an artwork in Mint Machine, it goes live in the gallery immediately
                without charging you anything upfront. The final collectible is created on Solana
                the moment a buyer checks out.
              </p>
            </div>
            <a
              href="/mint"
              onClick={(e) => handleTabAnchor(e, 'mint-machine')}
              className="font-heading text-[11px] font-bold text-[#D81B80] hover:underline no-underline inline-flex items-center gap-1 pt-1"
            >
              <span>Open Mint Machine</span>
              <ArrowRight size={12} />
            </a>
          </article>

          <article className="mm-glass-card rounded-2xl p-[clamp(1.25rem,2.4vw,1.75rem)] flex flex-col justify-between gap-3" data-testid="faq-item-3">
            <div className="space-y-2.5">
              <h3 className="font-heading text-sm sm:text-base font-bold text-[#1F1916] flex items-center gap-2">
                <SlidersHorizontal size={15} className="text-[#D81B80] shrink-0" />
                <span>Can an artist cancel an unsold listing?</span>
              </h3>
              <p className="font-body text-xs sm:text-[13px] text-[#4B4039] leading-relaxed">
                Yes, anytime. Open your Portfolio and cancel any active listing with a
                quick two-step confirmation. It is completely free and takes effect right away.
              </p>
            </div>
            <a
              href="/portfolio"
              onClick={(e) => handleTabAnchor(e, 'portfolio')}
              className="font-heading text-[11px] font-bold text-[#D81B80] hover:underline no-underline inline-flex items-center gap-1 pt-1"
            >
              <span>Manage listings in Portfolio</span>
              <ArrowRight size={12} />
            </a>
          </article>

          <article className="mm-glass-card rounded-2xl p-[clamp(1.25rem,2.4vw,1.75rem)] flex flex-col justify-between gap-3" data-testid="faq-item-4">
            <div className="space-y-2.5">
              <h3 className="font-heading text-sm sm:text-base font-bold text-[#1F1916] flex items-center gap-2">
                <Wallet size={15} className="text-[#D81B80] shrink-0" />
                <span>Where does the money go when a piece sells?</span>
              </h3>
              <p className="font-body text-xs sm:text-[13px] text-[#4B4039] leading-relaxed">
                91.9% of the sale goes straight into the artist&apos;s designated wallet as soon as
                the purchase completes, while 8.1% supports Mint Market. There are never waiting
                queues or locked balances.
              </p>
            </div>
            <a
              href={getDocPath('pricing')}
              onClick={(e) => handleUrlAnchor(e, getDocPath('pricing'))}
              className="font-heading text-[11px] font-bold text-[#D81B80] hover:underline no-underline inline-flex items-center gap-1 pt-1"
            >
              <span>See pricing breakdown</span>
              <ArrowRight size={12} />
            </a>
          </article>

          <article className="mm-glass-card rounded-2xl p-[clamp(1.25rem,2.4vw,1.75rem)] flex flex-col justify-between gap-3" data-testid="faq-item-5">
            <div className="space-y-2.5">
              <h3 className="font-heading text-sm sm:text-base font-bold text-[#1F1916] flex items-center gap-2">
                <Sparkles size={15} className="text-[#D81B80] shrink-0" />
                <span>What is Direct Self Mint and when should I use it?</span>
              </h3>
              <p className="font-body text-xs sm:text-[13px] text-[#4B4039] leading-relaxed">
                Direct Self Mint creates a 1-of-1 artwork directly inside your own Solana wallet for
                a single flat 0.025 SOL fee—ideal for personal archives, collector gifts, or keeping a
                private edition.
              </p>
            </div>
            <a
              href={getDocPath('creator-guide')}
              onClick={(e) => handleUrlAnchor(e, getDocPath('creator-guide'))}
              className="font-heading text-[11px] font-bold text-[#D81B80] hover:underline no-underline inline-flex items-center gap-1 pt-1"
            >
              <span>Read the Artist Guide</span>
              <ArrowRight size={12} />
            </a>
          </article>

          <article className="mm-glass-card rounded-2xl p-[clamp(1.25rem,2.4vw,1.75rem)] flex flex-col justify-between gap-3" data-testid="faq-item-6">
            <div className="space-y-2.5">
              <h3 className="font-heading text-sm sm:text-base font-bold text-[#1F1916] flex items-center gap-2">
                <Repeat size={15} className="text-[#D81B80] shrink-0" />
                <span>Why does Mint Market charge 0% resale fees?</span>
              </h3>
              <p className="font-body text-xs sm:text-[13px] text-[#4B4039] leading-relaxed">
                Collectors keep full ownership and freedom to hold, gift, or trade their artwork
                anywhere without extra charges on future transfers, while artists earn a clear
                91.9% upfront on every primary sale.
              </p>
            </div>
            <a
              href={getDocPath('escrowless-and-zero-royalties')}
              onClick={(e) => handleUrlAnchor(e, getDocPath('escrowless-and-zero-royalties'))}
              className="font-heading text-[11px] font-bold text-[#D81B80] hover:underline no-underline inline-flex items-center gap-1 pt-1"
            >
              <span>Learn about 0% resale policy</span>
              <ArrowRight size={12} />
            </a>
          </article>

          <article className="mm-glass-card rounded-2xl p-[clamp(1.25rem,2.4vw,1.75rem)] flex flex-col justify-between gap-3" data-testid="faq-item-7">
            <div className="space-y-2.5">
              <h3 className="font-heading text-sm sm:text-base font-bold text-[#1F1916] flex items-center gap-2">
                <ImageIcon size={15} className="text-[#D81B80] shrink-0" />
                <span>Which wallets and artwork files are supported?</span>
              </h3>
              <p className="font-body text-xs sm:text-[13px] text-[#4B4039] leading-relaxed">
                Mint Market works with popular Solana wallets such as Phantom and Solflare. Artists
                can upload crisp PNG, JPG, or SVG files up to 5 MB (at least 720px) in their original
                aspect ratio.
              </p>
            </div>
            <a
              href={getDocPath('buyer-guide')}
              onClick={(e) => handleUrlAnchor(e, getDocPath('buyer-guide'))}
              className="font-heading text-[11px] font-bold text-[#D81B80] hover:underline no-underline inline-flex items-center gap-1 pt-1"
            >
              <span>Read Collector &amp; Wallet Guide</span>
              <ArrowRight size={12} />
            </a>
          </article>

          <article className="mm-glass-card rounded-2xl p-[clamp(1.25rem,2.4vw,1.75rem)] flex flex-col justify-between gap-3" data-testid="faq-item-8">
            <div className="space-y-2.5">
              <h3 className="font-heading text-sm sm:text-base font-bold text-[#1F1916] flex items-center gap-2">
                <Lock size={15} className="text-[#D81B80] shrink-0" />
                <span>How are artworks kept safe and accessible?</span>
              </h3>
              <p className="font-body text-xs sm:text-[13px] text-[#4B4039] leading-relaxed">
                Published artwork files and ownership details are preserved permanently without
                locking unsold works inside shared holding accounts. Buyers receive full ownership
                in one single wallet confirmation.
              </p>
            </div>
            <a
              href="/trust"
              onClick={(e) => handleUrlAnchor(e, '/trust')}
              className="font-heading text-[11px] font-bold text-[#D81B80] hover:underline no-underline inline-flex items-center gap-1 pt-1"
            >
              <span>View Trust &amp; Safety</span>
              <ArrowRight size={12} />
            </a>
          </article>

          <article className="mm-glass-card rounded-2xl p-[clamp(1.25rem,2.4vw,1.75rem)] flex flex-col justify-between gap-3" data-testid="faq-item-9">
            <div className="space-y-2.5">
              <h3 className="font-heading text-sm sm:text-base font-bold text-[#1F1916] flex items-center gap-2">
                <HelpCircle size={15} className="text-[#D81B80] shrink-0" />
                <span>Who builds and supports Mint Market?</span>
              </h3>
              <p className="font-body text-xs sm:text-[13px] text-[#4B4039] leading-relaxed">
                Mint Market is built and operated by nullminds from Udaipur, Rajasthan, Republic of
                India. Platform facts, legal terms, and direct support contacts are published openly
                for every artist and buyer.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <a
                href="/facts"
                onClick={(e) => handleUrlAnchor(e, '/facts')}
                className="font-heading text-[11px] font-bold text-[#D81B80] hover:underline no-underline inline-flex items-center gap-1"
              >
                <span>Platform Facts</span>
                <ArrowRight size={12} />
              </a>
              <span aria-hidden="true" className="text-[#1F1916]/25">&middot;</span>
              <a
                href="/docs"
                onClick={(e) => handleTabAnchor(e, 'docs')}
                className="font-heading text-[11px] font-semibold text-[#4B4039] hover:text-[#D81B80] no-underline hover:underline"
              >
                All 14 Guides
              </a>
            </div>
          </article>
        </div>
      </motion.section>
    </div>
  );
}
