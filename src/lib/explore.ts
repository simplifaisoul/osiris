/**
 * AEGIS MARTIN — pure helpers for the rocket launch and world radio layers.
 */

export type PointFeature = {
  type: 'Feature';
  geometry: { type: 'Point'; coordinates: [number, number] };
  properties: Record<string, string | number>;
};

const text = (v: unknown, max = 160): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');

function point(lng: unknown, lat: unknown): [number, number] | null {
  if (lng === null || lat === null || lng === '' || lat === '') return null;
  const x = Number(lng), y = Number(lat);
  if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > 180 || Math.abs(y) > 90 || (x === 0 && y === 0)) return null;
  return [x, y];
}

/** Launch Library 2 results as one point per launch, at its pad. */
export function launchFeatures(body: unknown, upcoming: boolean): PointFeature[] {
  const results = (body as { results?: unknown } | null)?.results;
  if (!Array.isArray(results)) return [];
  const out: PointFeature[] = [];
  for (const l of results) {
    const at = point(l?.pad?.longitude, l?.pad?.latitude);
    if (!at) continue;
    out.push({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: at },
      properties: {
        when: upcoming ? 'upcoming' : 'past',
        name: text(l.name) || 'Unnamed launch',
        time: text(l.net, 30),
        status: text(l.status?.name, 60),
        provider: text(l.launch_service_provider?.name, 80),
        pad: [text(l.pad?.name, 80), text(l.pad?.location?.name, 80)].filter(Boolean).join(', '),
      },
    });
  }
  return out;
}

/** Radio Browser stations that a browser on an https page can play directly. */
export function radioFeatures(body: unknown): PointFeature[] {
  if (!Array.isArray(body)) return [];
  const out: PointFeature[] = [];
  for (const s of body) {
    const at = point(s?.geo_long, s?.geo_lat);
    const url = text(s?.url_resolved, 500);
    // HLS needs a player of its own; plain http would be blocked on an https page.
    if (!at || !url.startsWith('https://') || s.hls) continue;
    out.push({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: at },
      properties: {
        id: text(s.stationuuid, 40),
        name: text(s.name, 80) || 'Unnamed station',
        url,
        country: text(s.country, 60),
        tags: text(s.tags, 80).split(',').slice(0, 3).join(', '),
      },
    });
  }
  return out;
}
