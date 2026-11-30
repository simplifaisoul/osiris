import { cachedSource } from '@/lib/sourceCache';
import { currentOnly } from './queensland';
import type { CctvCamera } from './types';

/**
 * OSIRIS — Germany's weather-service cameras (Deutscher Wetterdienst)
 *
 * The nine cameras the national weather service publishes as open data,
 * opendata.dwd.de/weather/webcam, keyless (CC BY 4.0, source named): one
 * folder per camera, whose `_latest_1200.jpg` is always its newest picture,
 * 1200×675, every one to ten minutes. The folders carry no position, so each
 * camera is placed at the DWD station or office it stands on, from DWD's own
 * station list.
 */

const BASE = 'https://opendata.dwd.de/weather/webcam';

const CAMERAS: Array<[folder: string, lat: number, lng: number, name: string, city: string]> = [
  ['Hamburg-SO', 53.547, 9.9672, 'Hamburg, Port of Hamburg looking south-east', 'Hamburg'],
  ['Hamburg-SW', 53.547, 9.9672, 'Hamburg, Port of Hamburg looking south-west', 'Hamburg'],
  ['Hohenpeissenberg-S', 47.8009, 11.0108, 'Hohenpeißenberg Observatory looking south', 'Hohenpeißenberg'],
  ['Lindenberg-NNE', 52.2085, 14.118, 'Lindenberg Observatory looking north-east', 'Lindenberg'],
  ['Offenbach-O', 50.103, 8.7465, 'Offenbach, DWD headquarters looking east', 'Offenbach'],
  ['Offenbach-W', 50.103, 8.7465, 'Offenbach, DWD headquarters looking west', 'Offenbach'],
  ['Schmuecke-SW', 50.6545, 10.7696, 'Schmücke, Thuringian Forest looking south-west', 'Schmücke'],
  ['Warnemuende-NW', 54.1803, 12.0808, 'Warnemünde, Baltic coast looking north-west', 'Rostock'],
  ['Wasserkuppe-SW', 50.4973, 9.9427, 'Wasserkuppe, Rhön looking south-west', 'Wasserkuppe'],
];

export const DWD_CAMERAS: CctvCamera[] = CAMERAS.map(([folder, lat, lng, name, city]) => ({
  id: `dwd-${folder.toLowerCase()}`,
  lat,
  lng,
  name,
  city,
  country: 'Germany',
  feed_url: `${BASE}/${folder}/${folder}_latest_1200.jpg`,
  external_url: `${BASE}/${folder}/`,
  source: 'Deutscher Wetterdienst',
}));

export const fetchDwdCameras = cachedSource('dwd', async (): Promise<CctvCamera[]> => {
  const cams = await currentOnly(DWD_CAMERAS);
  console.log(`[OSIRIS] Germany weather cameras — DWD: ${cams.length} current of ${DWD_CAMERAS.length}`);
  return cams;
});
