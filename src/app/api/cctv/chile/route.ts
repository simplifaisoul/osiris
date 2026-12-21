import { currentFrameUrl } from '../chile';

export const dynamic = 'force-dynamic';

/**
 * OSIRIS — a Chilean aerodrome camera's current picture.
 *
 * GET /api/cctv/chile?id=<camera number>
 *   302 to the picture on aipchile.dgac.gob.cl, or 404 when the camera has none
 *
 * Every picture has its own file name, so a camera's feed_url points here and
 * the link is looked up when the picture is asked for (see ../chile.ts). One
 * look at a camera's page is shared by everyone watching it for two minutes.
 */
export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get('id') ?? '';
  const url = await currentFrameUrl(id);
  if (!url) {
    return Response.json({ error: 'That camera has no current picture' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  }
  return new Response(null, { status: 302, headers: { Location: url, 'Cache-Control': 'public, max-age=30' } });
}
