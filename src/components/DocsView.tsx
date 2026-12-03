import { Fragment, useEffect, useState } from 'react';
import { BookIcon, CodeIcon, EyeIcon, ListUnorderedIcon, XIcon } from '@primer/octicons-react';
import { DOCS_PAGES } from '../data/docsContent';
import {
  parseMarkdownDocument,
  tokenizeInlineMarkdown,
} from '../utils/marketplaceLogic';
import { LatexFormula } from './LatexFormula';

function InlineMarkdownText({ text }: { text: string }) {
  const tokens = tokenizeInlineMarkdown(text);
  return (
    <>
      {tokens.map((token, idx) => {
        if (token.type === 'bold') {
          return (
            <strong key={idx} className="font-semibold text-[#1F1916]">
              {token.value}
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
  const [sourceOpenIds, setSourceOpenIds] = useState<Record<string, boolean>>({});
  const [mobileLedgerOpen, setMobileLedgerOpen] = useState(false);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        if (visible[0]?.target?.id) {
          setActivePageId(visible[0].target.id);
        }
      },
      { rootMargin: '-25% 0px -45% 0px', threshold: [0.15, 0.45] }
    );

    DOCS_PAGES.forEach((page) => {
      const el = document.getElementById(page.id);
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
  }, []);

  const jumpToPage = (id: string) => {
    setActivePageId(id);
    setMobileLedgerOpen(false);
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const toggleSource = (id: string) => {
    setSourceOpenIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="relative min-h-screen pb-24">
      {/*
        CENTER-LOCKED HORIZONTAL LEDGER:
        Vertically centered, connected flush to the left screen edge,
        free from top navbar and bottom edge, rounded-rectangular geometry.
      */}
      <aside
        aria-label="Center-Locked Document Ledger"
        className="hidden lg:flex fixed left-0 top-1/2 -translate-y-1/2 z-30 flex-col w-60 xl:w-64 mm-glass-nav rounded-l-none rounded-r-2xl border-l-0 p-4 shadow-xl"
      >
        <div className="flex items-center justify-between gap-2 pb-3 mb-2 border-b border-[#1F1916]/10">
          <span className="font-heading text-xs font-bold text-[#1F1916] inline-flex items-center gap-2">
            <BookIcon size={14} />
            <span>Docs Ledger</span>
          </span>
        </div>

        <nav className="flex flex-col gap-1.5" aria-label="Documentation Sections">
          {DOCS_PAGES.map((page) => {
            const isActive = activePageId === page.id;
            return (
              <button
                key={page.id}
                type="button"
                onClick={() => jumpToPage(page.id)}
                className={`relative overflow-hidden w-full text-left px-3 py-2.5 rounded-xl flex items-center justify-between gap-2 transition-all cursor-pointer border ${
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
                  <span className="text-[#D81B80] mr-1.5">{page.number}</span>
                  {page.shortLabel}
                </span>
                {isActive && (
                  <span
                    className="w-2 h-2 rounded-[3px] bg-[#D81B80] shrink-0"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Mobile Edge-Connected Floating Ledger Trigger */}
      <div className="lg:hidden fixed left-0 top-1/2 -translate-y-1/2 z-30">
        <button
          type="button"
          onClick={() => setMobileLedgerOpen((prev) => !prev)}
          className="mm-glass-nav rounded-l-none rounded-r-xl border-l-0 px-3 py-3 font-heading text-xs font-semibold text-[#1F1916] flex items-center gap-1.5 shadow-lg cursor-pointer"
          aria-label="Toggle Docs Ledger"
        >
          <ListUnorderedIcon size={15} />
          <span className="text-[#D81B80]">Ledger</span>
        </button>

        {mobileLedgerOpen && (
          <div className="mt-2 w-60 mm-glass-card rounded-r-2xl rounded-l-none border-l-0 p-3 space-y-1.5 shadow-2xl">
            <div className="flex items-center justify-between pb-2 border-b border-[#1F1916]/10">
              <span className="font-heading text-xs font-bold text-[#1F1916]">Sections</span>
              <button
                type="button"
                onClick={() => setMobileLedgerOpen(false)}
                aria-label="Close Ledger"
                className="p-1 text-[#1F1916] cursor-pointer rounded-lg"
              >
                <XIcon size={14} />
              </button>
            </div>
            {DOCS_PAGES.map((page) => (
              <button
                key={page.id}
                type="button"
                onClick={() => jumpToPage(page.id)}
                className="w-full text-left px-3 py-2 rounded-xl font-heading text-xs text-[#1F1916] hover:bg-[#98E2C6]/40 cursor-pointer"
              >
                <span className="text-[#D81B80] mr-1.5">{page.number}</span>
                {page.shortLabel}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Notion-Inspired Endless Infinite Canvas (Split-Page Continuous Document) */}
      <div className="max-w-[1340px] mx-auto px-4 sm:px-6 lg:px-8 pt-8 lg:pl-68 xl:pl-72">
        <div className="max-w-4xl mx-auto space-y-10">
          {DOCS_PAGES.map((page, index) => {
            const blocks = parseMarkdownDocument(page.markdownSource);
            const showSource = Boolean(sourceOpenIds[page.id]);

            return (
              <Fragment key={page.id}>
                <article
                  id={page.id}
                  data-testid={`docs-page-${page.id}`}
                  className="scroll-mt-28 mm-glass-card rounded-2xl p-6 sm:p-10 space-y-6"
                >
                  {/* Notion-style Split Page Header */}
                  <header className="pb-5 border-b border-[#1F1916]/10 flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-2 max-w-2xl">
                      <span className="font-heading text-xs font-bold text-[#D81B80]">
                        {page.number}
                      </span>
                      <h2 className="font-heading text-2xl sm:text-[28px] font-bold text-[#1F1916] leading-snug">
                        {page.title}
                      </h2>
                      <p className="font-body text-[15px] text-[#4B4039] leading-relaxed">
                        {page.subtitle}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => toggleSource(page.id)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl mm-glass-mint hover:brightness-98 font-heading text-xs font-medium text-[#1F1916] cursor-pointer transition-all shrink-0"
                    >
                      {showSource ? <EyeIcon size={14} /> : <CodeIcon size={14} />}
                      <span>{showSource ? 'Rendered View' : 'View .md Source'}</span>
                    </button>
                  </header>

                  {/* Page Body: Rendered Markdown + LaTeX OR Raw .md Document Source */}
                  {showSource ? (
                    <pre className="mm-glass-well rounded-xl p-5 overflow-x-auto font-heading text-xs sm:text-[13px] leading-relaxed text-[#1F1916] whitespace-pre-wrap">
                      {page.markdownSource}
                    </pre>
                  ) : (
                    <div className="space-y-5 font-body text-[15.5px] leading-[1.75] text-[#1F1916]">
                      {blocks.map((block, bIdx) => {
                        if (block.type === 'h2') {
                          return (
                            <h3
                              key={bIdx}
                              className="font-heading text-lg sm:text-xl font-bold text-[#1F1916] pt-2"
                            >
                              {block.content}
                            </h3>
                          );
                        }
                        if (block.type === 'h3') {
                          return (
                            <h4
                              key={bIdx}
                              className="font-heading text-base font-bold text-[#D81B80] pt-1"
                            >
                              {block.content}
                            </h4>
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
                  )}
                </article>

                {/* Clean Continuous Split-Page Divider */}
                {index < DOCS_PAGES.length - 1 && (
                  <div
                    className="h-px w-full bg-gradient-to-r from-transparent via-[#1F1916]/15 to-transparent"
                    aria-hidden="true"
                  />
                )}
              </Fragment>
            );
          })}
        </div>
      </div>
    </div>
  );
}
