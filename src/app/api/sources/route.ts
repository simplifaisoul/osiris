import { NextRequest, NextResponse } from 'next/server';
import { getClientIp, isRateLimited, safeFetch } from '@/lib/ssrf-guard';
import { API_SOURCE_LIMIT } from '@/lib/source-catalog';
import { joinFaaAirportEvents } from '@/lib/faa-airport-status';

/**
 * OSIRIS — a public API as a map layer.
 *
 * GET /api/sources?url=https://api.example.com/data.json
 *
 * The data panel lets a reader add a source from anywhere: a GeoJSON feed, a
 * city open-data table, a status API with one object. This route reads the
 * answer through the SSRF guard, so a private address is never reached, and
 * turns the common shapes into GeoJSON:
 *   - GeoJSON (FeatureCollection, Feature, or a bare geometry) is kept as is;
 *   - a JSON array, or a list under features/results/data/items/…, becomes
 *     points from lat/lng, latitude/longitude, y/x, location.*, latlng, or
 *     a GeoJSON [lng, lat] pair;
 *   - a single object with coordinates becomes one point.
 * Answers are capped, and a source that is not JSON or holds no points is
 * refused with a reason the panel can show.
 */

export const dynamic = 'force-dynamic';

const MAX_BYTES = 8_000_000;
const MAX_FEATURES = 5_000;
const UA = 'OSIRIS/5.0 (+https://osirisai.live)';

/** Keys that commonly hold the list in an API wrapper. */
const WRAPPERS = [
  'features', 'results', 'data', 'items', 'events', 'alerts', 'stations',
  'list', 'rows', 'records', 'ac', 'aircraft', 'networks', 'earthquakes', 'points',
] as const;

const GEOMETRY_TYPES = new Set([
  'Point', 'MultiPoint', 'LineString', 'MultiLineString',
  'Polygon', 'MultiPolygon', 'GeometryCollection',
]);

interface Geometry {
  type: string;
  coordinates?: unknown;
  geometries?: unknown;
}

interface Feature {
  type: 'Feature';
  geometry: Geometry;
  properties: Record<string, unknown>;
}

export interface SourceGeoJson {
  type: 'FeatureCollection';
  features: Feature[];
}

/** A finite number, or a string that is one. */
function asNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim()) {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function getPath(value: Record<string, unknown>, path: string): unknown {
  let at: unknown = value;
  for (const key of path.split('.')) {
    if (!at || typeof at !== 'object') return undefined;
    at = (at as Record<string, unknown>)[key];
  }
  return at;
}

/** A real latitude and longitude. Zero is a real value, so it is not treated as missing. */
const inRange = (lat: number, lng: number) => lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;

/** The fields worth keeping for a popup: short text and plain numbers. */
function propertiesOf(item: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(item)) {
    if (key === 'geometry') continue;
    if (typeof value === 'string') out[key] = value.length > 300 ? `${value.slice(0, 297)}...` : value;
    else if (typeof value === 'number' || typeof value === 'boolean' || value === null) out[key] = value;
  }
  return out;
}

