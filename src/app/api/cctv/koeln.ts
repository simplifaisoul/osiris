import { cachedSource } from '@/lib/sourceCache';
import type { CctvCamera } from './types';

/**
 * OSIRIS — Cologne's traffic cameras (Stadt Köln, Amt für Verkehrsmanagement).
 *
 * The city's traffic control centre watches about two dozen junctions on the
 * Ring, the Nord-Süd-Fahrt, the Rhine bridges and the Deutz trade-fair roads,
 * and lets the public see the same pictures. The city portal koeln.de shows
 * them on its street map from one keyless KML (name, position and picture of
 * each camera, credited "koeln.de, Stadt Köln").
 *
 * The picture host's robots.txt turns away every automated client, so the
 * server does not check the pictures one by one; the visitor's browser loads
 * each picture the way koeln.de itself shows it.
 */

const UA = 'OSIRIS/5.0 (+https://osirisai.live)';
export const KML_URL = 'https://www.koeln.de/apps/verkehrscams/kml.php';
const PICTURES = 'https://assets.koeln.de/stadtinfo/verkehr/webcams/live';
/** Cologne, padded; a point outside it is misplaced. */
const BOUNDS = { minLat: 50.83, maxLat: 51.09, minLng: 6.77, maxLng: 7.17 };

/** The cameras in the KML. Exported for tests. */
export function koelnCameras(kml: string): CctvCamera[] {
  const cams: CctvCamera[] = [];
  const seen = new Set<string>();
  for (const [placemark] of kml.matchAll(/<Placemark\b[\s\S]*?<\/Placemark>/g)) {
    const name = /<name><!\[CDATA\[([^\]]{1,120})\]\]><\/name>/.exec(placemark)?.[1]?.replace(/\s+/g, ' ').trim();
    const n = /assets\.koeln\.de\/stadtinfo\/verkehr\/webcams\/live\/verkehrscam-(\d{1,3})\.jpg/.exec(placemark)?.[1];
    const point = /<coordinates>\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/.exec(placemark);
    if (!name || !n || !point || seen.has(n)) continue;
    const lng = Number(point[1]), lat = Number(point[2]);
    if (lat < BOUNDS.minLat || lat > BOUNDS.maxLat || lng < BOUNDS.minLng || lng > BOUNDS.maxLng) continue;
    seen.add(n);
    cams.push({
      id: `koeln-${n}`,
      lat,
      lng,
      name,
      city: 'Köln',
      country: 'Germany',
      feed_url: `${PICTURES}/verkehrscam-${n}.jpg`,
      source: 'Stadt Köln',
    });
  }
  return cams;
}

export const fetchKoelnCameras = cachedSource('koeln', async (): Promise<CctvCamera[]> => {
  const res = await fetch(KML_URL, { headers: { 'User-Agent': UA, Accept: 'application/vnd.google-earth.kml+xml, application/xml' }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`Köln traffic cameras HTTP ${res.status}`);
  const cams = koelnCameras(await res.text());
  if (!cams.length) throw new Error('Köln traffic cameras: no cameras');
  console.log(`[OSIRIS] Köln traffic cameras: ${cams.length}`);
  return cams;
});
