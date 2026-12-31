import { cachedSource } from '@/lib/sourceCache';
import type { CctvCamera } from './types';

/**
 * OSIRIS — Hamamatsu, Japan (the city's river, road and coast cameras)
 *
 * About forty cameras at bridges, pumping stations, underpasses and mountain
 * roads, from the public layer behind the city's disaster map, keyless, most
 * of them 1280×720, a new picture every five minutes. No terms are stated.
 *
 * Each picture is an attachment of its row and is deleted once the next one is
 * there, so, as with Brisbane's cameras (see ./brisbane-floods), a camera's
 * feed_url is FRAME_ROUTE, which looks up its current picture and redirects to it.
 */

const UA = 'OSIRIS/5.0 (+https://osirisai.live)';
export const LAYER = `https://services3.arcgis.com/D8JllYrM6IjqoX8o/arcgis/rest/services/${encodeURIComponent('CameraNow_v3（公開用）')}/FeatureServer/0`;
/** Where a camera's feed_url sends the browser: the current picture. */
export const FRAME_ROUTE = '/api/cctv/hamamatsu';
/** How long one look at the layer is shared. Short, as a picture's address dies with the next update. */
export const LOOKUP_MS = 10_000;
/** Pictures are numbered in the order they arrive, about 50 every five minutes: one this far behind the newest is over three hours old. */
export const STALE_PICTURES = 2000;
/** When nothing in the layer has changed for three hours, all of it has stopped. */
const STALE_MS = 3 * 60 * 60_000;
/** Bytes of the "under maintenance" and "no image" cards; smaller files are errors, not pictures. */
const CARDS = new Set([26629, 16881]);
const MIN_BYTES = 5000;
/** Repeats 6 on the same spot, and shows another bridge's picture. */
const LEFT_OUT = new Set([7, 49]);

const FACING: Record<string, string> = {
  北: 'north', 北東: 'northeast', 東: 'east', 南東: 'southeast', 南: 'south', 南西: 'southwest', 西: 'west', 北西: 'northwest',
};

export interface HamamatsuRow {
  attributes: { OBJECTID: number; NAME?: string | null; PIC_URL?: string | null };
  geometry?: { x?: number; y?: number };
}

/** A picture's number, from its link, or 0 when the link is not to one of the layer's pictures. */
const pictureNumber = (row: HamamatsuRow) => {
  const at = /\/FeatureServer\/0\/(\d+)\/attachments\/(\d+)$/.exec(row.attributes.PIC_URL ?? '');
  return at && Number(at[1]) === row.attributes.OBJECTID ? Number(at[2]) : 0;
};

/** The current picture of each camera, by row number. Exported for tests. */
export function currentPictures(rows: HamamatsuRow[]): Map<string, number> {
  const newest = Math.max(0, ...rows.map(pictureNumber));
  return new Map(rows
    .filter(r => !LEFT_OUT.has(r.attributes.OBJECTID) && pictureNumber(r) > Math.max(0, newest - STALE_PICTURES))
    .map(r => [String(r.attributes.OBJECTID), pictureNumber(r)]));
}

/** "谷口前橋（新川浄化水路）　カメラの向き：北東" → "谷口前橋（新川浄化水路）, looking northeast". Exported for tests. */
export function cameraName(name: string | null | undefined): string {
  const [place, facing] = (name ?? '').replace(/\s+/g, '').split('カメラの向き：');
  return `${place || 'Hamamatsu camera'}${Object.hasOwn(FACING, facing ?? '') ? `, looking ${FACING[facing]}` : ''}`;
}

async function ask(path: string): Promise<Record<string, unknown>> {
  // The service hands out a kept answer for 30 seconds; _ts, as Esri's own maps send it, gets the current one.
  const res = await fetch(`${LAYER}${path}f=json&_ts=${Date.now()}`, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(9000) });
  if (!res.ok) throw new Error(`Hamamatsu cameras HTTP ${res.status}`);
  const data = await res.json();
  // ArcGIS reports its own errors with status 200.
  if (!data || data.error) throw new Error('Hamamatsu cameras: the layer answered with an error');
  return data;
}

const readRows = async () => ((await ask('/query?where=1%3D1&outFields=OBJECTID,NAME,PIC_URL&outSR=4326&')).features ?? []) as HamamatsuRow[];

let lookup: { until: number; pictures: Promise<Map<string, number>> } | null = null;

/** The link to a camera's current picture, or null when it has none. Requests within LOOKUP_MS share one look. */
export async function currentFrameUrl(id: string): Promise<string | null> {
  if (!/^[1-9]\d{0,3}$/.test(id)) return null;
  if (!lookup || Date.now() >= lookup.until) {
    lookup = { until: Date.now() + LOOKUP_MS, pictures: readRows().then(currentPictures).catch(() => new Map<string, number>()) };
  }
  const picture = (await lookup.pictures).get(id);
  return picture ? `${LAYER}/${id}/attachments/${picture}` : null;
}

export const fetchHamamatsuCameras = cachedSource('hamamatsu', async (): Promise<CctvCamera[]> => {
  const [rows, about, files] = await Promise.all([readRows(), ask('?'), ask('/queryAttachments?definitionExpression=1%3D1&')]);
  if (!rows.length) throw new Error('Hamamatsu cameras: no cameras in the layer');
  const edited = (about.editingInfo as { dataLastEditDate?: number } | undefined)?.dataLastEditDate ?? 0;
  if (Date.now() - edited > STALE_MS) throw new Error('Hamamatsu cameras: the layer has stopped');
  const groups = (files.attachmentGroups ?? []) as { attachmentInfos?: { id: number; size: number }[] }[];
  const bytes = new Map(groups.flatMap(g => g.attachmentInfos ?? []).map(f => [f.id, f.size]));
  const pictures = currentPictures(rows);
  const hasPicture = (id: string) => {
    // A picture that arrived between the two answers has no size yet.
    const size = bytes.get(pictures.get(id) ?? 0) ?? MIN_BYTES;
    return pictures.has(id) && size >= MIN_BYTES && !CARDS.has(size);
  };
  const cams = rows.flatMap(({ attributes: a, geometry: g }) => {
    const id = String(a.OBJECTID);
    if (typeof g?.x !== 'number' || typeof g.y !== 'number' || !hasPicture(id)) return [];
    return [{
      id: `hamamatsu-${id}`,
      lat: Math.round(g.y * 1e6) / 1e6,
      lng: Math.round(g.x * 1e6) / 1e6,
      name: cameraName(a.NAME), city: 'Hamamatsu', country: 'Japan',
      feed_url: `${FRAME_ROUTE}?id=${id}`, source: 'Hamamatsu City',
    }];
  });
  console.log(`[OSIRIS] Hamamatsu cameras: ${cams.length} current of ${rows.length}`);
  return cams;
});

/** For tests: forget the last look at the layer. */
export const resetHamamatsuLookup = () => { lookup = null; };
