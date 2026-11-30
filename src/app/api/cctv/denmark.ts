import { cachedSource } from '@/lib/sourceCache';
import { currentOnly } from './queensland';
import type { CctvCamera } from './types';

/**
 * OSIRIS — Danish cameras: the Øresund Bridge, harbours, coast and an airfield
 *
 * The Danish Road Directorate removed its public road cameras, citing IT
 * security, so there is no national feed. These are the cameras that
 * harbours, the Øresund Bridge, By & Havn, two lighthouses and a flying club
 * show on their own pages, each one opened from another site and seen working
 * on 30 November 2026.
 *
 * Left out: cameras whose operator keeps them to its own site (Anholt, Nivå,
 * Rungsted, Skive, Møns Klint) or reserves its pictures (TV 2/Bornholm), ones
 * aboard ferries, ones reached by a bare address or with a password, ones that
 * have stopped, and the bridge's east camera, which refuses the query string the
 * viewer adds to refresh a picture. No position is published, so each is placed
 * at the harbour basin, building or bridge its operator names. Suggested by
 * morein1 (issue 522).
 */

/** id, lat, lng, name, city, picture or player, operator's page, operator */
type Row = [string, number, number, string, string, string, string, string];

const HIRTSHALS_PAGE = 'https://portofhirtshals.dk/da/aktuelt/webcams/';
const KONGSTED_PAGE = 'https://flyveklubben.dk/webcam/';
const SPODSBJERG_PAGE = 'https://spodsbjerghavn.dk/webcam/webcams.aspx';

const juelsminde = (n: number, lat: number, lng: number, name: string, file: string, page: string): Row => [
  `juelsminde-${n}`, lat, lng, `Juelsminde, ${name}`, 'Juelsminde',
  `https://juelsmindehavn.dk/kamera/${file}.jpg`, `https://juelsmindehavn.dk/webcams/webcam-${n}-${page}.aspx`, 'Juelsminde Havn & Marina',
];

const STILLS: Row[] = [
  ['oresund-west', 55.5745, 12.8304, 'Øresund Bridge, pylon camera looking west', 'Øresund Bridge', 'https://www.oresundsbron.com/cams/pylonwest', 'https://www.oresundsbron.com/da/trafikinformation', 'Øresundsbron'],
  ['hirtshals-north', 57.5943, 9.9628, 'Port of Hirtshals, looking north', 'Hirtshals', 'https://data.portofhirtshals.dk/webcam/webcam.aspx?imgno=2', HIRTSHALS_PAGE, 'Port of Hirtshals'],
  ['hirtshals-east', 57.5941, 9.9632, 'Port of Hirtshals, looking east', 'Hirtshals', 'https://data.portofhirtshals.dk/webcam/webcam.aspx?imgno=1', HIRTSHALS_PAGE, 'Port of Hirtshals'],
  juelsminde(1, 55.7162, 10.0131, 'Ny Marina', 'Juelsmindemarina', 'juelsminde-marine'),
  juelsminde(2, 55.7149, 10.0168, 'Gammel Havn entrance', 'Juelsmindegammelhavnind', 'gammel-havn-indsejlingen'),
  juelsminde(3, 55.7161, 10.0182, 'Østhavn 1', 'Oesterhavnen1', '%C3%B8sthavn-1'),
  juelsminde(4, 55.7164, 10.0186, 'Østhavn 2', 'Oesterhavnen2', '%C3%B8sthavn-2'),
  juelsminde(5, 55.7146, 10.0163, 'Gammel Havn', 'Juelsmindegammelhavn2', 'gammel-havn'),
  juelsminde(6, 55.7159, 10.0138, 'Ny Marina south-east', 'Juelsmindemarinasydost', 'juelsminde-marina-sydoest'),
  juelsminde(7, 55.7166, 10.0134, 'Ny Marina north', 'Juelsmindemarinanord', 'juelsminde-marina-nord'),
  juelsminde(8, 55.7171, 10.0085, 'Sandbjerg Marina', 'sandbjergmarina', 'sandbjerg-marina'),
  juelsminde(9, 55.7156, 10.0157, 'Pier 14', 'Bro14', 'bro14'),
  juelsminde(10, 55.7144, 10.0151, 'motorhome park', 'autocamper', 'autocamperpladsen'),
  ['kongsted-north', 55.2513, 12.0592, 'Kongsted Airfield (EKKS), looking north', 'Rønnede', 'https://cam10.ekks.dk/snap.jpeg', KONGSTED_PAGE, 'Øst-Sjællands Flyveklub'],
  ['kongsted-east', 55.2511, 12.0595, 'Kongsted Airfield (EKKS), looking east', 'Rønnede', 'https://cam11.ekks.dk/snap.jpeg', KONGSTED_PAGE, 'Øst-Sjællands Flyveklub'],
];

