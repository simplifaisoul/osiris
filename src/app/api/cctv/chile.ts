import { cachedSource } from '@/lib/sourceCache';
import type { CctvCamera } from './types';

/**
 * OSIRIS — Chile's aerodrome cameras (Dirección General de Aeronáutica Civil,
 * the civil aviation authority)
 *
 * The DGAC shows pilots the weather at about 50 aerodromes, from Arica to
 * Easter Island and Antarctica, on its flight information site
 * aipchile.dgac.gob.cl — keyless, about 100 cameras, a new picture every ten
 * minutes, most of them 1280×720 or 1920×1080. LIST_URL has the cameras by
 * aerodrome, and MAP_URL is one aerodrome's location page, whose map script
 * carries the position of every aerodrome in the country.
 *
 * Each new picture gets a new file name that only the camera's own page tells,
 * so, as with Estonia's cameras (see ./estonia), a camera's feed_url is
 * FRAME_ROUTE, which looks up its current picture and redirects to it. The
 * cameras of one aerodrome share its position, so each aerodrome has one pin.
 * A camera whose newest picture is older than STALE_MS has stopped.
 */

const UA = 'OSIRIS/5.0 (+https://osirisai.live)';
const SITE = 'https://aipchile.dgac.gob.cl';
export const LIST_URL = `${SITE}/camara/`;
export const MAP_URL = `${SITE}/aerodromo/ubicacion/designador/SCEL`;
/** A camera's own page, less its number. */
export const PAGE_URL = `${SITE}/camara/show/id/`;
/** Where every picture lives. */
const PICTURES = `${SITE}/camara/ftp/`;
/** Where a camera's feed_url sends the browser: the current picture. */
export const FRAME_ROUTE = '/api/cctv/chile';

const REFRESH_MS = 2 * 60 * 60_000;
/** A camera posts every ten minutes; three hours without a picture means it has stopped. */
export const STALE_MS = 3 * 60 * 60_000;
/** How long one look at a camera's page is shared, and how soon a failed one is tried again. */
export const LOOKUP_MS = 2 * 60_000;
const RETRY_MS = 30_000;
const PAGES_AT_ONCE = 8;

/** Chile with Easter Island and its Antarctic stations. */
const BOUNDS = { minLat: -90, maxLat: -17, minLng: -110, maxLng: -53 };

/** Where another camera of the aerodrome is sharper than the first one listed: Calama, Futaleufú and Porvenir. */
const SHARPEST = new Set(['19', '77', '99']);

const TOWARDS: Record<string, string> = {
  Norte: 'north', Sur: 'south', Este: 'east', Oeste: 'west',
  'N-Este': 'north-east', 'N-Oeste': 'north-west', 'S-Este': 'south-east', 'S-Oeste': 'south-west',
};

