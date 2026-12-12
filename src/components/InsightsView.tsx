import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  ChevronRight,
  Compass,
  FileText,
  Layers,
  ShieldCheck,
} from 'lucide-react';
import {
  INSIGHTS_ARTICLES,
  INSIGHT_CATEGORIES,
  getInsightBySlug,
} from '../data/insightsContent';
import { DOCS_PAGES } from '../data/docsContent';
import { getNftTypeMeta } from '../lib/nftTypes';
import {
  getDocPath,
  getInsightDetailPath,
  getInsightsPath,
  getMarketCategoryPath,
} from '../lib/routes';
import type { InsightCategory } from '../types/marketplace';
import { MarkdownArticleBody, useMarkdownOutline } from './MarkdownArticleBody';

interface InsightsViewProps {
  selectedSlug?: string | null;
  initialCategory?: InsightCategory | null;
  onNavigateUrl: (url: string) => void;
}

export function InsightsView({
  selectedSlug = null,
  initialCategory = null,
  onNavigateUrl,
}: InsightsViewProps) {
  const [activeCategory, setActiveCategory] = useState<InsightCategory | null>(
    initialCategory ?? null
  );

  useEffect(() => {
    setActiveCategory(initialCategory ?? null);
  }, [initialCategory]);

  const handleLinkClick = (e: React.MouseEvent<HTMLAnchorElement>, url: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigateUrl(url);
  };

  // ── ARTICLE DETAIL ROUTE (/insights/:slug) ───────────────────────────────
  if (selectedSlug) {
    const article = getInsightBySlug(selectedSlug);
    if (!article) {
      return (
        <div className="mm-page-shell pt-4 pb-16">
          <div className="mm-glass-card rounded-2xl p-8 sm:p-12 text-center space-y-4">
            <h1 className="font-heading text-2xl font-bold text-[#1F1916]">
              Insight article not found
            </h1>
            <p className="font-body text-sm text-[#4B4039] max-w-md mx-auto">
              This Mint Market research guide could not be located. Browse all published guides below.
            </p>
            <a
              href="/insights"
              onClick={(e) => handleLinkClick(e, '/insights')}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#D81B80] text-[#FFF9FB] font-heading text-xs font-semibold no-underline"
            >
              <ArrowLeft size={14} />
              <span>All Insights</span>
            </a>
          </div>
        </div>
      );
    }

    return (
      <InsightArticleDetail
        slug={article.slug}
        onNavigateUrl={onNavigateUrl}
      />
    );
  }

  // ── EDITORIAL HUB (/insights) ────────────────────────────────────────────
  const filteredArticles = activeCategory
    ? INSIGHTS_ARTICLES.filter((a) => a.category === activeCategory)
    : INSIGHTS_ARTICLES;

  const featuredLead = filteredArticles.find((a) => a.featured) ?? filteredArticles[0];
  const restArticles = filteredArticles.filter((a) => a.slug !== featuredLead?.slug);

  return (
    <div className="mm-page-shell pt-3 pb-[clamp(3rem,6vw,4.5rem)] space-y-8">
      {/* Masthead */}
      <header className="mm-glass-card rounded-3xl p-6 sm:p-10 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1F1916]/10 pb-4">
          <div className="flex flex-wrap items-center gap-2 font-heading text-xs text-[#6C5E54] tabular-nums">
            <span className="font-bold text-[#D81B80] uppercase tracking-[0.14em]">
              Mint Market Insights
            </span>
            <span aria-hidden="true">&middot;</span>
            <span>{INSIGHTS_ARTICLES.length} Research Essays &amp; Guides</span>
            <span aria-hidden="true">&middot;</span>
            <span>Solana 1-of-1 Art</span>
          </div>
          <a
            href="/about"
            onClick={(e) => handleLinkClick(e, '/about')}
            className="font-heading text-xs font-semibold text-[#D81B80] hover:underline no-underline"
          >
            About Mint Market &amp; Nullminds &rarr;
          </a>
        </div>

        <div className="max-w-3xl space-y-3">
          <h1 className="font-heading text-2xl sm:text-4xl font-bold text-[#1F1916] leading-tight [text-wrap:balance]">
            Guides, 2026 comparisons, and 1-of-1 Solana art playbooks.
          </h1>
          <p className="font-body text-sm sm:text-[15.5px] text-[#4B4039] leading-relaxed">
            In-depth guides, marketplace fee comparisons, medium playbooks, and collector walkthroughs
            published by Mint Market &ndash; 1-of-1 Digital Art on Solana.
          </p>
        </div>

        {/* Category Filter Tabs */}
        <nav
          aria-label="Filter Insights by Topic"
          className="flex flex-wrap items-center gap-2 pt-1"
        >
          <a
            href="/insights"
            onClick={(e) => {
              handleLinkClick(e, '/insights');
              setActiveCategory(null);
            }}
            className={`px-3.5 py-2 rounded-xl font-heading text-xs transition-colors border no-underline ${
              activeCategory === null
                ? 'bg-[#1F1916] text-[#FFF9FB] border-[#1F1916] font-semibold'
                : 'bg-[#E8D8C3]/55 text-[#4B4039] border-[#FFF8EE]/60 hover:bg-[#98E2C6]/35 hover:text-[#1F1916]'
            }`}
          >
            All Guides ({INSIGHTS_ARTICLES.length})
          </a>
          {INSIGHT_CATEGORIES.map((category) => {
            const active = activeCategory === category;
            const href = getInsightsPath(category);
            return (
              <a
                key={category}
                href={href}
                onClick={(e) => {
                  handleLinkClick(e, href);
                  setActiveCategory(category);
                }}
                className={`px-3.5 py-2 rounded-xl font-heading text-xs transition-colors border no-underline ${
                  active
                    ? 'bg-[#1F1916] text-[#FFF9FB] border-[#1F1916] font-semibold'
                    : 'bg-[#E8D8C3]/55 text-[#4B4039] border-[#FFF8EE]/60 hover:bg-[#98E2C6]/35 hover:text-[#1F1916]'
                }`}
              >
                {category}
              </a>
            );
          })}
        </nav>
      </header>

      {/* Featured Lead Essay */}
      {featuredLead && (
        <section aria-label="Featured Research">
          <article className="mm-glass-mint rounded-3xl p-6 sm:p-10 border border-[#FFF8EE]/75 shadow-lg grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-center">
            <div className="lg:col-span-8 space-y-3.5">
              <div className="flex flex-wrap items-center gap-2 font-heading text-xs text-[#4B4039] tabular-nums">
                <span className="font-bold text-[#D81B80]">{featuredLead.number}</span>
                <span aria-hidden="true">&middot;</span>
                <span className="font-semibold text-[#1F1916]">{featuredLead.category}</span>
                <span aria-hidden="true">&middot;</span>
                <span>{featuredLead.updatedLabel}</span>
                <span aria-hidden="true">&middot;</span>
                <span>{featuredLead.readTimeLabel}</span>
              </div>
              <h2 className="font-heading text-xl sm:text-3xl font-bold text-[#1F1916] leading-snug [text-wrap:balance]">
                <a
                  href={getInsightDetailPath(featuredLead.slug)}
                  onClick={(e) => handleLinkClick(e, getInsightDetailPath(featuredLead.slug))}
                  className="hover:text-[#D81B80] transition-colors no-underline text-inherit"
                >
                  {featuredLead.title}
                </a>
              </h2>
              <p className="font-body text-sm sm:text-[15px] text-[#2A221D] leading-relaxed">
                {featuredLead.directAnswer}
              </p>
            </div>
            <div className="lg:col-span-4 flex flex-col items-start lg:items-end justify-between gap-4 border-t lg:border-t-0 lg:border-l border-[#1F1916]/10 pt-4 lg:pt-0 lg:pl-8">
              <p className="font-body text-xs text-[#4B4039] leading-relaxed lg:text-right">
                {featuredLead.subtitle}
              </p>
              <a
                href={getInsightDetailPath(featuredLead.slug)}
                onClick={(e) => handleLinkClick(e, getInsightDetailPath(featuredLead.slug))}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#D81B80] text-[#FFF9FB] font-heading text-xs font-semibold shadow-md hover:brightness-105 no-underline whitespace-nowrap"
              >
                <span>Read Full Analysis</span>
                <ArrowRight size={14} />
              </a>
            </div>
          </article>
        </section>
      )}

      {/* Curated Editorial Index */}
      <section aria-label="All Insights Articles" className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {restArticles.map((art) => {
          const href = getInsightDetailPath(art.slug);
          return (
            <article
              key={art.slug}
              data-testid={`insight-card-${art.slug}`}
              className="mm-glass-card rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-4 hover:border-[#D81B80]/50 transition-colors"
            >
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2 font-heading text-[11px] text-[#6C5E54] tabular-nums">
                  <span className="font-bold text-[#D81B80]">{art.number}</span>
                  <span aria-hidden="true">&middot;</span>
                  <span className="font-semibold text-[#1F1916]">{art.category}</span>
                  <span aria-hidden="true">&middot;</span>
                  <span>{art.readTimeLabel}</span>
                </div>
                <h2 className="font-heading text-base sm:text-[17px] font-bold text-[#1F1916] leading-snug [text-wrap:balance]">
                  <a
                    href={href}
                    onClick={(e) => handleLinkClick(e, href)}
                    className="hover:text-[#D81B80] transition-colors no-underline text-inherit"
                  >
                    {art.title}
                  </a>
                </h2>
                <p className="font-body text-xs sm:text-[13px] text-[#4B4039] leading-relaxed line-clamp-3">
                  {art.description}
                </p>
              </div>

              <div className="pt-3 border-t border-[#1F1916]/10 flex items-center justify-between gap-2 font-heading text-xs">
                <span className="text-[#6C5E54] text-[11px]">{art.updatedLabel}</span>
                <a
                  href={href}
                  onClick={(e) => handleLinkClick(e, href)}
                  className="inline-flex items-center gap-1.5 font-semibold text-[#D81B80] hover:underline no-underline"
                >
                  <span>Read Guide</span>
                  <ArrowRight size={13} />
                </a>
              </div>
            </article>
          );
        })}
      </section>
    </div>
  );
}

function InsightArticleDetail({
  slug,
  onNavigateUrl,
}: {
  slug: string;
  onNavigateUrl: (url: string) => void;
}) {
  const article = getInsightBySlug(slug)!;
  const outline = useMarkdownOutline(article.markdownSource);

  const handleLinkClick = (e: React.MouseEvent<HTMLAnchorElement>, url: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigateUrl(url);
  };

  const jumpToSection = (headingId: string) => {
    const el = document.getElementById(`insight-sec-${headingId}`);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const relatedDocs = article.relatedDocs
    .map((id) => DOCS_PAGES.find((d) => d.id === id))
    .filter(Boolean);

  const relatedArticles = article.relatedInsights
    .map((s) => getInsightBySlug(s))
    .filter(Boolean);

  return (
    <div className="mm-page-shell pt-3 pb-[clamp(3rem,6vw,4.5rem)] space-y-6">
      {/* Breadcrumb */}
      <nav
        aria-label="Breadcrumb"
        className="flex flex-wrap items-center gap-1.5 font-heading text-xs text-[#6C5E54]"
      >
        <a href="/" onClick={(e) => handleLinkClick(e, '/')} className="hover:text-[#D81B80]">
          Home
        </a>
        <ChevronRight size={12} aria-hidden="true" />
        <a
          href="/insights"
          onClick={(e) => handleLinkClick(e, '/insights')}
          className="hover:text-[#D81B80]"
        >
          Insights
        </a>
        <ChevronRight size={12} aria-hidden="true" />
        <a
          href={getInsightsPath(article.category)}
          onClick={(e) => handleLinkClick(e, getInsightsPath(article.category))}
          className="hover:text-[#D81B80]"
        >
          {article.category}
        </a>
        <ChevronRight size={12} aria-hidden="true" />
        <span className="font-semibold text-[#1F1916] truncate">{article.title}</span>
      </nav>

      {/* 70/30 Editorial Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
        <article
          data-testid={`insight-article-${article.slug}`}
          className="lg:col-span-8 mm-glass-card rounded-3xl px-6 sm:px-10 py-8 sm:py-10 space-y-7"
        >
          <div className="max-w-[72ch] mx-auto space-y-6">
            <header className="space-y-3 pb-5 border-b border-[#1F1916]/10">
              <div className="flex flex-wrap items-center gap-2 font-heading text-xs text-[#6C5E54] tabular-nums">
                <span className="font-bold text-[#D81B80]">{article.number}</span>
                <span aria-hidden="true">&middot;</span>
                <a
                  href={getInsightsPath(article.category)}
                  onClick={(e) => handleLinkClick(e, getInsightsPath(article.category))}
                  className="font-semibold text-[#1F1916] hover:text-[#D81B80] no-underline"
                >
                  {article.category}
                </a>
                <span aria-hidden="true">&middot;</span>
                <span>{article.updatedLabel}</span>
                <span aria-hidden="true">&middot;</span>
                <span>{article.readTimeLabel}</span>
              </div>

              <h1 className="font-heading text-2xl sm:text-[32px] font-bold text-[#1F1916] leading-snug [text-wrap:balance]">
                {article.title}
              </h1>

              <p className="font-body text-[15px] text-[#4B4039] leading-relaxed">
                {article.subtitle}
              </p>
            </header>

            {/* AEO Direct Answer Callout */}
            <section
              aria-label="Key Takeaway"
              className="mm-glass-mint rounded-2xl p-5 border border-[#FFF8EE]/75 space-y-1.5"
            >
              <div className="font-heading text-[11px] font-bold uppercase tracking-[0.14em] text-[#D81B80]">
                Key Summary
              </div>
              <p className="font-body text-sm sm:text-[14.5px] text-[#1F1916] leading-relaxed">
                {article.directAnswer}
              </p>
            </section>

            {/* Prose Body */}
            <MarkdownArticleBody
              markdownSource={article.markdownSource}
              headingIdPrefix="insight-sec-"
              onNavigateUrl={onNavigateUrl}
              onJumpSection={jumpToSection}
            />

            {/* FAQ Section */}
            {article.faqs.length > 0 && (
              <section
                aria-labelledby="insight-faq-heading"
                className="pt-6 border-t border-[#1F1916]/12 space-y-4"
              >
                <h2
                  id="insight-faq-heading"
                  className="font-heading text-lg sm:text-xl font-bold text-[#1F1916]"
                >
                  Frequently Asked Questions
                </h2>
                <div className="space-y-3">
                  {article.faqs.map((faq, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-[#1F1916]/10 bg-[#FFF8EE]/55 p-4 space-y-1.5"
                    >
                      <h3 className="font-heading text-sm font-bold text-[#1F1916]">
                        {faq.question}
                      </h3>
                      <p className="font-body text-xs sm:text-[13.5px] text-[#4B4039] leading-relaxed">
                        {faq.answer}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Back to Hub & Platform Links Footer */}
            <footer className="pt-5 border-t border-[#1F1916]/10 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <a
                  href="/insights"
                  onClick={(e) => handleLinkClick(e, '/insights')}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#E8D8C3]/70 hover:bg-[#98E2C6]/45 border border-[#FFF8EE]/70 font-heading text-xs font-semibold text-[#1F1916] no-underline"
                >
                  <ArrowLeft size={13} />
                  <span>All Mint Market Insights</span>
                </a>
                <a
                  href="/mint"
                  onClick={(e) => handleLinkClick(e, '/mint')}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#D81B80] text-[#FFF9FB] font-heading text-xs font-semibold no-underline hover:brightness-105"
                >
                  <span>Open Mint Machine (0 SOL List)</span>
                  <ArrowRight size={13} />
                </a>
              </div>
            </footer>
          </div>
        </article>

        {/* Right Rail */}
        <aside className="lg:col-span-4 space-y-5 lg:sticky lg:top-24">
          {outline.length > 0 && (
            <nav
              aria-label="Article Outline"
              className="mm-glass-nav rounded-2xl p-5 space-y-3"
            >
              <div className="font-heading text-xs font-bold text-[#1F1916] flex items-center gap-2 pb-2 border-b border-[#1F1916]/10">
                <BookOpen size={14} className="text-[#D81B80]" />
                <span>In this guide</span>
              </div>
              <ol className="space-y-2">
                {outline.map((item, idx) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => jumpToSection(item.id)}
                      className="text-left font-body text-xs text-[#2A221D] hover:text-[#D81B80] transition-colors cursor-pointer flex items-start gap-2"
                    >
                      <span className="font-heading text-[11px] font-bold text-[#D81B80] tabular-nums shrink-0">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span>{item.title}</span>
                    </button>
                  </li>
                ))}
              </ol>
            </nav>
          )}

          {article.relatedMediums.length > 0 && (
            <div className="mm-glass-card rounded-2xl p-5 space-y-3">
              <div className="font-heading text-xs font-bold text-[#1F1916] flex items-center gap-2">
                <Layers size={14} className="text-[#D81B80]" />
                <span>Browse 1-of-1 Mediums</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {article.relatedMediums.map((m) => {
                  const meta = getNftTypeMeta(m);
                  const path = getMarketCategoryPath(m);
                  return (
                    <a
                      key={m}
                      href={path}
                      onClick={(e) => handleLinkClick(e, path)}
                      className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#E8D8C3]/60 hover:bg-[#98E2C6]/45 border border-[#FFF8EE]/70 font-heading text-xs font-semibold text-[#1F1916] no-underline"
                    >
                      <span
                        aria-hidden="true"
                        className="w-2 h-2 rounded-[2px]"
                        style={{ backgroundColor: meta.indicatorHex }}
                      />
                      <span>{meta.label}</span>
                    </a>
                  );
                })}
              </div>
            </div>
          )}

          {relatedDocs.length > 0 && (
            <div className="mm-glass-card rounded-2xl p-5 space-y-3">
              <div className="font-heading text-xs font-bold text-[#1F1916] flex items-center gap-2">
                <ShieldCheck size={14} className="text-[#0E8363]" />
                <span>Guides &amp; Trust Policies</span>
              </div>
              <ul className="space-y-2">
                {relatedDocs.map(
                  (doc) =>
                    doc && (
                      <li key={doc.id}>
                        <a
                          href={getDocPath(doc.id)}
                          onClick={(e) => handleLinkClick(e, getDocPath(doc.id))}
                          className="font-body text-xs text-[#2A221D] hover:text-[#D81B80] hover:underline no-underline flex items-center gap-2"
                        >
                          <FileText size={12} className="text-[#6C5E54] shrink-0" />
                          <span>{doc.title}</span>
                        </a>
                      </li>
                    )
                )}
              </ul>
            </div>
          )}

          {relatedArticles.length > 0 && (
            <div className="mm-glass-card rounded-2xl p-5 space-y-3">
              <div className="font-heading text-xs font-bold text-[#1F1916] flex items-center gap-2">
                <Compass size={14} className="text-[#D81B80]" />
                <span>Continue Reading</span>
              </div>
              <ul className="space-y-2.5">
                {relatedArticles.map(
                  (rel) =>
                    rel && (
                      <li key={rel.slug}>
                        <a
                          href={getInsightDetailPath(rel.slug)}
                          onClick={(e) => handleLinkClick(e, getInsightDetailPath(rel.slug))}
                          className="block font-heading text-xs font-semibold text-[#1F1916] hover:text-[#D81B80] transition-colors no-underline leading-snug"
                        >
                          {rel.title}
                        </a>
                        <span className="font-body text-[11px] text-[#6C5E54]">
                          {rel.category} &middot; {rel.readTimeLabel}
                        </span>
                      </li>
                    )
                )}
              </ul>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
