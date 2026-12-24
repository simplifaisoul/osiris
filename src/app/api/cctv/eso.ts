import { cachedSource } from '@/lib/sourceCache';
import { currentOnly } from './queensland';
import type { CctvCamera } from './types';

/**
 * OSIRIS — ESO's webcam on the Very Large Telescope platform, Cerro Paranal
 * (Chile)
 *
 * The European Southern Observatory's panoramic webcam on the VLT observing
 * platform takes a picture of the observatory every hour or so by day,
 * and ESO cuts fixed 1920×1080 views out of it at fixed addresses, which it
 * invites other sites to embed (its images are CC BY 4.0). The views all
 * look out from the one camera, so Paranal has one pin, showing the first.
 * By night the webcam rests, and a picture older than STALE_MS is left out
 * (see ./queensland) until morning. ESO's other webcams, on ALMA's
 * Chajnantor plateau and Cerro Armazones, have stopped posting.
 */

/** The panoramic camera's first fixed view. */
export const PICTURE = 'https://www.eso.org/public/archives/static/pano/latest/POI/preset_1.jpg';
/** Pictures come every hour or so by day; three hours without one means it is night, or the webcam has stopped. */
export const STALE_MS = 3 * 60 * 60 * 1000;
const CHECK_BUDGET_MS = 4000;

/** The webcam on the VLT observing platform, before the freshness check. Exported for tests. */
export const PARANAL: CctvCamera = {
  id: 'eso-paranal',
  lat: -24.6275,
  lng: -70.4044,
  name: 'Very Large Telescope platform, Cerro Paranal',
  city: 'Paranal Observatory',
  country: 'Chile',
  feed_url: PICTURE,
  external_url: 'https://www.eso.org/public/outreach/webcams/',
  source: 'European Southern Observatory',
};

export const fetchEsoCameras = cachedSource('eso', async (): Promise<CctvCamera[]> => {
  const cams = await currentOnly([PARANAL], Date.now(), CHECK_BUDGET_MS, { staleMs: STALE_MS });
  console.log(`[OSIRIS] ESO Paranal webcam: ${cams.length ? 'current' : 'resting'}`);
  return cams;
});
