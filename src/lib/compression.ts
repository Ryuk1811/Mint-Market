/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Edge- & Node-compatible internal compression system using Web Standards
 * (CompressionStream / DecompressionStream / Web Crypto SHA-256) plus lossless
 * ancillary metadata stripping for PNG, JPEG, SVG, and JSON payloads.
 */

export type CompressionCodec = 'gzip' | 'none';

export interface CompressedPayloadResult {
  payload: Uint8Array;
  codec: CompressionCodec;
  rawBytes: number;
  optimizedRawBytes: number;
  storedBytes: number;
  savingsBytes: number;
  savingsPercent: number;
  sha256: string;
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const PNG_STRIPPABLE_CHUNKS = new Set(['tEXt', 'zTXt', 'iTXt', 'tIME', 'eXIf', 'pHYs']);

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await crypto.subtle.digest('SHA-256', copy.buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export const MAX_DECOMPRESSED_BYTES = 6 * 1024 * 1024; // 6 MB safety ceiling supporting 5 MB artwork uploads without decompression bombs

async function readStreamToBytes(
  stream: ReadableStream<Uint8Array>,
  maxBytes = MAX_DECOMPRESSED_BYTES
): Promise<Uint8Array> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let totalLength = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      if (totalLength + value.byteLength > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new Error(`Decompressed payload exceeds ${Math.round(maxBytes / (1024 * 1024))} MB safety limit.`);
      }
      chunks.push(value);
      totalLength += value.byteLength;
    }
  }

  const out = new Uint8Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

export async function gzipCompressBytes(bytes: Uint8Array): Promise<Uint8Array> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const stream = new Blob([copy]).stream().pipeThrough(new CompressionStream('gzip'));
  return readStreamToBytes(stream as ReadableStream<Uint8Array>, Math.max(MAX_DECOMPRESSED_BYTES, bytes.byteLength * 2));
}

export async function gzipDecompressBytes(
  bytes: Uint8Array,
  maxBytes = MAX_DECOMPRESSED_BYTES
): Promise<Uint8Array> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const stream = new Blob([copy]).stream().pipeThrough(new DecompressionStream('gzip'));
  return readStreamToBytes(stream as ReadableStream<Uint8Array>, maxBytes);
}

function stripPngAncillaryChunks(bytes: Uint8Array): Uint8Array {
  if (bytes.length < 24) return bytes;
  for (let i = 0; i < PNG_SIGNATURE.length; i++) {
    if (bytes[i] !== PNG_SIGNATURE[i]) return bytes;
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const kept: Uint8Array[] = [bytes.subarray(0, 8)];
  let totalLen = 8;
  let offset = 8;

  while (offset + 12 <= bytes.length) {
    const chunkLen = view.getUint32(offset, false);
    const chunkTotal = 12 + chunkLen;
    if (offset + chunkTotal > bytes.length) {
      return bytes;
    }
    const type = String.fromCharCode(
      bytes[offset + 4],
      bytes[offset + 5],
      bytes[offset + 6],
      bytes[offset + 7]
    );
    if (!PNG_STRIPPABLE_CHUNKS.has(type)) {
      const slice = bytes.subarray(offset, offset + chunkTotal);
      kept.push(slice);
      totalLen += slice.byteLength;
    }
    offset += chunkTotal;
    if (type === 'IEND') break;
  }

  if (totalLen >= bytes.byteLength) {
    return bytes;
  }

  const result = new Uint8Array(totalLen);
  let writePos = 0;
  for (const part of kept) {
    result.set(part, writePos);
    writePos += part.byteLength;
  }
  return result;
}

function stripJpegNonEssentialSegments(bytes: Uint8Array): Uint8Array {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return bytes;
  }

  const kept: Uint8Array[] = [bytes.subarray(0, 2)];
  let totalLen = 2;
  let offset = 2;

  while (offset + 2 <= bytes.length) {
    if (bytes[offset] !== 0xff) {
      return bytes;
    }
    const marker = bytes[offset + 1];
    // Standalone markers or SOS (Start of Scan -> rest of bitstream)
    if (marker === 0xda) {
      const rest = bytes.subarray(offset);
      kept.push(rest);
      totalLen += rest.byteLength;
      break;
    }
    if (marker === 0xd9) {
      kept.push(bytes.subarray(offset, offset + 2));
      totalLen += 2;
      break;
    }
    if (marker === 0x00 || (marker >= 0xd0 && marker <= 0xd7)) {
      kept.push(bytes.subarray(offset, offset + 2));
      totalLen += 2;
      offset += 2;
      continue;
    }
    if (offset + 4 > bytes.length) return bytes;
    const segLen = (bytes[offset + 2] << 8) | bytes[offset + 3];
    const totalSeg = 2 + segLen;
    if (segLen < 2 || offset + totalSeg > bytes.length) {
      return bytes;
    }

    // Strip EXIF (APP1 = 0xE1), XMP/Photoshop (APP13 = 0xED), and COM (0xFE) comments
    const shouldStrip = marker === 0xe1 || marker === 0xed || marker === 0xfe;
    if (!shouldStrip) {
      const slice = bytes.subarray(offset, offset + totalSeg);
      kept.push(slice);
      totalLen += slice.byteLength;
    }
    offset += totalSeg;
  }

  if (totalLen >= bytes.byteLength) {
    return bytes;
  }

  const out = new Uint8Array(totalLen);
  let writePos = 0;
  for (const part of kept) {
    out.set(part, writePos);
    writePos += part.byteLength;
  }
  return out;
}

