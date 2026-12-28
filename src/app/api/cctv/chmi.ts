import { cachedSource } from '@/lib/sourceCache';
import { onePerSite } from './norway';
import { currentOnly } from './queensland';
import type { CctvCamera } from './types';

/**
 * OSIRIS — Czech weather cameras (ČHMÚ, the Czech Hydrometeorological Institute)
 *
 * About a hundred cameras at the institute's weather stations, airports and
 * mountain tops all over Czechia, most of them 1600×1200 with a new picture
 * every few minutes. LIST_URL is the list its own webcam page loads: name,
 * position, the way the camera faces and the picture's file name. A camera
 * that is out of order posts a card of CARD_BYTES in place of its picture.
 */

const UA = 'OSIRIS/5.0 (+https://osirisai.live)';
const DATA = 'https://produkty.chmi.cz/webkamery/input_data/';
export const LIST_URL = `${DATA}webcams.json`;
export const PAGE_URL = 'https://produkty.chmi.cz/webkamery/';
/** The size of the "Webcam is temporarily out of order" card. */
export const CARD_BYTES = 175539;
/** Pictures come every few minutes; three hours without one means the camera has stopped. */
export const STALE_MS = 3 * 60 * 60_000;

/** Czechia; a row outside it is mis-geocoded. */
const BOUNDS = { minLat: 48.5, maxLat: 51.1, minLng: 12.0, maxLng: 18.9 };

/** The list's compass points: sever, jih, východ and západ. A rotating camera's (otočný) is not one of them. */
const FACING: Record<string, string> = {
  S: 'north', SV: 'northeast', V: 'east', JV: 'southeast', J: 'south', JZ: 'southwest', Z: 'west', SZ: 'northwest',
  SSV: 'north-northeast', VSV: 'east-northeast', 'V-JV': 'east-southeast', JJV: 'south-southeast', 'J-JV': 'south-southeast',
  'J-JZ': 'south-southwest', 'Z-JZ': 'west-southwest', 'Z-SZ': 'west-northwest', SSZ: 'north-northwest',
};

export interface ChmiRow {
  name?: string;
  file?: string;
  lat?: string;
  lon?: string;
  smer?: string;
}

/** Map one row of the list, or null when it has no picture or place. Exported for tests. */
export function mapChmiCamera(row: ChmiRow): CctvCamera | null {
  const name = row.name?.trim();
  const lat = Number(row.lat);
  const lng = Number(row.lon);
  if (!name || !/^\w+$/.test(row.file ?? '')) return null;
  if (!(lat > BOUNDS.minLat && lat < BOUNDS.maxLat && lng > BOUNDS.minLng && lng < BOUNDS.maxLng)) return null;
  const facing = FACING[row.smer?.trim() ?? ''];
  return {
    id: `chmi-${row.file}`,
    lat,
    lng,
    name: facing ? `${name}, looking ${facing}` : name,
    city: name,
    country: 'Czechia',
    feed_url: `${DATA}kam/${row.file}.jpg`,
    external_url: PAGE_URL,
    source: 'ČHMÚ',
  };
}

export const fetchChmiCameras = cachedSource('chmi', async (): Promise<CctvCamera[]> => {
  const res = await fetch(LIST_URL, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`ČHMÚ webcams HTTP ${res.status}`);
  const rows = await res.json();
  if (!Array.isArray(rows)) throw new Error('ČHMÚ webcams: no list');
  const listed = (rows as ChmiRow[]).map(mapChmiCamera).filter((c): c is CctvCamera => !!c);
  const current = await currentOnly(listed, Date.now(), undefined, { staleMs: STALE_MS, cards: new Set([CARD_BYTES]) });
  const cams = onePerSite(current);
  console.log(`[OSIRIS] Czech weather cameras — ČHMÚ: ${cams.length} sites from ${current.length} current of ${listed.length}`);
  return cams;
});
