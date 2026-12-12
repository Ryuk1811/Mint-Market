import { useState } from 'react';
import { Check, Copy, ExternalLink, Mail } from 'lucide-react';
import { DOCS_PAGES } from '../data/docsContent';
import { NFT_TYPES } from '../lib/nftTypes';
import { getDocPath, getMarketCategoryPath } from '../lib/routes';
import { BrandSignature } from './BrandIdentity';

const SUPPORT_EMAIL = 'nullminds@outlook.com';
const NULLMINDS_URL = 'https://nullminds.me';

interface SiteFooterProps {
  onOpenDoc?: (pageId: string) => void;
  onNavigateUrl?: (url: string) => void;
}

const CORE_PAGE_COMPONENTS = [
  { code: 'P01', href: '/', label: 'Home', subtitle: 'Platform overview & FAQ' },
  { code: 'P02', href: '/market', label: 'Mint Market', subtitle: 'Browse 1-of-1 artwork gallery' },
  { code: 'P03', href: '/mint', label: 'Mint Machine', subtitle: 'Upload & publish studio' },
  { code: 'P04', href: '/portfolio', label: 'Portfolio', subtitle: 'Listings, payouts & public profile' },
  { code: 'P05', href: '/docs', label: 'Help & Guides', subtitle: '14-chapter resource library' },
  {
    code: 'P06',
    href: '/trust',
    docId: 'trust-and-contracts',
    label: 'Trust & Safety',
    subtitle: 'Ownership & wallet safeguards',
    testId: 'footer-link-trust',
  },
  {
    code: 'P07',
    href: '/facts',
    docId: 'facts',
    label: 'Key Facts',
    subtitle: 'Verified fees & platform identity',
    testId: 'footer-link-facts',
  },
] as const;

const HOME_CONTENT_COMPONENTS = [
  { code: 'L01', href: '/#section-hero', label: 'Hero Showcase', subtitle: 'Collector & artist introduction' },
  { code: 'L02', href: '/#section-categories', label: 'Art Categories', subtitle: 'Jump across 10 creative styles' },
  { code: 'L03', href: '/#section-promises', label: 'Core Promises', subtitle: '1-of-1, free listing & fast payout' },
  { code: 'L04', href: '/#section-how-it-works', label: 'How It Works', subtitle: 'Market, Studio & Portfolio tour' },
  { code: 'L05', href: '/#section-pricing', label: 'Pricing & Fees', subtitle: 'Free listing vs 0.025 SOL self mint' },
  { code: 'L06', href: '/#section-rules', label: 'Marketplace Rules', subtitle: 'Side-by-side rate summary table' },
  { code: 'L07', href: '/#section-faq', label: '9-Item FAQ', subtitle: 'Common questions & answers' },
] as const;

const DOC_TEST_ID_BY_ID: Record<string, string> = {
  'terms-of-service': 'footer-link-terms',
  'privacy-cookies': 'footer-link-privacy',
  'royalties-risk-disclosures': 'footer-link-risk',
};

