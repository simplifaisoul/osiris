import type { CctvCamera } from './types';

/**
 * OSIRIS — COR.Rio, the operations centre of Rio de Janeiro.
 *
 * COR.Rio publishes its traffic cameras through the same public API that
 * feeds the city's mobile app: a keyless JSON inventory (about 7,000 cameras
 * with names and coordinates) and WebRTC playback negotiated over WHEP. The
 * inventory lives on appcor.cor-rio.work; each camera's video is negotiated
 * by the browser through /api/cctv/corrio, which proxies only the signalling
 * to the same host so CORS never blocks the player.
 *
 * A COR.Rio camera has no still or HLS URL: its stream_type is 'webrtc' and
 * stream_url is `corrio:<apiId>`, the identifier the player hands back to the
 * signalling route. Only the full viewer plays WebRTC; map preview tiles stay
 * dots, as they do for iframes, so the map never opens dozens of sessions.
 */

export const CORRIO_API = 'https://appcor.cor-rio.work';
export const CORRIO_SOURCE = 'COR.Rio';
/** Prefix for CctvCamera.stream_url carrying the six-digit COR.Rio apiId. */
export const CORRIO_STREAM_PREFIX = 'corrio:';
/**
 * The app's own client headers. The camera list is a public endpoint, but it
 * answers only when asked as COR.Rio's app asks, so keep these in one place.
 */
export const CORRIO_USER_AGENT = 'Mozilla/5.0 (Linux; Android 14; SM-S918B Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.135 Mobile Safari/537.36';

const CAMERAS_URL = `${CORRIO_API}/api/cameras/?limit=0`;
/** The municipality of Rio de Janeiro, with a small margin for coastal cameras. */
const BOUNDS = { minLat: -23.1, maxLat: -22.7, minLng: -43.85, maxLng: -43.1 };
const FETCH_TIMEOUT_MS = 20_000;

/** One row of the COR.Rio inventory. */
export interface CorrioCameraRow {
  apiId: string;
  cameraId: number;
  nome: string;
  lat: number;
  lon: number;
}

function numeric(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim()) {
    const n = Number(value.trim().replace(',', '.'));
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/**
 * Turn the COR.Rio inventory into OSIRIS cameras.
 *
 * The endpoint has been seen to return both a bare array and `{ cameras }`.
 * Rows without a positive numeric apiId, a name, and coordinates inside Rio
 * are dropped; repeated apiIds keep the first row (the same camera appears
 * once per encoder in some snapshots). Exported for tests.
 */
export function parseCorrioCameras(payload: unknown): CctvCamera[] {
  const raw = Array.isArray(payload)
    ? payload
    : payload && typeof payload === 'object' && Array.isArray((payload as { cameras?: unknown }).cameras)
      ? (payload as { cameras: unknown[] }).cameras
      : [];
  const cameras: CctvCamera[] = [];
  const seen = new Set<string>();

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const rawId = typeof row.apiId === 'number' || typeof row.apiId === 'string' ? String(row.apiId).trim() : '';
    if (!/^\d{1,10}$/.test(rawId)) continue;
    const apiId = rawId.padStart(6, '0');
    if (seen.has(apiId)) continue;

    const lat = numeric(row.lat);
    const lng = numeric(row.lon);
    if (lat === null || lng === null) continue;
    if (lat < BOUNDS.minLat || lat > BOUNDS.maxLat || lng < BOUNDS.minLng || lng > BOUNDS.maxLng) continue;

    const name = typeof row.nome === 'string' ? row.nome.replace(/\s+/g, ' ').trim() : '';
    if (!name) continue;

    seen.add(apiId);
    cameras.push({
      id: `corrio-${apiId}`,
      lat,
      lng,
      name,
      city: 'Rio de Janeiro',
      country: 'Brazil',
      stream_type: 'webrtc',
      stream_url: `${CORRIO_STREAM_PREFIX}${apiId}`,
      source: CORRIO_SOURCE,
    });
  }
  return cameras;
}

/** Every public COR.Rio camera, refreshed with the rest of the catalogue. */
export async function fetchCorrioCameras(): Promise<CctvCamera[]> {
  const res = await fetch(CAMERAS_URL, {
    headers: {
      Accept: 'application/json',
      'User-Agent': CORRIO_USER_AGENT,
      Origin: CORRIO_API,
      Referer: `${CORRIO_API}/`,
    },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`COR.Rio HTTP ${res.status}`);
  const cameras = parseCorrioCameras(await res.json());
  if (!cameras.length) throw new Error('COR.Rio: no cameras');
  console.log(`[OSIRIS] COR.Rio cameras: ${cameras.length}`);
  return cameras;
}
