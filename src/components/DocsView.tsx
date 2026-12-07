import { Fragment, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, BookOpen } from 'lucide-react';
import { DOCS_PAGES } from '../data/docsContent';
import {
  parseMarkdownDocument,
  tokenizeInlineMarkdown,
} from '../utils/marketplaceLogic';
import { LatexFormula } from './LatexFormula';

function InlineMarkdownText({ text, depth = 0 }: { text: string; depth?: number }) {
  const tokens = tokenizeInlineMarkdown(text);
  return (
    <>
      {tokens.map((token, idx) => {
        if (token.type === 'bold') {
          return (
            <strong key={idx} className="font-semibold text-[#1F1916]">
              {depth < 2 ? <InlineMarkdownText text={token.value} depth={depth + 1} /> : token.value}
            </strong>
          );
        }
        if (token.type === 'code') {
          return (
            <code
              key={idx}
              className="px-1.5 py-0.5 mx-0.5 rounded-md bg-[#98E2C6]/35 font-heading text-[12px] text-[#1F1916] border border-[#FFF8EE]/55"
            >
              {token.value}
            </code>
          );
        }
        if (token.type === 'inline-math') {
          return (
            <span key={idx} className="mx-1">
              <LatexFormula expression={token.value} displayMode={false} />
            </span>
          );
        }
        return <Fragment key={idx}>{token.value}</Fragment>;
      })}
    </>
  );
}

