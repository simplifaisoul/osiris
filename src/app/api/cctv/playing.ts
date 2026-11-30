import type { CctvCamera } from './types';

/**
 * The cameras whose HLS playlist answers now.
 *
 * Some agencies list every camera they own and leave the ones that are off in
 * the list, so a quarter of the pins would only ever show a dead feed. Each
 * playlist is a few hundred bytes; `atOnce` of them are asked for at a time.
 */

const UA = 'OSIRIS/5.0 (+https://osirisai.live)';

async function plays(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(6000) });
    return res.ok && (await res.text()).startsWith('#EXTM3U');
  } catch {
    return false;
  }
}

export async function playingOnly(cams: CctvCamera[], atOnce: number): Promise<CctvCamera[]> {
  const playing = new Set<CctvCamera>();
  const queue = [...cams];
  await Promise.all(Array.from({ length: Math.min(atOnce, cams.length) }, async () => {
    for (let cam = queue.shift(); cam; cam = queue.shift()) if (cam.stream_url && await plays(cam.stream_url)) playing.add(cam);
  }));
  return cams.filter(c => playing.has(c));
}
