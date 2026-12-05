import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearSourceCache } from '@/lib/sourceCache';
import { DATA_URL, decodePoints, durhamCameras, fetchDurhamCameras, STALE_MS, type DurhamData } from './durham';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearSourceCache();
});

/** Google polyline encoding, the inverse of what the Traffic Watch file uses. */
function encode(points: [number, number][]): string {
  let out = '', pLat = 0, pLng = 0;
  const one = (v: number) => {
    let n = v < 0 ? ~(v << 1) : v << 1;
    while (n >= 0x20) { out += String.fromCharCode((0x20 | (n & 0x1f)) + 63); n >>= 5; }
    out += String.fromCharCode(n + 63);
  };
  for (const [lat, lng] of points) {
    const a = Math.round(lat * 1e5), b = Math.round(lng * 1e5);
    one(a - pLat); one(b - pLng);
    pLat = a; pLng = b;
  }
  return out;
}

const PICTURE = 'https://apps.durham.ca/Applications/Traffic/TrafficWatch/TrafficWatchData';

/** A file with one two-point road issue, a message sign, a Toronto camera and two of the Region's. */
const data = (): DurhamData => ({
  CoordsEncoded: encode([[43.9, -78.9], [43.91, -78.91], [43.92, -78.92], [43.64237, -79.38413], [43.84678, -79.00593], [43.84022, -79.0353]]),
  Issues: [{ Geometry: [{ NumPoints: 2 }] }],
  Entities: [
    { EntityType: 2, EntityId: '2|1|500', Source: 'Regional Municipality of Durham' },
    { EntityType: 3, EntityId: '3|7200974|2', Location: 'Bremner Blvd and Lower Simcoe St', ImageUrl: 'https://opendata.toronto.ca/x/loc8002.jpg', Source: 'Toronto Transportation' },
    { EntityType: 3, EntityId: '3|6788098|500', Location: 'Pickering Beach Road and  Bayly Street East', ImageUrl: `${PICTURE}/6788098.jpg`, Source: 'Regional Municipality of Durham' },
    { EntityType: 3, EntityId: '3|6788100|500', Location: 'Westney Road South and Bayly Street West', ImageUrl: `${PICTURE}/6788100.jpg`, Source: 'Regional Municipality of Durham' },
  ],
});

describe('Durham Region cameras', () => {
  it('decodes the encoded points', () => {
    expect(decodePoints('_p~iF~ps|U_ulLnnqC_mqNvxq`@')).toEqual([[38.5, -120.2], [40.7, -120.95], [43.252, -126.453]]);
  });

  it("places the Region's own cameras after the issues' points", () => {
    expect(durhamCameras(data())).toEqual([
      {
        id: 'durham-6788098', lat: 43.84678, lng: -79.00593,
        name: 'Pickering Beach Road and Bayly Street East', city: 'Durham Region', country: 'Canada',
        feed_url: `${PICTURE}/6788098.jpg`, source: 'Durham Region',
      },
      {
        id: 'durham-6788100', lat: 43.84022, lng: -79.0353,
        name: 'Westney Road South and Bayly Street West', city: 'Durham Region', country: 'Canada',
        feed_url: `${PICTURE}/6788100.jpg`, source: 'Durham Region',
      },
    ]);
  });

  it('leaves out pictures on other hosts and misplaced points', () => {
    const d = data();
    d.Entities![3].ImageUrl = 'https://elsewhere.example/6788100.jpg';
    expect(durhamCameras(d).map(c => c.id)).toEqual(['durham-6788098']);
    // One point short: the first camera lands on Toronto's point, outside the Region.
    const e = data();
    e.Issues = [{ Geometry: [{ NumPoints: 1 }] }];
    expect(durhamCameras(e).map(c => c.id)).toEqual(['durham-6788100']);
  });

  it('leaves out cameras whose picture has stopped', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn(async (url: string | URL, init?: RequestInit) => {
      if (String(url) === DATA_URL) return new Response(JSON.stringify(data()));
      expect(init?.method).toBe('HEAD');
      const age = String(url).endsWith('/6788100.jpg') ? STALE_MS + 1000 : 60_000;
      return new Response(null, { headers: { 'last-modified': new Date(Date.now() - age).toUTCString() } });
    }));
    expect((await fetchDurhamCameras()).map(c => c.id)).toEqual(['durham-6788098']);
  });
});
