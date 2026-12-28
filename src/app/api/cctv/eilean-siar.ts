import { cachedSource } from '@/lib/sourceCache';
import { currentOnly } from './queensland';
import type { CctvCamera } from './types';

/**
 * OSIRIS — Western Isles, Scotland (Comhairle nan Eilean Siar's road monitoring cameras)
 *
 * The council's road cameras from Lewis to Barra. The two on causeways the sea
 * comes over, Baleshare and Bràighe, are live HD video on the council's YouTube
 * channel; the others are keyless stills, 640×480, renewed every 15 minutes.
 * No terms of reuse are stated.
 *
 * The council's pages give no position. The Clisham camera is on OpenStreetMap
 * (© OpenStreetMap contributors, ODbL); the others are put on their causeway,
 * or on their road at the place they are named after. Barvas Road names only
 * the 18 km from Stornoway to Barvas, so it is left out. Each still camera is
 * a pair facing both ways along the road; one stands for both.
 */

const UA = 'OSIRIS/5.0 (+https://osirisai.live)';
const PAGES = 'https://www.cne-siar.gov.uk/roads-and-travel/road-monitoring-cameras/';
const PICTURES = 'https://www.cne-siar.gov.uk/sites/default/files/road-cameras/';

interface Site { id: string; page: string; name: string; city: string; lat: number; lng: number }

const LIVE: Site[] = [
  { id: 'baleshare', page: 'baleshare-causeway-camera', name: 'Baleshare Causeway', city: 'North Uist', lat: 57.54155, lng: -7.34826 },
  { id: 'braighe', page: 'braighe-road-camera', name: 'A866 Bràighe causeway', city: 'Isle of Lewis', lat: 58.2044, lng: -6.31326 },
];
const STILLS: Site[] = [
  { id: 'castlebay1', page: 'castlebay-road-camera', name: 'A888 Castlebay, looking west', city: 'Isle of Barra', lat: 56.95507, lng: -7.48597 },
  { id: 'clisham1', page: 'clisham-road-camera', name: 'A859 Clisham, looking south', city: 'Isle of Harris', lat: 57.96343, lng: -6.74507 },
  { id: 'drimore1', page: 'drimore-road-camera', name: 'A865 Drimore, looking north', city: 'South Uist', lat: 57.33805, lng: -7.36383 },
];

const camera = ({ id, page, name, city, lat, lng }: Site): CctvCamera => ({
  id: `eilean-siar-${id}`, lat, lng, name, city, country: 'United Kingdom', external_url: PAGES + page, source: 'Comhairle nan Eilean Siar',
});

/** The camera with the stream its page shows now, or null when the page shows none. */
async function live(site: Site): Promise<CctvCamera | null> {
  const res = await fetch(PAGES + site.page, { headers: { 'User-Agent': UA, Accept: 'text/html' }, signal: AbortSignal.timeout(6000) });
  if (!res.ok) throw new Error(`Western Isles cameras HTTP ${res.status}`);
  const video = /youtube\.com\/embed\/([A-Za-z0-9_-]{11})/.exec(await res.text())?.[1];
  return video ? { ...camera(site), stream_url: `https://www.youtube.com/embed/${video}?autoplay=1&mute=1&controls=0&modestbranding=1&rel=0`, stream_type: 'iframe' } : null;
}

export const fetchEileanSiarCameras = cachedSource('eilean-siar', async (): Promise<CctvCamera[]> => {
  const [streams, stills] = await Promise.all([
    Promise.all(LIVE.map(live)),
    currentOnly(STILLS.map(s => ({ ...camera(s), feed_url: `${PICTURES}${s.id}.jpg` }))),
  ]);
  const cams = [...streams.filter((c): c is CctvCamera => !!c), ...stills];
  console.log(`[OSIRIS] Western Isles cameras: ${cams.length} of ${LIVE.length + STILLS.length}`);
  return cams;
});
