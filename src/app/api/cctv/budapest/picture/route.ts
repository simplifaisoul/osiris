import { NextResponse } from 'next/server';
import { fetchBudapestPicture } from '../../budapest';

export const dynamic = 'force-dynamic';
export const maxDuration = 15;

/**
 * OSIRIS — a Budapest Közút camera's current picture.
 *
 * Budapest Közút's API answers a camera's picture as base64 inside JSON (see
 * ../../budapest). This asks for it and answers with the JPEG. Each one is kept
 * for a minute, so a camera that many people have open costs Budapest Közút
 * one request a minute.
 *
 *   /api/cctv/budapest/picture?id=10450  → image/jpeg, or 404 while the camera is down
 */

const TTL_MS = 60_000;
const MAX_ENTRIES = 300;

const cache = new Map<string, { until: number; jpeg: Buffer | null }>();

/** For tests. */
export const clearBudapestPictureCache = () => cache.clear();

export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get('id') ?? '';
  if (!/^\d{1,6}$/.test(id)) return NextResponse.json({ error: 'unknown camera' }, { status: 400 });

  let hit = cache.get(id);
  if (!hit || Date.now() >= hit.until) {
    hit = { until: Date.now() + TTL_MS, jpeg: await fetchBudapestPicture(id).catch(() => null) };
    if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value!);
    cache.set(id, hit);
  }
  if (!hit.jpeg) return NextResponse.json({ error: 'camera unavailable' }, { status: 404 });
  return new NextResponse(new Uint8Array(hit.jpeg), {
    headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=60' },
  });
}
