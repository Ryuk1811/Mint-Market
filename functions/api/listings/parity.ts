import { z } from 'zod';
import type { Env } from '../health';
import { verifyFirebaseBearerToken } from '../../../src/lib/firebaseAuthServer';
import { extractR2KeyFromUrl } from '../../../src/lib/optionBHandoff';
import { headR2Object, listR2UsageSummary } from '../../../src/lib/r2Storage';

const ParityRequestSchema = z.object({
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

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const authRes = await verifyFirebaseBearerToken(
    request.headers.get('Authorization'),
    env.FIREBASE_PROJECT_ID || 'mintmarket1'
  );
  if (!authRes.verified) {
    return Response.json({ ok: false, error: authRes.error }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, error: 'Invalid JSON payload' }, { status: 400 });
  }

  const parsed = ParityRequestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ ok: false, error: 'Invalid parity check payload' }, { status: 400 });
  }

  let bucketSummary: Awaited<ReturnType<typeof listR2UsageSummary>> | null = null;
  try {
    bucketSummary = await listR2UsageSummary(env);
  } catch {
    bucketSummary = null;
  }

  const checks = await Promise.all(
    parsed.data.listings.map(async (item) => {
      const mediaKey = item.mediaObjectKey || extractR2KeyFromUrl(item.imageUrl) || '';
      const metaKey = item.metadataObjectKey || `metadata/${item.listingId}.json`;

      const [mediaHead, metaHead] = await Promise.all([
        mediaKey ? headR2Object(env, mediaKey) : Promise.resolve({ exists: false, size: 0, customMetadata: {} }),
        headR2Object(env, metaKey),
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

  return Response.json({
    ok: true,
    uid: authRes.user.uid,
    bucket: bucketSummary,
    checks,
  });
};
