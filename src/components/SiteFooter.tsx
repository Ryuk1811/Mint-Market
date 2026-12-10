import { useState } from 'react';
import { Check, Copy, Mail } from 'lucide-react';
import { getDocPath } from '../lib/routes';
import { BrandSignature } from './BrandIdentity';

const SUPPORT_EMAIL = 'nullminds@outlook.com';
const NULLMINDS_URL = 'https://nullminds.me';

interface SiteFooterProps {
  onOpenDoc?: (pageId: string) => void;
  onNavigateUrl?: (url: string) => void;
}

const FOOTER_DOC_LINKS = [
  { id: 'trust-and-contracts', label: 'Trust', testId: 'footer-link-trust' },
  { id: 'facts', label: 'Facts', testId: 'footer-link-facts' },
  { id: 'terms-of-service', label: 'Terms', testId: 'footer-link-terms' },
  { id: 'privacy-cookies', label: 'Privacy', testId: 'footer-link-privacy' },
  { id: 'royalties-risk-disclosures', label: 'Risk', testId: 'footer-link-risk' },
] as const;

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

  const handleDocLinkClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    docId: string
  ) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }
    if (onNavigateUrl || onOpenDoc) {
      e.preventDefault();
      if (onNavigateUrl) {
        onNavigateUrl(getDocPath(docId));
      } else {
        onOpenDoc?.(docId);
      }
    }
  };

  return (
    <footer
      data-testid="global-site-footer"
      className="relative z-10 mt-14 border-t border-[#1F1916]/12 bg-[#E8D8C3]/65 backdrop-blur-md"
    >
      <div className="mm-page-shell py-6 sm:py-8 flex flex-col lg:flex-row items-center justify-between gap-5">
        {/* Left: Brand Signature, Nullminds Attribution & Copyright */}
        <div className="flex flex-wrap items-center justify-center lg:justify-start gap-x-3.5 gap-y-2 text-center lg:text-left">
          <BrandSignature />
          <span aria-hidden="true" className="hidden sm:inline text-[#6C5E54]">
            &middot;
          </span>
          <a
            href={NULLMINDS_URL}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="footer-nullminds-link"
            className="font-heading text-xs font-medium text-[#4B4039] hover:text-[#D81B80] underline decoration-[#4B4039]/35 underline-offset-4 hover:decoration-[#D81B80] transition-colors whitespace-nowrap"
          >
            a nullminds project
          </a>
          <span aria-hidden="true" className="hidden sm:inline text-[#6C5E54]">
            &middot;
          </span>
          <p className="font-body text-xs text-[#6C5E54]">
            &copy; {new Date().getFullYear()} Mint Market. All rights reserved.
          </p>
        </div>

        {/* Right: Trust, Facts, Legal Quick Links & Support Email */}
        <div className="flex flex-wrap items-center justify-center lg:justify-end gap-x-5 gap-y-3">
          <nav aria-label="Trust and Legal Documentation Links" className="flex flex-wrap items-center gap-4">
            {FOOTER_DOC_LINKS.map((item) => (
              <a
                key={item.id}
                href={getDocPath(item.id)}
                onClick={(e) => handleDocLinkClick(e, item.id)}
                data-testid={item.testId}
                className="font-heading text-xs font-medium text-[#4B4039] hover:text-[#D81B80] hover:underline underline-offset-4 transition-colors cursor-pointer whitespace-nowrap"
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              aria-label="Email support at nullminds@outlook.com"
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#98E2C6]/40 hover:bg-[#98E2C6]/65 border border-[#FFF8EE]/70 font-heading text-xs font-semibold text-[#1F1916] transition-colors whitespace-nowrap"
            >
              <Mail size={13} className="text-[#D81B80]" />
              <span>{SUPPORT_EMAIL}</span>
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
        </div>
      </div>
    </footer>
  );
}
