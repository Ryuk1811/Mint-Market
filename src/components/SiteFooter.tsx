import { useState } from 'react';
import { Check, Copy, Mail, ShieldCheck } from 'lucide-react';
import {
  getDocPath,
  getAboutPath,
  getInsightsPath,
  getInsightDetailPath,
  getMarketFilterPath,
} from '../lib/routes';
import { NFT_TYPES } from '../lib/nftTypes';
import { DOCS_PAGES } from '../data/docsContent';
import { INSIGHTS_ARTICLES } from '../data/insightsContent';
import { CANONICAL_TREASURY_ADDRESS } from '../lib/seoEngine';
import { MPL_CORE_PROGRAM_ID } from '../lib/solanaConfig';
import { BrandSignature } from './BrandIdentity';
import type { NavTabId } from '../types/marketplace';

const SUPPORT_EMAIL = 'nullminds@outlook.com';
const NULLMINDS_URL = 'https://nullminds.me';

interface SiteFooterProps {
  onOpenDoc?: (pageId: string) => void;
  onNavigateUrl?: (url: string) => void;
  onNavigateTab?: (tab: NavTabId) => void;
}

export interface SiteComponentEntry {
  id: string;
  label: string;
  href: string;
  external?: boolean;
}

export const SITE_COMPONENT_DIRECTORY = {
  corePages: [
    { id: 'MM-01.1', label: 'Home Overview', href: '/' },
    { id: 'MM-01.2', label: 'Mint Market Gallery', href: '/market' },
    { id: 'MM-01.3', label: 'Mint Machine Studio', href: '/mint' },
    { id: 'MM-01.4', label: 'Creator Portfolio', href: '/portfolio' },
    { id: 'MM-01.5', label: 'About Mint Market', href: getAboutPath() },
    { id: 'MM-01.6', label: 'Insights Hub', href: getInsightsPath() },
    { id: 'MM-01.7', label: 'Documentation Index', href: '/docs' },
  ] satisfies readonly SiteComponentEntry[],
  mediums: NFT_TYPES.map((item, idx) => ({
    id: `MM-02.${String(idx + 1).padStart(2, '0')}`,
    label: item.label,
    href: getMarketFilterPath({ category: item.id }),
  })) satisfies readonly SiteComponentEntry[],
  insights: INSIGHTS_ARTICLES.map((article) => ({
    id: `MM-03.${article.number}`,
    label: article.title,
    href: getInsightDetailPath(article.slug),
  })) satisfies readonly SiteComponentEntry[],
  docs: DOCS_PAGES.map((doc) => ({
    id: `MM-04.${doc.number}`,
    label: doc.shortLabel,
    href: getDocPath(doc.id),
  })) satisfies readonly SiteComponentEntry[],
  verificationAndFeeds: [
    {
      id: 'MM-05.1',
      label: 'Platform Treasury (Solscan)',
      href: `https://solscan.io/account/${CANONICAL_TREASURY_ADDRESS}`,
      external: true,
    },
    {
      id: 'MM-05.2',
      label: 'Solana Collectible Program (Solscan)',
      href: `https://solscan.io/account/${MPL_CORE_PROGRAM_ID.toBase58()}`,
      external: true,
    },
    { id: 'MM-05.3', label: 'XML Sitemap', href: '/sitemap.xml', external: true },
    { id: 'MM-05.4', label: 'RSS Feed', href: '/feed.xml', external: true },
    { id: 'MM-05.5', label: 'LLMs Overview', href: '/llms.txt', external: true },
  ] satisfies readonly SiteComponentEntry[],
  operatorAndSupport: [
    { id: 'MM-06.1', label: 'Nullminds Studio', href: NULLMINDS_URL, external: true },
    { id: 'MM-06.2', label: 'Support Email', href: `mailto:${SUPPORT_EMAIL}`, external: true },
    { id: 'MM-06.3', label: 'Security Policy', href: '/.well-known/security.txt', external: true },
  ] satisfies readonly SiteComponentEntry[],
} as const;

