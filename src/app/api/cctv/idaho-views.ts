import { cachedSource } from '@/lib/sourceCache';
import { currentOnly } from './queensland';
import type { CctvCamera } from './types';

/**
 * OSIRIS — Idaho's air quality cameras
 *
 * The state Department of Environmental Quality's visibility cameras, on
 * buttes and hills across Idaho and up to 1920×1440, and Boise's own at
 * 3072×1728. Keyless, a new picture every few minutes to half an hour. No
 * terms of reuse are stated.
 *
 * Several of the state's stop for months at a time; those are left out until
 * they post again. Lewiston's second view, towards Lapwai, is on the same mast
 * as the first. The roads' cameras are ./idaho.
 */

const DEQ = 'https://www.deq.idaho.gov/wp-content/uploads/cameras/';
const DEQ_PAGE = 'https://www.deq.idaho.gov/air-quality/air-quality-index/visibility-cameras/';

const deq = (file: string, name: string, lat: number, lng: number): CctvCamera => ({
  id: `idaho-deq-${file.toLowerCase()}`, lat, lng, name, city: 'Idaho', country: 'US',
  feed_url: `${DEQ}${file}.jpg`, external_url: DEQ_PAGE, source: 'Idaho Department of Environmental Quality',
});

export const IDAHO_VIEWS: CctvCamera[] = [
  deq('castleford', 'Castleford', 42.53141, -114.84819),
  deq('Dietrich', 'Dietrich Butte', 42.94552, -114.21393),
  deq('Grangeville', 'Grangeville', 45.8632, -116.1241),
  deq('Hub', 'Hub Butte', 42.43098, -114.48113),
  deq('Lewiston', 'Lewiston', 46.4597, -117.031),
  deq('Potlatch', 'Potlatch', 46.81108, -116.91493),
  deq('Teakean', 'Teakean Butte', 46.59117, -116.39132),
  {
    id: 'idaho-boise-air', lat: 43.56734, lng: -116.21146, name: 'Boise skyline', city: 'Boise', country: 'US',
    feed_url: 'https://static.cityofboise.net/resources/AirQuality/BOISE_1.jpg', source: 'City of Boise',
  },
];

export const fetchIdahoViewCameras = cachedSource('idaho-views', async (): Promise<CctvCamera[]> => {
  const cams = await currentOnly(IDAHO_VIEWS);
  console.log(`[OSIRIS] Idaho views: ${cams.length} current of ${IDAHO_VIEWS.length}`);
  return cams;
});
