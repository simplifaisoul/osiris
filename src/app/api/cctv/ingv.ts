import { cachedSource } from '@/lib/sourceCache';
import type { CctvCamera } from './types';

/**
 * OSIRIS — INGV's live volcano channels (Istituto Nazionale di Geofisica e
 * Vulcanologia, Osservatorio Etneo).
 *
 * INGV streams two 24-hour channels from its monitoring cameras: Etna (views
 * from La Montagnola, Nicolosi and Monte Cagliato) and the Aeolian Islands
 * (Stromboli, the Lipari observatory and the La Fossa crater on Vulcano).
 * Its own pages embed them from GARR.tv, the Italian research network's video
 * service, which also offers each one as an HLS playlist up to 1920×1080
 * (Access-Control-Allow-Origin: *). The pages are read for the current
 * video, so a restarted channel is followed. Each channel cycles through
 * several cameras, so it is pinned at the volcano (Etna) or the islands'
 * main town (Lipari).
 */

const UA = 'OSIRIS/5.0 (+https://osirisai.live)';
const PAGES = 'https://www.ct.ingv.it/sezioniesterne';

export const CHANNELS = [
  { key: 'etna', page: `${PAGES}/StreamingEtna.php`, lat: 37.75103, lng: 14.99403, name: 'Etna — INGV live channel', city: 'Etna' },
  { key: 'eolie', page: `${PAGES}/StreamingEolie.php`, lat: 38.46927, lng: 14.95645, name: 'Aeolian Islands: Stromboli, Lipari and Vulcano — INGV live channel', city: 'Lipari' },
] as const;

/** The GARR.tv video a channel page embeds, or null. Exported for tests. */
export function embeddedVideo(html: string): string | null {
  return /https:\/\/garr\.tv\/videos\/embed\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/.exec(html)?.[1] ?? null;
}

async function channel(c: (typeof CHANNELS)[number]): Promise<CctvCamera | null> {
  const res = await fetch(c.page, { headers: { 'User-Agent': UA, Accept: 'text/html' }, signal: AbortSignal.timeout(12000) });
  if (!res.ok) return null;
  const video = embeddedVideo(await res.text());
  if (!video) return null;
  return {
    id: `ingv-${c.key}`,
    lat: c.lat,
    lng: c.lng,
    name: c.name,
    city: c.city,
    country: 'Italy',
    stream_url: `https://garr.tv/static/streaming-playlists/hls/${video}/master.m3u8`,
    stream_type: 'hls',
    external_url: c.page,
    source: 'INGV Osservatorio Etneo',
  };
}

export const fetchIngvCameras = cachedSource('ingv', async (): Promise<CctvCamera[]> => {
  const found = await Promise.allSettled(CHANNELS.map(channel));
  const cams = found.flatMap(r => (r.status === 'fulfilled' && r.value ? [r.value] : []));
  if (!cams.length) throw new Error('INGV channels: no video found');
  console.log(`[OSIRIS] INGV volcano channels: ${cams.length}`);
  return cams;
});
