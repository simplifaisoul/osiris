import { cachedSource } from '@/lib/sourceCache';
import { currentOnly } from './queensland';
import type { CctvCamera } from './types';

/**
 * OSIRIS — Mount Fuji, the Suruga Bay coast and Shizuoka's mountain streams
 * (Ministry of Land, Infrastructure, Transport and Tourism, Chubu)
 *
 * Three of the ministry's offices in Shizuoka watch for landslides, eruptions,
 * storm surges and floods with cameras of their own and post a picture from
 * each about every ten minutes. The Fuji Sabo Office's, which look at Mount
 * Fuji from all sides, are 1920×1080 (Satta Pass 800×450); the Shizuoka River
 * and Numazu offices' are 720×566 to 800×530. Their terms allow reuse with
 * credit under Japan's Public Data License 1.0.
 *
 * Most of the other cameras of the last two offices are also on the
 * ministry's national river and road sites (./japan-rivers, ./japan-roads);
 * CAMERAS has only the ones that are not. Those two offices publish each
 * camera's position. The Fuji Sabo Office gives a place name, and the camera
 * is put where the Geospatial Information Authority of Japan has that place;
 * three it cannot place closely (Asagiri, Hakoarasawa and Narusawasawa) are
 * left out. A camera that is off the air shows a card saying so (CARDS) and
 * is left out until it is back.
 */

const SITE = 'https://www.cbr.mlit.go.jp/';
/** Pictures come about every ten minutes; three hours without one means the camera has stopped. */
export const STALE_MS = 3 * 60 * 60_000;
const CHECK_BUDGET_MS = 8000;
/** Byte sizes of the "no pictures from here at present" card, at 800×450 and 640×480. */
export const CARDS: ReadonlySet<number> = new Set([11976, 12583]);

/** Each office's name, the folder of its pictures and its page of cameras. */
const OFFICES = {
  fuji: ['MLIT Fuji Sabo Office', 'fujisabo/camera/images/', 'fujisabo/camera/camera.html'],
  river: ['MLIT Shizuoka River Office', 'shizukawa/seishiga/eizou/', 'shizukawa/bousai/livecamera/'],
  numazu: ['MLIT Numazu River and National Highway Office', 'numazu/kanogawa/cctv/snapshot/', 'numazu/bousai/livecamera/'],
} as const;

