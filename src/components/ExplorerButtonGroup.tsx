import { useMemo } from 'react';
import { ExternalLink } from 'lucide-react';
import { getMultiExplorerLinks, type MultiExplorerItem } from '../lib/rpcClient';

export interface ExplorerButtonGroupProps {
  type: 'tx' | 'address';
  target: string;
  variant?: 'compact' | 'expanded' | 'badges';
  titlePrefix?: string;
  className?: string;
}

function ExplorerIcon({ id, className = 'w-3.5 h-3.5' }: { id: MultiExplorerItem['id']; className?: string }) {
  if (id === 'solana-explorer') {
    // Solana 3-bar logo
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <path
          d="M4 17.5h12.5L20 21H7.5L4 17.5zM4 6.5L7.5 3H20l-3.5 3.5H4zM4 12h16l-2 2H2l2-2z"
          fill="currentColor"
        />
      </svg>
    );
  }

  if (id === 'solscan') {
    // Solscan circle scan icon
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" />
        <path d="M12 7v5l3 3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </svg>
    );
  }

  // SolanaFM diamond polygon icon
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M12 3l8 9-8 9-8-9 8-9z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="12" r="2.5" fill="currentColor" />
    </svg>
  );
}

export function ExplorerButtonGroup({
  type,
  target,
  variant = 'compact',
  titlePrefix = 'Verify on',
  className = '',
}: ExplorerButtonGroupProps) {
  const links = useMemo(() => {
    if (!target) return [];
    const res = getMultiExplorerLinks(type, target);
    // Defensive: accept both the object shape (.all) and a bare array so a
    // contract change can never blank out or crash every explorer UI.
    const items = Array.isArray(res) ? res : res?.all;
    return Array.isArray(items) ? items.filter((i) => i && typeof i.url === 'string') : [];
  }, [type, target]);

  if (!target || links.length === 0) return null;

  return (
    <div
      role="group"
      aria-label="Independent blockchain explorer verification links"
      className={`inline-flex items-center gap-1.5 ${className}`}
      onClick={(e) => e.stopPropagation()}
    >
      {links.map((item) => {
        const fullTitle = `${titlePrefix} ${item.name}`;

        if (variant === 'compact') {
          return (
            <a
              key={item.id}
              href={item.url}
              target="_blank"
              rel="noreferrer noopener"
              title={fullTitle}
              aria-label={fullTitle}
              className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-[#E8D8C3]/65 hover:bg-[#98E2C6]/50 border border-[#FFF8EE]/80 text-[#1F1916] hover:text-[#D81B80] transition-colors shadow-2xs"
            >
              <ExplorerIcon id={item.id} className="w-3.5 h-3.5 shrink-0" />
            </a>
          );
        }

        if (variant === 'badges') {
          return (
            <a
              key={item.id}
              href={item.url}
              target="_blank"
              rel="noreferrer noopener"
              title={fullTitle}
              aria-label={fullTitle}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#FFF8EE]/85 hover:bg-[#98E2C6]/40 border border-[#1F1916]/12 font-heading text-[11px] font-semibold text-[#1F1916] hover:text-[#D81B80] transition-colors"
            >
              <ExplorerIcon id={item.id} className="w-3 h-3 text-[#D81B80] shrink-0" />
              <span>{item.shortLabel}</span>
              <ExternalLink size={10} className="text-[#6C5E54] shrink-0" />
            </a>
          );
        }

        // variant === 'expanded'
        return (
          <a
            key={item.id}
            href={item.url}
            target="_blank"
            rel="noreferrer noopener"
            title={fullTitle}
            aria-label={fullTitle}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FFF8EE]/90 hover:bg-[#98E2C6]/45 border border-[#1F1916]/15 font-heading text-xs font-semibold text-[#1F1916] hover:text-[#D81B80] transition-colors shadow-2xs"
          >
            <ExplorerIcon id={item.id} className="w-3.5 h-3.5 text-[#D81B80] shrink-0" />
            <span>{item.name}</span>
            <ExternalLink size={11} className="text-[#6C5E54] shrink-0" />
          </a>
        );
      })}
    </div>
  );
}
