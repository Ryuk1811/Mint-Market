import { useState } from 'react';
import { Check, Copy, Mail } from 'lucide-react';
import { BrandSignature } from './BrandIdentity';

const SUPPORT_EMAIL = 'nullminds@outlook.com';

export function SiteFooter() {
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

  return (
    <footer
      data-testid="global-site-footer"
      className="relative z-10 mt-14 border-t border-[#1F1916]/12 bg-[#E8D8C3]/65 backdrop-blur-md"
    >
      <div className="mm-page-shell py-6 sm:py-8 flex flex-col md:flex-row items-center justify-between gap-5">
        {/* Left: Brand Signature & Copyright */}
        <div className="flex flex-wrap items-center justify-center md:justify-start gap-4 text-center md:text-left">
          <BrandSignature />
          <span aria-hidden="true" className="hidden sm:inline text-[#6C5E54]">
            &middot;
          </span>
          <p className="font-body text-xs text-[#6C5E54]">
            &copy; {new Date().getFullYear()} Mint Market. All rights reserved.
          </p>
        </div>

        {/* Right: Support Email UI element */}
        <div className="flex items-center gap-2">
          <a
            href={`mailto:${SUPPORT_EMAIL}`}
            aria-label="Email support at nullminds@outlook.com"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#98E2C6]/40 hover:bg-[#98E2C6]/65 border border-[#FFF8EE]/70 font-heading text-xs font-semibold text-[#1F1916] transition-colors"
          >
            <Mail size={13} className="text-[#D81B80]" />
            <span>{SUPPORT_EMAIL}</span>
          </a>
          <button
            type="button"
            onClick={() => void handleCopySupport()}
            aria-label="Copy support email address"
            className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-[#E8D8C3]/75 hover:bg-[#98E2C6]/50 border border-[#FFF8EE]/70 text-[#4B4039] hover:text-[#1F1916] transition-colors cursor-pointer"
          >
            {copiedEmail ? <Check size={13} className="text-[#15803D]" /> : <Copy size={13} />}
          </button>
        </div>
      </div>
    </footer>
  );
}