/** Office, picture (less .jpg), latitude, longitude, name and city. */
export const CAMERAS: readonly (readonly [keyof typeof OFFICES, string, number, number, string, string])[] = [
  ['fuji', '00024', 35.161209, 138.676208, 'Mount Fuji from Fuji City Hall', 'Fuji'],
  ['fuji', '00025', 35.241528, 138.757983, 'Mount Fuji from Sekotsuji', 'Fuji'],
  ['fuji', '00026', 35.329146, 138.536644, 'Mount Fuji from Mount Tenshi', 'Fujinomiya'],
  ['fuji', '00030', 35.240765, 138.616837, 'Mount Fuji from the Fuji Sabo Office', 'Fujinomiya'],
  ['fuji', '00032', 35.332788, 138.803408, 'Mount Fuji from Tarobo', 'Gotemba'],
  ['fuji', '00033', 35.071968, 138.540506, 'Mount Fuji from Satta Pass', 'Shizuoka'],
  ['fuji', '00039', 35.305263, 138.77615, 'Mount Fuji from Mount Katafuta', 'Susono'],
  ['fuji', '00045', 35.308887, 138.934814, 'Mount Fuji from Gotemba City Hall', 'Gotemba'],
  ['fuji', '00050', 35.349636, 138.958023, 'Mount Fuji from Oyama Town Cultural Hall', 'Oyama'],
  ['river', 'suruga-haibara', 34.737086, 138.2394, 'Suruga coast, Haibara', 'Makinohara'],
  ['river', 'kanbara-shucchousho', 35.112536, 138.584311, 'Kanbara coast', 'Shizuoka'],
  ['river', 'fuji-senbonhama', 35.087247, 138.851206, 'Fuji coast, Senbonhama', 'Numazu'],
  ['river', 'fuji-nishimakado', 35.101347, 138.838772, 'Fuji coast, Nishimakado', 'Numazu'],
  ['river', 'fuji-oozuwa', 35.109014, 138.8263, 'Fuji coast, Osuwa', 'Numazu'],
  ['river', 'fuji-ootsuka', 35.119561, 138.803464, 'Fuji coast, Otsuka', 'Numazu'],
  ['river', 'fuji-hara', 35.124972, 138.786822, 'Fuji coast, Hara', 'Numazu'],
  ['river', 'fuji-momosato', 35.131403, 138.759878, 'Fuji coast, Momosato', 'Numazu'],
  ['river', 'fuji-nishikashiwa', 35.134633, 138.741992, 'Fuji coast, Nishikashiwabara', 'Fuji'],
  ['river', 'fuji-imai', 35.137331, 138.716683, 'Fuji coast, Imai', 'Fuji'],
  ['river', 'fuji-samejima', 35.134114, 138.683661, 'Fuji coast, Samejima', 'Fuji'],
  ['river', 'fuji-kawanarijima', 35.128283, 138.671933, 'Fuji coast, Kawanarijima', 'Fuji'],
  ['river', 'fuji-miyajima', 35.124892, 138.659306, 'Fuji coast, Miyajima', 'Fuji'],
  ['river', 'ooi-taiheibashisagan', 34.783554, 138.281623, 'Oi River, Taihei Bridge', 'Yaizu'],
  ['river', 'sabou-nakaozawa', 35.14385, 138.370456, 'Nakaozawa dam', 'Shizuoka'],
  ['river', 'sabou-okunosawa', 35.231583, 138.341742, 'Okunosawa dam', 'Shizuoka'],
  ['river', 'sabou-magosajima', 35.265278, 138.329167, 'Magosajima dam', 'Shizuoka'],
  ['river', 'sabou-biwamizusawa', 35.147461, 138.360914, 'Biwamizusawa dam', 'Shizuoka'],
  ['river', 'sabou-toiguchisawa', 35.149417, 138.361194, 'Toiguchisawa dam', 'Shizuoka'],
  ['river', 'sabou-suginokisawa', 35.210833, 138.37225, 'Suginokisawa dam', 'Shizuoka'],
  ['river', 'sabou-uranosawa', 35.282596, 138.333041, 'Uranosawa dam', 'Shizuoka'],
  ['river', 'sabou-yaesawagawa', 35.130988, 138.373536, 'Yaesawa dam', 'Shizuoka'],
  ['numazu', '147', 34.883022, 138.948625, 'Nagano dam No. 3', 'Izu'],
  ['numazu', '148', 34.87694, 138.929088, 'Iwao dam', 'Izu'],
  ['numazu', '149', 34.870801, 138.900404, 'Nekko dam No. 4', 'Izu'],
  ['numazu', '150', 34.954126, 138.913177, 'Fukasawa dam', 'Izu'],
  ['numazu', '151', 34.915285, 139.007199, 'Sugehiki River', 'Izu'],
  ['numazu', '302', 35.179139, 139.013522, 'National Route 1, Ibaragadaira', 'Kannami'],
  ['numazu', '1222', 35.111347, 138.890847, 'Kise River below the Shinden weir', 'Shimizu'],
  ['numazu', '1223', 35.115389, 138.886622, 'Kise River, Tokaido Line bridge', 'Nagaizumi'],
  ['numazu', '1273', 35.082111, 138.907444, 'Kano River, Ejiri sluice', 'Shimizu'],
  ['numazu', '1274', 35.095, 138.859639, 'Kano River, Ichiba sluice', 'Numazu'],
];

/** The cameras, before the freshness check. Exported for tests. */
export function shizuokaCameras(): CctvCamera[] {
  return CAMERAS.map(([office, picture, lat, lng, name, city]) => {
    const [source, folder, page] = OFFICES[office];
    return {
      id: `jp-shizuoka-${office}-${picture}`,
      lat,
      lng,
      name,
      city,
      country: 'Japan',
      feed_url: `${SITE}${folder}${picture}.jpg`,
      external_url: SITE + page,
      source,
    };
  });
}

export const fetchShizuokaCameras = cachedSource('shizuoka', async (): Promise<CctvCamera[]> => {
  const listed = shizuokaCameras();
  const cams = await currentOnly(listed, Date.now(), CHECK_BUDGET_MS, { staleMs: STALE_MS, cards: CARDS });
  console.log(`[OSIRIS] Shizuoka — MLIT Chubu: ${cams.length} current of ${listed.length}`);
  return cams;
});
