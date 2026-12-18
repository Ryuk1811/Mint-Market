import type { AllowedMediaMime, AspectHint } from '../types/marketplace';

export const MAX_MEDIA_BYTES = 25 * 1024 * 1024; // 25 MB strict ceiling (raised for 3D/webp/gif)
export const MIN_MEDIA_DIMENSION_PX = 720; // 720p shortest-side baseline across all aspect ratios

export const ALLOWED_MEDIA_MIME_SET = new Set<AllowedMediaMime>([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/svg+xml',
  'model/gltf-binary',
]);

export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }
  return `${Math.round(bytes / 1024)} KB`;
}

export function deriveAspectHint(width: number, height: number): AspectHint {
  if (!width || !height) return '1:1';
  const ratio = width / height;
  if (ratio > 1.12) return '4:3';
  if (ratio < 0.89) return '3:4';
  return '1:1';
}

export function formatAspectRatioLabel(width: number, height: number): string {
  if (!width || !height) return '1:1';
  const a = Math.round(width);
  const b = Math.round(height);
  const gcd = (x: number, y: number): number => (y === 0 ? x : gcd(y, x % y));
  const divisor = gcd(a, b) || 1;
  const rw = Math.round(a / divisor);
  const rh = Math.round(b / divisor);
  if (rw <= 21 && rh <= 21) {
    return `${rw}:${rh}`;
  }
  const normalized = a / b;
  if (Math.abs(normalized - 16 / 9) < 0.05) return '16:9';
  if (Math.abs(normalized - 9 / 16) < 0.05) return '9:16';
  if (Math.abs(normalized - 4 / 3) < 0.05) return '4:3';
  if (Math.abs(normalized - 3 / 4) < 0.05) return '3:4';
  return `${(a / b).toFixed(2)}:1`;
}

export interface BinaryDimensionResult {
  width: number;
  height: number;
}

export function parseBinaryRasterDimensions(
  bytes: Uint8Array,
  mimeType: 'image/png' | 'image/jpeg'
): BinaryDimensionResult | null {
  if (mimeType === 'image/png') {
    if (bytes.length < 24) return null;
    if (bytes[0] !== 0x89 || bytes[1] !== 0x50 || bytes[2] !== 0x4e || bytes[3] !== 0x47) {
      return null;
    }
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const width = view.getUint32(16, false);
    const height = view.getUint32(20, false);
    if (width > 0 && height > 0) {
      return { width, height };
    }
    return null;
  }

  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return null;
  }

  let offset = 2;
  while (offset + 4 < bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset++;
      continue;
    }
    while (offset < bytes.length && bytes[offset] === 0xff) {
      offset++;
    }
    if (offset >= bytes.length) break;
    const marker = bytes[offset++];
    if (marker === 0xd8 || marker === 0xd9 || marker === 0x00 || (marker >= 0xd0 && marker <= 0xd7)) {
      continue;
    }
    if (offset + 2 > bytes.length) break;
    const segLen = (bytes[offset] << 8) | bytes[offset + 1];
    if (segLen < 2 || offset + segLen > bytes.length) break;

    const isSof =
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf);

    if (isSof && offset + 7 <= bytes.length) {
      const height = (bytes[offset + 3] << 8) | bytes[offset + 4];
      const width = (bytes[offset + 5] << 8) | bytes[offset + 6];
      if (width > 0 && height > 0) {
        return { width, height };
      }
      return null;
    }
    offset += segLen;
  }

  return null;
}

export function extractSvgDimensions(svgText: string): BinaryDimensionResult {
  const viewBoxMatch = svgText.match(
    /viewBox\s*=\s*["']\s*([-\d.]+)[,\s]+([-\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)\s*["']/i
  );
  if (viewBoxMatch) {
    const vbWidth = Number(viewBoxMatch[3]);
    const vbHeight = Number(viewBoxMatch[4]);
    if (Number.isFinite(vbWidth) && Number.isFinite(vbHeight) && vbWidth > 0 && vbHeight > 0) {
      const scale = Math.max(1, MIN_MEDIA_DIMENSION_PX / Math.min(vbWidth, vbHeight));
      return {
        width: Math.round(vbWidth * scale),
        height: Math.round(vbHeight * scale),
      };
    }
  }

  const wMatch = svgText.match(/<svg[^>]*\bwidth\s*=\s*["']([\d.]+)(?:px)?["']/i);
  const hMatch = svgText.match(/<svg[^>]*\bheight\s*=\s*["']([\d.]+)(?:px)?["']/i);
  const w = wMatch ? Number(wMatch[1]) : 1080;
  const h = hMatch ? Number(hMatch[1]) : 1080;
  const safeW = Number.isFinite(w) && w > 0 ? w : 1080;
  const safeH = Number.isFinite(h) && h > 0 ? h : 1080;
  const scale = Math.max(1, MIN_MEDIA_DIMENSION_PX / Math.min(safeW, safeH));
  return {
    width: Math.round(safeW * scale),
    height: Math.round(safeH * scale),
  };
}

export function detectDangerousSvgPatterns(svgText: string): string | null {
  const lower = svgText.toLowerCase();
  if (!lower.includes('<svg')) {
    return 'File must be a valid SVG artwork image.';
  }
  if (
    /<(script|foreignobject|iframe|object|embed|style|animate|animatetransform|animatemotion|set|use|audio|video|canvas)\b/i.test(
      svgText
    )
  ) {
    return 'SVG files cannot contain scripts, animations, or embedded media.';
  }
  if (
    /\son[a-z]+\s*=/i.test(svgText) ||
    /javascript\s*:/i.test(svgText) ||
    /data\s*:\s*text\/html/i.test(svgText) ||
    /(?:xlink:)?href\s*=\s*["']\s*https?:/i.test(svgText) ||
    /url\s*\(\s*["']?\s*https?:/i.test(svgText) ||
    /@import\b|expression\s*\(/i.test(svgText)
  ) {
    return 'SVG files cannot contain interactive scripts or external links.';
  }
  return null;
}

export function isGlbMagicBytes(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x67 && bytes[1] === 0x6c && bytes[2] === 0x54 && bytes[3] === 0x46;
}

export function isWebpMagicBytes(bytes: Uint8Array): boolean {
  return bytes.length >= 12 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50;
}

export function isGifMagicBytes(bytes: Uint8Array): boolean {
  return bytes.length >= 6 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38 && (bytes[4] === 0x37 || bytes[4] === 0x39) && bytes[5] === 0x61;
}