export function SiteFooter({ onOpenDoc, onNavigateUrl }: SiteFooterProps) {
  const [copiedEmail, setCopiedEmail] = useState(false);

  const firstDocGroup = DOCS_PAGES.slice(0, 7);
  const secondDocGroup = DOCS_PAGES.slice(7);

  const handleCopySupport = async () => {
    try {
      await navigator.clipboard.writeText(SUPPORT_EMAIL);
      setCopiedEmail(true);
      window.setTimeout(() => setCopiedEmail(false), 1800);
    } catch {
      // Clipboard access denied in restricted browser frame
    }
  };

  const handleInternalLink = (
    e: React.MouseEvent<HTMLAnchorElement>,
    href: string,
    docId?: string
  ) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }
    if (onNavigateUrl || (docId && onOpenDoc)) {
      e.preventDefault();
      if (onNavigateUrl) {
        onNavigateUrl(href);
      } else if (docId && onOpenDoc) {
        onOpenDoc(docId);
      }
    }
  };

  return (
    <footer
      data-testid="global-site-footer"
      className="relative z-10 mt-16 border-t border-[#1F1916]/12 bg-[#E8D8C3]/70 backdrop-blur-md"
    >
      <div className="mm-page-shell py-10 sm:py-14 space-y-6 sm:space-y-8">
        {/* Top Component Directory Grid: Brand + Pages + Home Sections */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-5 sm:gap-6">
          {/* Card 1: Brand, Identity & Support */}
          <div className="lg:col-span-4 rounded-2xl bg-[#FFF8EE]/60 border border-[#FFF8EE]/85 p-5 sm:p-6 flex flex-col justify-between gap-5 shadow-xs">
            <div className="space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <BrandSignature />
                <span className="font-mono text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-[#98E2C6]/55 text-[#1F1916]">
                  ID &middot; MM-00
                </span>
              </div>

              <p className="font-body text-xs sm:text-[13px] text-[#4B4039] leading-relaxed">
                Strictly 1-of-1 digital art marketplace and creation studio on Solana. Zero
                upfront listing fees, instant 91.9% artist payouts, and 0% resale royalties.
              </p>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <a
                  href={`mailto:${SUPPORT_EMAIL}`}
                  aria-label="Email support at nullminds@outlook.com"
                  className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-[#98E2C6]/45 hover:bg-[#98E2C6]/70 border border-[#FFF8EE]/80 font-heading text-xs font-semibold text-[#1F1916] transition-colors no-underline"
                >
                  <Mail size={13} className="text-[#D81B80]" />
                  <span>{SUPPORT_EMAIL}</span>
                </a>
                <button
                  type="button"
                  onClick={() => void handleCopySupport()}
                  aria-label="Copy support email address"
                  className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-[#E8D8C3]/80 hover:bg-[#98E2C6]/55 border border-[#FFF8EE]/80 text-[#4B4039] hover:text-[#1F1916] transition-colors cursor-pointer shrink-0"
                >
                  {copiedEmail ? <Check size={13} className="text-[#15803D]" /> : <Copy size={13} />}
                </button>
              </div>
            </div>

            <div className="pt-4 border-t border-[#1F1916]/10 flex flex-wrap items-center justify-between gap-2 text-xs">
              <a
                href={NULLMINDS_URL}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="footer-nullminds-link"
                className="inline-flex items-center gap-1 font-heading font-semibold text-[#4B4039] hover:text-[#D81B80] underline decoration-[#4B4039]/35 underline-offset-4 hover:decoration-[#D81B80] transition-colors"
              >
                <span>a nullminds project</span>
                <ExternalLink size={11} />
              </a>
              <span className="font-body text-[11px] text-[#6C5E54]">
                &copy; {new Date().getFullYear()} Mint Market
              </span>
            </div>
          </div>

          {/* Card 2: Website Pages (P01 - P07) */}
          <nav
            aria-label="Website Page Identifiers"
            className="lg:col-span-4 rounded-2xl bg-[#FFF8EE]/60 border border-[#FFF8EE]/85 p-5 sm:p-6 space-y-4 shadow-xs"
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#1F1916]/10">
              <h2 className="font-heading text-xs font-bold uppercase tracking-[0.14em] text-[#1F1916]">
                Website Pages
              </h2>
              <span className="font-mono text-[10px] font-bold text-[#6C5E54]">P01&ndash;P07</span>
            </div>

            <ul className="grid grid-cols-1 gap-2">
              {CORE_PAGE_COMPONENTS.map((item) => (
                <li key={item.code}>
                  <a
                    href={item.href}
                    onClick={(e) =>
                      handleInternalLink(e, item.href, 'docId' in item ? item.docId : undefined)
                    }
                    data-testid={'testId' in item ? item.testId : undefined}
                    className="group flex items-center justify-between gap-3 px-2.5 py-1.5 rounded-xl hover:bg-[#98E2C6]/30 transition-colors no-underline"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-[#E8D8C3]/85 text-[#4B4039] group-hover:bg-[#D81B80] group-hover:text-[#FFF9FB] transition-colors shrink-0">
                        {item.code}
                      </span>
                      <span className="font-heading text-xs font-semibold text-[#1F1916] group-hover:text-[#D81B80] truncate">
                        {item.label}
                      </span>
                    </div>
                    <span className="font-body text-[11px] text-[#6C5E54] truncate hidden sm:inline">
                      {item.subtitle}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          {/* Card 3: Landing Content Sections (L01 - L07) */}
          <nav
            aria-label="Home Page Section Identifiers"
            className="lg:col-span-4 rounded-2xl bg-[#FFF8EE]/60 border border-[#FFF8EE]/85 p-5 sm:p-6 space-y-4 shadow-xs"
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#1F1916]/10">
              <h2 className="font-heading text-xs font-bold uppercase tracking-[0.14em] text-[#1F1916]">
                Home Page Sections
              </h2>
              <span className="font-mono text-[10px] font-bold text-[#6C5E54]">L01&ndash;L07</span>
            </div>

            <ul className="grid grid-cols-1 gap-2">
              {HOME_CONTENT_COMPONENTS.map((section) => (
                <li key={section.code}>
                  <a
                    href={section.href}
                    onClick={(e) => handleInternalLink(e, section.href)}
                    className="group flex items-center justify-between gap-3 px-2.5 py-1.5 rounded-xl hover:bg-[#98E2C6]/30 transition-colors no-underline"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-[#E8D8C3]/85 text-[#4B4039] group-hover:bg-[#1F1916] group-hover:text-[#FFF9FB] transition-colors shrink-0">
                        {section.code}
                      </span>
                      <span className="font-heading text-xs font-semibold text-[#1F1916] group-hover:text-[#D81B80] truncate">
                        {section.label}
                      </span>
                    </div>
                    <span className="font-body text-[11px] text-[#6C5E54] truncate hidden sm:inline">
                      {section.subtitle}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </div>

        {/* Middle Row: 10 Artwork Medium Hubs (M01 - M10) */}
        <nav
          aria-label="Art Category Page Identifiers"
          className="rounded-2xl bg-[#FFF8EE]/60 border border-[#FFF8EE]/85 p-5 sm:p-6 space-y-4 shadow-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#1F1916]/10">
            <h2 className="font-heading text-xs font-bold uppercase tracking-[0.14em] text-[#1F1916]">
              Marketplace Art Categories
            </h2>
            <span className="font-mono text-[10px] font-bold text-[#6C5E54]">
              M01&ndash;M10 &middot; Ten Dedicated Category Galleries
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5 sm:gap-3">
            {NFT_TYPES.map((typeItem, idx) => {
              const code = `M${String(idx + 1).padStart(2, '0')}`;
              const href = getMarketCategoryPath(typeItem.id);
              return (
                <a
                  key={typeItem.id}
                  href={href}
                  onClick={(e) => handleInternalLink(e, href)}
                  className="group flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-[#FFF8EE]/75 border border-[#1F1916]/10 hover:border-[#D81B80]/55 hover:bg-[#98E2C6]/25 transition-all no-underline"
                >
                  <span
                    aria-hidden="true"
                    className="w-2.5 h-2.5 rounded-[3px] shrink-0"
                    style={{
                      backgroundColor: typeItem.indicatorHex,
                      border: typeItem.borderHex ? `1px solid ${typeItem.borderHex}` : undefined,
                    }}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="font-mono text-[10px] font-bold text-[#6C5E54]">{code}</div>
                    <div className="font-heading text-xs font-semibold text-[#1F1916] group-hover:text-[#D81B80] truncate">
                      {typeItem.label}
                    </div>
                  </div>
                </a>
              );
            })}
          </div>
        </nav>

        {/* Bottom Row: All 14 Guides & Policy Documents (D01 - D14) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6">
          <nav
            aria-label="Platform Guides and Economics Identifiers"
            className="lg:col-span-6 rounded-2xl bg-[#FFF8EE]/60 border border-[#FFF8EE]/85 p-5 sm:p-6 space-y-4 shadow-xs"
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#1F1916]/10">
              <h2 className="font-heading text-xs font-bold uppercase tracking-[0.14em] text-[#1F1916]">
                Guides &amp; Pricing Chapters
              </h2>
              <span className="font-mono text-[10px] font-bold text-[#6C5E54]">D01&ndash;D07</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {firstDocGroup.map((doc, idx) => {
                const code = `D${String(idx + 1).padStart(2, '0')}`;
                const href = getDocPath(doc.id);
                return (
                  <a
                    key={doc.id}
                    href={href}
                    onClick={(e) => handleInternalLink(e, href, doc.id)}
                    data-testid={DOC_TEST_ID_BY_ID[doc.id]}
                    className="group flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-[#98E2C6]/30 transition-colors no-underline"
                  >
                    <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-[#E8D8C3]/85 text-[#4B4039] group-hover:bg-[#D81B80] group-hover:text-[#FFF9FB] transition-colors shrink-0">
                      {code}
                    </span>
                    <div className="min-w-0">
                      <div className="font-heading text-xs font-semibold text-[#1F1916] group-hover:text-[#D81B80] truncate">
                        {doc.navLabel}
                      </div>
                      <div className="font-body text-[10px] text-[#6C5E54] truncate">
                        {doc.group}
                      </div>
                    </div>
                  </a>
                );
              })}
            </div>
          </nav>

          <nav
            aria-label="Legal, Policies and Trust Identifiers"
            className="lg:col-span-6 rounded-2xl bg-[#FFF8EE]/60 border border-[#FFF8EE]/85 p-5 sm:p-6 space-y-4 shadow-xs"
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#1F1916]/10">
              <h2 className="font-heading text-xs font-bold uppercase tracking-[0.14em] text-[#1F1916]">
                Trust, Legal &amp; Policy Chapters
              </h2>
              <span className="font-mono text-[10px] font-bold text-[#6C5E54]">D08&ndash;D14</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {secondDocGroup.map((doc, idx) => {
                const code = `D${String(idx + 8).padStart(2, '0')}`;
                const href = getDocPath(doc.id);
                return (
                  <a
                    key={doc.id}
                    href={href}
                    onClick={(e) => handleInternalLink(e, href, doc.id)}
                    data-testid={DOC_TEST_ID_BY_ID[doc.id]}
                    className="group flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-[#98E2C6]/30 transition-colors no-underline"
                  >
                    <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-[#E8D8C3]/85 text-[#4B4039] group-hover:bg-[#D81B80] group-hover:text-[#FFF9FB] transition-colors shrink-0">
                      {code}
                    </span>
                    <div className="min-w-0">
                      <div className="font-heading text-xs font-semibold text-[#1F1916] group-hover:text-[#D81B80] truncate">
                        {doc.navLabel}
                      </div>
                      <div className="font-body text-[10px] text-[#6C5E54] truncate">
                        {doc.group}
                      </div>
                    </div>
                  </a>
                );
              })}
            </div>
          </nav>
        </div>

        {/* Bottom Public Feeds & Jurisdiction Strip */}
        <div className="pt-2 flex flex-wrap items-center justify-between gap-3 text-[11px] font-body text-[#6C5E54]">
          <span>
            Mint Market &middot; Independent 1-of-1 Digital Art Marketplace operated by nullminds
            (Udaipur, Rajasthan, Republic of India).
          </span>
          <div className="flex flex-wrap items-center gap-4 font-heading font-semibold">
            <a
              href="/rss.xml"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#4B4039] hover:text-[#D81B80] no-underline hover:underline"
            >
              Gallery Feed (RSS)
            </a>
            <a
              href="/sitemap.xml"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#4B4039] hover:text-[#D81B80] no-underline hover:underline"
            >
              Site Index (XML)
            </a>
            <a
              href="/docs/terms-of-service"
              onClick={(e) => handleInternalLink(e, '/docs/terms-of-service', 'terms-of-service')}
              className="text-[#4B4039] hover:text-[#D81B80] no-underline hover:underline"
            >
              Terms of Service
            </a>
            <a
              href="/docs/privacy-cookies"
              onClick={(e) => handleInternalLink(e, '/docs/privacy-cookies', 'privacy-cookies')}
              className="text-[#4B4039] hover:text-[#D81B80] no-underline hover:underline"
            >
              Privacy Policy
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
