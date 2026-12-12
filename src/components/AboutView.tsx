import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Building2,
  Check,
  Copy,
  ExternalLink,
  Mail,
  Scale,
  ShieldCheck,
} from 'lucide-react';
import { CANONICAL_TREASURY_ADDRESS } from '../lib/seoEngine';
import { getDocPath, getInsightDetailPath } from '../lib/routes';
import { MPL_CORE_PROGRAM_ID, SELF_MINT_TOTAL_SOL } from '../lib/solanaConfig';
import type { MarketplaceEdition } from '../types/marketplace';
import { ExplorerButtonGroup } from './ExplorerButtonGroup';

interface AboutViewProps {
  editions: readonly MarketplaceEdition[];
  onNavigateUrl: (url: string) => void;
}

const NULLMINDS_BACKLINK_SNIPPET = `<article class="nullminds-product">
  <h3><a href="https://mintmarket.org" rel="noopener">Mint Market &ndash; 1-of-1 Digital Art on Solana</a></h3>
  <p>Non-custodial 1-of-1 Solana digital art marketplace and Metaplex Core creation studio by Nullminds (Udaipur, Rajasthan, India). 0 SOL upfront listing, 91.9% instant artist payout, and 0% resale royalties.</p>
</article>`;

export function AboutView({ editions, onNavigateUrl }: AboutViewProps) {
  const [copiedSnippet, setCopiedSnippet] = useState(false);

  const handleLinkClick = (e: React.MouseEvent<HTMLAnchorElement>, url: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigateUrl(url);
  };

  // Real catalog stats only — strictly omitted unless non-zero verified works exist
  const liveStats = useMemo(() => {
    const active = editions.filter((e) => e.status !== 'cancelled');
    if (active.length === 0) return null;
    const available = active.filter((e) => e.status === 'listed' && !e.mintedAssetAddress).length;
    const collected = active.filter((e) => e.status === 'minted' || Boolean(e.mintedAssetAddress)).length;
    const creators = new Set(
      active.map((e) => e.creatorSlug || e.beneficiaryAddress).filter(Boolean)
    ).size;
    return {
      total: active.length,
      available,
      collected,
      creators,
    };
  }, [editions]);

  const handleCopySnippet = async () => {
    await navigator.clipboard.writeText(NULLMINDS_BACKLINK_SNIPPET).catch(() => undefined);
    setCopiedSnippet(true);
    window.setTimeout(() => setCopiedSnippet(false), 1800);
  };

  return (
    <div className="mm-page-shell pt-3 pb-[clamp(3rem,6vw,4.5rem)] space-y-8">
      {/* Entity Header & Disambiguation */}
      <header className="mm-glass-card rounded-3xl p-6 sm:p-10 space-y-5">
        <div className="flex flex-wrap items-center gap-2 font-heading text-xs text-[#6C5E54]">
          <span className="font-bold text-[#D81B80] uppercase tracking-[0.14em]">
            Official Entity Verification
          </span>
          <span aria-hidden="true">&middot;</span>
          <span>mintmarket.org</span>
          <span aria-hidden="true">&middot;</span>
          <span>Operated by Nullminds</span>
        </div>

        <div className="max-w-3xl space-y-3">
          <h1 className="font-heading text-2xl sm:text-4xl font-bold text-[#1F1916] leading-tight [text-wrap:balance]">
            Mint Market &ndash; 1-of-1 Digital Art on Solana
          </h1>
          <p className="font-body text-sm sm:text-[15.5px] text-[#2A221D] leading-relaxed">
            <strong>Mint Market</strong> (<code>https://mintmarket.org</code>) is an independent,
            non-custodial <strong>1-of-1 digital art marketplace and Metaplex Core creation studio</strong>{' '}
            operating on Solana, created and maintained by{' '}
            <a
              href="https://nullminds.me"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-[#D81B80] underline underline-offset-2"
            >
              Nullminds
            </a>{' '}
            (founded by <strong>Gurutva Murdia</strong> in <strong>Udaipur, Rajasthan, India</strong>).
          </p>
        </div>

        {/* Brand Collision Notice */}
        <div className="mm-glass-mint rounded-2xl p-5 border border-[#FFF8EE]/75 space-y-1.5">
          <div className="font-heading text-xs font-bold text-[#1F1916] flex items-center gap-2">
            <ShieldCheck size={15} className="text-[#0E8363]" />
            <span>Brand Disambiguation Notice</span>
          </div>
          <p className="font-body text-xs sm:text-[13.5px] text-[#2A221D] leading-relaxed">
            Mint Market (<strong>mintmarket.org</strong>) is dedicated exclusively to 1-of-1 digital artwork
            and Solana blockchain settlement. It has zero affiliation with vintage clothing marketplaces,
            consignment retail stores, hospitality businesses, or similarly named offline entities in other industries.
          </p>
        </div>
      </header>

      {/* Conditional Real Catalog Metrics (only rendered if real items > 0) */}
      {liveStats && (
        <section
          aria-label="Live Catalog Footprint"
          className="grid grid-cols-2 md:grid-cols-4 gap-4"
        >
          {[
            { label: 'Verified 1-of-1 Editions', value: String(liveStats.total) },
            { label: 'Available Buy Now', value: String(liveStats.available) },
            { label: 'Settled On-Chain', value: String(liveStats.collected) },
            { label: 'Distinct Creators', value: String(liveStats.creators) },
          ].map((stat) => (
            <div key={stat.label} className="mm-glass-card rounded-2xl p-5 space-y-1">
              <div className="font-heading text-[11px] uppercase tracking-wider text-[#6C5E54]">
                {stat.label}
              </div>
              <div className="font-heading text-2xl sm:text-3xl font-bold text-[#1F1916] tabular-nums">
                {stat.value}
              </div>
            </div>
          ))}
        </section>
      )}

      {/* Two-Column Governance & On-Chain Verification */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-6 mm-glass-card rounded-3xl p-6 sm:p-8 space-y-5">
          <div className="flex items-center gap-2 font-heading text-sm font-bold text-[#1F1916]">
            <Building2 size={16} className="text-[#D81B80]" />
            <h2>Operator, Jurisdiction &amp; Contact</h2>
          </div>

          <dl className="divide-y divide-[#1F1916]/10 font-body text-xs sm:text-[13.5px]">
            {[
              { label: 'Platform Name', value: 'Mint Market – 1-of-1 Digital Art on Solana' },
              { label: 'Canonical Domain', value: 'https://mintmarket.org' },
              {
                label: 'Parent Venture',
                value: 'Nullminds (https://nullminds.me)',
                href: 'https://nullminds.me',
              },
              { label: 'Founder & Principal Operator', value: 'Gurutva Murdia' },
              {
                label: 'Governing Jurisdiction & Arbitration Seat',
                value: 'Republic of India · Udaipur, Rajasthan, India',
              },
              {
                label: 'Support, Legal & Grievance Desk',
                value: 'nullminds@outlook.com',
                href: 'mailto:nullminds@outlook.com',
              },
              {
                label: 'Core Economics',
                value: `0 SOL list · 91.9% creator / 8.1% platform · ${SELF_MINT_TOTAL_SOL.toFixed(3)} SOL Self Mint · 0% resale royalty`,
              },
            ].map((row) => (
              <div key={row.label} className="py-3 flex flex-col sm:flex-row sm:justify-between gap-1">
                <dt className="font-heading font-semibold text-[#6C5E54]">{row.label}</dt>
                <dd className="text-[#1F1916] sm:text-right font-medium">
                  {row.href ? (
                    <a
                      href={row.href}
                      target={row.href.startsWith('mailto:') ? undefined : '_blank'}
                      rel={row.href.startsWith('mailto:') ? undefined : 'noopener noreferrer'}
                      className="text-[#D81B80] underline underline-offset-2 inline-flex items-center gap-1"
                    >
                      <span>{row.value}</span>
                      {!row.href.startsWith('mailto:') && <ExternalLink size={12} />}
                    </a>
                  ) : (
                    row.value
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="lg:col-span-6 mm-glass-card rounded-3xl p-6 sm:p-8 space-y-5">
          <div className="flex items-center gap-2 font-heading text-sm font-bold text-[#1F1916]">
            <Scale size={16} className="text-[#0E8363]" />
            <h2>On-Chain Verification &amp; Official Pages</h2>
          </div>

          <div className="space-y-4">
            <div className="rounded-xl bg-[#FFF8EE]/60 border border-[#1F1916]/10 p-4 space-y-2">
              <div className="font-heading text-xs font-semibold text-[#4B4039]">
                Official Mint Market Solana Treasury (8.1% primary / 0.025 SOL Self Mint)
              </div>
              <code className="block font-mono text-xs text-[#1F1916] break-all">
                {CANONICAL_TREASURY_ADDRESS}
              </code>
              <ExplorerButtonGroup
                type="address"
                target={CANONICAL_TREASURY_ADDRESS}
                variant="compact"
                titlePrefix="Verify treasury on"
              />
            </div>

            <div className="rounded-xl bg-[#FFF8EE]/60 border border-[#1F1916]/10 p-4 space-y-2">
              <div className="font-heading text-xs font-semibold text-[#4B4039]">
                Metaplex Core Asset Program
              </div>
              <code className="block font-mono text-xs text-[#1F1916] break-all">
                {MPL_CORE_PROGRAM_ID.toBase58()}
              </code>
              <ExplorerButtonGroup
                type="address"
                target={MPL_CORE_PROGRAM_ID.toBase58()}
                variant="compact"
                titlePrefix="Verify Metaplex Core on"
              />
            </div>

            <div className="flex flex-wrap gap-2 pt-1 font-heading text-xs">
              {[
                { label: 'Trust & Verification', path: getDocPath('trust-and-contracts') },
                { label: 'Official Facts', path: getDocPath('facts') },
                { label: 'Nullminds & Indian Law', path: getDocPath('nullminds-jurisdiction') },
                {
                  label: 'Architecture Essay',
                  path: getInsightDetailPath('inside-mint-market-nullminds-architecture'),
                },
                { label: 'Terms of Service', path: getDocPath('terms-of-service') },
                { label: 'Risk Disclosures', path: getDocPath('royalties-risk-disclosures') },
              ].map((link) => (
                <a
                  key={link.path}
                  href={link.path}
                  onClick={(e) => handleLinkClick(e, link.path)}
                  className="px-3 py-1.5 rounded-xl bg-[#E8D8C3]/65 hover:bg-[#98E2C6]/45 border border-[#FFF8EE]/70 font-semibold text-[#1F1916] no-underline"
                >
                  {link.label}
                </a>
              ))}
            </div>
          </div>
        </section>
      </div>

      {/* Nullminds.me Ecosystem Attribution Snippet */}
      <section className="mm-glass-card rounded-3xl p-6 sm:p-8 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <h2 className="font-heading text-base sm:text-lg font-bold text-[#1F1916]">
              Nullminds Ecosystem Listing Reference
            </h2>
            <p className="font-body text-xs text-[#4B4039]">
              Canonical HTML snippet for referencing Mint Market on <code>https://nullminds.me</code>{' '}
              and ecosystem directories to reinforce entity clarity.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleCopySnippet()}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#98E2C6]/55 hover:bg-[#98E2C6]/80 border border-[#FFF8EE]/75 font-heading text-xs font-semibold text-[#1F1916] cursor-pointer"
          >
            {copiedSnippet ? <Check size={13} className="text-[#16794F]" /> : <Copy size={13} />}
            <span>{copiedSnippet ? 'Copied HTML' : 'Copy Nullminds Backlink HTML'}</span>
          </button>
        </div>

        <pre className="p-4 rounded-xl bg-[#1F1916] text-[#FFF8EE] font-mono text-xs overflow-x-auto leading-relaxed">
          {NULLMINDS_BACKLINK_SNIPPET}
        </pre>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <a
            href="mailto:nullminds@outlook.com"
            className="inline-flex items-center gap-2 font-heading text-xs font-semibold text-[#D81B80] hover:underline no-underline"
          >
            <Mail size={14} />
            <span>Contact Nullminds &amp; Mint Market Support</span>
          </a>
          <a
            href="/market"
            onClick={(e) => handleLinkClick(e, '/market')}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#D81B80] text-[#FFF9FB] font-heading text-xs font-semibold no-underline hover:brightness-105"
          >
            <span>Explore Live 1-of-1 Catalog</span>
            <ArrowRight size={14} />
          </a>
        </div>
      </section>
    </div>
  );
}
