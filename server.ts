import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import multer from 'multer';
import { fileTypeFromBuffer } from 'file-type';
import DOMPurify from 'isomorphic-dompurify';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import {
  compressPayloadForStorage,
  gzipDecompressBytes,
} from './src/lib/compression';
import { verifyFirebaseBearerToken } from './src/lib/firebaseAuthServer';
import {
  LazyMintMetadataSchema,
  LazyMintVoucherSchema,
  verifyCreatorVoucherSignature,
  verifyWalletMessageSignature,
} from './src/lib/lazyMintVoucher';
import {
  MAX_MEDIA_BYTES,
  MIN_MEDIA_DIMENSION_PX,
  detectDangerousSvgPatterns,
  deriveAspectHint,
  extractSvgDimensions,
  formatAspectRatioLabel,
  parseBinaryRasterDimensions,
} from './src/lib/mediaValidation';
import {
  attemptPinataHandoffBeforePurge,
  buildProvenanceSealSvg,
  buildPurgedOriginPointerMetadata,
  extractR2KeyFromUrl,
  type OriginPointerRecord,
} from './src/lib/optionBHandoff';
import {
  deleteAndVerifyPurgeR2,
  getR2Object,
  headR2Object,
  listR2UsageSummary,
  putCompressedR2Object,
  resolveR2Target,
} from './src/lib/r2Storage';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOAD_STORAGE_DIR = path.join(os.tmpdir(), 'mintmarket-uploads');

const ALLOWED_RPC_METHODS = new Set([
  'getHealth',
  'getAccountInfo',
  'getBalance',
  'getLatestBlockhash',
  'getBlockHeight',
  'getSignatureStatuses',
  'getTransaction',
  'simulateTransaction',
  'sendTransaction',
  'getRecentPrioritizationFees',
  'getMinimumBalanceForRentExemption',
  'getEpochInfo',
  'getSlot',
  'getFeeForMessage',
  'getMultipleAccounts',
  'isBlockhashValid',
  'getPriorityFeeEstimate',
  'getAssetsByOwner',
  'getAsset',
]);

interface StoredListingRecord {
  voucher: z.infer<typeof LazyMintVoucherSchema>;
  metadata: z.infer<typeof LazyMintMetadataSchema>;
  creatorSignatureBase58: string;
  creatorUid?: string;
  status: 'listed' | 'minted' | 'cancelled';
  storageBucket: string;
  mediaObjectKey: string | null;
  metadataObjectKey: string;
  storageState: 'active_r2' | 'purged_sold' | 'purged_cancelled';
  rawBytes?: number;
  storedBytes?: number;
  compressionCodec?: 'gzip' | 'none';
  savingsPercent?: number;
  sha256?: string;
  buyerPubkey?: string;
  mintedAssetAddress?: string;
  mintTxSignature?: string;
  permanentImageUri?: string;
  permanentMetadataUri?: string;
  purgedAtIso?: string;
  createdAtIso: string;
}

const inMemoryListings = new Map<string, StoredListingRecord>();
const inMemoryMetadata = new Map<string, z.infer<typeof LazyMintMetadataSchema>>();
const inMemoryOriginPointers = new Map<string, OriginPointerRecord>();

const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_MEDIA_BYTES,
    files: 1,
  },
});

const ListingSubmitSchema = z.object({
  voucher: LazyMintVoucherSchema,
  metadata: LazyMintMetadataSchema,
  creatorSignatureBase58: z.string().min(64).max(128),
  mediaObjectKey: z.string().max(180).optional(),
  rawBytes: z.number().int().nonnegative().optional(),
  storedBytes: z.number().int().nonnegative().optional(),
  compressionCodec: z.enum(['gzip', 'none']).optional(),
  savingsPercent: z.number().min(0).max(100).optional(),
  sha256: z.string().max(128).optional(),
});

