import { currentFrameUrl } from '../japan-parks';

export const dynamic = 'force-dynamic';

/**
 * OSIRIS — a Japanese national park camera's current picture.
 *
 * GET /api/cctv/japan-parks?id=<camera number>
 *   302 to the picture on www.sizenken.biodic.go.jp, or 404 when the camera has none
 *
 * Every picture has its own file name, so a camera's feed_url points here and
 * the link is looked up when the picture is asked for (see ../japan-parks.ts).
 * One look at a camera's page is shared by everyone watching it for five minutes.
 */
export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get('id') ?? '';
  const url = await currentFrameUrl(id);
  if (!url) {
    return Response.json({ error: 'That camera has no current picture' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  }
  return new Response(null, { status: 302, headers: { Location: url, 'Cache-Control': 'public, max-age=30' } });
}
