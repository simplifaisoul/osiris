import { currentFrameUrl } from '../mackinac';

export const dynamic = 'force-dynamic';

/**
 * OSIRIS — a Mackinac Bridge camera's current picture.
 *
 * GET /api/cctv/mackinac?id=<1-5>
 *   302 to the picture on www.mackinacbridge.org, or 404 when the camera has none
 *
 * The link carries the time the picture was posted, so a browser downloads
 * each of these large pictures once (see ../mackinac.ts).
 */
export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get('id') ?? '';
  const url = await currentFrameUrl(id);
  if (!url) {
    return Response.json({ error: 'That camera has no current picture' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  }
  return new Response(null, { status: 302, headers: { Location: url, 'Cache-Control': 'public, max-age=30' } });
}