const SettlePatchSchema = z.object({
  listingId: z.string().uuid(),
  status: z.enum(['minted', 'cancelled']),
  mintedAssetAddress: z.string().min(32).max(44).optional(),
  mintTxSignature: z.string().min(64).max(128).optional(),
  buyerPubkey: z.string().min(32).max(44).optional(),
  originSite: z.string().url().optional(),
  cancelMessage: z.string().max(512).optional(),
  cancelSignatureBase58: z.string().max(128).optional(),
  mediaObjectKey: z.string().max(180).optional(),
});

async function ensureUploadDir() {
  await fs.mkdir(UPLOAD_STORAGE_DIR, { recursive: true });
}

function sanitizeSvgStrict(rawSvg: string): string {
  return DOMPurify.sanitize(rawSvg, {
    USE_PROFILES: { svg: true, svgFilters: true },
    FORBID_TAGS: ['script', 'foreignObject', 'iframe', 'object', 'embed'],
    FORBID_ATTR: ['onload', 'onerror', 'onclick', 'onmouseover', 'onfocus', 'onblur'],
  });
}

function isSafeObjectKey(key: string): boolean {
  return (
    key.length > 0 &&
    key.length <= 200 &&
    /^(media|metadata)\/[a-zA-Z0-9_-]+\.(png|jpg|svg|json)$/.test(key) &&
    !key.includes('..')
  );
}

function resolveRequestOrigin(req: Request): string {
  const host = req.get('x-forwarded-host') || req.get('host');
  const proto = req.get('x-forwarded-proto') || req.protocol || 'https';
  if (host) {
    return `${proto}://${host}`;
  }
  return 'https://mintmarket.pages.dev';
}

