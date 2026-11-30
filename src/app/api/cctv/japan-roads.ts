import type { CctvCamera } from './types';

/**
 * OSIRIS — Japan's national road cameras (道路情報提供システム, MLIT)
 *
 * The road-information site of Japan's Ministry of Land, Infrastructure,
 * Transport and Tourism, www.road-info-prvs.mlit.go.jp, shows the cameras on
 * the national highways its ten regional bureaus run: about 1,900, from
 * Hokkaido to Okinawa, mostly mountain passes, tunnels and snow stretches.
 * Each bureau's picture page carries its whole list as JSON in a hidden field
 * (`kokudoJson`): a point, a name and the last three pictures, with no key.
 *
 * A new picture is published every 15 minutes or so and each has a new file
 * name (`20261130191000/82C05612.jpg`), so, as with Singapore's and Estonia's
 * cameras, a camera's feed_url is FRAME_ROUTE, which looks up its current
 * picture (one shared lookup of its bureau's page every five minutes) and
 * redirects to it. A camera whose newest picture is older than STALE_MS, or
 * whose picture the site marks as missing, has stopped and is left off the map.
 *
 * About one camera in twenty has a stand-in card for a picture ("カメラ調整中",
 * camera under adjustment) while the list still says it works. The cards are
 * fixed files, so a picture of exactly a card's size is one. Asking each of
 * ~1,900 pictures for its size takes a minute or two, so it is done in the
 * background every CHECK_EVERY_MS and the cards leave the map at the next
 * refresh, as SANRAL's do (see ./south-africa).
 */

const UA = 'OSIRIS/5.0 (+https://osirisai.live)';
const BASE = 'https://www.road-info-prvs.mlit.go.jp/roadinfo';
/** The regional bureaus: Hokkaido, Tohoku, Kanto, Hokuriku, Chubu, Kinki, Chugoku, Shikoku, Kyushu, Okinawa. */
export const BUREAUS = ['81', '82', '83', '84', '85', '86', '87', '88', '89', '90'];
const AT_ONCE = 4;
/** Where a camera's feed_url sends the browser: the current picture. */
export const FRAME_ROUTE = '/api/cctv/japan-roads';

/** A camera posts every 15 minutes or so; three hours without a picture means it has stopped. */
export const STALE_MS = 3 * 60 * 60 * 1000;
/** How long one lookup of a bureau's current pictures is shared. */
export const LOOKUP_MS = 5 * 60 * 1000;

/** Byte sizes of the bureaus' stand-in cards ("カメラ調整中", "調整中", "工事中", "現在、この地点の画像配信は行っておりません"). */
const CARD_BYTES = new Set([90221, 25087, 22714, 21132, 20551, 11976, 10443]);
const CHECK_EVERY_MS = 6 * 60 * 60 * 1000;
const CHECKS_AT_ONCE = 4;

/** Japan, Okinawa and the outlying islands included; a row outside it is mis-geocoded. */
const BOUNDS = { minLat: 20, maxLat: 46, minLng: 122, maxLng: 154 };
/** A picture's path: the time it was published, then the thumbnail of this camera. */
const PICTURE = /^(\d{14})\/s_([0-9A-Z]{6,14})\.(jpe?g)$/;

/** One camera of kokudoJson (only the fields we read). */
export interface RoadCameraRow {
  doro_gazo_joho_kanri_id?: string | null;
  gis_point?: Array<string | number | null> | null;
  teikyo_rosen_mei?: string | null;
  kansoku_chiten_mei?: string | null;
  image_name?: string | null;
  cities_name?: string | null;
  area_name?: string | null;
  fileList?: Array<{ get_datetime?: string | null; kiki_jotai_cd?: number | string | null; file?: string | null }> | null;
}

export interface RoadFrame {
  id: string;
  lat: number;
  lng: number;
  road: string;
  place: string;
  city: string;
  image: string;
}