/** The geometry in an item, if it has one: GeoJSON, an ArcGIS x/y, or a lat/lng pair. */
function geometryOf(item: Record<string, unknown>): Geometry | null {
  const g = item.geometry;
  if (g && typeof g === 'object' && !Array.isArray(g)) {
    const geo = g as Record<string, unknown>;
    if (typeof geo.type === 'string' && GEOMETRY_TYPES.has(geo.type)) return geo as unknown as Geometry;
    // Some services name a point geometry {x, y} rather than {coordinates}.
    const x = asNumber(geo.x);
    const y = asNumber(geo.y);
    if (x !== null && y !== null && inRange(y, x)) return { type: 'Point', coordinates: [x, y] };
  }

  // Aviation weather areas: a ring of {lat, lon} vertices, not a GeoJSON shape.
  const coords = item.coords;
  if (Array.isArray(coords) && coords.length >= 2) {
    const ring: Array<[number, number]> = [];
    for (const point of coords) {
      if (!point || typeof point !== 'object' || Array.isArray(point)) { ring.length = 0; break; }
      const p = point as Record<string, unknown>;
      const lat = asNumber(p.lat);
      const lng = asNumber(p.lon ?? p.lng);
      if (lat === null || lng === null || !inRange(lat, lng)) { ring.length = 0; break; }
      ring.push([lng, lat]);
    }
    if (ring.length >= 2) {
      const kind = String(item.geometryType ?? item.geom ?? '').toUpperCase();
      if (kind === 'LINE') return { type: 'LineString', coordinates: ring };
      if (ring.length >= 3) {
        const first = ring[0];
        const last = ring[ring.length - 1];
        if (first[0] !== last[0] || first[1] !== last[1]) ring.push(first);
        return { type: 'Polygon', coordinates: [ring] };
      }
    }
  }

  const pairs: Array<[string, string]> = [
    ['lat', 'lon'], ['lat', 'lng'], ['latitude', 'longitude'], ['y', 'x'],
    ['location.latitude', 'location.longitude'], ['location.lat', 'location.lng'],
    ['geo.latitude', 'geo.longitude'], ['geo.lat', 'geo.lng'],
  ];
  for (const [latKey, lngKey] of pairs) {
    const lat = asNumber(getPath(item, latKey));
    const lng = asNumber(getPath(item, lngKey));
    if (lat !== null && lng !== null && inRange(lat, lng)) return { type: 'Point', coordinates: [lng, lat] };
  }

  // A [lat, lng] pair, as some country and weather APIs give it.
  const latlng = item.latlng;
  if (Array.isArray(latlng) && latlng.length >= 2) {
    const lat = asNumber(latlng[0]);
    const lng = asNumber(latlng[1]);
    if (lat !== null && lng !== null && inRange(lat, lng)) return { type: 'Point', coordinates: [lng, lat] };
  }

  // A GeoJSON [lng, lat] pair on an item that is not a full Feature.
  const coordinates = item.coordinates;
  if (Array.isArray(coordinates) && coordinates.length >= 2) {
    const lng = asNumber(coordinates[0]);
    const lat = asNumber(coordinates[1]);
    if (lat !== null && lng !== null && inRange(lat, lng)) return { type: 'Point', coordinates: [lng, lat] };
  }

  return null;
}

function featureOf(item: Record<string, unknown>): Feature | null {
  if (item.type === 'Feature') {
    const geometry = item.geometry;
    if (!geometry || typeof geometry !== 'object' || Array.isArray(geometry)) return null;
    const geo = geometry as Record<string, unknown>;
    if (typeof geo.type !== 'string' || !GEOMETRY_TYPES.has(geo.type)) return null;
    const props = item.properties && typeof item.properties === 'object' && !Array.isArray(item.properties)
      ? item.properties as Record<string, unknown>
      : {};
    return { type: 'Feature', geometry: geo as unknown as Geometry, properties: props };
  }
  const geometry = geometryOf(item);
  return geometry ? { type: 'Feature', geometry, properties: propertiesOf(item) } : null;
}

/** GeoJSON that is already in the answer, before any list is looked for. */
function directGeoJson(value: unknown): SourceGeoJson | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const o = value as Record<string, unknown>;
  if (o.type === 'FeatureCollection' && Array.isArray(o.features)) {
    const features = o.features
      .map(f => (f && typeof f === 'object' && !Array.isArray(f) ? featureOf(f as Record<string, unknown>) : null))
      .filter((f): f is Feature => !!f)
      .slice(0, MAX_FEATURES);
    return features.length ? { type: 'FeatureCollection', features } : null;
  }
  if (o.type === 'Feature' || (typeof o.type === 'string' && GEOMETRY_TYPES.has(o.type))) {
    const f = featureOf(o);
    return f ? { type: 'FeatureCollection', features: [f] } : null;
  }
  return null;
}

