import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, BookOpen } from 'lucide-react';
import { DOCS_GROUP_ORDER, DOCS_PAGES } from '../data/docsContent';
import { NFT_TYPES } from '../lib/nftTypes';
import { getDocPath, getMarketCategoryPath } from '../lib/routes';
import {
  extractDocOutline,
  parseMarkdownDocument,
  tokenizeInlineMarkdown,
} from '../utils/marketplaceLogic';
import { LatexFormula } from './LatexFormula';

interface DocsViewProps {
  requestedPageId?: string | null;
  onConsumeRequestedPage?: () => void;
  onNavigateUrl?: (url: string) => void;
}

function InlineMarkdownText({
  text,
  depth = 0,
  onSelectDoc,
  onJumpSection,
  onNavigateUrl,
}: {
  text: string;
  depth?: number;
  onSelectDoc: (pageId: string) => void;
  onJumpSection: (headingId: string) => void;
  onNavigateUrl?: (url: string) => void;
}) {
  const tokens = tokenizeInlineMarkdown(text);
  return (
    <>
      {tokens.map((token, idx) => {
        if (token.type === 'bold') {
          return (
            <strong key={idx} className="font-semibold text-[#1F1916]">
              {depth < 2 ? (
                <InlineMarkdownText
                  text={token.value}
                  depth={depth + 1}
                  onSelectDoc={onSelectDoc}
                  onJumpSection={onJumpSection}
                  onNavigateUrl={onNavigateUrl}
                />
              ) : (
                token.value
              )}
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
        if (token.type === 'link' && token.href) {
          if (token.href.startsWith('doc:')) {
            const targetId = token.href.slice(4);
            return (
              <a
                key={idx}
                href={getDocPath(targetId)}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                  e.preventDefault();
                  onSelectDoc(targetId);
                }}
                className="font-medium text-[#D81B80] underline decoration-[#D81B80]/45 underline-offset-2 hover:decoration-[#D81B80] transition-colors cursor-pointer"
              >
                {token.value}
              </a>
            );
          }
          if (token.href.startsWith('#')) {
            const targetAnchor = token.href.slice(1);
            return (
              <button
                key={idx}
                type="button"
                onClick={() => onJumpSection(targetAnchor)}
                className="font-medium text-[#D81B80] underline decoration-[#D81B80]/45 underline-offset-2 hover:decoration-[#D81B80] transition-colors cursor-pointer"
              >
                {token.value}
              </button>
            );
          }
          if (token.href.startsWith('/')) {
            const internalHref = token.href;
            return (
              <a
                key={idx}
                href={internalHref}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                  if (onNavigateUrl) {
                    e.preventDefault();
                    onNavigateUrl(internalHref);
                  }
                }}
                className="font-medium text-[#D81B80] underline decoration-[#D81B80]/45 underline-offset-2 hover:decoration-[#D81B80] transition-colors cursor-pointer"
              >
                {token.value}
              </a>
            );
          }
          const isMailto = token.href.startsWith('mailto:');
          return (
            <a
              key={idx}
              href={token.href}
              target={isMailto ? undefined : '_blank'}
              rel={isMailto ? undefined : 'noopener noreferrer'}
              className="font-medium text-[#D81B80] underline decoration-[#D81B80]/45 underline-offset-2 hover:decoration-[#D81B80] transition-colors"
            >
              {token.value}
            </a>
          );
        }
        return <Fragment key={idx}>{token.value}</Fragment>;
      })}
    </>
  );
}