/** Full-width letters and digits as ordinary ones, spaces collapsed. */
const tidy = (s: string | null | undefined) => (s ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim();

/** A camera's id when it has the site's own shape: its bureau's number, then letters and digits. */
export function cameraId(raw: unknown): string | null {
  return typeof raw === 'string' && /^[0-9A-Z]{6,14}$/.test(raw) && BUREAUS.includes(raw.slice(0, 2)) ? raw : null;
}

/** "2026-11-30 19:10:00", Japan time, as a timestamp. */
export function japanTime(raw: string | null | undefined): number {
  const m = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2})$/.exec(raw ?? '');
  return m ? Date.parse(`${m[1]}T${m[2]}+09:00`) : NaN;
}

/** The camera list a bureau's page carries in its hidden `kokudoJson` field. Throws when there is none. */
export function readBureauPage(html: string): RoadCameraRow[] {
  const tag = html.match(/<input[^>]*id="kokudoJson"[^>]*>/)?.[0];
  const value = tag?.match(/value='([^']*)'/)?.[1] ?? tag?.match(/value="([^"]*)"/)?.[1];
  if (value === undefined) throw new Error('MLIT road cameras: the page has no camera list');
  const json = value.replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  // { "<road>": [ { "R_<road number>": camera }, … ], … }
  const roads = JSON.parse(json) as Record<string, Array<Record<string, RoadCameraRow>>>;
  return Object.values(roads).flatMap(list => (Array.isArray(list) ? list : [])).flatMap(entry => Object.values(entry ?? {}));
}

/** Map one row to its current frame, or null when it has no place or no current picture. */
export function currentFrame(row: RoadCameraRow, now = Date.now()): RoadFrame | null {
  const id = cameraId(row?.doro_gazo_joho_kanri_id);
  if (!id) return null;
  const [lng, lat] = (row.gis_point ?? []).map(Number);
  if (!(lat > BOUNDS.minLat && lat < BOUNDS.maxLat && lng > BOUNDS.minLng && lng < BOUNDS.maxLng)) return null;
  for (const shot of row.fileList ?? []) {
    const m = PICTURE.exec(shot?.file ?? '');
    // kiki_jotai_cd 1 is a working camera; a missing picture has none.
    if (!m || m[2] !== id || String(shot.kiki_jotai_cd) !== '1') continue;
    if (!(now - japanTime(shot.get_datetime) < STALE_MS)) continue;
    return {
      id,
      lat: Math.round(lat * 1e6) / 1e6,
      lng: Math.round(lng * 1e6) / 1e6,
      road: tidy(row.teikyo_rosen_mei),
      place: tidy(row.kansoku_chiten_mei) || tidy(row.image_name),
      city: tidy(row.cities_name) || tidy(row.area_name) || 'Japan',
      image: `${BASE}/img/doro_gazo/pc/${m[1]}/${id}.${m[3]}`,
    };
  }
  return null;
}

export function toCamera(frame: RoadFrame): CctvCamera {
  return {
    id: `jp-road-${frame.id}`,
    lat: frame.lat,
    lng: frame.lng,
    name: [frame.road, frame.place].filter(Boolean).join(' ') || 'Road camera',
    city: frame.city,
    country: 'Japan',
    feed_url: `${FRAME_ROUTE}?id=${frame.id}`,
    source: 'MLIT road-info',
  };
}

async function fetchBureau(bureau: string): Promise<RoadFrame[]> {
  const res = await fetch(`${BASE}/pc/pcImage_${bureau}_1.html`, {
    headers: { 'User-Agent': UA, Accept: 'text/html' },
    signal: AbortSignal.timeout(15000),
    redirect: 'error',
  });
  if (!res.ok) throw new Error(`MLIT road cameras, bureau ${bureau}: HTTP ${res.status}`);
  return readBureauPage(await res.text()).map(row => currentFrame(row)).filter((f): f is RoadFrame => !!f);
}

/** `at` is when the bureau's page was last read; `next`, when to read it again. */
interface Lookup { at: number; next: number; links: Map<string, string> }
const lookups = new Map<string, Lookup>();
const inflight = new Map<string, Promise<Map<string, string>>>();