export function DocsView() {
  const [activePageId, setActivePageId] = useState<string>(DOCS_PAGES[0].id);
  const pageScrollRef = useRef<HTMLDivElement | null>(null);

  const activeIndex = Math.max(
    0,
    DOCS_PAGES.findIndex((p) => p.id === activePageId)
  );
  const activePage = DOCS_PAGES[activeIndex] ?? DOCS_PAGES[0];
  const prevPage = activeIndex > 0 ? DOCS_PAGES[activeIndex - 1] : null;
  const nextPage = activeIndex < DOCS_PAGES.length - 1 ? DOCS_PAGES[activeIndex + 1] : null;
  const blocks = parseMarkdownDocument(activePage.markdownSource);

  const selectPage = (id: string) => {
    setActivePageId(id);
    if (pageScrollRef.current) {
      pageScrollRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div
      className="mm-page-shell pt-2 pb-5 lg:h-[calc(100dvh-var(--mm-nav-clearance,4.5rem)-0.75rem)]"
    >
      <div className="flex flex-col lg:flex-row items-start gap-[clamp(1rem,2vw,1.5rem)] h-full">
        {/* Permanently Locked Guide Sidebar */}
        <aside
          aria-label="Guide Contents"
          data-testid="docs-locked-guide"
          style={{ top: 'var(--mm-nav-clearance, 4.5rem)' }}
          className="w-full lg:w-[clamp(15rem,20vw,18rem)] shrink-0 sticky lg:sticky lg:self-start z-20"
        >
          <div className="mm-glass-nav rounded-2xl p-4 shadow-lg flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#1F1916]/10">
              <span className="font-heading text-xs font-bold text-[#1F1916] inline-flex items-center gap-2">
                <BookOpen size={14} />
                <span>Guide</span>
              </span>
              <span className="font-heading text-[11px] text-[#6C5E54] tabular-nums">
                {activePage.number} / 0{DOCS_PAGES.length}
              </span>
            </div>

            <nav
              className="grid grid-cols-2 sm:grid-cols-4 lg:flex lg:flex-col gap-1.5"
              aria-label="Guide Sections"
            >
              {DOCS_PAGES.map((page) => {
                const isActive = activePage.id === page.id;
                return (
                  <button
                    key={page.id}
                    type="button"
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => selectPage(page.id)}
                    data-testid={`docs-nav-${page.id}`}
                    className={`relative overflow-hidden w-full text-left px-3 py-2.5 rounded-xl flex items-center justify-between gap-2 transition-all cursor-pointer border whitespace-nowrap ${
                      isActive
                        ? 'border-[#FFF8EE]/75 text-[#1F1916] shadow-sm'
                        : 'border-transparent text-[#4B4039] hover:bg-[#98E2C6]/25 hover:text-[#1F1916]'
                    }`}
                    style={
                      isActive
                        ? {
                            background:
                              'linear-gradient(135deg, rgba(152, 226, 198, 0.56) 0%, rgba(232, 216, 195, 0.68) 100%)',
                          }
                        : undefined
                    }
                  >
                    <md-ripple></md-ripple>
                    <span className="font-heading text-xs font-medium truncate">
                      <span className="text-[#D81B80] mr-1.5 tabular-nums">{page.number}</span>
                      {page.shortLabel}
                    </span>
                    {isActive && (
                      <span
                        className="hidden lg:inline-block w-2 h-2 rounded-[3px] bg-[#D81B80] shrink-0"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })}
            </nav>
          </div>
        </aside>

        {/* Independent Scrolling Page Canvas (Isolated Section Only) */}
        <div
          ref={pageScrollRef}
          data-testid="docs-page-scroller"
          className="flex-1 w-full lg:h-full lg:overflow-y-auto lg:pr-1 mm-shelf-scroll"
        >
          <article
            key={activePage.id}
            id={activePage.id}
            data-testid={`docs-page-${activePage.id}`}
            className="mm-glass-card rounded-2xl p-6 sm:p-10 min-h-full flex flex-col justify-between gap-8"
          >
            <div className="space-y-6">
              <header className="pb-5 border-b border-[#1F1916]/10">
                <div className="space-y-2 max-w-2xl">
                  <span className="font-heading text-xs font-bold text-[#D81B80] tabular-nums">
                    {activePage.number} &middot; {activePage.updatedLabel}
                  </span>
                  <h1 className="font-heading text-2xl sm:text-[28px] font-bold text-[#1F1916] leading-snug">
                    {activePage.title}
                  </h1>
                  <p className="font-body text-[15px] text-[#4B4039] leading-relaxed">
                    {activePage.subtitle}
                  </p>
                </div>
              </header>

              <div className="space-y-5 font-body text-[15.5px] leading-[1.75] text-[#1F1916]">
                {blocks.map((block, bIdx) => {
                  if (block.type === 'h2') {
                    return (
                      <h2
                        key={bIdx}
                        className="font-heading text-lg sm:text-xl font-bold text-[#1F1916] pt-2"
                      >
                        {block.content}
                      </h2>
                    );
                  }
                  if (block.type === 'h3') {
                    return (
                      <h3
                        key={bIdx}
                        className="font-heading text-base font-bold text-[#D81B80] pt-1"
                      >
                        {block.content}
                      </h3>
                    );
                  }
                  if (block.type === 'display-math') {
                    return (
                      <div key={bIdx} className="my-2">
                        <LatexFormula expression={block.content} displayMode={true} />
                      </div>
                    );
                  }
                  if (block.type === 'callout') {
                    return (
                      <div
                        key={bIdx}
                        className="mm-glass-mint rounded-xl px-5 py-4 text-[14.5px] text-[#1F1916]"
                      >
                        <InlineMarkdownText text={block.content} />
                      </div>
                    );
                  }
                  if (block.type === 'list' && block.items) {
                    return (
                      <ul key={bIdx} className="space-y-2.5 pl-1">
                        {block.items.map((item, itemIdx) => (
                          <li
                            key={itemIdx}
                            className="flex items-start gap-3 text-[#2A221D]"
                          >
                            <span
                              className="mt-2.5 w-1.5 h-1.5 rounded-[2px] bg-[#D81B80] shrink-0"
                              aria-hidden="true"
                            />
                            <span>
                              <InlineMarkdownText text={item} />
                            </span>
                          </li>
                        ))}
                      </ul>
                    );
                  }
                  return (
                    <p key={bIdx} className="text-[#2A221D]">
                      <InlineMarkdownText text={block.content} />
                    </p>
                  );
                })}
              </div>
            </div>

            {/* Isolated Section Pagination Footer */}
            <footer className="pt-5 border-t border-[#1F1916]/10 flex flex-wrap items-center justify-between gap-3">
              {prevPage ? (
                <button
                  type="button"
                  onClick={() => selectPage(prevPage.id)}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#E8D8C3]/65 hover:bg-[#98E2C6]/45 border border-[#FFF8EE]/70 font-heading text-xs font-semibold text-[#1F1916] cursor-pointer whitespace-nowrap"
                >
                  <ArrowLeft size={13} />
                  <span>{prevPage.shortLabel}</span>
                </button>
              ) : (
                <span />
              )}

              {nextPage && (
                <button
                  type="button"
                  onClick={() => selectPage(nextPage.id)}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#98E2C6]/50 hover:bg-[#98E2C6]/80 border border-[#FFF8EE]/70 font-heading text-xs font-semibold text-[#1F1916] cursor-pointer whitespace-nowrap ml-auto"
                >
                  <span>Next: {nextPage.shortLabel}</span>
                  <ArrowRight size={13} />
                </button>
              )}
            </footer>
          </article>
        </div>
      </div>
    </div>
  );
}