const ipcamlive = (alias: string) => `https://www.ipcamlive.com/player/player.php?alias=${alias}&autoplay=1&mute=1`;
const youtube = (id: string) => `https://www.youtube.com/embed/${id}?autoplay=1&mute=1&rel=0`;

const LIVE: Row[] = [
  ['skagen-havn', 57.7169, 10.5947, 'Port of Skagen', 'Skagen', 'https://v.angelcam.com/iframe?v=ger2kj6brm&autoplay=1', 'https://www.skagenhavn.dk/dk/havneudvidelsen/webcam', 'Skagen Havn'],
  ['lynetteholm', 55.7048, 12.6316, 'Lynetteholm construction site', 'Copenhagen', ipcamlive('637257d5ebbe7'), 'https://byoghavn.dk/lynetteholm/anlaegsarbejdet/', 'By & Havn'],
  ['marselisborg', 56.1383, 10.2152, 'Marselisborg Harbour', 'Aarhus', youtube('A0PygHPx6mA'), 'https://www.marselisborghavn.dk/en/livestream/', 'Marselisborg Havn'],
  ['koge-marina', 55.4694, 12.1978, 'Køge Marina', 'Køge', ipcamlive('5ad4c210f1dee'), 'https://www.koegemarina.dk/cms/?cmsid=589&pageid=19447', 'Køge Marina'],
  ['hundested', 55.965, 11.8448, 'Hundested Harbour', 'Hundested', ipcamlive('5eabcbad22d0a'), 'https://hundestedhavn.dk/webcamdk/', 'Hundested Havn'],
  ['spodsbjerg-east', 54.933, 10.8332, 'Spodsbjerg Harbour, looking east', 'Spodsbjerg', youtube('6qf7ufSRWCo'), SPODSBJERG_PAGE, 'Spodsbjerg Turistbådehavn'],
  ['spodsbjerg-south', 54.9328, 10.833, 'Spodsbjerg Harbour, looking south', 'Spodsbjerg', youtube('lxwk6CTEHZQ'), SPODSBJERG_PAGE, 'Spodsbjerg Turistbådehavn'],
  ['gyldendal', 56.5799, 8.7098, 'Gyldendal Harbour', 'Spøttrup', ipcamlive('gyldendalhavn'), 'https://gyldendalhavn.dk/webcam/', 'Gyldendal Havn'],
  ['sletterhage', 56.0951, 10.5129, 'Sletterhage Lighthouse', 'Helgenæs', ipcamlive('sletterhagefyr'), 'https://www.sletterhagefyr.dk/', 'Sletterhage Fyrs Venner'],
  ['lyngvig', 56.0497, 8.1036, 'Lyngvig Lighthouse', 'Hvide Sande', youtube('5Z6Nhw6USVw'), 'https://ringkobingfjordmuseer.dk/museer/lyngvig-fyr/', 'Ringkøbing Fjord Museer'],
];

const camera = ([id, lat, lng, name, city, , external_url, source]: Row): CctvCamera =>
  ({ id: `dk-${id}`, lat, lng, name, city, country: 'Denmark', external_url, source });

export const DENMARK_STILLS: CctvCamera[] = STILLS.map(row => ({ ...camera(row), feed_url: row[5] }));
export const DENMARK_LIVE: CctvCamera[] = LIVE.map(row => ({ ...camera(row), stream_url: row[5], stream_type: 'iframe' }));

/** Juelsminde's server dates its pictures; the others do not, or refuse a HEAD request, and are not checked. */
const isDated = (c: CctvCamera) => c.source === 'Juelsminde Havn & Marina';

export const fetchDenmarkCameras = cachedSource('denmark', async (): Promise<CctvCamera[]> => {
  const dated = await currentOnly(DENMARK_STILLS.filter(isDated));
  const cams = [...DENMARK_LIVE, ...DENMARK_STILLS.filter(c => !isDated(c)), ...dated];
  console.log(`[OSIRIS] Denmark cameras: ${cams.length} of ${DENMARK_LIVE.length + DENMARK_STILLS.length}`);
  return cams;
});