function minifySvgText(rawSvg: string): string {
  return rawSvg
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/>\s+</g, '><')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function stripNonEssentialMetadata(bytes: Uint8Array, mimeType: string): Uint8Array {
  const lower = mimeType.toLowerCase();
  if (lower === 'image/png') {
    return stripPngAncillaryChunks(bytes);
  }
  if (lower === 'image/jpeg' || lower === 'image/jpg') {
    return stripJpegNonEssentialSegments(bytes);
  }
  if (lower.startsWith('image/svg+xml')) {
    const raw = new TextDecoder().decode(bytes);
    const minified = minifySvgText(raw);
    const encoded = new TextEncoder().encode(minified);
    return encoded.byteLength < bytes.byteLength ? encoded : bytes;
  }
  if (lower.startsWith('application/json')) {
    try {
      const raw = new TextDecoder().decode(bytes);
      const minified = JSON.stringify(JSON.parse(raw));
      const encoded = new TextEncoder().encode(minified);
      return encoded.byteLength < bytes.byteLength ? encoded : bytes;
    } catch {
      return bytes;
    }
  }
  return bytes;
}

/**
 * Compresses storage payloads using internal ancillary stripping + adaptive gzip.
 * Skips gzip wrapping if savings are < 3% (so entropy-dense PNG/JPG never bloat).
 */
export async function compressPayloadForStorage(
  bytes: Uint8Array,
  mimeType: string
): Promise<CompressedPayloadResult> {
  const rawBytes = bytes.byteLength;
  const optimized = stripNonEssentialMetadata(bytes, mimeType);
  const optimizedRawBytes = optimized.byteLength;
  const sha256 = await sha256Hex(optimized);

  let payload = optimized;
  let codec: CompressionCodec = 'none';

  try {
    const gzipped = await gzipCompressBytes(optimized);
    if (gzipped.byteLength > 0 && gzipped.byteLength <= Math.floor(optimized.byteLength * 0.97)) {
      payload = gzipped;
      codec = 'gzip';
    }
  } catch {
    codec = 'none';
  }

  const storedBytes = payload.byteLength;
  const savingsBytes = Math.max(0, rawBytes - storedBytes);
  const savingsPercent = rawBytes > 0 ? Math.round((savingsBytes / rawBytes) * 100) : 0;

  return {
    payload,
    codec,
    rawBytes,
    optimizedRawBytes,
    storedBytes,
    savingsBytes,
    savingsPercent,
    sha256,
  };
}
