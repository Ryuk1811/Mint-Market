import { useEffect, useRef, useState } from 'react';
import { computeFluidArtworkHeightPx } from '../utils/responsiveScale';

interface NativeArtworkFrameProps {
  src: string;
  alt: string;
  initialWidth?: number;
  initialHeight?: number;
  maxHeightPx: number;
  maxViewportHeightRatio?: number;
  isVectorSvg?: boolean;
  stageClassName?: string;
  frameClassName?: string;
  fallbackTitle?: string;
}

/**
 * Renders an artwork inside a snug frame locked strictly to the image's native aspect ratio:
 * - Zero cropping (never uses object-cover)
 * - Zero squishing (frame proportions equal naturalWidth / naturalHeight)
 * - Zero upscaling beyond natural pixel dimensions for raster artworks
 * - Fills 100% of the inner frame edge-to-edge with no empty margins
 */
export function NativeArtworkFrame({
  src,
  alt,
  initialWidth,
  initialHeight,
  maxHeightPx,
  maxViewportHeightRatio,
  isVectorSvg = false,
  stageClassName = '',
  frameClassName = '',
  fallbackTitle,
}: NativeArtworkFrameProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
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
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    setLoadFailed(false);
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
  }, [src, initialWidth, initialHeight]);

  useEffect(() => {
    const node = stageRef.current;
    if (!node) return;

    const measure = () => {
      const rect = node.getBoundingClientRect();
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
      if (rect.width > 0) {
        setStageSize((prev) => {
          if (
            Math.abs(prev.width - rect.width) < 1 &&
            Math.abs(prev.height - effectiveMaxH) < 1
          ) {
            return prev;
          }
          return {
            width: rect.width,
            height: effectiveMaxH,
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
    return () => {
      window.removeEventListener('resize', measure);
      observer.disconnect();
    };
  }, [maxHeightPx, maxViewportHeightRatio]);

  const natW = naturalSize?.width ?? 0;
  const natH = naturalSize?.height ?? 0;
  const vectorImage =
    isVectorSvg || src.toLowerCase().includes('.svg') || src.startsWith('data:image/svg+xml');
  const effectiveMaxHeightPx = stageSize.height > 0 ? Math.min(maxHeightPx, stageSize.height) : maxHeightPx;

  let computedFrameStyle: React.CSSProperties;
  if (natW > 0 && natH > 0 && stageSize.width > 0) {
    const maxStageW = stageSize.width;
    const maxStageH = effectiveMaxHeightPx;
    const maxScale = vectorImage ? Number.POSITIVE_INFINITY : 1;
    const scale = Math.min(maxScale, maxStageW / natW, maxStageH / natH);
    const frameWidth = Math.max(1, Math.floor(natW * scale));
    const frameHeight = Math.max(1, Math.floor(natH * scale));
    computedFrameStyle = {
      width: `${frameWidth}px`,
      height: `${frameHeight}px`,
      maxWidth: '100%',
      maxHeight: `${effectiveMaxHeightPx}px`,
    };
  } else if (natW > 0 && natH > 0) {
    computedFrameStyle = {
      aspectRatio: `${natW} / ${natH}`,
      maxWidth: vectorImage ? '100%' : `min(100%, ${natW}px)`,
      maxHeight: vectorImage
        ? `${effectiveMaxHeightPx}px`
        : `${Math.min(effectiveMaxHeightPx, natH)}px`,
    };
  } else {
    computedFrameStyle = {
      maxWidth: '100%',
      maxHeight: `${effectiveMaxHeightPx}px`,
    };
  }

  return (
    <div
      ref={stageRef}
      style={{ height: `${effectiveMaxHeightPx}px` }}
      className={`w-full flex items-center justify-center ${stageClassName}`}
    >
      {loadFailed ? (
        <div
          style={
            natW > 0 && natH > 0
              ? computedFrameStyle
              : { width: '100%', height: `${Math.min(effectiveMaxHeightPx, 180)}px` }
          }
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
          className={`relative rounded-xl overflow-hidden border border-[#FFF8EE]/75 shadow-sm transition-[border-color,box-shadow] duration-200 ${frameClassName}`}
        >
          <img
            src={src}
            alt={alt}
            referrerPolicy="no-referrer"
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
            onError={() => setLoadFailed(true)}
            className={
              natW > 0 && natH > 0
                ? 'block w-full h-full select-none'
                : 'block w-auto h-auto max-w-full max-h-full select-none'
            }
          />
        </div>
      )}
    </div>
  );
}
