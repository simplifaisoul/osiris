import { currentLoopUrl, LOOP_MS } from '../andorra';

export const dynamic = 'force-dynamic';

/**
 * OSIRIS — an Andorran road camera's current loop.
 *
 * GET /api/cctv/andorra?img=<file>.gif
 *   302 to the GIF on imgs.mobilitat.ad, with a time stamp that changes every
 *   five minutes (see ../andorra.ts); 400 when <file> is not a loop's name
 */
export async function GET(request: Request) {
  const url = currentLoopUrl(new URL(request.url).searchParams.get('img') ?? '');
  if (!url) return Response.json({ error: 'unknown camera' }, { status: 400 });
  return new Response(null, { status: 302, headers: { Location: url, 'Cache-Control': `public, max-age=${LOOP_MS / 5000}` } });
}