export function SiteFooter({ onOpenDoc, onNavigateUrl }: SiteFooterProps) {
  const [copiedEmail, setCopiedEmail] = useState(false);

  const handleCopySupport = async () => {
    try {
      await navigator.clipboard.writeText(SUPPORT_EMAIL);
      setCopiedEmail(true);
      window.setTimeout(() => setCopiedEmail(false), 1800);
    } catch {
      // Clipboard access denied in restricted frame
    }
  };

  const handleLinkClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    href: string
  ) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }
    if (onNavigateUrl) {
      e.preventDefault();
      onNavigateUrl(href);
    }
  };

  const handleDocLinkClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    docId: string,
    href: string
  ) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }
    if (onNavigateUrl) {
      e.preventDefault();
      onNavigateUrl(href);
      return;
    }
    if (onOpenDoc) {
      e.preventDefault();
      onOpenDoc(docId);
    }
  };

  return (
    <footer
      data-testid="global-site-footer"
      className="relative z-10 mt-10 border-t border-[#1F1916]/12 bg-[#E8D8C3]/75 backdrop-blur-md"
    >
      <div className="mm-page-shell py-7 sm:py-8 space-y-6">
        {/* Compact Essential 4-Column Footer */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 sm:gap-8">
          {/* Column 1: Platform */}
          <div className="space-y-2.5">
            <h4 className="font-heading text-[11px] font-bold uppercase tracking-wider text-[#D81B80]">
              Platform
            </h4>
            <ul className="space-y-1.5 font-heading text-xs text-[#4B4039]">
              <li>
                <a href="/" onClick={(e) => handleLinkClick(e, '/')} className="hover:text-[#D81B80] transition-colors">
                  Home
                </a>
              </li>
              <li>
                <a href="/market" onClick={(e) => handleLinkClick(e, '/market')} className="hover:text-[#D81B80] transition-colors">
                  Mint Market Gallery
                </a>
              </li>
              <li>
                <a href="/mint" onClick={(e) => handleLinkClick(e, '/mint')} className="hover:text-[#D81B80] transition-colors">
                  Mint Machine Studio
                </a>
              </li>
              <li>
                <a href="/portfolio" onClick={(e) => handleLinkClick(e, '/portfolio')} className="hover:text-[#D81B80] transition-colors">
                  Portfolio
                </a>
              </li>
            </ul>
          </div>

          {/* Column 2: Resources */}
          <div className="space-y-2.5">
            <h4 className="font-heading text-[11px] font-bold uppercase tracking-wider text-[#D81B80]">
              Resources
            </h4>
            <ul className="space-y-1.5 font-heading text-xs text-[#4B4039]">
              <li>
                <a href={getAboutPath()} onClick={(e) => handleLinkClick(e, getAboutPath())} className="hover:text-[#D81B80] transition-colors">
                  About Mint Market
                </a>
              </li>
              <li>
                <a href={getInsightsPath()} onClick={(e) => handleLinkClick(e, getInsightsPath())} className="hover:text-[#D81B80] transition-colors">
                  Insights &amp; Guides
                </a>
              </li>
              <li>
                <a href="/docs" onClick={(e) => handleLinkClick(e, '/docs')} className="hover:text-[#D81B80] transition-colors">
                  Documentation
                </a>
              </li>
              <li>
                <a
                  href={getDocPath('trust-and-contracts')}
                  onClick={(e) => handleDocLinkClick(e, 'trust-and-contracts', getDocPath('trust-and-contracts'))}
                  className="hover:text-[#D81B80] transition-colors"
                >
                  Trust &amp; Verification
                </a>
              </li>
            </ul>
          </div>

          {/* Column 3: Legal */}
          <div className="space-y-2.5">
            <h4 className="font-heading text-[11px] font-bold uppercase tracking-wider text-[#D81B80]">
              Legal
            </h4>
            <ul className="space-y-1.5 font-heading text-xs text-[#4B4039]">
              <li>
                <a
                  href={getDocPath('terms-of-service')}
                  onClick={(e) => handleDocLinkClick(e, 'terms-of-service', getDocPath('terms-of-service'))}
                  className="hover:text-[#D81B80] transition-colors"
                >
                  Terms of Service
                </a>
              </li>
              <li>
                <a
                  href={getDocPath('privacy-cookies')}
                  onClick={(e) => handleDocLinkClick(e, 'privacy-cookies', getDocPath('privacy-cookies'))}
                  className="hover:text-[#D81B80] transition-colors"
                >
                  Privacy &amp; Cookies
                </a>
              </li>
              <li>
                <a
                  href={getDocPath('royalties-risk-disclosures')}
                  onClick={(e) => handleDocLinkClick(e, 'royalties-risk-disclosures', getDocPath('royalties-risk-disclosures'))}
                  className="hover:text-[#D81B80] transition-colors"
                >
                  Risk Disclosures
                </a>
              </li>
              <li>
                <a
                  href={getDocPath('facts')}
                  onClick={(e) => handleDocLinkClick(e, 'facts', getDocPath('facts'))}
                  className="hover:text-[#D81B80] transition-colors"
                >
                  Facts &amp; Specs
                </a>
              </li>
            </ul>
          </div>

          {/* Column 4: Support */}
          <div className="space-y-2.5">
            <h4 className="font-heading text-[11px] font-bold uppercase tracking-wider text-[#D81B80]">
              Support
            </h4>
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <a
                  href={`mailto:${SUPPORT_EMAIL}`}
                  aria-label="Email support at nullminds@outlook.com"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#98E2C6]/45 hover:bg-[#98E2C6]/70 border border-[#FFF8EE]/75 font-heading text-xs font-semibold text-[#1F1916] transition-colors"
                >
                  <Mail size={12} className="text-[#D81B80]" />
                  <span>{SUPPORT_EMAIL}</span>
                </a>
                <button
                  type="button"
                  onClick={() => void handleCopySupport()}
                  aria-label="Copy support email address"
                  className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-[#E8D8C3]/80 hover:bg-[#98E2C6]/55 border border-[#FFF8EE]/75 text-[#4B4039] hover:text-[#1F1916] transition-colors cursor-pointer shrink-0"
                >
                  {copiedEmail ? <Check size={12} className="text-[#15803D]" /> : <Copy size={12} />}
                </button>
              </div>
              <div className="flex items-center gap-1.5 text-[11px] text-[#0E8363] font-heading font-semibold">
                <ShieldCheck size={13} />
                <span>Strictly 1-of-1 &middot; 0% Resale Fees</span>
              </div>
            </div>
          </div>
        </div>

        {/* Full Website Component Directory Preserved in Code & Accessible DOM */}
        <nav aria-label="Complete Site Component Directory" className="sr-only">
          <ul>
            {SITE_COMPONENT_DIRECTORY.corePages.map((entry) => (
              <li key={entry.id}>
                <a href={entry.href} onClick={(e) => handleLinkClick(e, entry.href)} data-component-id={entry.id}>
                  {entry.id} {entry.label}
                </a>
              </li>
            ))}
            {SITE_COMPONENT_DIRECTORY.mediums.map((entry) => (
              <li key={entry.id}>
                <a href={entry.href} onClick={(e) => handleLinkClick(e, entry.href)} data-component-id={entry.id}>
                  {entry.id} {entry.label}
                </a>
              </li>
            ))}
            {SITE_COMPONENT_DIRECTORY.insights.map((entry) => (
              <li key={entry.id}>
                <a href={entry.href} onClick={(e) => handleLinkClick(e, entry.href)} data-component-id={entry.id}>
                  {entry.id} {entry.label}
                </a>
              </li>
            ))}
            {DOCS_PAGES.map((doc) => {
              const id = `MM-04.${doc.number}`;
              const href = getDocPath(doc.id);
              return (
                <li key={id}>
                  <a href={href} onClick={(e) => handleDocLinkClick(e, doc.id, href)} data-component-id={id}>
                    {id} {doc.shortLabel}
                  </a>
                </li>
              );
            })}
            {SITE_COMPONENT_DIRECTORY.verificationAndFeeds.map((entry) => (
              <li key={entry.id}>
                <a href={entry.href} target="_blank" rel="noopener noreferrer" data-component-id={entry.id}>
                  {entry.id} {entry.label}
                </a>
              </li>
            ))}
            {SITE_COMPONENT_DIRECTORY.operatorAndSupport.map((entry) => (
              <li key={entry.id}>
                <a href={entry.href} target="_blank" rel="noopener noreferrer" data-component-id={entry.id}>
                  {entry.id} {entry.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        {/* Bottom Bar: Brand & Copyright */}
        <div className="pt-5 border-t border-[#1F1916]/10 flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left">
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5">
            <BrandSignature logoSizeClassName="w-6 h-6" wordmarkSizeClassName="text-xs" />
            <span aria-hidden="true" className="text-[#6C5E54]">&middot;</span>
            <a
              href={NULLMINDS_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="font-heading text-xs font-medium text-[#4B4039] hover:text-[#D81B80] underline underline-offset-4"
            >
              a nullminds project
            </a>
          </div>

          <p className="font-body text-xs text-[#6C5E54]">
            &copy; {new Date().getFullYear()} Mint Market &middot; Udaipur, India &middot; All rights reserved.
          </p>
        </div>
      </div>
    </footer>
  );
}
