import type { CctvCamera } from './types';


/**
 * Taiwan CCTV Cameras
 * Sources:
 *  - Taiwan Highway Bureau (THB) — 2,128 cameras via thbapp.thb.gov.tw API
 *    Direct JPEG snapshots from cctv-ss{01-07}.thb.gov.tw
 *  - YouTube 24/7 live streams across major cities
 */

// ── YouTube Live Streams ──
const YOUTUBE_CAMERAS: CctvCamera[] = [
  {
    id: 'tw-taipei-101',
    lat: 25.0330, lng: 121.5654,
    name: 'Taipei 101 Live',
    city: 'Taipei', country: 'Taiwan',
    stream_url: 'https://www.youtube.com/embed/rL5YKnxBudA?autoplay=1&mute=1',
    stream_type: 'iframe',
    source: 'YouTube',
  },
  {
    id: 'tw-taipei-ximending',
    lat: 25.0422, lng: 121.5079,
    name: 'Ximending Walking District',
    city: 'Taipei', country: 'Taiwan',
    stream_url: 'https://www.youtube.com/embed/W3A3gCqj7bY?autoplay=1&mute=1',
    stream_type: 'iframe',
    source: 'YouTube',
  },
  {
    id: 'tw-kaohsiung-harbor',
    lat: 22.6142, lng: 120.2843,
    name: 'Kaohsiung Harbor Live',
    city: 'Kaohsiung', country: 'Taiwan',
    stream_url: 'https://www.youtube.com/embed/PdX18mxuYRE?autoplay=1&mute=1',
    stream_type: 'iframe',
    source: 'YouTube',
  },
  {
    id: 'tw-keelung-harbor',
    lat: 25.1291, lng: 121.7423,
    name: 'Keelung Harbor',
    city: 'Keelung', country: 'Taiwan',
    stream_url: 'https://www.youtube.com/embed/SX90gCtF3bY?autoplay=1&mute=1',
    stream_type: 'iframe',
    source: 'YouTube',
  },
];

// ── Taiwan Highway Bureau (THB) — Dynamic fetch of 2,000+ cameras ──
export const THB_URL = 'https://thbapp.thb.gov.tw/services/cctv/thb';
const UA = 'OSIRIS/5.0 (+https://osirisai.live)';
const TRIES = 3;

/**
 * The bureau's list. It takes about 2 seconds, but some downloads stall
 * halfway, so a slow one is dropped and asked for again. When every try fails
 * this throws, so the cache in front of it keeps the last full list; answering
 * with no cameras would replace 2,000 of them with the YouTube streams alone.
 */
async function fetchTHBList(): Promise<unknown[]> {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(THB_URL, { signal: AbortSignal.timeout(8000), headers: { 'User-Agent': UA, Accept: 'application/json' } });
      if (!res.ok) throw new Error(`Taiwan THB HTTP ${res.status}`);
      const data = await res.json();
      if (!Array.isArray(data) || data.length === 0) throw new Error('Taiwan THB: no cameras in the list');
      return data;
    } catch (e) {
      if (attempt === TRIES) throw e;
    }
  }
}

async function fetchTHBCameras(): Promise<CctvCamera[]> {
  const data = await fetchTHBList();
  return data
    .filter((c: any) => c.gisy && c.gisx && c.html)
    .map((c: any) => {
      // Extract camera name from stakenumber (e.g. "台2線107K+000" → "Highway 2 — 107K+000")
      const stake = c.stakenumber || '';
      // Determine city from coordinates (rough bounding boxes for major cities)
      const lat = parseFloat(c.gisy);
      const lng = parseFloat(c.gisx);
      let city = 'Taiwan';
      if (lat > 24.9 && lat < 25.2 && lng > 121.4 && lng < 121.7) city = 'Taipei';
      else if (lat > 24.0 && lat < 24.3 && lng > 120.5 && lng < 120.9) city = 'Taichung';
      else if (lat > 22.5 && lat < 22.8 && lng > 120.1 && lng < 120.5) city = 'Kaohsiung';
      else if (lat > 22.9 && lat < 23.1 && lng > 120.1 && lng < 120.3) city = 'Tainan';
      else if (lat > 24.7 && lat < 25.0 && lng > 121.0 && lng < 121.5) city = 'Taoyuan';
      else if (lat > 24.7 && lat < 25.0 && lng > 121.5 && lng < 122.0) city = 'New Taipei';
      else if (lat > 23.3 && lat < 23.6 && lng > 120.3 && lng < 120.6) city = 'Chiayi';
      else if (lat > 23.8 && lat < 24.1 && lng > 120.6 && lng < 121.0) city = 'Changhua';
      else if (lat > 24.7 && lat < 24.9 && lng > 121.6 && lng < 122.0) city = 'Yilan';
      else if (lat > 23.9 && lat < 24.2 && lng > 121.4 && lng < 121.7) city = 'Hualien';

      return {
        id: `tw-thb-${(c.id || stake).replace(/[^a-zA-Z0-9]/g, '-').toLowerCase()}`,
        lat,
        lng,
        name: stake || c.id || 'THB Camera',
        city,
        country: 'Taiwan',
        feed_url: `/api/cctv/proxy?url=${encodeURIComponent(`${c.html}/snapshot`)}`,
        source: 'THB Highway Bureau',
      };
    });
}

export async function fetchTaiwanCameras(): Promise<CctvCamera[]> {
  const thb = await fetchTHBCameras();
  console.log(`[OSIRIS] Taiwan cameras — THB: ${thb.length}, YouTube: ${YOUTUBE_CAMERAS.length}`);
  return [...YOUTUBE_CAMERAS, ...thb];
}