export function createApiRouter() {
  const router = express.Router();

  router.get('/health', (_req: Request, res: Response) => {
    const heliusKey = process.env.HELIUS_API_KEY || '';
    const rpcUrl = process.env.SOLANA_RPC_URL || '';
    const heliusConfigured = Boolean(heliusKey.trim() || rpcUrl.toLowerCase().includes('helius'));
    const r2Target = resolveR2Target(process.env);

    res.json({
      ok: true,
      app: process.env.APP_NAME ?? 'Mint Market',
      runtime: process.env.NODE_ENV === 'production' ? 'node-express-cloudflare' : 'node-express-dev',
      solanaNetwork: process.env.SOLANA_NETWORK ?? 'mainnet-beta',
      heliusConfigured,
      solanaRpcConfigured: Boolean(heliusKey.trim() || rpcUrl.trim()),
      cosignerConfigured: Boolean(process.env.MARKETPLACE_COSIGNER_SECRET),
      r2Configured: r2Target.mode !== 'unconfigured',
      r2Mode: r2Target.mode,
      r2Bucket: r2Target.bucketName,
      firebaseProjectId: process.env.FIREBASE_PROJECT_ID || 'mintmarket1',
    });
  });

  router.post('/rpc', async (req: Request, res: Response) => {
    const payload = req.body;
    const items = Array.isArray(payload) ? payload : [payload];
    if (items.length === 0 || items.length > 10) {
      res.status(400).json({ jsonrpc: '2.0', error: { code: -32700, message: 'Invalid batch size (1-10)' }, id: null });
      return;
    }

    for (const item of items) {
      const method = (item as Record<string, unknown>)?.method;
      if (typeof method !== 'string' || !ALLOWED_RPC_METHODS.has(method)) {
        res.status(403).json({ jsonrpc: '2.0', error: { code: -32601, message: `RPC method "${String(method)}" not permitted` }, id: null });
        return;
      }
    }

    const heliusKey = (process.env.HELIUS_API_KEY || '').trim();
    const customUrl = (process.env.SOLANA_RPC_URL || '').trim();
    let upstreamUrl = 'https://api.mainnet-beta.solana.com';
    let provider = 'fallback';

    if (heliusKey) {
      upstreamUrl = `https://mainnet.helius-rpc.com/?api-key=${encodeURIComponent(heliusKey)}`;
      provider = 'helius';
    } else if (customUrl) {
      if (customUrl.toLowerCase().includes('devnet') || customUrl.toLowerCase().includes('testnet')) {
        res.status(403).json({ jsonrpc: '2.0', error: { code: -32000, message: 'Non-mainnet RPC rejected' }, id: null });
        return;
      }
      upstreamUrl = customUrl;
      provider = customUrl.toLowerCase().includes('helius') ? 'helius' : 'fallback';
    }

    try {
      const upstreamResp = await fetch(upstreamUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await upstreamResp.text();
      res.setHeader('X-MintMarket-RPC-Provider', provider);
      res.status(upstreamResp.status).type('application/json').send(data);
    } catch (err) {
      res.status(500).json({
        jsonrpc: '2.0',
        error: { code: -32000, message: err instanceof Error ? err.message : 'Upstream RPC error' },
        id: null,
      });
    }
  });

  router.post(
    '/upload',
    (req: Request, res: Response, next: NextFunction) => {
      uploadMiddleware.single('file')(req, res, (err: unknown) => {
        if (err instanceof multer.MulterError) {
          if (err.code === 'LIMIT_FILE_SIZE') {
            res.status(413).json({
              ok: false,
              error: 'Image file exceeds the 2.00 MB maximum upload limit.',
            });
            return;
          }
          res.status(400).json({ ok: false, error: err.message });
          return;
        }
        if (err) {
          res.status(400).json({
            ok: false,
            error: err instanceof Error ? err.message : 'File upload failed.',
          });
          return;
        }
        next();
      });
    },
    async (req: Request, res: Response) => {
      const file = req.file;
      if (!file || !file.buffer || file.buffer.length === 0) {
        res.status(400).json({ ok: false, error: 'No image file provided.' });
        return;
      }

      if (file.buffer.length > MAX_MEDIA_BYTES) {
        res.status(413).json({ ok: false, error: 'Image exceeds 2.00 MB limit.' });
        return;
      }

      const authRes = await verifyFirebaseBearerToken(
        req.headers.authorization,
        process.env.FIREBASE_PROJECT_ID || 'mintmarket1'
      );
      const creatorUid = authRes.verified ? authRes.user.uid : '';

      const detected = await fileTypeFromBuffer(file.buffer);
      let finalBuffer: Buffer;
      let mimeType: 'image/png' | 'image/jpeg' | 'image/svg+xml';
      let ext: 'png' | 'jpg' | 'svg';
      let width: number;
      let height: number;

      if (detected && (detected.mime === 'image/png' || detected.mime === 'image/jpeg')) {
        mimeType = detected.mime;
        ext = detected.mime === 'image/png' ? 'png' : 'jpg';
        const dims = parseBinaryRasterDimensions(file.buffer, mimeType);
        if (!dims) {
          res.status(400).json({ ok: false, error: 'Could not read image dimensions from binary header.' });
          return;
        }
        if (Math.min(dims.width, dims.height) < MIN_MEDIA_DIMENSION_PX) {
          res.status(400).json({
            ok: false,
            error: `Image resolution (${dims.width}x${dims.height}) is below the 720p minimum baseline.`,
          });
          return;
        }
        width = dims.width;
        height = dims.height;
        finalBuffer = file.buffer;
      } else {
        const lowerName = file.originalname.toLowerCase();
        const lowerMime = file.mimetype.toLowerCase();
        const looksSvg =
          lowerMime === 'image/svg+xml' ||
          lowerName.endsWith('.svg') ||
          file.buffer.toString('utf8', 0, Math.min(256, file.buffer.length)).toLowerCase().includes('<svg');

        if (!looksSvg) {
          res.status(415).json({
            ok: false,
            error: 'Unsupported image format. Only verified PNG, JPG, and SVG files are accepted.',
          });
          return;
        }

        const rawSvg = file.buffer.toString('utf8');
        const danger = detectDangerousSvgPatterns(rawSvg);
        if (danger) {
          res.status(400).json({ ok: false, error: danger });
          return;
        }

        const sanitizedSvg = sanitizeSvgStrict(rawSvg);
        if (!sanitizedSvg.toLowerCase().includes('<svg')) {
          res.status(400).json({ ok: false, error: 'Sanitized SVG did not retain valid vector markup.' });
          return;
        }

        const dims = extractSvgDimensions(sanitizedSvg);
        width = dims.width;
        height = dims.height;
        mimeType = 'image/svg+xml';
        ext = 'svg';
        finalBuffer = Buffer.from(sanitizedSvg, 'utf8');
      }

      const compressed = await compressPayloadForStorage(new Uint8Array(finalBuffer), mimeType);
      const safeFileName = `${crypto.randomUUID()}.${ext}`;
      const objectKey = `media/${safeFileName}`;

      let storedInR2 = false;
      let storageBucket = process.env.R2_BUCKET_NAME || 'mintmarket';
      try {
        const r2Put = await putCompressedR2Object({
          env: process.env,
          key: objectKey,
          bytes: compressed.payload,
          contentType: mimeType,
          codec: compressed.codec,
          customMetadata: {
            'creator-uid': creatorUid || 'anon',
            sha256: compressed.sha256,
            'raw-bytes': String(compressed.rawBytes),
            'stored-bytes': String(compressed.storedBytes),
            codec: compressed.codec,
          },
        });
        storedInR2 = r2Put.stored;
        storageBucket = r2Put.bucket;
      } catch (err) {
        res.status(502).json({
          ok: false,
          error: err instanceof Error ? err.message : 'Cloudflare R2 upload failed.',
        });
        return;
      }

      if (!storedInR2) {
        await ensureUploadDir();
        const targetPath = path.join(UPLOAD_STORAGE_DIR, safeFileName);
        await fs.writeFile(targetPath, finalBuffer);
      }

      const url = storedInR2
        ? `/api/storage?key=${encodeURIComponent(objectKey)}`
        : `/api/media/${safeFileName}`;

      res.status(201).json({
        ok: true,
        url,
        objectKey,
        storageBucket: storedInR2 ? storageBucket : 'local-tmp',
        mimeType,
        byteSize: compressed.rawBytes,
        rawBytes: compressed.rawBytes,
        storedBytes: compressed.storedBytes,
        compressionCodec: compressed.codec,
        savingsPercent: compressed.savingsPercent,
        sha256: compressed.sha256,
        width,
        height,
        aspectRatioLabel: formatAspectRatioLabel(width, height),
        aspectHint: deriveAspectHint(width, height),
      });
    }
  );

  router.get('/storage', async (req: Request, res: Response) => {
    const key = typeof req.query.key === 'string' ? req.query.key.trim() : '';
    if (!key) {
      try {
        const summary = await listR2UsageSummary(process.env);
        res.json(summary);
      } catch (err) {
        res.status(502).json({
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to list Cloudflare R2 bucket.',
        });
      }
      return;
    }

    if (!isSafeObjectKey(key)) {
      res.status(400).json({ ok: false, error: 'Invalid object key.' });
      return;
    }

    try {
      const obj = await getR2Object(process.env, key);
      if (!obj) {
        res.status(404).json({ ok: false, error: 'Object purged or not found.' });
        return;
      }

      const acceptEncoding = req.get('accept-encoding') || '';
      const isSvg = obj.contentType.includes('svg') || key.endsWith('.svg');

      res.setHeader('Content-Type', isSvg ? 'image/svg+xml; charset=utf-8' : obj.contentType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Vary', 'Accept-Encoding');
      if (obj.etag) res.setHeader('ETag', obj.etag);
      if (isSvg) {
        res.setHeader(
          'Content-Security-Policy',
          "default-src 'none'; script-src 'none'; object-src 'none'; style-src 'unsafe-inline'; sandbox"
        );
      }

      if (obj.contentEncoding === 'gzip' && acceptEncoding.includes('gzip')) {
        res.setHeader('Content-Encoding', 'gzip');
        res.send(Buffer.from(obj.bytes));
        return;
      }

      const outBytes =
        obj.contentEncoding === 'gzip'
          ? await gzipDecompressBytes(obj.bytes)
          : obj.bytes;
      res.send(Buffer.from(outBytes));
    } catch (err) {
      res.status(502).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed reading from Cloudflare R2.',
      });
    }
  });

  router.get('/media/:filename', async (req: Request, res: Response) => {
    const rawParam = req.params.filename;
    const filename = Array.isArray(rawParam) ? rawParam[0] : rawParam;
    if (!filename || !/^[a-zA-Z0-9-]+\.(png|jpg|svg)$/.test(filename)) {
      res.status(400).json({ ok: false, error: 'Invalid media identifier.' });
      return;
    }

    const r2Key = `media/${filename}`;
    try {
      const obj = await getR2Object(process.env, r2Key);
      if (obj) {
        const ext = filename.split('.').pop();
        res.setHeader('Content-Type', obj.contentType);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        res.setHeader('Access-Control-Allow-Origin', '*');
        if (ext === 'svg') {
          res.setHeader(
            'Content-Security-Policy',
            "default-src 'none'; script-src 'none'; object-src 'none'; style-src 'unsafe-inline'; sandbox"
          );
        }
        const outBytes =
          obj.contentEncoding === 'gzip' ? await gzipDecompressBytes(obj.bytes) : obj.bytes;
        res.send(Buffer.from(outBytes));
        return;
      }
    } catch {
      // Fall through to local temp storage
    }

    const fullPath = path.join(UPLOAD_STORAGE_DIR, filename);
    try {
      const data = await fs.readFile(fullPath);
      const ext = filename.split('.').pop();
      const contentType =
        ext === 'png'
          ? 'image/png'
          : ext === 'jpg'
            ? 'image/jpeg'
            : 'image/svg+xml; charset=utf-8';

      res.setHeader('Content-Type', contentType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.setHeader('Access-Control-Allow-Origin', '*');
      if (ext === 'svg') {
        res.setHeader(
          'Content-Security-Policy',
          "default-src 'none'; script-src 'none'; object-src 'none'; style-src 'unsafe-inline'; sandbox"
        );
      }
      res.send(data);
    } catch {
      res.status(404).json({ ok: false, error: 'Media asset not found or purged.' });
    }
  });

  router.get('/provenance-seal.svg', (req: Request, res: Response) => {
    const name = typeof req.query.n === 'string' ? req.query.n : 'Mint Market 1-of-1';
    const nftType = typeof req.query.t === 'string' ? req.query.t : 'Art';
    const listingId = typeof req.query.id === 'string' ? req.query.id : 'mm-001';
    const site = resolveRequestOrigin(req);

    const svg = buildProvenanceSealSvg({ name, nftType, listingId, site });
    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; script-src 'none'; object-src 'none'; style-src 'unsafe-inline'; sandbox"
    );
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.send(svg);
  });

  router.post('/metadata', async (req: Request, res: Response) => {
    const Schema = z.object({
      id: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
      metadata: LazyMintMetadataSchema,
    });
    const parsed = Schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: 'Invalid metadata payload', issues: parsed.error.issues });
      return;
    }

    const { id, metadata } = parsed.data;
    inMemoryMetadata.set(id, metadata);

    const compressed = await compressPayloadForStorage(
      new TextEncoder().encode(JSON.stringify(metadata)),
      'application/json'
    );
    const metadataKey = `metadata/${id}.json`;

    try {
      await putCompressedR2Object({
        env: process.env,
        key: metadataKey,
        bytes: compressed.payload,
        contentType: 'application/json',
        codec: compressed.codec,
        customMetadata: {
          'listing-id': id,
          sha256: compressed.sha256,
          'raw-bytes': String(compressed.rawBytes),
          'stored-bytes': String(compressed.storedBytes),
        },
      });
    } catch {
      // Non-fatal in case R2 unreachable offline
    }

    res.status(201).json({
      ok: true,
      id,
      metadataObjectKey: metadataKey,
      rawBytes: compressed.rawBytes,
      storedBytes: compressed.storedBytes,
      compressionCodec: compressed.codec,
      savingsPercent: compressed.savingsPercent,
      sha256: compressed.sha256,
    });
  });

  router.get('/metadata', async (req: Request, res: Response) => {
    const id = typeof req.query.id === 'string' ? req.query.id.trim() : 'mm-001';

    const pointer = inMemoryOriginPointers.get(id);
    if (pointer && pointer.storageState !== 'active_r2') {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.json(buildPurgedOriginPointerMetadata(pointer));
      return;
    }

    if (/^[a-zA-Z0-9_-]+$/.test(id)) {
      try {
        const obj = await getR2Object(process.env, `metadata/${id}.json`);
        if (obj) {
          const decoded =
            obj.contentEncoding === 'gzip' ? await gzipDecompressBytes(obj.bytes) : obj.bytes;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          res.setHeader('Access-Control-Allow-Origin', '*');
          res.send(Buffer.from(decoded));
          return;
        }
      } catch {
        // Fallback cleanly below
      }
    }

    const stored = inMemoryMetadata.get(id);
    if (stored) {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.json(stored);
      return;
    }

    const listing = inMemoryListings.get(id);
    if (listing?.metadata) {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.json(listing.metadata);
      return;
    }

    const name = ((req.query.n as string) || 'Mint Market 1-of-1').slice(0, 32);
    const nftType = ((req.query.t as string) || 'Art').slice(0, 24);
    const craftedBy = ((req.query.c as string) || 'Mint Market Studio').slice(0, 48);
    const site = resolveRequestOrigin(req);

    res.json(
      buildPurgedOriginPointerMetadata({
        listingId: id,
        name,
        symbol: 'MM1',
        craftedBy,
        nftType,
        beneficiaryAddress: 'So11111111111111111111111111111111111111112',
        originSite: site,
        storageState: 'purged_sold',
      })
    );
  });

  router.get('/listings', (_req: Request, res: Response) => {
    const nowUnix = Math.floor(Date.now() / 1000);
    const list = Array.from(inMemoryListings.values()).filter(
      (item) => item.status === 'listed' && item.voucher.expiresAtUnix > nowUnix
    );
    res.json({ ok: true, listings: list });
  });

  router.post('/listings', async (req: Request, res: Response) => {
    const parsed = ListingSubmitSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: 'Invalid listing payload', issues: parsed.error.issues });
      return;
    }

    const verified = await verifyCreatorVoucherSignature(
      parsed.data.voucher,
      parsed.data.creatorSignatureBase58
    );
    if (!verified.valid) {
      res.status(401).json({ ok: false, error: verified.reason ?? 'Invalid voucher signature' });
      return;
    }

    const authRes = await verifyFirebaseBearerToken(
      req.headers.authorization,
      process.env.FIREBASE_PROJECT_ID || 'mintmarket1'
    );
    const creatorUid = authRes.verified ? authRes.user.uid : undefined;

    const id = parsed.data.voucher.listingId;
    const mediaObjectKey =
      parsed.data.mediaObjectKey || extractR2KeyFromUrl(parsed.data.metadata.image);
    const metadataObjectKey = `metadata/${id}.json`;

    const compressedMeta = await compressPayloadForStorage(
      new TextEncoder().encode(JSON.stringify(parsed.data.metadata)),
      'application/json'
    );

    const bucketName = process.env.R2_BUCKET_NAME || 'mintmarket';
    try {
      await putCompressedR2Object({
        env: process.env,
        key: metadataObjectKey,
        bytes: compressedMeta.payload,
        contentType: 'application/json',
        codec: compressedMeta.codec,
        customMetadata: {
          'listing-id': id,
          'creator-uid': creatorUid || 'wallet-only',
          sha256: parsed.data.sha256 || compressedMeta.sha256,
        },
      });
    } catch (err) {
      res.status(502).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed persisting metadata to R2.',
      });
      return;
    }

    inMemoryMetadata.set(id, parsed.data.metadata);
    inMemoryListings.set(id, {
      voucher: parsed.data.voucher,
      metadata: parsed.data.metadata,
      creatorSignatureBase58: parsed.data.creatorSignatureBase58,
      creatorUid,
      status: 'listed',
      storageBucket: bucketName,
      mediaObjectKey,
      metadataObjectKey,
      storageState: 'active_r2',
      rawBytes: (parsed.data.rawBytes ?? 0) + compressedMeta.rawBytes,
      storedBytes: (parsed.data.storedBytes ?? 0) + compressedMeta.storedBytes,
      compressionCodec: parsed.data.compressionCodec ?? compressedMeta.codec,
      savingsPercent: parsed.data.savingsPercent ?? compressedMeta.savingsPercent,
      sha256: parsed.data.sha256 ?? compressedMeta.sha256,
      createdAtIso: new Date().toISOString(),
    });

    res.status(201).json({
      ok: true,
      id,
      status: 'listed',
      verified: true,
      storageBucket: bucketName,
      mediaObjectKey,
      metadataObjectKey,
      storageState: 'active_r2',
    });
  });

  router.patch('/listings', async (req: Request, res: Response) => {
    const parsed = SettlePatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: 'Invalid settlement patch', issues: parsed.error.issues });
      return;
    }

    const {
      listingId,
      status,
      mintedAssetAddress,
      mintTxSignature,
      buyerPubkey,
      originSite,
      cancelMessage,
      cancelSignatureBase58,
      mediaObjectKey: overrideMediaKey,
    } = parsed.data;

    const existing = inMemoryListings.get(listingId);

    if (status === 'cancelled') {
      const authRes = await verifyFirebaseBearerToken(
        req.headers.authorization,
        process.env.FIREBASE_PROJECT_ID || 'mintmarket1'
      );

      let authorizedByWallet = false;
      if (existing && cancelMessage && cancelSignatureBase58) {
        authorizedByWallet = await verifyWalletMessageSignature(
          existing.voucher.creator,
          cancelMessage,
          cancelSignatureBase58
        );
      }

      if (existing?.creatorUid) {
        if (!authRes.verified || authRes.user.uid !== existing.creatorUid) {
          if (!authorizedByWallet) {
            res.status(403).json({
              ok: false,
              error: 'Only the Firebase account or wallet that listed this 1-of-1 may cancel and purge it.',
            });
            return;
          }
        }
      } else if (!authRes.verified && !authorizedByWallet) {
        res.status(401).json({
          ok: false,
          error: 'Sign in with Firebase Auth or sign a wallet cancellation proof to purge this listing.',
        });
        return;
      }
    }

    const mediaKey =
      existing?.mediaObjectKey ??
      overrideMediaKey ??
      extractR2KeyFromUrl(existing?.metadata.image);
    const metaKey = existing?.metadataObjectKey ?? `metadata/${listingId}.json`;

    let handoff: { permanentImageUri?: string; permanentMetadataUri?: string } = {};
    if (status === 'minted' && existing) {
      handoff = await attemptPinataHandoffBeforePurge({
        env: process.env,
        listingId,
        mediaKey,
        metadata: existing.metadata,
      });
    }

    const keysToPurge = [mediaKey, metaKey].filter((k): k is string => Boolean(k));
    const purgeResult = await deleteAndVerifyPurgeR2(process.env, keysToPurge);
    const purgedAtIso = new Date().toISOString();
    const storageState = status === 'minted' ? 'purged_sold' : 'purged_cancelled';

    const resolvedSite =
      originSite ||
      existing?.metadata.origin_provenance?.site ||
      resolveRequestOrigin(req);

    const cachedMeta = inMemoryMetadata.get(listingId);
    inMemoryMetadata.delete(listingId);

    const pointerName = existing?.voucher.name ?? cachedMeta?.name ?? 'Mint Market 1-of-1';
    const pointerSymbol = existing?.metadata.symbol ?? cachedMeta?.symbol ?? 'MM1';
    const pointerCraftedBy =
      existing?.voucher.craftedBy ??
      cachedMeta?.attributes?.find((a) => a.trait_type === 'Crafted By')?.value?.toString() ??
      'Mint Market Creator';
    const pointerNftType =
      existing?.voucher.nftType ??
      cachedMeta?.attributes?.find((a) => a.trait_type === 'Type')?.value?.toString() ??
      'Art';
    const pointerBeneficiary =
      existing?.voucher.beneficiary ??
      cachedMeta?.properties?.creators?.[0]?.address ??
      'So11111111111111111111111111111111111111112';

    inMemoryOriginPointers.set(listingId, {
      listingId,
      name: pointerName,
      symbol: pointerSymbol,
      craftedBy: pointerCraftedBy,
      nftType: pointerNftType,
      beneficiaryAddress: pointerBeneficiary,
      originSite: resolvedSite,
      sha256: existing?.sha256 ?? cachedMeta?.origin_provenance?.sha256,
      storageState,
      txSignature: mintTxSignature,
      mintedAssetAddress,
      permanentImageUri: handoff.permanentImageUri,
      permanentMetadataUri: handoff.permanentMetadataUri,
      purgedAtIso,
    });

    if (existing) {
      inMemoryListings.set(listingId, {
        ...existing,
        status,
        storageState,
        purgedAtIso,
        buyerPubkey: buyerPubkey ?? existing.buyerPubkey,
        mintedAssetAddress: mintedAssetAddress ?? existing.mintedAssetAddress,
        mintTxSignature: mintTxSignature ?? existing.mintTxSignature,
        permanentImageUri: handoff.permanentImageUri,
        permanentMetadataUri: handoff.permanentMetadataUri,
      });
    }

    res.json({
      ok: true,
      listingId,
      status,
      storageState,
      purgedAtIso,
      purgedKeys: purgeResult.purgedKeys,
      verifiedGone: purgeResult.verifiedGone,
      permanentImageUri: handoff.permanentImageUri,
      permanentMetadataUri: handoff.permanentMetadataUri,
    });
  });

  router.post('/listings/parity', async (req: Request, res: Response) => {
    const authRes = await verifyFirebaseBearerToken(
      req.headers.authorization,
      process.env.FIREBASE_PROJECT_ID || 'mintmarket1'
    );
    if (!authRes.verified) {
      res.status(401).json({ ok: false, error: authRes.error });
      return;
    }

    const BodySchema = z.object({
      listings: z
        .array(
          z.object({
            listingId: z.string().min(1).max(128),
            status: z.enum(['listed', 'settling', 'minted', 'cancelled']),
            mediaObjectKey: z.string().max(200).optional(),
            metadataObjectKey: z.string().max(200).optional(),
            imageUrl: z.string().optional(),
          })
        )
        .max(100),
    });

    const parsed = BodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: 'Invalid parity check payload' });
      return;
    }

    let r2Usage: Awaited<ReturnType<typeof listR2UsageSummary>> | null = null;
    try {
      r2Usage = await listR2UsageSummary(process.env);
    } catch {
      r2Usage = null;
    }

    const checks = await Promise.all(
      parsed.data.listings.map(async (item) => {
        const mediaKey = item.mediaObjectKey || extractR2KeyFromUrl(item.imageUrl) || '';
        const metaKey = item.metadataObjectKey || `metadata/${item.listingId}.json`;

        const [mediaHead, metaHead] = await Promise.all([
          mediaKey ? headR2Object(process.env, mediaKey) : Promise.resolve({ exists: false, size: 0, customMetadata: {} }),
          headR2Object(process.env, metaKey),
        ]);

        const expectsActive = item.status === 'listed' || item.status === 'settling';
        const parityStatus: 'synced' | 'drift' | 'purged' = expectsActive
          ? mediaHead.exists && metaHead.exists
            ? 'synced'
            : 'drift'
          : !mediaHead.exists && !metaHead.exists
            ? 'purged'
            : 'drift';

        return {
          listingId: item.listingId,
          r2MediaExists: mediaHead.exists,
          r2MetaExists: metaHead.exists,
          r2MediaBytes: mediaHead.size,
          r2MetaBytes: metaHead.size,
          parityStatus,
        };
      })
    );

    res.json({
      ok: true,
      uid: authRes.user.uid,
      bucket: r2Usage,
      checks,
    });
  });

  return router;
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT || 3000);
  const isProd = process.env.NODE_ENV === 'production';

  app.use(express.json({ limit: '2mb' }));
  app.use('/api', createApiRouter());

  if (isProd) {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[Mint Market Server] Running on http://0.0.0.0:${PORT} (${isProd ? 'production' : 'dev'})`);
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  void startServer();
}
