import { useEffect, useRef } from 'react';
import katex from 'katex';

interface LatexFormulaProps {
  expression: string;
  displayMode?: boolean;
  className?: string;
}

export function LatexFormula({
  expression,
  displayMode = false,
  className = '',
}: LatexFormulaProps) {
  const containerRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    try {
      katex.render(expression, el, {
        displayMode,
        throwOnError: false,
        strict: false,
      });
    } catch {
      el.textContent = expression;
    }
  }, [expression, displayMode]);

  return (
    <span
      ref={containerRef}
      className={displayMode ? `block w-full ${className}` : `inline-block align-middle ${className}`}
      aria-label={`Formula: ${expression}`}
    />
  );
}