function remember(bureau: string, frames: RoadFrame[]): Map<string, string> {
  const links = new Map(frames.map(f => [f.id, f.image]));
  lookups.set(bureau, { at: Date.now(), next: Date.now() + LOOKUP_MS, links });
  return links;
}

/**
 * The picture links of one bureau's current cameras, by camera id. Looked up at
 * most once every LOOKUP_MS, and requests that arrive meanwhile share the lookup.
 * When a lookup fails, the last one is kept for at most STALE_MS and the page
 * is not asked again for a minute.
 */
async function currentLinks(bureau: string): Promise<Map<string, string>> {
  const last = lookups.get(bureau);
  if (last && Date.now() < last.next) return last.links;
  const running = inflight.get(bureau);
  if (running) return running;
  const started = fetchBureau(bureau)
    .then(frames => remember(bureau, frames))
    .catch(err => {
      console.warn('[OSIRIS] Japan road picture lookup failed:', err instanceof Error ? err.message : err);
      const kept = last && Date.now() - last.at < STALE_MS ? last.links : new Map<string, string>();
      lookups.set(bureau, { at: last?.at ?? 0, next: Date.now() + 60_000, links: kept });
      return kept;
    })
    .finally(() => { inflight.delete(bureau); });
  inflight.set(bureau, started);
  return started;
}

/** The link to a camera's current picture, or null when it has none. */
export async function currentFrameUrl(raw: string): Promise<string | null> {
  const id = cameraId(raw);
  if (!id) return null;
  return (await currentLinks(id.slice(0, 2))).get(id) ?? null;
}

/** Cameras whose picture was a stand-in card at the last check. */
let cards = new Set<string>();
let nextCheckAt = 0;

/** Ask each picture for its size, and remember which are cards. Exported for tests. */
export async function checkCards(frames: RoadFrame[]): Promise<void> {
  nextCheckAt = Date.now() + CHECK_EVERY_MS;
  const found = new Set<string>();
  const queue = [...frames];
  await Promise.all(Array.from({ length: CHECKS_AT_ONCE }, async () => {
    for (let frame = queue.shift(); frame; frame = queue.shift()) {
      try {
        const res = await fetch(frame.image, { method: 'HEAD', headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(8000) });
        if (res.ok && CARD_BYTES.has(Number(res.headers.get('content-length')))) found.add(frame.id);
      } catch {
        // Not answered: says nothing about the camera.
      }
    }
  }));
  cards = found;
  console.log(`[OSIRIS] Japan road cameras: ${found.size} of ${frames.length} show a stand-in card`);
}

/** The camera list for the map. A bureau whose page fails is left out of this refresh; throws when none answers. */
export async function fetchJapanRoadCameras(): Promise<CctvCamera[]> {
  const byId = new Map<string, RoadFrame>();
  const queue = [...BUREAUS];
  let failed = 0;
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (let bureau = queue.shift(); bureau; bureau = queue.shift()) {
      try {
        const frames = await fetchBureau(bureau);
        remember(bureau, frames);
        for (const frame of frames) byId.set(frame.id, frame);
      } catch (e) {
        failed++;
        console.warn('[OSIRIS]', e instanceof Error ? e.message : e);
      }
    }
  }));
  if (!byId.size) throw new Error('MLIT road cameras: no bureau answered');
  const frames = [...byId.values()];
  if (Date.now() >= nextCheckAt) void checkCards(frames);
  const shown = frames.filter(f => !cards.has(f.id));
  console.log(`[OSIRIS] Japan road cameras — MLIT: ${shown.length}${failed ? `, ${failed} bureaus failed` : ''}`);
  return shown.map(toCamera);
}

/** For tests: forget the last lookups. */
export function resetJapanRoadLookups(): void {
  lookups.clear();
  inflight.clear();
  cards = new Set();
  nextCheckAt = 0;
}
