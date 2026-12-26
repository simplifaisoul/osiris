import { currentFrameUrl } from '../wellington';

export const dynamic = 'force-dynamic';

/**
 * OSIRIS — a Wellington Harbour camera's current picture.
 *
 * GET /api/cctv/wellington?id=<c2, c3 or c4>
 *   302 to the picture on www.gw.govt.nz, or 404 when the camera has none
 *
 * Every picture has its own file name, so a camera's feed_url points here and
 * the link is looked up when the picture is asked for (see ../wellington.ts).
 */
export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get('id') ?? '';
  const url = await currentFrameUrl(id);
  if (!url) {
    return Response.json({ error: 'That camera has no current picture' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  }
  return new Response(null, { status: 302, headers: { Location: url, 'Cache-Control': 'public, max-age=30' } });
}
