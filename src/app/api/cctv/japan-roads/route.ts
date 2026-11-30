import { currentFrameUrl } from '../japan-roads';

export const dynamic = 'force-dynamic';

/**
 * OSIRIS — a Japanese national-road camera's current picture.
 *
 * GET /api/cctv/japan-roads?id=<camera id>
 *   302 to the picture on www.road-info-prvs.mlit.go.jp, or 404 when the camera has none
 *
 * Every picture has its own file name, so a camera's feed_url points here and
 * the link is looked up when the picture is asked for (see ../japan-roads.ts).
 * The lookup is shared by every camera of one regional bureau and made at most
 * once every five minutes, whoever is watching.
 */
export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get('id') ?? '';
  const url = await currentFrameUrl(id);
  if (!url) {
    return Response.json({ error: 'That camera has no current picture' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  }
  return new Response(null, { status: 302, headers: { Location: url, 'Cache-Control': 'public, max-age=60' } });
}
