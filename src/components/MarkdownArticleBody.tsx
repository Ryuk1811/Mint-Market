import { Fragment, useMemo } from 'react';
import { getDocPath, getInsightDetailPath } from '../lib/routes';
import {
  extractDocOutline,
  parseMarkdownDocument,
  tokenizeInlineMarkdown,
} from '../utils/marketplaceLogic';
import { LatexFormula } from './LatexFormula';

interface InlineMarkdownTextProps {
  text: string;
  depth?: number;
  onNavigateUrl?: (url: string) => void;
  onJumpSection: (headingId: string) => void;
}

export function InlineMarkdownText({
  text,
  depth = 0,
  onNavigateUrl,
  onJumpSection,
}: InlineMarkdownTextProps) {
  const tokens = tokenizeInlineMarkdown(text);

  const handleInternalHref = (
    e: React.MouseEvent<HTMLAnchorElement>,
    targetUrl: string
  ) => {
    if (!onNavigateUrl) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigateUrl(targetUrl);
  };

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
                  onNavigateUrl={onNavigateUrl}
                  onJumpSection={onJumpSection}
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
            const targetPath = getDocPath(token.href.slice(4));
            return (
              <a
                key={idx}
                href={targetPath}
                onClick={(e) => handleInternalHref(e, targetPath)}
                className="font-medium text-[#D81B80] underline decoration-[#D81B80]/45 underline-offset-2 hover:decoration-[#D81B80] transition-colors cursor-pointer"
              >
                {token.value}
              </a>
            );
          }
          if (token.href.startsWith('insight:')) {
            const targetPath = getInsightDetailPath(token.href.slice(8));
            return (
              <a
                key={idx}
                href={targetPath}
                onClick={(e) => handleInternalHref(e, targetPath)}
                className="font-medium text-[#D81B80] underline decoration-[#D81B80]/45 underline-offset-2 hover:decoration-[#D81B80] transition-colors cursor-pointer"
              >
                {token.value}
              </a>
            );
          }
          if (token.href.startsWith('route:')) {
            const rawRoute = token.href.slice(6);
            const targetPath = rawRoute.startsWith('/') ? rawRoute : `/${rawRoute}`;
            return (
              <a
                key={idx}
                href={targetPath}
                onClick={(e) => handleInternalHref(e, targetPath)}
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
          const isInternalPath = token.href.startsWith('/');
          if (isInternalPath) {
            return (
              <a
                key={idx}
                href={token.href}
                onClick={(e) => handleInternalHref(e, token.href!)}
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

interface MarkdownArticleBodyProps {
  markdownSource: string;
  headingIdPrefix?: string;
  onNavigateUrl?: (url: string) => void;
  onJumpSection?: (headingId: string) => void;
}

export function MarkdownArticleBody({
  markdownSource,
  headingIdPrefix = 'doc-sec-',
  onNavigateUrl,
  onJumpSection,
}: MarkdownArticleBodyProps) {
  const blocks = useMemo(() => parseMarkdownDocument(markdownSource), [markdownSource]);

  const handleJump = (headingId: string) => {
    if (onJumpSection) {
      onJumpSection(headingId);
      return;
    }
    const el = document.getElementById(`${headingIdPrefix}${headingId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="space-y-5 font-body text-[15.5px] leading-[1.75] text-[#1F1916]">
      {blocks.map((block, bIdx) => {
        if (block.type === 'divider') {
          return <hr key={bIdx} className="border-t border-[#1F1916]/10 my-3" />;
        }
        if (block.type === 'h2') {
          return (
            <h2
              key={bIdx}
              id={block.id ? `${headingIdPrefix}${block.id}` : undefined}
              className="scroll-mt-24 font-heading text-lg sm:text-xl font-bold text-[#1F1916] pt-2 [text-wrap:balance]"
            >
              {block.content}
            </h2>
          );
        }
        if (block.type === 'h3') {
          return (
            <h3
              key={bIdx}
              id={block.id ? `${headingIdPrefix}${block.id}` : undefined}
              className="scroll-mt-24 font-heading text-base font-bold text-[#D81B80] pt-1"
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
              className="mm-glass-mint rounded-xl px-5 py-4 text-[14.5px] text-[#1F1916] border border-[#FFF8EE]/70"
            >
              <InlineMarkdownText
                text={block.content}
                onNavigateUrl={onNavigateUrl}
                onJumpSection={handleJump}
              />
            </div>
          );
        }
        if (block.type === 'table' && block.headers && block.rows) {
          return (
            <div
              key={bIdx}
              className="my-2 overflow-x-auto rounded-xl border border-[#1F1916]/12 bg-[#FFF8EE]/55"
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
                          onNavigateUrl={onNavigateUrl}
                          onJumpSection={handleJump}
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
                            onNavigateUrl={onNavigateUrl}
                            onJumpSection={handleJump}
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
                      onNavigateUrl={onNavigateUrl}
                      onJumpSection={handleJump}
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
                      onNavigateUrl={onNavigateUrl}
                      onJumpSection={handleJump}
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
              onNavigateUrl={onNavigateUrl}
              onJumpSection={handleJump}
            />
          </p>
        );
      })}
    </div>
  );
}

export function useMarkdownOutline(markdownSource: string) {
  return useMemo(() => {
    const blocks = parseMarkdownDocument(markdownSource);
    return extractDocOutline(blocks);
  }, [markdownSource]);
}
