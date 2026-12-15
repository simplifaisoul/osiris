/**
 * Mexico's Servicio Sismológico Nacional (SSN, UNAM): the earthquakes it has
 * located in the last day, for the Earthquakes layer.
 *
 * USGS lists few Mexican earthquakes below M4; SSN locates dozens a day. Its
 * "últimos sismos (UTC)" page carries the last three days as script arrays of
 * [date, time, lat, lon, depth km, magnitude, place], in UTC. The automatic
 * preliminary reports sit in a separate array (epiDataPre) and are left out.
 * SSN's data is free to use with the source cited (ssn.unam.mx/aviso-legal).
 */
import { haversine } from './geo';

/** SSN's server does not answer HTTPS. Our server reads the page; the browser never does. */
export const SSN_PAGE = 'http://www.ssn.unam.mx/sismicidad/ultimos-utc/';
/** The citation SSN asks for. */
export const ssnCredit = (year: number) =>
  `SSN (${year}): Universidad Nacional Autónoma de México, Instituto de Geofísica, Servicio Sismológico Nacional, México. http://www.ssn.unam.mx`;

const DAY = 86_400_000;
/** The same floor as the USGS feed the layer already draws. */
const MIN_MAG = 2.5;

export interface SsnQuake {
  id: string;
  source: 'SSN';
  lat: number;
  lng: number;
  depth: number;
  magnitude: number;
  place: string;
  time: number;
}

const ARRAY = /var\s+epiData[123]d\s*=\s*(\[\]|\[\[.*?\]\]);/g;
const num = (v: unknown) => (typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN);

/** The located earthquakes of M2.5 or more from the last day, newest first. */
export function readSsnPage(html: string, now = Date.now()): SsnQuake[] {
  const quakes = new Map<string, SsnQuake>();
  for (const [, json] of html.matchAll(ARRAY)) {
    let rows: unknown;
    try { rows = JSON.parse(json); } catch { continue; }
    if (!Array.isArray(rows)) continue;
    for (const row of rows) {
      const q = readRow(row, now);
      if (q && !quakes.has(q.id)) quakes.set(q.id, q);
    }
  }
  return [...quakes.values()].sort((a, b) => b.time - a.time);
}

function readRow(row: unknown, now: number): SsnQuake | null {
  if (!Array.isArray(row) || row.length < 7) return null;
  const [date, clock, la, lo, dep, mag, where] = row;
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  if (typeof clock !== 'string' || !/^\d{1,2}:\d{2}:\d{2}$/.test(clock)) return null;
  if (typeof where !== 'string' || !where.trim()) return null;
  const time = Date.parse(`${date}T${clock.padStart(8, '0')}Z`);
  const lat = num(la), lng = num(lo), depth = num(dep), magnitude = num(mag);
  if (![time, lat, lng, depth, magnitude].every(Number.isFinite)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180 || depth < 0 || depth > 800) return null;
  if (magnitude < MIN_MAG || magnitude > 10) return null;
  if (time < now - DAY || time > now + 60_000) return null;
  return { id: `ssn-${time}-${lat},${lng}`, source: 'SSN', lat, lng, depth, magnitude, place: ssnPlace(where), time };
}

const BEARING: Record<string, string> = {
  NORTE: 'N', SUR: 'S', ESTE: 'E', OESTE: 'W', NORESTE: 'NE', NOROESTE: 'NW', SURESTE: 'SE', SUROESTE: 'SW',
};
const SMALL = new Set(['de', 'del', 'la', 'las', 'los', 'el', 'y']);
const titleCase = (s: string) => s.toLowerCase().replace(/\p{L}+/gu, (w, i: number) =>
  i > 0 && SMALL.has(w) ? w : w[0].toUpperCase() + w.slice(1));

/** "25 km al SUROESTE de  CD HIDALGO, CHIS" reads "25 km SW of Cd Hidalgo, CHIS", as USGS writes places. */
export function ssnPlace(s: string): string {
  const text = s.replace(/\s+/g, ' ').trim();
  const m = /^(\d+(?:\.\d+)?) km al (\p{L}+) de (.+?)(?:, ?(\p{L}{2,5}))?$/u.exec(text);
  const bearing = m && BEARING[m[2].toUpperCase()];
  if (!m || !bearing) return text;
  return `${m[1]} km ${bearing} of ${titleCase(m[3].trim())}${m[4] ? `, ${m[4].toUpperCase()}` : ''}`;
}

/* Where USGS and SSN both list a quake, the two origins on a week's sample
   were under 2 s and 8–34 km apart, and one magnitude differed by a whole
   unit (M2.5 against M3.5). So a match is on time and place, not magnitude. */
const SAME_SECONDS = 15_000;
const SAME_KM = 75;

/** The map's quakes: every USGS one, then SSN's that USGS does not already list. */
export function addSsnQuakes<T extends { time: number; lat: number; lng: number }>(usgs: T[], ssn: SsnQuake[]): (T | SsnQuake)[] {
  const extra = ssn.filter(q => !usgs.some(p =>
    Math.abs(p.time - q.time) <= SAME_SECONDS && haversine([p.lng, p.lat], [q.lng, q.lat]) <= SAME_KM));
  return extra.length ? [...usgs, ...extra] : usgs;
}
