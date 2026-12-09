import { cachedSource } from '@/lib/sourceCache';
import { onePerSite } from './norway';
import { currentOnly } from './queensland';
import type { CctvCamera } from './types';

/**
 * OSIRIS — the USGS Hawaiian Volcano Observatory's webcams (Kīlauea, Mauna
 * Loa and the views from Mauna Kea and South Point).
 *
 * HVO publishes each webcam's latest frame at a fixed address, most of them
 * 3840×2160, refreshed every few minutes. Positions are the ones USGS gives
 * for each webcam on its HVO multimedia pages; Uēkahuna bluff (K2cam) is
 * placed at the Uēkahuna viewpoint as mapped in OpenStreetMap. Webcams USGS
 * gives no position of their own for (the Kīlauea summit rim cameras) are
 * left out, and KWcam is already shown through USGS's Ashcam list
 * (./usgs-volcanoes). Frames that have stopped are left out (see
 * ./queensland), and webcams that share a spot get one pin (see ./norway).
 */

const PICTURES = 'https://volcanoes.usgs.gov/observatories/hvo/cams';
/** Frames come every few minutes; an hour without one means the camera has stopped. */
export const STALE_MS = 60 * 60 * 1000;
const CHECK_BUDGET_MS = 6000;

/** HVO webcam → latitude, longitude, volcano and title. */
export const WEBCAMS: Readonly<Record<string, readonly [number, number, string, string]>> = {
  K2cam: [19.41939, -155.28902, 'Kīlauea', 'Kīlauea caldera from Uēkahuna bluff'],
  S1cam: [19.403833, -155.284714, 'Kīlauea', 'Upper Southwest Rift Zone of Kīlauea, looking south'],
  MITDcam: [19.335767, -155.301083, 'Kīlauea', "Kīlauea's upper Southwest Rift Zone and summit from Hilina Pali"],
  KOcam: [19.36986, -155.200771, 'Kīlauea', 'Upper East Rift Zone from Mauna Ulu'],
  MUcam: [19.36986, -155.200771, 'Kīlauea', 'Mauna Ulu'],
  PEcam: [19.38994, -155.090911, 'Kīlauea', 'Puʻu ʻŌʻō east flank'],
  PWcam: [19.388569, -155.110058, 'Kīlauea', 'Puʻu ʻŌʻō west flank'],
  HPcam: [19.319134, -155.100448, 'Kīlauea', 'Holei Pali'],
  MLcam: [19.480203, -155.600564, 'Mauna Loa', 'Mokuʻāweoweo caldera from the northwest rim'],
  MOcam: [19.449778, -155.599901, 'Mauna Loa', 'Mokuʻāweoweo caldera from the south rim'],
  M2cam: [19.224192, -155.74145, 'Mauna Loa', "The middle part of Mauna Loa's Southwest Rift Zone"],
  M3cam: [19.345433, -155.671998, 'Mauna Loa', "The upper part of Mauna Loa's Southwest Rift Zone"],
  MSPcam: [18.978459, -155.668329, 'Mauna Loa', "Mauna Loa's Southwest Rift Zone from the South Point area"],
  MKcam: [19.824512, -155.470971, 'Mauna Loa', "Mauna Loa's summit and Northeast Rift Zone from Mauna Kea"],
  MK2cam: [19.822830, -155.469421, 'Mauna Loa', "Mauna Loa's summit and Northeast Rift Zone from Mauna Kea"],
};

/** The webcams as cameras, before the freshness check. Exported for tests. */
export function hvoCameras(): CctvCamera[] {
  return Object.entries(WEBCAMS).map(([cam, [lat, lng, volcano, title]]) => ({
    id: `hvo-${cam.toLowerCase()}`,
    lat,
    lng,
    name: title,
    city: volcano,
    country: 'US',
    feed_url: `${PICTURES}/${cam}/images/M.jpg`,
    external_url: `https://www.usgs.gov/observatories/hvo/multimedia/webcams?cam=${cam}`,
    source: 'USGS Hawaiian Volcano Observatory',
  }));
}

export const fetchHvoCameras = cachedSource('hvo', async (): Promise<CctvCamera[]> => {
  const listed = hvoCameras();
  const cams = onePerSite(await currentOnly(listed, Date.now(), CHECK_BUDGET_MS, { staleMs: STALE_MS }));
  console.log(`[OSIRIS] Hawaiian Volcano Observatory webcams: ${cams.length} current of ${listed.length}`);
  return cams;
});
