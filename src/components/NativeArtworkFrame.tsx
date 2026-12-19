import { useEffect, useRef, useState } from 'react';
import { computeFluidArtworkHeightPx } from '../utils/responsiveScale';

interface NativeArtworkFrameProps {
  src: string;
  fallbackSrc?: string;
  alt: string;
  initialWidth?: number;
  initialHeight?: number;
  maxHeightPx: number;
  maxViewportHeightRatio?: number;
  isVectorSvg?: boolean;
  stageClassName?: string;
  frameClassName?: string;
  fallbackTitle?: string;
  fetchPriority?: 'high' | 'low' | 'auto';
  /**
   * When true the stage fills the height of its parent container instead of
   * computing a viewport-derived height. Used by the Quick Look popover where
   * the image column is canvas-locked to the modal height.
   */
  fillContainer?: boolean;
  /** When true the image wrapper renders without any border, shadow, or background — the artwork sits directly on the parent surface (glass) with zero nested boxes. */
  borderless?: boolean;
}

/**
 * Renders an artwork inside a snug frame locked strictly to the image's native aspect ratio:
 * - Zero cropping (never uses object-cover)
 * - Zero squishing (frame proportions equal naturalWidth / naturalHeight)
 * - Zero upscaling beyond natural pixel dimensions for raster artworks
 * - Automatic primary -> fallbackSrc recovery (prevents broken-image [?] icons in Safari/WebKit)
 */
