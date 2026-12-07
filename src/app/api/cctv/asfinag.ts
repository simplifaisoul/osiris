const ASFINAG_WEBCAMS_URL = 'https://odo.asfinag.at/odo/rest/sec/resource/001/json/webcams?language=atDE';
const ASFINAG_CACHE_TTL_MS = 60 * 60 * 1000;

const ASFINAG_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:150.0) Gecko/20100101 Firefox/150.0',
  'Accept': 'application/json',
  'Accept-Language': 'en,en-US;q=0.9,de;q=0.8',
  'Referer': 'https://www.asfinag.at/',
  'Content-Type': 'application/json; charset=utf-8',
  'Authorization': 'Basic bWFwX3dpZGdldDp0ZWdkaXc=',
  'Origin': 'https://www.asfinag.at',
};

export interface AsfinagWebcam {
  wcs_id?: string;
  wgs84_lat?: number;
  wgs84_lon?: number;
  position_txt?: string;
  direction_txt?: string;
  url_campic?: string;
}

export interface CctvCamera {
  id: string;
  lat: number;
  lng: number;
  name: string;
  city: string;
  country: string;
  feed_url: string;
  source: string;
}

let cachedCameras: CctvCamera[] | null = null;
let cacheExpiresAt = 0;
let pendingFetch: Promise<CctvCamera[]> | null = null;

/** Austria and the neighbours whose cameras the list carries (Slovenia, Croatia, South Tyrol). */
const AREA = { minLat: 42, maxLat: 50.5, minLng: 8, maxLng: 20 };
const inArea = (lat: number, lng: number) =>
  lat >= AREA.minLat && lat <= AREA.maxLat && lng >= AREA.minLng && lng <= AREA.maxLng;

/** Map one camera of the list, or null when it is unusable. Exported for tests. */
export function toAsfinagCamera(cam: AsfinagWebcam): CctvCamera | null {
  if (!cam.wcs_id || !cam.wgs84_lat || !cam.wgs84_lon || !cam.url_campic) {
    return null;
  }

  // Skip Hungarian road authority (Utinform) cameras — feeds are unavailable
  if (cam.wcs_id.startsWith('Utinform')) {
    return null;
  }

  // Upper Austria's own cameras (LOOE_…) come with latitude and longitude the
  // wrong way round, which put them in the Horn of Africa.
  let lat = cam.wgs84_lat, lng = cam.wgs84_lon;
  if (!inArea(lat, lng) && inArea(lng, lat)) [lat, lng] = [lng, lat];
  if (!inArea(lat, lng)) return null;

  return {
    id: `asfinag-${cam.wcs_id}`,
    lat,
    lng,
    name: cam.position_txt || cam.direction_txt || 'ASFINAG Webcam',
    city: 'Austria',
    country: 'Austria',
    feed_url: cam.url_campic,
    source: 'ASFINAG',
  };
}

import { stealthFetch } from '@/lib/stealthFetch';

async function fetchFreshAsfinagCameras(): Promise<CctvCamera[]> {
  try {
    // 1. Fetch the manifest list for all active webcams
    const res = await stealthFetch(ASFINAG_WEBCAMS_URL, {
      signal: AbortSignal.timeout(12000),
      headers: ASFINAG_HEADERS,
    });

    if (!res.ok) return [];

    const data = await res.json();
    if (!Array.isArray(data)) return [];

    return data
      .map(toAsfinagCamera)
      .filter((cam): cam is CctvCamera => cam !== null);
  } catch {
    return [];
  }
}

export async function fetchAsfinagCameras(): Promise<CctvCamera[]> {
  const now = Date.now();
  if (cachedCameras && now < cacheExpiresAt) {
    return cachedCameras;
  }

  if (!pendingFetch) {
    pendingFetch = fetchFreshAsfinagCameras()
      .then((cameras) => {
        if (cameras.length > 0) {
          cachedCameras = cameras;
          cacheExpiresAt = Date.now() + ASFINAG_CACHE_TTL_MS;
        }

        return cachedCameras ?? cameras;
      })
      .finally(() => {
        pendingFetch = null;
      });
  }

  return pendingFetch;
}