/** The list in an answer: the value itself, a named wrapper, or its first list of objects. */
function listOf(value: unknown): unknown[] | null {
  if (Array.isArray(value)) return value;
  if (!value || typeof value !== 'object') return null;
  const o = value as Record<string, unknown>;
  for (const key of WRAPPERS) {
    if (Array.isArray(o[key])) return o[key] as unknown[];
  }
  for (const v of Object.values(o)) {
    if (Array.isArray(v) && v.length > 0 && typeof v[0] === 'object') return v;
  }
  return null;
}

/** Any JSON answer as points, or null when it holds no usable coordinates. */
export function toGeoJson(value: unknown): SourceGeoJson | null {
  const direct = directGeoJson(value);
  if (direct) return direct;

  const list = listOf(value);
  const items = list ?? (value && typeof value === 'object' && !Array.isArray(value) ? [value] : []);
  const features: Feature[] = [];
  for (const item of items) {
    if (features.length >= MAX_FEATURES) break;
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const feature = featureOf(item as Record<string, unknown>);
    if (feature) features.push(feature);
  }
  return features.length ? { type: 'FeatureCollection', features } : null;
}

/** Read the body, but stop before an answer larger than `max`. */
async function readCapped(res: Response, max: number): Promise<string | null> {
  const declared = Number(res.headers.get('content-length') || 0);
  if (declared > max) return null;
  if (!res.body) {
    const text = await res.text();
    return text.length > max ? null : text;
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let text = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      text += decoder.decode(value, { stream: true });
      if (text.length > max) {
        await reader.cancel();
        return null;
      }
    }
    return text + decoder.decode();
  } finally {
    reader.releaseLock();
  }
}

const fail = (status: number, error: string) =>
  NextResponse.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });

export async function GET(request: NextRequest) {
  const raw = request.nextUrl.searchParams.get('url')?.trim() ?? '';
  if (!raw) return fail(400, 'Provide ?url= with a public JSON or GeoJSON address.');

  let target: URL;
  try {
    target = new URL(raw);
  } catch {
    return fail(400, 'That is not a valid URL.');
  }
  if (target.protocol !== 'http:' && target.protocol !== 'https:') {
    return fail(400, 'Only http and https addresses are supported.');
  }
  if (target.username || target.password) {
    return fail(400, 'The address must not carry a user name or password.');
  }
  if (isRateLimited(getClientIp(request), API_SOURCE_LIMIT)) {
    return fail(429, 'Rate limit exceeded. Try again in a minute.');
  }

  try {
    const upstream = await safeFetch(target.toString(), {
      headers: {
        Accept: 'application/geo+json, application/json, text/plain;q=0.8',
        'User-Agent': UA,
      },
      signal: AbortSignal.timeout(15_000),
    });
    if (!upstream.ok) return fail(502, `The source answered ${upstream.status}.`);

    const text = await readCapped(upstream, MAX_BYTES);
    if (text === null) return fail(413, 'The source answered more than 8 MB.');

    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      return fail(422, 'The source did not answer JSON.');
    }

    const geojson = toGeoJson(joinFaaAirportEvents(data));
    if (!geojson) return fail(422, 'No points with latitude and longitude were found in the answer.');

    return NextResponse.json(
      { geojson, count: geojson.features.length, url: target.toString() },
      { headers: { 'Cache-Control': 'public, s-maxage=120, stale-while-revalidate=600' } },
    );
  } catch (err) {
    const e = err as Error;
    if (e?.message?.startsWith('safeFetch: blocked')) {
      return fail(403, 'The address points to a private or reserved target.');
    }
    if (e?.name === 'TimeoutError' || e?.name === 'AbortError') {
      return fail(504, 'The source took too long to answer.');
    }
    return fail(502, 'The source could not be read.');
  }
}
