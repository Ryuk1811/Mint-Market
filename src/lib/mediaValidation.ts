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
  isGlbMagicBytes,
  isWebpMagicBytes,
  isGifMagicBytes,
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
  isGlbMagicBytes,
  isWebpMagicBytes,
  isGifMagicBytes,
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
  if (type === 'image/webp') return 'image/webp';
  if (type === 'image/gif') return 'image/gif';
  if (type === 'image/svg+xml') return 'image/svg+xml';
  if (type === 'model/gltf-binary') return 'model/gltf-binary';

  const name = file.name.toLowerCase();
  if (name.endsWith('.png')) return 'image/png';
  if (name.endsWith('.jpg') || name.endsWith('.jpeg')) return 'image/jpeg';
  if (name.endsWith('.webp')) return 'image/webp';
  if (name.endsWith('.gif')) return 'image/gif';
  if (name.endsWith('.svg')) return 'image/svg+xml';
  if (name.endsWith('.glb')) return 'model/gltf-binary';
  return null;
}

async function readImageNaturalDimensions(
  file: File,
  mimeType: AllowedMediaMime
): Promise<BinaryDimensionResult> {
  let blobForDecode: Blob = file;
  if (file.type !== mimeType) {
    try {
      const buf = await file.arrayBuffer();
      blobForDecode = new Blob([buf], { type: mimeType });
    } catch {
      blobForDecode = file;
    }
  }

  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(blobForDecode);
      const result = { width: bitmap.width, height: bitmap.height };
      bitmap.close();
      return result;
    } catch {
      // Fall back to HTMLImageElement below
    }
  }

  return await new Promise<BinaryDimensionResult>((resolve, reject) => {
    const objectUrl = URL.createObjectURL(blobForDecode);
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
    return { valid: false, reason: 'Selected file is empty.' };
  }
  if (file.size > MAX_MEDIA_BYTES) {
    return {
      valid: false,
      reason: `File size (${formatBytesCompact(file.size)}) exceeds the ${formatBytesCompact(MAX_MEDIA_BYTES)} limit.`,
    };
  }

  const mimeType = normalizeMimeType(file);
  if (!mimeType || !ALLOWED_MEDIA_MIME_SET.has(mimeType)) {
    return {
      valid: false,
      reason: 'Only PNG, JPG, WEBP, GIF, SVG, or GLB artwork files are accepted.',
    };
  }

  if (mimeType === 'model/gltf-binary') {
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    if (!isGlbMagicBytes(bytes)) {
      return { valid: false, reason: 'Invalid GLB file: missing glTF binary magic header.' };
    }
    return {
      valid: true,
      mimeType,
      width: 0,
      height: 0,
      aspectRatioLabel: '1:1',
      aspectHint: '1:1',
    };
  }

  if (mimeType === 'image/gif') {
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    if (!isGifMagicBytes(bytes)) {
      return { valid: false, reason: 'Invalid GIF file: missing GIF magic header.' };
    }
    try {
      const dims = await readImageNaturalDimensions(file, mimeType);
      const shortestSide = Math.min(dims.width, dims.height);
      if (shortestSide < MIN_MEDIA_DIMENSION_PX) {
        return {
          valid: false,
          reason: `GIF resolution (${dims.width}×${dims.height}) is too small. Shortest side must be at least ${MIN_MEDIA_DIMENSION_PX}px.`,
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
    } catch {
      return { valid: true, mimeType, width: 0, height: 0, aspectRatioLabel: '1:1', aspectHint: '1:1' };
    }
  }

  if (mimeType === 'image/webp') {
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    if (!isWebpMagicBytes(bytes)) {
      return { valid: false, reason: 'Invalid WEBP file: missing WEBP magic header.' };
    }
    try {
      const dims = await readImageNaturalDimensions(file, mimeType);
      const shortestSide = Math.min(dims.width, dims.height);
      if (shortestSide < MIN_MEDIA_DIMENSION_PX) {
        return {
          valid: false,
          reason: `WEBP resolution (${dims.width}×${dims.height}) is too small. Shortest side must be at least ${MIN_MEDIA_DIMENSION_PX}px.`,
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
    } catch {
      return { valid: true, mimeType, width: 0, height: 0, aspectRatioLabel: '1:1', aspectHint: '1:1' };
    }
  }

  if (mimeType === 'image/svg+xml') {
    const text = await file.text();
    const danger = detectDangerousSvgPatterns(text);
    if (danger) {
      return { valid: false, reason: danger };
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
    const dims = await readImageNaturalDimensions(file, mimeType);
    const shortestSide = Math.min(dims.width, dims.height);
    if (shortestSide < MIN_MEDIA_DIMENSION_PX) {
      return {
        valid: false,
        reason: `Image resolution (${dims.width}×${dims.height}) is too small. Shortest side must be at least ${MIN_MEDIA_DIMENSION_PX}px.`,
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
      reason: err instanceof Error ? err.message : 'Unable to verify image file.',
    };
  }
}
