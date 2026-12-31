import { currentFrameUrl } from '../tweed';

export const dynamic = 'force-dynamic';

/**
 * OSIRIS — a Tweed Shire flood camera's current picture.
 *
 * GET /api/cctv/tweed?id=<camera>
 *   302 to the picture on the council's site, or 404 when the camera has none
 *
 * Every picture has its own address, so a camera's feed_url points here and
 * the link is looked up when the picture is asked for (see ../tweed.ts).
 */
export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get('id') ?? '';
  const url = await currentFrameUrl(id).catch(() => null);
  if (!url) {
    return Response.json({ error: 'That camera has no current picture' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  }
  return new Response(null, { status: 302, headers: { Location: url, 'Cache-Control': 'no-store' } });
}
