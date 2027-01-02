import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AIS_BOUNDING_BOXES, GET, clearMaritimeSnapshot } from './route';

/* The route aggregates over the websocket-fed ship map on globalThis, so the
   tests drive it directly rather than standing up an AIS stream. */
interface Ship {
  id: number; mmsi: number; lat: number; lng: number;
  speed: number; type: string; name: string; timestamp: number;
}

const ships = () => (globalThis as unknown as { shipsCache: Map<number, Ship> }).shipsCache;

function addShip(mmsi: number, lat: number, lng: number) {
  ships().set(mmsi, {
    id: mmsi, mmsi, lat, lng, speed: 0, type: 'cargo',
    name: `SHIP-${mmsi}`, timestamp: Date.now(),
  });
}

describe('GET /api/maritime', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
    ships().clear();
    clearMaritimeSnapshot();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it('still counts the ships sitting off a port', async () => {
    addShip(1, 1.26, 103.84); // on top of Singapore
    const body = await (await GET()).json();

    const singapore = body.ports.find((p: { name: string }) => p.name === 'Singapore');
    expect(singapore.volume).toContain('LIVE: 1');
    expect(singapore.volume).toContain('WAITING: 1');
    expect(body.total_ships).toBe(1);
  });

  it('serves one snapshot to every caller inside the TTL', async () => {
    addShip(1, 1.26, 103.84);
    const first = await (await GET()).json();

    vi.advanceTimersByTime(4_000);
    addShip(2, 1.27, 103.85);
    const second = await (await GET()).json();

    // The aggregation did not run again — the second caller got the first
    // caller's bytes, which is the whole point under load.
    expect(second).toEqual(first);
    expect(second.total_ships).toBe(1);
  });

  it('rebuilds once the TTL has passed', async () => {
    addShip(1, 1.26, 103.84);
    expect((await (await GET()).json()).total_ships).toBe(1);

    vi.advanceTimersByTime(5_000);
    addShip(2, 1.27, 103.85);
    expect((await (await GET()).json()).total_ships).toBe(2);
  });

  it('says plainly when no AIS key is configured, instead of an empty sea', async () => {
    vi.stubEnv('AIS_API_KEY', '');
    const body = await (await GET()).json();

    expect(body.ais.configured).toBe(false);
    expect(body.ais.state).toBe('not_configured');
    expect(body.ais.note).toContain('AIS_API_KEY');
    expect(body.total_ships).toBe(0);
    // The static register still comes back: ports are not the broken part.
    expect(body.ports.length).toBeGreaterThan(0);
  });

  it('reports the feed as live once positions are cached', async () => {
    vi.stubEnv('AIS_API_KEY', 'test-key');
    addShip(1, 38.24, 15.56); // in the Strait of Messina
    const body = await (await GET()).json();

    expect(body.ais.configured).toBe(true);
    expect(body.ais.state).toBe('live');
    expect(body.ais.note).toBeNull();
  });

  it('registers the Strait of Messina and its shore ports', async () => {
    const body = await (await GET()).json();

    expect(body.chokepoints.map((c: { name: string }) => c.name)).toContain('Strait of Messina');
    expect(body.ports.map((p: { name: string }) => p.name)).toContain('Messina');
    expect(body.ports.map((p: { name: string }) => p.name)).toContain('Gioia Tauro');
  });

  it('counts a vessel in the strait against the Messina chokepoint', async () => {
    addShip(7, 38.24, 15.56);
    const body = await (await GET()).json();

    const strait = body.chokepoints.find((c: { name: string }) => c.name === 'Strait of Messina');
    expect(strait.ships_nearby).toBe(1);
  });

  it('asks the AIS stream for the Strait of Messina', () => {
    const inBox = (lat: number, lng: number) =>
      AIS_BOUNDING_BOXES.some(([[s, w], [n, e]]) => lat >= s && lat <= n && lng >= w && lng <= e);

    expect(inBox(38.24, 15.56)).toBe(true);
  });

  it('lets the browser and any CDN reuse the response', async () => {
    const res = await GET();
    const cc = res.headers.get('cache-control') ?? '';

    expect(cc).toContain('s-maxage=5');
    expect(cc).toContain('max-age=5');
    expect(cc).not.toContain('no-store');
    expect(res.headers.get('content-type')).toContain('application/json');
  });
});