export function DocsView({
  requestedPageId,
  onConsumeRequestedPage,
  onNavigateUrl,
}: DocsViewProps) {
  const [activePageId, setActivePageId] = useState<string>(() => {
    if (requestedPageId && DOCS_PAGES.some((p) => p.id === requestedPageId)) {
      return requestedPageId;
    }
    return DOCS_PAGES[0].id;
  });
  const [mobileGuideOpen, setMobileGuideOpen] = useState(false);
  const pageScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!requestedPageId) return;
    if (DOCS_PAGES.some((p) => p.id === requestedPageId)) {
      setActivePageId(requestedPageId);
      setMobileGuideOpen(false);
      if (pageScrollRef.current) {
        pageScrollRef.current.scrollTo({ top: 0, behavior: 'smooth' });
      }
      if (window.innerWidth < 1024) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }
    onConsumeRequestedPage?.();
  }, [requestedPageId, onConsumeRequestedPage]);

  const activeIndex = Math.max(
    0,
    DOCS_PAGES.findIndex((p) => p.id === activePageId)
  );
  const activePage = DOCS_PAGES[activeIndex] ?? DOCS_PAGES[0];
  const prevPage = activeIndex > 0 ? DOCS_PAGES[activeIndex - 1] : null;
  const nextPage = activeIndex < DOCS_PAGES.length - 1 ? DOCS_PAGES[activeIndex + 1] : null;

  const blocks = useMemo(
    () => parseMarkdownDocument(activePage.markdownSource),
    [activePage.markdownSource]
  );
  const outlineItems = useMemo(() => extractDocOutline(blocks), [blocks]);

  const groupedPages = useMemo(
    () =>
      DOCS_GROUP_ORDER.map((groupName) => ({
        groupName,
        pages: DOCS_PAGES.filter((page) => page.group === groupName),
      })).filter((group) => group.pages.length > 0),
    []
  );

  const selectPage = (id: string) => {
    if (!DOCS_PAGES.some((p) => p.id === id)) return;
    setActivePageId(id);
    setMobileGuideOpen(false);
    if (onNavigateUrl) {
      onNavigateUrl(getDocPath(id));
    }
    if (pageScrollRef.current) {
      pageScrollRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
    if (window.innerWidth < 1024) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const jumpToSection = (headingId: string) => {
    const el = document.getElementById(`doc-sec-${headingId}`);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="mm-page-shell pt-3 pb-5 lg:h-[calc(100dvh-var(--mm-nav-clearance,4.5rem)-0.5rem)]">
      <div className="flex flex-col lg:flex-row items-stretch gap-[clamp(1rem,2vw,1.5rem)] lg:h-full">
        {/* Rounded Guide Window with Internal Scrolling */}
        <aside
          aria-label="Guide Contents"
          data-testid="docs-locked-guide"
          className="w-full lg:w-[clamp(15.5rem,20vw,18.25rem)] shrink-0 lg:h-full z-20"
        >
          <div className="mm-glass-nav rounded-2xl overflow-hidden shadow-lg flex flex-col lg:h-full">
            <div className="px-4 py-3.5 border-b border-[#1F1916]/10 flex items-center justify-between gap-2 shrink-0">
              <span className="font-heading text-xs font-bold text-[#1F1916] inline-flex items-center gap-2">
                <BookOpen size={14} />
                <span>Guide &amp; Legal</span>
              </span>
              <div className="flex items-center gap-2.5">
                <span className="font-heading text-[11px] text-[#6C5E54] tabular-nums">
                  {activePage.number} / {String(DOCS_PAGES.length).padStart(2, '0')}
                </span>
                <button
                  type="button"
                  onClick={() => setMobileGuideOpen((open) => !open)}
                  aria-expanded={mobileGuideOpen}
                  aria-controls="docs-guide-nav"
                  data-testid="docs-mobile-guide-toggle"
                  className="lg:hidden px-2.5 py-1 rounded-lg bg-[#98E2C6]/45 border border-[#FFF8EE]/70 font-heading text-[11px] font-semibold text-[#1F1916] cursor-pointer whitespace-nowrap"
                >
                  {mobileGuideOpen ? 'Hide chapters' : 'All chapters'}
                </button>
              </div>
            </div>

            <nav
              id="docs-guide-nav"
              className={`${
                mobileGuideOpen ? 'flex' : 'hidden'
              } lg:flex flex-col gap-3.5 px-3 py-3.5 lg:flex-1 lg:overflow-y-auto mm-shelf-scroll`}
              aria-label="Guide Sections"
            >
              {groupedPages.map((group) => (
                <div key={group.groupName} className="space-y-1">
                  <h2 className="px-2 pt-0.5 font-heading text-[11px] font-semibold text-[#6C5E54]">
                    {group.groupName}
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-col gap-1">
                    {group.pages.map((page) => {
                      const isActive = activePage.id === page.id;
                      return (
                        <a
                          key={page.id}
                          href={getDocPath(page.id)}
                          aria-current={isActive ? 'page' : undefined}
                          onClick={(e) => {
                            if (
                              e.metaKey ||
                              e.ctrlKey ||
                              e.shiftKey ||
                              e.altKey ||
                              e.button !== 0
                            ) {
                              return;
                            }
                            e.preventDefault();
                            selectPage(page.id);
                          }}
                          data-testid={`docs-nav-${page.id}`}
                          className={`w-full text-left px-3 py-2 rounded-xl flex items-center justify-between gap-2 transition-colors cursor-pointer border whitespace-nowrap no-underline ${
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
                          <span className="font-heading text-xs font-medium truncate">
                            <span className="text-[#D81B80] mr-1.5 tabular-nums">{page.number}</span>
                            {page.shortLabel}
                          </span>
                          {isActive && (
                            <span
                              className="hidden lg:inline-block w-1.5 h-1.5 rounded-[2px] bg-[#D81B80] shrink-0"
                              aria-hidden="true"
                            />
                          )}
                        </a>
                      );
                    })}
                  </div>
                </div>
              ))}
            </nav>
          </div>
        </aside>

        {/* Rounded Page Window with Internal Scrolling & Centered Prose */}
        <section className="flex-1 w-full min-w-0 lg:h-full">
          <article
            key={activePage.id}
            id={activePage.id}
            data-testid={`docs-page-${activePage.id}`}
            className="mm-glass-card rounded-2xl overflow-hidden flex flex-col lg:h-full shadow-lg"
          >
            <div
              ref={pageScrollRef}
              data-testid="docs-page-scroller"
              className="flex-1 lg:overflow-y-auto mm-shelf-scroll px-6 sm:px-10 lg:px-14 py-7 sm:py-9"
            >
              <div className="w-full max-w-[74ch] mx-auto min-h-full flex flex-col justify-between gap-8">
                <div className="space-y-6">
                  <header className="pb-5 border-b border-[#1F1916]/10">
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center gap-2 font-heading text-xs text-[#6C5E54] tabular-nums">
                        <span className="font-bold text-[#D81B80]">{activePage.number}</span>
                        <span aria-hidden="true">&middot;</span>
                        <span>{activePage.group}</span>
                        <span aria-hidden="true">&middot;</span>
                        <span>{activePage.updatedLabel}</span>
                        <span aria-hidden="true">&middot;</span>
                        <span>{activePage.readTimeLabel}</span>
                      </div>
                      <h1 className="font-heading text-2xl sm:text-[30px] font-bold text-[#1F1916] leading-snug text-balance">
                        {activePage.title}
                      </h1>
                      <p className="font-body text-[15px] text-[#4B4039] leading-relaxed">
                        {activePage.subtitle}
                      </p>
                    </div>
                  </header>

                  {/* Top Jump Outline */}
                  {outlineItems.length > 1 && (
                    <nav
                      aria-label="On this page"
                      data-testid="docs-top-outline"
                      className="rounded-xl border border-[#1F1916]/10 bg-[#FFF8EE]/45 px-4 py-3.5"
                    >
                      <p className="font-heading text-xs font-semibold text-[#4B4039] mb-2">
                        On this page
                      </p>
                      <div className="flex flex-wrap gap-x-5 gap-y-1.5">
                        {outlineItems.map((item, idx) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => jumpToSection(item.id)}
                            className="text-left font-body text-[13px] text-[#2A221D] hover:text-[#D81B80] hover:underline underline-offset-2 transition-colors cursor-pointer"
                          >
                            <span className="font-heading text-[11px] text-[#D81B80] mr-1.5 tabular-nums">
                              {String(idx + 1).padStart(2, '0')}
                            </span>
                            {item.title}
                          </button>
                        ))}
                      </div>
                    </nav>
                  )}

                  <div className="space-y-5 font-body text-[15.5px] leading-[1.75] text-[#1F1916]">
                    {blocks.map((block, bIdx) => {
                      if (block.type === 'divider') {
                        return <hr key={bIdx} className="border-t border-[#1F1916]/10 my-3" />;
                      }
                      if (block.type === 'h2') {
                        return (
                          <h2
                            key={bIdx}
                            id={block.id ? `doc-sec-${block.id}` : undefined}
                            className="scroll-mt-6 font-heading text-lg sm:text-xl font-bold text-[#1F1916] pt-2 text-balance"
                          >
                            {block.content}
                          </h2>
                        );
                      }
                      if (block.type === 'h3') {
                        return (
                          <h3
                            key={bIdx}
                            id={block.id ? `doc-sec-${block.id}` : undefined}
                            className="scroll-mt-6 font-heading text-base font-bold text-[#D81B80] pt-1"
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
                            <InlineMarkdownText
                              text={block.content}
                              onSelectDoc={selectPage}
                              onJumpSection={jumpToSection}
                              onNavigateUrl={onNavigateUrl}
                            />
                          </div>
                        );
                      }
                      if (block.type === 'table' && block.headers && block.rows) {
                        return (
                          <div
                            key={bIdx}
                            className="my-2 overflow-x-auto rounded-xl border border-[#1F1916]/12 bg-[#FFF8EE]/50"
                          >
                            <table className="w-full text-left border-collapse text-[13px] leading-snug">
                              <thead>
                                <tr className="border-b border-[#1F1916]/12 bg-[#E8D8C3]/45">
                                  {block.headers.map((header, hIdx) => (
                                    <th
                                      key={hIdx}
                                      className="px-3 py-2.5 font-heading text-[11.5px] font-semibold text-[#1F1916]"
                                    >
                                      <InlineMarkdownText
                                        text={header}
                                        onSelectDoc={selectPage}
                                        onJumpSection={jumpToSection}
                                        onNavigateUrl={onNavigateUrl}
                                      />
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-[#1F1916]/8 tabular-nums">
                                {block.rows.map((row, rIdx) => (
                                  <tr key={rIdx} className="align-top">
                                    {row.map((cell, cIdx) => (
                                      <td key={cIdx} className="px-3 py-2.5 text-[#2A221D]">
                                        <InlineMarkdownText
                                          text={cell}
                                          onSelectDoc={selectPage}
                                          onJumpSection={jumpToSection}
                                          onNavigateUrl={onNavigateUrl}
                                        />
                                      </td>
                                    ))}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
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
                                  <InlineMarkdownText
                                    text={item}
                                    onSelectDoc={selectPage}
                                    onJumpSection={jumpToSection}
                                    onNavigateUrl={onNavigateUrl}
                                  />
                                </span>
                              </li>
                            ))}
                          </ul>
                        );
                      }
                      if (block.type === 'ordered-list' && block.items) {
                        return (
                          <ol key={bIdx} className="space-y-2.5 pl-1">
                            {block.items.map((item, itemIdx) => (
                              <li
                                key={itemIdx}
                                className="flex items-start gap-3 text-[#2A221D]"
                              >
                                <span
                                  className="font-heading text-xs font-bold text-[#D81B80] mt-1.5 min-w-[1.25rem] tabular-nums shrink-0"
                                  aria-hidden="true"
                                >
                                  {itemIdx + 1}.
                                </span>
                                <span>
                                  <InlineMarkdownText
                                    text={item}
                                    onSelectDoc={selectPage}
                                    onJumpSection={jumpToSection}
                                    onNavigateUrl={onNavigateUrl}
                                  />
                                </span>
                              </li>
                            ))}
                          </ol>
                        );
                      }
                      return (
                        <p key={bIdx} className="text-[#2A221D]">
                          <InlineMarkdownText
                            text={block.content}
                            onSelectDoc={selectPage}
                            onJumpSection={jumpToSection}
                          />
                        </p>
                      );
                    })}
                  </div>
                </div>

                {/* Cross-Site Destination Links for Full Platform Interlinking */}
                <nav
                  aria-label="Explore Mint Market Pages"
                  className="rounded-xl border border-[#1F1916]/10 bg-[#FFF8EE]/55 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-heading text-xs font-bold text-[#1F1916]">
                      Explore Mint Market Pages &amp; Categories
                    </span>
                    <span className="font-body text-[11px] text-[#6C5E54]">
                      Jump directly to live app views
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 font-heading text-[11px] font-semibold">
                    {[
                      { href: '/', label: 'Home Overview' },
                      { href: '/market', label: 'Browse Mint Market' },
                      { href: '/mint', label: 'Open Mint Machine' },
                      { href: '/portfolio', label: 'Manage Portfolio' },
                      { href: '/trust', label: 'Trust & Safety' },
                      { href: '/facts', label: 'Key Platform Facts' },
                      ...NFT_TYPES.map((t) => ({
                        href: getMarketCategoryPath(t.id),
                        label: t.label,
                      })),
                    ].map((dest) => (
                      <a
                        key={dest.href}
                        href={dest.href}
                        onClick={(e) => {
                          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
                            return;
                          }
                          if (onNavigateUrl) {
                            e.preventDefault();
                            onNavigateUrl(dest.href);
                          }
                        }}
                        className="px-2.5 py-1 rounded-lg bg-[#E8D8C3]/55 hover:bg-[#98E2C6]/45 text-[#1F1916] hover:text-[#D81B80] transition-colors no-underline"
                      >
                        {dest.label}
                      </a>
                    ))}
                  </div>
                </nav>

                {/* Isolated Section Pagination Footer */}
                <footer className="pt-5 border-t border-[#1F1916]/10 flex flex-wrap items-center justify-between gap-3">
                  {prevPage ? (
                    <a
                      href={getDocPath(prevPage.id)}
                      onClick={(e) => {
                        if (
                          e.metaKey ||
                          e.ctrlKey ||
                          e.shiftKey ||
                          e.altKey ||
                          e.button !== 0
                        ) {
                          return;
                        }
                        e.preventDefault();
                        selectPage(prevPage.id);
                      }}
                      className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#E8D8C3]/65 hover:bg-[#98E2C6]/45 border border-[#FFF8EE]/70 font-heading text-xs font-semibold text-[#1F1916] cursor-pointer whitespace-nowrap no-underline"
                    >
                      <ArrowLeft size={13} />
                      <span>{prevPage.shortLabel}</span>
                    </a>
                  ) : (
                    <span />
                  )}

                  {nextPage && (
                    <a
                      href={getDocPath(nextPage.id)}
                      onClick={(e) => {
                        if (
                          e.metaKey ||
                          e.ctrlKey ||
                          e.shiftKey ||
                          e.altKey ||
                          e.button !== 0
                        ) {
                          return;
                        }
                        e.preventDefault();
                        selectPage(nextPage.id);
                      }}
                      className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#98E2C6]/50 hover:bg-[#98E2C6]/80 border border-[#FFF8EE]/70 font-heading text-xs font-semibold text-[#1F1916] cursor-pointer whitespace-nowrap ml-auto no-underline"
                    >
                      <span>Next: {nextPage.shortLabel}</span>
                      <ArrowRight size={13} />
                    </a>
                  )}
                </footer>
              </div>
            </div>
          </article>
        </section>
      </div>
    </div>
  );
}
