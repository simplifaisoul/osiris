import { cachedSource } from '@/lib/sourceCache';
import { currentOnly } from './queensland';
import type { CctvCamera } from './types';

/**
 * OSIRIS — Port Houston, Texas (container terminal cameras)
 *
 * The port's public gate and wharf cameras that have a published place, on its
 * camera map layer: the truck lanes and ship-to-shore cranes of the Barbours
 * Cut terminal and the way in to Bayport, keyless, a new picture every minute,
 * the truck lanes' 3712×1856. No terms of reuse are stated. Bayport's own
 * wharf cameras are on the port's page, but not where they stand.
 */

const PICTURES = 'https://info.porthouston.com/vtraffic/gateimages/';
const PAGE = 'https://porthouston.com/infrastructure/facilities-capabilities/crane-camera-feeds/';

/** Picture's file name, view, latitude and longitude. */
const VIEWS: [string, string, number, number][] = [
  ['bctprecheck', 'Barbours Cut Terminal, truck pre-check', 29.67233, -95.016336],
  ['bct_wharf_1', 'Barbours Cut Terminal, wharf 1', 29.679617, -95.004911],
  ['bct_wharf_2', 'Barbours Cut Terminal, wharf 2', 29.680058, -95.003156],
  ['bct_wharf_5', 'Barbours Cut Terminal, wharf 5', 29.680702, -94.998786],
  ['bct_wharf_4', 'Barbours Cut Terminal, wharf 4', 29.681075, -94.996601],
  ['bct_wharf_3', 'Barbours Cut Terminal, wharf 3', 29.681448, -94.993987],
  ['Bay_ingate', 'Bayport Terminal, gate in', 29.603389, -95.003405],
];

export const PORT_HOUSTON_CAMERAS: CctvCamera[] = VIEWS.map(([file, name, lat, lng]) => ({
  id: `port-houston-${file.toLowerCase()}`,
  lat,
  lng,
  name,
  city: 'Houston, TX',
  country: 'US',
  feed_url: `${PICTURES}${file}.jpg`,
  external_url: PAGE,
  source: 'Port Houston',
}));

export const fetchPortHoustonCameras = cachedSource('port-houston', async (): Promise<CctvCamera[]> => {
  const cams = await currentOnly(PORT_HOUSTON_CAMERAS);
  console.log(`[OSIRIS] Port Houston cameras: ${cams.length} current of ${PORT_HOUSTON_CAMERAS.length}`);
  return cams;
});
