import { cachedSource } from '@/lib/sourceCache';
import { currentOnly } from './queensland';
import type { CctvCamera } from './types';

/**
 * OSIRIS — Bosnia and Herzegovina's road cameras (BIHAMK).
 *
 * BIHAMK, the national automobile club, runs the country's road information
 * service and shows its cameras on one public page, bihamk.ba/spi/kamere:
 * border crossings, Sarajevo junctions and mountain passes. Each picture sits
 * at one address on video-nadzor.bihamk.ba, keyless, renewed about every
 * minute (704×576 to 1280×720).
 *
 * The page gives no positions, so each camera here is placed on the crossing,
 * junction or pass it is named after, as OpenStreetMap maps it. Of the fifteen
 * on the page, the eight whose spot could not be confirmed that way (Crveni
 * Grm, Doljani, Orašje, Prisika, Šepak, Briješće, Tuzla and Brod's second
 * camera, which shares the crossing with the first) are left out rather than
 * guessed. A picture that has not changed for STALE_MS is left out too.
 */

const PICTURES = 'https://video-nadzor.bihamk.ba/videosurveillence';
/** The pictures are renewed about every minute; an hour without one means the camera has stopped. */
export const STALE_MS = 60 * 60 * 1000;
/** The picture checks (see ./queensland) stop here. */
const CHECK_BUDGET_MS = 5000;

interface BihamkCamera { key: string; name: string; city: string; lat: number; lng: number }

export const BIHAMK_CAMERAS: readonly BihamkCamera[] = [
  { key: 'SKENDERIJA', name: 'Skenderija', city: 'Sarajevo', lat: 43.85516, lng: 18.41392 },
  { key: 'STUP', name: 'Stup interchange (HECO)', city: 'Sarajevo', lat: 43.84289, lng: 18.32884 },
  { key: 'MAKLJEN', name: 'Makljen pass', city: 'Prozor-Rama', lat: 43.84496, lng: 17.59376 },
  { key: 'BIJACA', name: 'Bijača border crossing', city: 'Ljubuški', lat: 43.12298, lng: 17.57458 },
  { key: 'IZACIC', name: 'Izačić border crossing', city: 'Bihać', lat: 44.87481, lng: 15.76417 },
  { key: 'KAMENSKO', name: 'Kamensko border crossing', city: 'Livno', lat: 43.61124, lng: 16.97702 },
  { key: 'BROD1', name: 'Brod border crossing, entering Bosnia and Herzegovina', city: 'Brod', lat: 45.15676, lng: 18.00185 },
];

export const bihamkCamera = (c: BihamkCamera): CctvCamera => ({
  id: `bihamk-${c.key.toLowerCase()}`,
  lat: c.lat,
  lng: c.lng,
  name: c.name,
  city: c.city,
  country: 'Bosnia and Herzegovina',
  feed_url: `${PICTURES}/${c.key}.jpg`,
  source: 'BIHAMK',
});

export const fetchBosniaCameras = cachedSource('bosnia', async (): Promise<CctvCamera[]> => {
  const listed = BIHAMK_CAMERAS.map(bihamkCamera);
  const cams = await currentOnly(listed, Date.now(), CHECK_BUDGET_MS, { staleMs: STALE_MS });
  console.log(`[OSIRIS] Bosnia cameras — BIHAMK: ${cams.length} current of ${listed.length}`);
  return cams;
});