export function NativeArtworkFrame({
  src,
  fallbackSrc,
  alt,
  initialWidth,
  initialHeight,
  maxHeightPx,
  maxViewportHeightRatio,
  isVectorSvg = false,
  stageClassName = '',
  frameClassName = '',
  fallbackTitle,
  fetchPriority,
  fillContainer = false,
  borderless = false,
}: NativeArtworkFrameProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const [stageSize, setStageSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: maxHeightPx,
  });
  const [naturalSize, setNaturalSize] = useState<{ width: number; height: number } | null>(() => {
    if (
      typeof initialWidth === 'number' &&
      initialWidth > 0 &&
      typeof initialHeight === 'number' &&
      initialHeight > 0
    ) {
      return { width: initialWidth, height: initialHeight };
    }
    return null;
  });

  const cleanPrimarySrc = typeof src === 'string' ? src.trim() : '';
  const cleanFallbackSrc =
    typeof fallbackSrc === 'string' && fallbackSrc.trim() !== cleanPrimarySrc
      ? fallbackSrc.trim()
      : '';

  const [usingFallback, setUsingFallback] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);

  const activeSrc = usingFallback
    ? cleanFallbackSrc
    : cleanPrimarySrc || cleanFallbackSrc;

  useEffect(() => {
    setUsingFallback(false);
    setLoadFailed(!cleanPrimarySrc && !cleanFallbackSrc);

    if (
      typeof initialWidth === 'number' &&
      initialWidth > 0 &&
      typeof initialHeight === 'number' &&
      initialHeight > 0
    ) {
      setNaturalSize((prev) => {
        if (prev && prev.width === initialWidth && prev.height === initialHeight) {
          return prev;
        }
        return { width: initialWidth, height: initialHeight };
      });
    } else {
      setNaturalSize((prev) => (prev === null ? prev : null));
    }
  }, [cleanPrimarySrc, cleanFallbackSrc, initialWidth, initialHeight]);

  // Catch cached/synchronous decode failures where img.complete === true && naturalWidth === 0
  useEffect(() => {
    const imgEl = imgRef.current;
    if (!imgEl || !activeSrc) return;
    if (imgEl.complete && imgEl.naturalWidth === 0) {
      if (!usingFallback && cleanFallbackSrc) {
        setUsingFallback(true);
      } else {
        setLoadFailed(true);
      }
    }
  }, [activeSrc, usingFallback, cleanFallbackSrc]);

  useEffect(() => {
    const node = stageRef.current;
    if (!node) return;

    const measure = () => {
      const rect = node.getBoundingClientRect();
      // In fill-container mode the authoritative height is the PARENT's box
      // (the canvas the artwork must stay locked inside of), not the stage's
      // own box, which would otherwise be self-referential.
      const containerRect = fillContainer
        ? (node.parentElement?.getBoundingClientRect() ?? rect)
        : rect;
      const effectiveMaxH =
        typeof window !== 'undefined'
          ? computeFluidArtworkHeightPx(
              window.innerWidth,
              window.innerHeight,
              maxViewportHeightRatio ?? 0.34,
              Math.min(176, maxHeightPx),
              maxHeightPx
            )
          : maxHeightPx;
      const boundedH =
        fillContainer && containerRect.height > 0
          ? Math.min(effectiveMaxH, Math.floor(containerRect.height))
          : effectiveMaxH;
      if (rect.width > 0) {
        setStageSize((prev) => {
          if (
            Math.abs(prev.width - rect.width) < 1 &&
            Math.abs(prev.height - boundedH) < 1
          ) {
            return prev;
          }
          return {
            width: rect.width,
            height: boundedH,
          };
        });
      }
    };

    measure();
    window.addEventListener('resize', measure);

    if (typeof ResizeObserver === 'undefined') {
      return () => window.removeEventListener('resize', measure);
    }

    const observer = new ResizeObserver(measure);
    observer.observe(node);
    if (fillContainer && node.parentElement) {
      observer.observe(node.parentElement);
    }
    return () => {
      window.removeEventListener('resize', measure);
      observer.disconnect();
    };
  }, [maxHeightPx, maxViewportHeightRatio, fillContainer]);

  const natW = naturalSize?.width ?? 0;
  const natH = naturalSize?.height ?? 0;
  const vectorImage =
    isVectorSvg ||
    activeSrc.toLowerCase().includes('.svg') ||
    activeSrc.startsWith('data:image/svg+xml');
  const effectiveMaxHeightPx =
    stageSize.height > 0 ? Math.min(maxHeightPx, stageSize.height) : maxHeightPx;

  let computedFrameStyle: React.CSSProperties;
  if (natW > 0 && natH > 0) {
    const fallbackStageW = Math.min(360, effectiveMaxHeightPx * 1.4);
    const maxStageW = stageSize.width > 0 ? stageSize.width : fallbackStageW;
    const maxStageH = effectiveMaxHeightPx;
    const maxScale = vectorImage ? Number.POSITIVE_INFINITY : 1;
    const scale = Math.min(maxScale, maxStageW / natW, maxStageH / natH);
    const frameWidth = Math.max(48, Math.floor(natW * scale));
    const frameHeight = Math.max(48, Math.floor(natH * scale));
    computedFrameStyle = {
      width: `${frameWidth}px`,
      height: `${frameHeight}px`,
      maxWidth: '100%',
      maxHeight: `${effectiveMaxHeightPx}px`,
      flexShrink: 0,
    };
  } else {
    const boxSize = Math.min(effectiveMaxHeightPx, 240);
    computedFrameStyle = {
      width: `${boxSize}px`,
      height: `${boxSize}px`,
      maxWidth: '100%',
      maxHeight: `${effectiveMaxHeightPx}px`,
      flexShrink: 0,
    };
  }

  const handleImageError = () => {
    if (!usingFallback && cleanFallbackSrc) {
      setUsingFallback(true);
      return;
    }
    setLoadFailed(true);
  };

  return (
    <div
      ref={stageRef}
      style={
        fillContainer
          ? { height: '100%' }
          : { height: `${effectiveMaxHeightPx}px` }
      }
      className={`w-full flex items-center justify-center ${fillContainer ? 'h-full min-h-0' : ''} ${stageClassName}`}
    >
      {loadFailed || !activeSrc ? (
        <div
          style={computedFrameStyle}
          className={`mm-glass-well rounded-xl border border-[#FFF8EE]/70 flex flex-col items-center justify-center p-4 text-center ${frameClassName}`}
        >
          <span className="font-heading text-xs font-bold text-[#1F1916] line-clamp-2">
            {fallbackTitle || alt}
          </span>
          <span className="font-body text-[11px] text-[#6C5E54] mt-1">
            Preview unavailable
          </span>
        </div>
      ) : (
        <div
          style={computedFrameStyle}
          className={`relative rounded-xl overflow-hidden transition-[border-color] duration-200 ${
            borderless
              ? frameClassName
              : `border border-[#FFF8EE]/75 shadow-sm bg-[#1F1916]/5 ${frameClassName}`
          }`}
        >
          <img
            ref={imgRef}
            key={activeSrc}
            src={activeSrc}
            alt={alt}
            referrerPolicy="no-referrer"
            loading="eager"
            decoding="async"
            fetchPriority={fetchPriority}
            onLoad={(e) => {
              const nw = e.currentTarget.naturalWidth;
              const nh = e.currentTarget.naturalHeight;
              if (nw > 0 && nh > 0) {
                setNaturalSize((prev) =>
                  prev && prev.width === nw && prev.height === nh
                    ? prev
                    : { width: nw, height: nh }
                );
              }
            }}
            onError={handleImageError}
            className="block w-full h-full object-contain select-none"
          />
        </div>
      )}
    </div>
  );
}
