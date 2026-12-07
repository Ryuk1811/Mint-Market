export interface ViewportMetrics {
  width: number;
  height: number;
}

/**
 * Computes a responsive max artwork frame height in CSS pixels based on the active
 * viewport dimensions, preventing both clipping on short screens and undersized thumbnails
 * on large monitors.
 */
export function computeFluidArtworkHeightPx(
  viewportWidth: number,
  viewportHeight: number,
  heightRatio: number = 0.28,
  minPx: number = 176,
  maxPx: number = 460
): number {
  const safeW = Number.isFinite(viewportWidth) && viewportWidth > 0 ? viewportWidth : 1280;
  const safeH = Number.isFinite(viewportHeight) && viewportHeight > 0 ? viewportHeight : 800;
  const widthScaled = safeW * 0.22;
  const heightScaled = safeH * heightRatio;
  const blended = Math.min(heightScaled, Math.max(minPx, widthScaled));
  return Math.round(Math.min(maxPx, Math.max(minPx, blended)));
}

/**
 * Computes the dynamic top clearance (in px) needed below the fixed header so content
 * sits snugly beneath the navbar regardless of wrapping or window scaling.
 */
export function computeDynamicShellClearancePx(
  headerHeightPx: number,
  extraGapPx: number = 40
): number {
  if (!Number.isFinite(headerHeightPx) || headerHeightPx <= 0) {
    return 108;
  }
  return Math.round(headerHeightPx + Math.max(0, extraGapPx));
}

/**
 * Computes root font size in px matching our fluid CSS scale curve:
 * clamp(13.5, 11.6 + 0.25vw + 0.08vh, 18.5)
 */
export function computeFluidRootFontSizePx(
  viewportWidth: number,
  viewportHeight: number
): number {
  const safeW = Number.isFinite(viewportWidth) && viewportWidth > 0 ? viewportWidth : 1440;
  const safeH = Number.isFinite(viewportHeight) && viewportHeight > 0 ? viewportHeight : 900;
  const raw = 11.6 + safeW * 0.0025 + safeH * 0.0008;
  return Number(Math.min(18.5, Math.max(13.5, raw)).toFixed(2));
}
