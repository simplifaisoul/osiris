import { cachedSource } from '@/lib/sourceCache';
import { onePerSite } from './norway';
import { currentOnly } from './queensland';
import type { CctvCamera } from './types';

/**
 * OSIRIS — Tatra Mountains (TOPR, the Tatra Volunteer Search and Rescue, Poland)
 *
 * Poland's Tatra rescue service posts a 1024×576 picture every ten minutes
 * from pairs of cameras at three mountain huts and the Hala Gąsienicowa weather
 * station, and one on Kasprowy Wierch, to show the conditions up there. It
 * names the place, and the cameras are put where OpenStreetMap has it; the two
 * of a pair share a spot, which shows one of them. Its Kościelisko and Czarna Góra cameras are left out: TOPR names
 * only the village they are in. So is Kasprowy Wierch's view of Świnica, which
 * posts the same picture, from 19 December 2026, again and again.
 */

const PICTURES = 'https://pogoda.topr.pl/download/current/';
export const PAGE_URL = 'https://pogoda.topr.pl/';
/** Pictures come every ten minutes; three hours without one means the camera has stopped. */
export const STALE_MS = 3 * 60 * 60_000;

/** Picture (less .jpeg) → latitude, longitude, place and what the camera looks at. */
export const CAMERAS: Readonly<Record<string, readonly [number, number, string, string]>> = {
  mors: [49.201428, 20.07126, 'Morskie Oko', 'Rysy'],
  momn: [49.201428, 20.07126, 'Morskie Oko', 'Mnich'],
  psps: [49.213641, 20.04874, 'Five Polish Ponds Valley', 'Przedni Staw'],
  psdb: [49.213641, 20.04874, 'Five Polish Ponds Valley', 'Granaty'],
  hala: [49.244027, 20.005815, 'Hala Gąsienicowa', 'Granaty'],
  hgkw: [49.244027, 20.005815, 'Hala Gąsienicowa', 'Kasprowy Wierch'],
  kwgr: [49.231801, 19.981561, 'Kasprowy Wierch', 'Czerwone Wierchy'],
  dcho: [49.236347, 19.787759, 'Chochołowska Valley', 'Wołowiec'],
  dch2: [49.236347, 19.787759, 'Chochołowska Valley', 'Kominiarski Wierch'],
};

/** The cameras, before the freshness check. Exported for tests. */
export function toprCameras(): CctvCamera[] {
  return Object.entries(CAMERAS).map(([picture, [lat, lng, place, view]]) => ({
    id: `topr-${picture}`,
    lat,
    lng,
    name: `${place}, view of ${view}`,
    city: 'Tatra Mountains',
    country: 'Poland',
    feed_url: `${PICTURES}${picture}.jpeg`,
    external_url: PAGE_URL,
    source: 'TOPR',
  }));
}

export const fetchToprCameras = cachedSource('topr', async (): Promise<CctvCamera[]> => {
  const cams = onePerSite(await currentOnly(toprCameras(), Date.now(), undefined, { staleMs: STALE_MS }));
  console.log(`[OSIRIS] TOPR Tatra cameras: ${cams.length} places`);
  return cams;
});