/** The named entities the DGAC's pages use in names. */
const ENTITIES: Record<string, string> = {
  aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ', Ntilde: 'Ñ', '#039': "'", amp: '&',
};
const text = (s: string) => s.replace(/&(#?\w+);/g, (all, name) => ENTITIES[name] ?? all).replace(/\s+/g, ' ').trim();

export interface ChileCamera {
  number: string;
  /** The aerodrome's ICAO code. */
  code: string;
  aerodrome: string;
  town: string;
  view: string;
}

/** The working cameras of LIST_URL, each with the aerodrome above it. Exported for tests. */
export function listedCameras(html: string): ChileCamera[] {
  const cams: ChileCamera[] = [];
  for (const row of html.split('<td headers="aerodromos">').slice(1)) {
    const place = /designador\/([A-Z]{4})" title="([^"(]+)[^"]*">[^<]*<\/a>\s*<div>([^<]*)<\/div>/.exec(row);
    if (!place) continue;
    for (const cam of row.split('class="camara_box ').slice(1)) {
      const m = /^operativa\b[\s\S]*?\/camara\/show\/id\/([1-9]\d{0,3})"[^>]*>([^<]*)</.exec(cam);
      if (m) cams.push({ number: m[1], code: place[1], aerodrome: text(place[2]), town: text(place[3]), view: text(m[2]) });
    }
  }
  return cams;
}

/** Every aerodrome's position, by ICAO code, from MAP_URL's map script. Exported for tests. */
export function aerodromePositions(html: string): Map<string, { lat: number; lng: number }> {
  const at = new Map<string, { lat: number; lng: number }>();
  for (const m of html.matchAll(/prepareText\("[^"]*","([A-Z]{4})",'(-?[\d.]+)', '(-?[\d.]+)'/g)) {
    const lat = Number(m[2]);
    const lng = Number(m[3]);
    if (lat < BOUNDS.minLat || lat > BOUNDS.maxLat || lng < BOUNDS.minLng || lng > BOUNDS.maxLng) continue;
    at.set(m[1], { lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6 });
  }
  return at;
}

export interface ChileFrame {
  url: string;
  at: number;
}

/** The newest picture on a camera's own page, and when it was taken. Exported for tests. */
export function newestFrame(html: string): ChileFrame | null {
  let newest: ChileFrame | null = null;
  for (const m of html.matchAll(/\{'fecha':'(\d{9,11})', 'imagen':'(https:[^'\\]+\.jpg)'\}/g)) {
    const at = Number(m[1]) * 1000;
    // Some of the folder names have a space; URL also resolves any `..`, before the check.
    const url = new URL(m[2]).href;
    if (url.startsWith(PICTURES) && (!newest || at >= newest.at)) newest = { url, at };
  }
  return newest;
}

async function page(url: string): Promise<string> {
  const res = await fetch(url, {
    headers: { 'User-Agent': UA, Accept: 'text/html' },
    signal: AbortSignal.timeout(10000),
    redirect: 'error',
  });
  if (!res.ok) throw new Error(`DGAC Chile HTTP ${res.status}`);
  return res.text();
}

const lookups = new Map<string, { until: number; frame: Promise<ChileFrame | null> }>();

/**
 * A camera's newest picture. Requests within LOOKUP_MS of each other share one
 * look at its page; when a look fails, the last picture found stands until the
 * next try, RETRY_MS later.
 */
function lookUp(number: string): Promise<ChileFrame | null> {
  const hit = lookups.get(number);
  if (hit && Date.now() < hit.until) return hit.frame;
  const entry = {
    until: Date.now() + LOOKUP_MS,
    frame: page(PAGE_URL + number).then(newestFrame).catch(() => {
      entry.until = Date.now() + RETRY_MS;
      return hit?.frame ?? null;
    }),
  };
  lookups.set(number, entry);
  return entry.frame;
}

const isCurrent = (frame: ChileFrame | null): frame is ChileFrame => !!frame && Date.now() - frame.at < STALE_MS;

/** The link to a camera's current picture, or null when it has none. */
export async function currentFrameUrl(id: string): Promise<string | null> {
  if (!/^[1-9]\d{0,3}$/.test(id)) return null;
  const frame = await lookUp(id);
  return isCurrent(frame) ? frame.url : null;
}

export const fetchChileCameras = cachedSource('chile', async (): Promise<CctvCamera[]> => {
  const [list, map] = await Promise.all([page(LIST_URL), page(MAP_URL)]);
  const at = aerodromePositions(map);
  const listed = listedCameras(list).filter(c => at.has(c.code));
  if (!listed.length) throw new Error('DGAC Chile: no cameras');

  const current = new Set<ChileCamera>();
  const queue = [...listed];
  await Promise.all(Array.from({ length: PAGES_AT_ONCE }, async () => {
    for (let cam = queue.shift(); cam; cam = queue.shift()) if (isCurrent(await lookUp(cam.number))) current.add(cam);
  }));

  const byAerodrome = new Map<string, ChileCamera>();
  for (const cam of listed) {
    if (current.has(cam) && (!byAerodrome.has(cam.code) || SHARPEST.has(cam.number))) byAerodrome.set(cam.code, cam);
  }
  console.log(`[OSIRIS] Chile cameras — DGAC: ${byAerodrome.size} aerodromes from ${current.size} current cameras of ${listed.length}`);
  return [...byAerodrome.values()].map(cam => ({
    id: `cl-dgac-${cam.number}`,
    ...at.get(cam.code)!,
    name: `${cam.aerodrome} aerodrome${TOWARDS[cam.view] ? `, towards the ${TOWARDS[cam.view]}` : ''}`,
    city: cam.town || cam.aerodrome,
    country: 'Chile',
    feed_url: `${FRAME_ROUTE}?id=${cam.number}`,
    source: 'DGAC Chile',
  }));
}, REFRESH_MS);

/** For tests: forget every look at a camera's page. */
export const resetChileLookups = () => lookups.clear();
