import { useState } from 'react';
import { Check, Copy, Mail, ShieldCheck, ExternalLink } from 'lucide-react';
import { getDocPath, getAboutPath, getInsightsPath, getMarketFilterPath } from '../lib/routes';
import { NFT_TYPES } from '../lib/nftTypes';
import { BrandSignature } from './BrandIdentity';
import type { NavTabId } from '../types/marketplace';

const SUPPORT_EMAIL = 'nullminds@outlook.com';
const NULLMINDS_URL = 'https://nullminds.me';

interface SiteFooterProps {
  onOpenDoc?: (pageId: string) => void;
  onNavigateUrl?: (url: string) => void;
  onNavigateTab?: (tab: NavTabId) => void;
}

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

  return (
    <footer
      data-testid="global-site-footer"
      className="relative z-10 mt-16 border-t border-[#1F1916]/12 bg-[#E8D8C3]/75 backdrop-blur-md"
    >
      <div className="mm-page-shell py-12 sm:py-16 space-y-12">
        {/* Top 5-Column Component Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-8 sm:gap-10">
          {/* Column 1: Gallery & Studio */}
          <div className="space-y-3.5">
            <h4 className="font-heading text-xs font-bold uppercase tracking-wider text-[#D81B80]">
              Gallery &amp; Studio
            </h4>
            <ul className="space-y-2.5 font-heading text-xs text-[#4B4039]">
              <li>
                <a
                  href="/market"
                  onClick={(e) => handleLinkClick(e, '/market')}
                  className="hover:text-[#D81B80] transition-colors"
                >
                  Mint Market Gallery
                </a>
              </li>
              <li>
                <a
                  href="/mint"
                  onClick={(e) => handleLinkClick(e, '/mint')}
                  className="hover:text-[#D81B80] transition-colors"
                >
                  Mint Machine Studio
                </a>
              </li>
              <li>
                <a
                  href="/portfolio"
                  onClick={(e) => handleLinkClick(e, '/portfolio')}
                  className="hover:text-[#D81B80] transition-colors"
                >
                  Creator Portfolio
                </a>
              </li>
              <li>
                <a
                  href="/profile"
                  onClick={(e) => handleLinkClick(e, '/profile')}
                  className="hover:text-[#D81B80] transition-colors"
                >
                  Collector Profile
                </a>
              </li>
            </ul>
          </div>

          {/* Column 2: Art Categories (Mediums) */}
          <div className="space-y-3.5">
            <h4 className="font-heading text-xs font-bold uppercase tracking-wider text-[#D81B80]">
              Art Mediums ({NFT_TYPES.length})
            </h4>
            <ul className="space-y-2 font-heading text-xs text-[#4B4039]">
              {NFT_TYPES.slice(0, 7).map((item) => (
                <li key={item.id}>
                  <a
                    href={getMarketFilterPath({ category: item.id })}
                    onClick={(e) => handleLinkClick(e, getMarketFilterPath({ category: item.id }))}
                    className="hover:text-[#D81B80] transition-colors flex items-center gap-2"
                  >
                    <span
                      className="w-2 h-2 rounded-[2px] shrink-0"
                      style={{ backgroundColor: item.indicatorHex }}
                    />
                    <span>{item.label}</span>
                  </a>
                </li>
              ))}
              <li>
                <a
                  href="/market"
                  onClick={(e) => handleLinkClick(e, '/market')}
                  className="font-semibold text-[#D81B80] hover:underline"
                >
                  View All 10 Mediums &rarr;
                </a>
              </li>
            </ul>
          </div>

          {/* Column 3: Editorial & Entity */}
          <div className="space-y-3.5">
            <h4 className="font-heading text-xs font-bold uppercase tracking-wider text-[#D81B80]">
              Editorial &amp; Entity
            </h4>
            <ul className="space-y-2.5 font-heading text-xs text-[#4B4039]">
              <li>
                <a
                  href={getAboutPath()}
                  onClick={(e) => handleLinkClick(e, getAboutPath())}
                  className="hover:text-[#D81B80] transition-colors font-semibold text-[#1F1916]"
                >
                  About Mint Market
                </a>
              </li>
              <li>
                <a
                  href={getInsightsPath()}
                  onClick={(e) => handleLinkClick(e, getInsightsPath())}
                  className="hover:text-[#D81B80] transition-colors"
                >
                  Insights &amp; Analysis Hub
                </a>
              </li>
              <li>
                <a
                  href={NULLMINDS_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-[#D81B80] transition-colors inline-flex items-center gap-1.5"
                >
                  <span>Nullminds Entity</span>
                  <ExternalLink size={11} />
                </a>
              </li>
              <li>
                <span className="text-[#6C5E54]">Udaipur Studio, India</span>
              </li>
            </ul>
          </div>

          {/* Column 4: Documentation & Trust */}
          <div className="space-y-3.5">
            <h4 className="font-heading text-xs font-bold uppercase tracking-wider text-[#D81B80]">
              Trust &amp; Legal
            </h4>
            <ul className="space-y-2.5 font-heading text-xs text-[#4B4039]">
              <li>
                <a
                  href={getDocPath('trust-and-contracts')}
                  onClick={(e) => handleLinkClick(e, getDocPath('trust-and-contracts'))}
                  className="hover:text-[#D81B80] transition-colors"
                >
                  Trust &amp; Verification
                </a>
              </li>
              <li>
                <a
                  href={getDocPath('facts')}
                  onClick={(e) => handleLinkClick(e, getDocPath('facts'))}
                  className="hover:text-[#D81B80] transition-colors"
                >
                  Facts &amp; Specifications
                </a>
              </li>
              <li>
                <a
                  href={getDocPath('terms-of-service')}
                  onClick={(e) => handleLinkClick(e, getDocPath('terms-of-service'))}
                  className="hover:text-[#D81B80] transition-colors"
                >
                  Terms of Service
                </a>
              </li>
              <li>
                <a
                  href={getDocPath('privacy-cookies')}
                  onClick={(e) => handleLinkClick(e, getDocPath('privacy-cookies'))}
                  className="hover:text-[#D81B80] transition-colors"
                >
                  Privacy &amp; Cookies
                </a>
              </li>
              <li>
                <a
                  href={getDocPath('royalties-risk-disclosures')}
                  onClick={(e) => handleLinkClick(e, getDocPath('royalties-risk-disclosures'))}
                  className="hover:text-[#D81B80] transition-colors"
                >
                  Risk Disclosures
                </a>
              </li>
            </ul>
          </div>

          {/* Column 5: Support & Verification */}
          <div className="space-y-3.5">
            <h4 className="font-heading text-xs font-bold uppercase tracking-wider text-[#D81B80]">
              Support &amp; Security
            </h4>
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <a
                  href={`mailto:${SUPPORT_EMAIL}`}
                  aria-label="Email support at nullminds@outlook.com"
                  className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-[#98E2C6]/40 hover:bg-[#98E2C6]/65 border border-[#FFF8EE]/70 font-heading text-xs font-semibold text-[#1F1916] transition-colors"
                >
                  <Mail size={13} className="text-[#D81B80]" />
                  <span>Support Email</span>
                </a>
                <button
                  type="button"
                  onClick={() => void handleCopySupport()}
                  aria-label="Copy support email address"
                  className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-[#E8D8C3]/75 hover:bg-[#98E2C6]/50 border border-[#FFF8EE]/70 text-[#4B4039] hover:text-[#1F1916] transition-colors cursor-pointer shrink-0"
                >
                  {copiedEmail ? <Check size={13} className="text-[#15803D]" /> : <Copy size={13} />}
                </button>
              </div>

              <div className="pt-1 space-y-1.5 font-body text-xs text-[#6C5E54]">
                <div className="flex items-center gap-1.5 text-[#0E8363] font-heading font-semibold">
                  <ShieldCheck size={14} />
                  <span>Solana Metaplex Core Verified</span>
                </div>
                <p>Strictly 1-of-1 Digital Art &middot; 0% Enforced Royalties</p>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Bar: Brand & Copyright */}
        <div className="pt-8 border-t border-[#1F1916]/10 flex flex-col sm:flex-row items-center justify-between gap-4 text-center sm:text-left">
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-3">
            <BrandSignature />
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

