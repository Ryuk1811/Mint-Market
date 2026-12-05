import type { AllowedMediaMime, AspectHint } from '../types/marketplace';
import {
  ALLOWED_MEDIA_MIME_SET,
  MAX_MEDIA_BYTES,
  MIN_MEDIA_DIMENSION_PX,
  detectDangerousSvgPatterns,
  deriveAspectHint,
  extractSvgDimensions,
  formatAspectRatioLabel,
  formatBytesCompact,
  parseBinaryRasterDimensions,
  type BinaryDimensionResult,
} from './mediaBinary';

export {
  ALLOWED_MEDIA_MIME_SET,
  MAX_MEDIA_BYTES,
  MIN_MEDIA_DIMENSION_PX,
  detectDangerousSvgPatterns,
  deriveAspectHint,
  extractSvgDimensions,
  formatAspectRatioLabel,
  formatBytesCompact,
  parseBinaryRasterDimensions,
  type BinaryDimensionResult,
};

export interface BrowserMediaValidationResult {
  valid: boolean;
  reason?: string;
  mimeType?: AllowedMediaMime;
  width?: number;
  height?: number;
  aspectRatioLabel?: string;
  aspectHint?: AspectHint;
}

function normalizeMimeType(file: File): AllowedMediaMime | null {
  const type = file.type.toLowerCase().trim();
  if (type === 'image/png') return 'image/png';
  if (type === 'image/jpeg' || type === 'image/jpg') return 'image/jpeg';
  if (type === 'image/svg+xml') return 'image/svg+xml';

  const name = file.name.toLowerCase();
  if (name.endsWith('.png')) return 'image/png';
  if (name.endsWith('.jpg') || name.endsWith('.jpeg')) return 'image/jpeg';
  if (name.endsWith('.svg')) return 'image/svg+xml';
  return null;
}

async function readImageNaturalDimensions(file: File): Promise<BinaryDimensionResult> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      const result = { width: bitmap.width, height: bitmap.height };
      bitmap.close();
      return result;
    } catch {
      // Fall back to HTMLImageElement
    }
  }

  return await new Promise<BinaryDimensionResult>((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const dims = { width: img.naturalWidth, height: img.naturalHeight };
      URL.revokeObjectURL(objectUrl);
      resolve(dims);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not decode image dimensions.'));
    };
    img.src = objectUrl;
  });
}

export async function validateMediaFileInBrowser(
  file: File
): Promise<BrowserMediaValidationResult> {
  if (file.size <= 0) {
    return { valid: false, reason: 'MM-MED-001 · Selected file is empty.' };
  }
  if (file.size > MAX_MEDIA_BYTES) {
    return {
      valid: false,
      reason: `MM-MED-002 · File size (${formatBytesCompact(file.size)}) exceeds the 2.00 MB limit.`,
    };
  }

  const mimeType = normalizeMimeType(file);
  if (!mimeType || !ALLOWED_MEDIA_MIME_SET.has(mimeType)) {
    return {
      valid: false,
      reason: 'MM-MED-003 · Only PNG, JPG, or SVG image files are accepted.',
    };
  }

  if (mimeType === 'image/svg+xml') {
    const text = await file.text();
    const danger = detectDangerousSvgPatterns(text);
    if (danger) {
      return { valid: false, reason: `MM-MED-005 · ${danger}` };
    }
    const dims = extractSvgDimensions(text);
    return {
      valid: true,
      mimeType,
      width: dims.width,
      height: dims.height,
      aspectRatioLabel: formatAspectRatioLabel(dims.width, dims.height),
      aspectHint: deriveAspectHint(dims.width, dims.height),
    };
  }

  try {
    const dims = await readImageNaturalDimensions(file);
    const shortestSide = Math.min(dims.width, dims.height);
    if (shortestSide < MIN_MEDIA_DIMENSION_PX) {
      return {
        valid: false,
        reason: `MM-MED-004 · Image resolution (${dims.width}×${dims.height}) is too small. Shortest side must be at least ${MIN_MEDIA_DIMENSION_PX}px.`,
      };
    }

    return {
      valid: true,
      mimeType,
      width: dims.width,
      height: dims.height,
      aspectRatioLabel: formatAspectRatioLabel(dims.width, dims.height),
      aspectHint: deriveAspectHint(dims.width, dims.height),
    };
  } catch (err) {
    return {
      valid: false,
      reason:
        err instanceof Error
          ? `MM-MED-005 · ${err.message}`
          : 'MM-MED-005 · Unable to verify image file.',
    };
  }
}
