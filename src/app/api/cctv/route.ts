import { NextResponse } from 'next/server';
import { stealthFetch } from '@/lib/stealthFetch';
import { cachedSource, isStale, peekSource, seedSource } from '@/lib/sourceCache';
import { buildPayload, clearPayload, getPayload, readSnapshot, writeSnapshot, type Payload, type RegionCameras } from '@/lib/cctv-snapshot';
import { createPool } from '@/lib/fetch-pool';
import { inBox, parseBox } from '@/lib/cutout';

export const maxDuration = 60;
import { fetchAsfinagCameras } from './asfinag';
import { fetchNetherlandsCameras } from './netherlands';
import { fetchBulgariaCameras } from './bulgaria';
import { fetchGreeceCameras } from './greece';
import { fetchSerbiaCameras } from './serbia';
import { fetchMacedoniaCameras } from './macedonia';
import { fetchTurkeyCameras } from './turkey';
import { fetchRomaniaCameras } from './romania';
import { fetchAustraliaCameras } from './australia';
import { fetchItalyCameras } from './italy';
import { fetchCzechiaCameras } from './czechia';
import { fetchSlovakiaCameras } from './slovakia';
import { fetchGermanyCameras } from './germany';
import { fetchFranceCameras } from './france';
import { fetchSpainCameras } from './spain';
import { fetchPolandCameras } from './poland';
import { fetchJapanCameras } from './japan';
import { fetchSwitzerlandCameras } from './switzerland';
import { fetchFinlandCameras } from './finland';
import { fetchSwedenCameras } from './sweden';
import { fetchHongKongCameras } from './hongkong';
import { fetchSingaporeCameras } from './singapore';
import { fetchJapanRiverCameras } from './japan-rivers';
import { fetchUtahCameras } from './utah';
import { fetchIcelandCameras } from './iceland';
import { fetchTaiwanCameras } from './taiwan';
import { fetchThailandCameras } from './thailand';
import { fetchAsiaLiveCameras } from './asia-live';
import { fetchNewZealandCameras } from './newzealand';
import { fetchLithuaniaCameras } from './lithuania';
import { fetchEdmontonCameras } from './edmonton';
import { fetchOntarioCameras } from './ontario';
import { fetchAlbertaCameras } from './alberta';
import { fetchOregonCameras } from './oregon';
import { fetchMichiganCameras } from './michigan';
import { fetchIndianaCameras } from './indiana';
import { fetchIowaCameras } from './iowa';
import { fetchCaltransCameras } from './caltrans';
import { fetchNevadaCameras } from './nevada';
import { fetchLouisianaCameras } from './louisiana';
import { fetchFloridaCameras } from './florida';
import { fetchGeorgiaCameras } from './georgia';
import { fetchSouthCarolinaCameras } from './southcarolina';
import { fetchNorthCarolinaCameras } from './northcarolina';
import { fetchArizonaCameras } from './arizona';
import { fetchIdahoCameras } from './idaho';
import { fetchMarylandCameras } from './maryland';
import { fetchTexasCameras } from './texas';
import { fetchDelawareCameras } from './delaware';
import { fetchVirginiaCameras } from './virginia';
import { fetchBasqueCameras } from './basque';
import { fetchEastAsiaCameras, fetchSeAsiaCameras, fetchWestAsiaCameras } from './opencctv';
import { fetchQueenslandCameras } from './queensland';
import { fetchCanada511Cameras } from './canada511';
import { fetchAlaskaCameras } from './alaska';
import { fetchMinnesotaCameras, fetchColoradoCameras, fetchNewYorkCameras } from './cars511x';
import { fetchNebraskaCameras, fetchKansasCameras, fetchIrelandCameras } from './cars-graphql';
import { fetchNewEnglandCameras } from './newengland';
import { fetchPennsylvaniaCameras } from './pennsylvania';
import { fetchConnecticutCameras } from './connecticut';
import { fetchMissouriCameras } from './missouri';
import { fetchAustinCameras } from './austin';
import { fetchCalgaryCameras } from './calgary';
import { fetchEstoniaCameras } from './estonia';
import { fetchWsdotCameras } from './wsdot';
import { fetchAlabamaCameras } from './alabama';
import { fetchSouthDakotaCameras, fetchMontanaCameras } from './iteris-atis';
import { fetchMadridCameras } from './madrid';
import { fetchLuxembourgCameras } from './luxembourg';
import { fetchLexingtonCameras } from './lexington';
import { fetchMississippiCameras } from './mississippi';
import { fetchWestVirginiaCameras } from './west-virginia';
import { fetchYorkRegionCameras } from './york-region';
import { fetchWisconsinCameras } from './wisconsin';
import { fetchOhioCameras } from './ohio';
import { fetchNewMexicoCameras } from './new-mexico';
import { fetchArlingtonCameras } from './arlington';
import { fetchNewJerseyCameras } from './new-jersey';
import { fetchScotlandCameras } from './scotland';
import { fetchSouthAfricaCameras } from './south-africa';
import { fetchJapanRoadCameras } from './japan-roads';
import { fetchUsgsRiverCameras } from './usgs-rivers';
import { fetchUsgsVolcanoCameras } from './usgs-volcanoes';
import { fetchSeattleCameras } from './seattle';
import { fetchKingCountyCameras } from './king-county';
import { fetchNorthDakotaCameras } from './north-dakota';
import { fetchLawrenceCameras } from './lawrence';
import { fetchBeaufortCameras } from './beaufort';
import { fetchSeoulCameras } from './seoul';
import { fetchDaeguCameras } from './daegu';
import { fetchSemarangCameras } from './semarang';
import { fetchTallinnCameras } from './tallinn';
import { fetchAndorraCameras } from './andorra';
import { fetchDwdCameras } from './dwd';
import { fetchDenmarkCameras } from './denmark';
import { fetchNorwayCameras } from './norway';
import { fetchBudapestCameras } from './budapest';
import { fetchBosniaCameras } from './bosnia';
import { fetchDurhamCameras } from './durham';
import { fetchAlertCaliforniaCameras } from './alertcalifornia';
import { fetchNorthEastCameras } from './northeast';
import { mapTflJamCams } from './tfl';
import { fetchPuertoRicoCameras } from './puertorico';
import { fetchKoelnCameras } from './koeln';
import { fetchBrnoCameras } from './brno';
import { fetchGenevaCameras } from './geneva';
import { fetchCroatiaCameras } from './croatia';
import { fetchMacauCameras } from './macau';
import { fetchHvoCameras } from './hvo';
import { fetchIngvCameras } from './ingv';
import { fetchChungjuCameras } from './chungju';
import { fetchAnsanCameras } from './ansan';
import { fetchYogyakartaCameras } from './yogyakarta';
import { fetchBusanCameras } from './busan';
import { fetchAsanCameras } from './asan';
import { fetchGeojeCameras } from './geoje';
import { fetchJecheonCameras, fetchYeosuCameras } from './itcous';
import { fetchChileCameras } from './chile';
import { fetchCorrioCameras } from './corrio';
import { fetchSejongCameras } from './sejong';
import { fetchMagelangCameras } from './magelang';
import { fetchMeteoSwissCameras } from './meteoswiss';
import { fetchGlerlCameras } from './glerl';
import { fetchNpsCameras } from './nps';
import { fetchEsoCameras } from './eso';
import { fetchNpsParkCameras } from './nps-parks';
import { fetchJapanParkCameras } from './japan-parks';
import { fetchShizuokaCameras } from './shizuoka';
import { fetchMackinacCameras } from './mackinac';
import { fetchWellingtonCameras } from './wellington';
import { fetchToprCameras } from './topr';
import { fetchChmiCameras } from './chmi';
import { fetchTaiwanRiverCameras } from './taiwan-rivers';
import { fetchRedmondCameras } from './redmond';
import { fetchSurreyCameras } from './surrey';
import { fetchVancouverCameras } from './vancouver';
import { fetchBrisbaneFloodCameras } from './brisbane-floods';
import { fetchEssexCameras } from './essex';
import { fetchCumbriaCameras } from './cumbria';
import { fetchNorthYorkshireCameras } from './north-yorkshire';
import { fetchEileanSiarCameras } from './eilean-siar';
import { fetchQueenslandCouncilCameras } from './queensland-councils';
import {
  fetchBellingenCameras, fetchDupageCameras, fetchHiroshimaCameras, fetchLovelandCameras, fetchMunakataCameras, fetchSpokaneCountyCameras,
} from './map-layer-cameras';
import { fetchTweedCameras } from './tweed';
import { fetchHamamatsuCameras } from './hamamatsu';
import { fetchPortHoustonCameras } from './port-houston';
import { fetchIdahoViewCameras } from './idaho-views';
import { fetchHorizonsCameras } from './horizons';
import {
  fetchLatamLiveCameras,
  fetchAfricaLiveCameras,
  fetchEuropeLiveCameras,
} from './world-live';
import {
  fetchNlPublicWebcams,
  fetchEuropePublicWebcams,
  fetchAmericasPublicWebcams,
  fetchRestPublicWebcams,
} from './public-webcams';

/**
 * OSIRIS — Worldwide CCTV Camera API v2
 * Viewport-aware: pass ?region=xx to load cameras for specific regions
 * Supports: uk, us-east, us-west, us-central, canada, europe, asia
 * Or pass ?lat=x&lng=y&radius=5 for proximity-based loading
 */

// ═══ CAMERA SOURCE DEFINITIONS ═══

// ── UK: Transport for London JamCams (~900) ──
async function fetchTfLCameras(): Promise<any[]> {
  try {
    const res = await stealthFetch('https://api.tfl.gov.uk/Place/Type/JamCam', { signal: AbortSignal.timeout(12000) });
    if (!res.ok) return [];
    // TfL's video clip to play, its still to show and analyse; see ./tfl.
    return mapTflJamCams(await res.json());
  } catch (e) { return []; }
}

// ── US-WEST: WSDOT Washington State (~1,700) ──
/* The file WSDOT's own travel map reads; see ./wsdot. The one this used to
   read, data.wsdot.wa.gov/log/public/cameras.json, now answers 404. */
async function fetchWSDOTCameras(): Promise<any[]> {
  try {
    return await fetchWsdotCameras();
  } catch (e) {
    console.warn('[OSIRIS] WSDOT cameras failed — absent from this refresh:', e instanceof Error ? e.message : e);
    return [];
  }
}

/**
 * One sub-source of a multi-source region, fetched with a single retry.
 *
 * These blocks swallowed every failure. A region returns whatever it managed
 * to collect, and sourceCache stores a non-empty result as a success — so one
 * blip on one source cached the region without it for the full TTL, with
 * nothing in the log to say which one went missing. Quebec disappeared from
 * Canada that way for half an hour while its own endpoint was answering in
 * 300ms. The retry catches the blip; the warning means a real outage is
 * visible instead of silent.
 */
async function subSource(label: string, url: string, timeoutMs: number) {
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await stealthFetch(url, { signal: AbortSignal.timeout(timeoutMs) });
      if (res.ok) return await res.json();
      /* A 4xx is a decision, not a blip: a retired endpoint answers 404 just
         as fast the second time. Retrying them only spent the region's budget
         — Montreal (403) and Alberta (400) between them pushed Canada past
         12s, so the whole country came back empty on a cold cache. */
      if (res.status >= 400 && res.status < 500) {
        console.warn(`[OSIRIS] ${label} returned ${res.status} — absent from this refresh, not retried`);
        return null;
      }
      if (attempt === 2) console.warn(`[OSIRIS] ${label} returned ${res.status} — absent from this refresh`);
    } catch (e) {
      if (attempt === 2) console.warn(`[OSIRIS] ${label} failed — absent from this refresh:`, e instanceof Error ? e.message : e);
    }
  }
  return null;
}

// ── CANADA: Ottawa, Toronto, Montreal, Quebec ──
async function fetchCanadaCameras(): Promise<any[]> {
  const cams: any[] = [];

  /* All seven run at once. Awaited one after another their timeouts summed
     to well over the 12s the route allows a region, so Canada kept coming
     back empty and only filled in on a later poll — the whole country
     looked like it was failing to load. They share nothing, so there was
     never a reason to queue them. */
  const [ottawa, quebec, ontario, alberta, toronto, drivebc] = await Promise.all([
    subSource('City of Ottawa', 'https://traffic.ottawa.ca/beta/camera_list', 12000),
    subSource('Quebec 511', 'https://ws.mapserver.transports.gouv.qc.ca/swtq?service=wfs&version=2.0.0&request=getfeature&typename=ms:infos_cameras&outfile=Camera&srsname=EPSG:4326&outputformat=geojson', 10000),
    /* Ontario and Alberta page through their 511 sites' own camera lists and
       keep their last good index when a refresh fails; see ./ontario. */
    fetchOntarioCameras(),
    fetchAlbertaCameras(),
    subSource('City of Toronto', 'https://ckan0.cf.opendata.inter.prod-toronto.ca/dataset/a3309088-5fd4-4d34-8297-77c8301840ac/resource/4a568300-c7f8-496d-b150-dff6f5dc6d4f/download/traffic-camera-list-4326.geojson', 10000),
    /* www and the trailing slash both matter: the bare host redirects to
       www without the slash, and that answers 404. */
    subSource('DriveBC', 'https://www.drivebc.ca/api/webcams/', 10000),
  ]);


  // Ottawa Municipal Cameras (Comprehensive)
  {
    const data = ottawa;
    if (data) {
      for (const cam of (data || [])) {
        if (!cam.latitude || !cam.longitude) continue;
        cams.push({
          id: `ottawa-muni-${cam.id}`, lat: cam.latitude, lng: cam.longitude,
          name: cam.description || 'Ottawa Traffic Camera', city: 'Ottawa', country: 'Canada',
          feed_url: `https://traffic.ottawa.ca/map/camera?id=${cam.number || cam.id}`, source: 'City of Ottawa',
        });
      }
    }
  }

  // Quebec 511 (Comprehensive - covers Montreal, Quebec City, highways)
  {
    const data = quebec;
    if (data) {
      for (const feature of (data.features || [])) {
        const coords = feature.geometry?.coordinates;
        const p = feature.properties;
        if (!coords || !p || !p.IDEcamera) continue;
        
        cams.push({
          id: `quebec511-${p.IDEcamera}`, lat: coords[1], lng: coords[0],
          name: p.DescriptionLocalisationEn || p.DescriptionLocalisationFr || 'Quebec 511 Camera', city: p.NomRegionDiffusion || 'Quebec', country: 'Canada',
          stream_url: p.URL_FLUX_DONNEE ? p.URL_FLUX_DONNEE.replace('FenetreVideo.html', 'camera.ashx') + '&format=mp4' : `https://www.quebec511.info/Carte/Fenetres/camera.ashx?id=${p.IDEcamera}&format=mp4`,
          stream_type: 'mp4',
          source: 'Quebec 511',
        });
      }
    }
  }

  /* Ontario 511 (MTO highway cameras) and Alberta 511.
     Ville de Montréal's own feed used to sit here too. The city has retired
     it: the address redirects to Québec 511, whose cameras above cover
     Montréal, and the pictures it served stopped updating. */
  cams.push(...ontario, ...alberta);

  // Toronto Open Data Municipal Traffic Cameras
  {
    const data = toronto;
    if (data) {
      for (const feature of (data.features || [])) {
        let coords = feature.geometry?.coordinates;
        if (Array.isArray(coords) && Array.isArray(coords[0])) coords = coords[0];
        const p = feature.properties;
        if (!coords || !p || !p.IMAGEURL) continue;
        cams.push({
          id: `tor-open-${p.REC_ID}`, lat: coords[1], lng: coords[0],
          name: `${p.MAINROAD} / ${p.CROSSROAD}`, city: 'Toronto', country: 'Canada',
          feed_url: p.IMAGEURL, source: 'City of Toronto',
        });
      }
    }
  }

  // British Columbia HighwayCams (Live JSON API)
  {
    const data = drivebc;
    if (data) {
      for (const cam of (data || [])) {
        if (!cam.location?.coordinates || !cam.links?.imageDisplay) continue;
        const [lng, lat] = cam.location.coordinates;
        cams.push({
          id: `bc-cam-${cam.id}`, lat, lng,
          name: cam.name || cam.caption || 'BC Highway Camera', city: 'British Columbia', country: 'Canada',
          feed_url: `https://www.drivebc.ca${cam.links.imageDisplay}`, source: 'DriveBC',
        });
      }
    }
  }

  return cams.filter((c: any) => c.lat && c.lng);
}

// ── US-CENTRAL: Chicago, Houston, Dallas, Denver ──
async function fetchUSCentralCameras(): Promise<any[]> {
  const cams: any[] = [];
  // Illinois DOT
  {
    const data = await subSource('IDOT', 'https://www.travelmidwest.com/lmiga/cameraReport.json', 8000);
    if (data) {
      /* travelmidwest answers 200 with {updatedMessage, noDataMessage} and no
         cameras at all — an object, not the array this assumed. That threw a
         TypeError the old silent catch quietly absorbed; now it would take
         us-central down with it, so the shape is checked. */
      const rows = Array.isArray(data?.cameraReports) ? data.cameraReports : Array.isArray(data) ? data : [];
      for (const cam of rows.slice(0, 800)) {
        if (!cam.latitude || !cam.longitude) continue;
        cams.push({
          id: `ildot-${cams.length}`, lat: cam.latitude, lng: cam.longitude,
          name: cam.cameraName || cam.description || 'IDOT Camera', city: 'Illinois', country: 'US',
          feed_url: cam.imageUrl || cam.url || '', source: 'IDOT',
        });
      }
    }
  }

  return cams.filter((c: any) => c.lat && c.lng);
}

// ── US-EAST: OH, DC, Florida, Georgia ──
async function fetchUSEastCameras(): Promise<any[]> {
  const cams: any[] = [];

  // Butler County, OH (from redhunt45 fork)
  cams.push(
    {
      id: 'butler-oh-hamilton', lat: 39.3988617, lng: -84.5595353,
      name: 'Hamilton, OH', city: 'Hamilton', country: 'US',
      feed_url: 'https://gsccam.butlersheriff.org/axis-cgi/jpg/image.cgi',
      external_url: 'https://gsccam.butlersheriff.org/camera/index.html#/video',
      source: 'Butler County, OH',
    },
    {
      id: 'butler-oh-129-747', lat: 39.381435, lng: -84.438423,
      name: 'OH-129 at 747', city: 'Butler County', country: 'US',
      feed_url: 'https://towercam.butlersheriff.org/axis-cgi/jpg/image.cgi',
      external_url: 'https://towercam.butlersheriff.org/aca/index.html#view',
      source: 'Butler County, OH',
    },
  );

  // Cincinnati, OH (from redhunt45 fork)
  cams.push(
    {
      id: 'cincinnati-cincyvision-yt', lat: 39.089101, lng: -84.527943,
      name: 'CincyVision YT', city: 'Cincinnati', country: 'US',
      external_url: 'https://www.youtube.com/@AaronPreslin/live',
      source: 'Cincinnati, OH',
    },
    {
      id: 'cincinnati-covington-earthcam', lat: 39.090510, lng: -84.510413,
      name: 'Cincinnati-Covington EarthCam', city: 'Covington', country: 'US',
      external_url: 'https://www.earthcam.com/usa/kentucky/covington/?cam=covington',
      source: 'Cincinnati, OH',
    },
  );
  /* Florida used to be fetched here from fl511.com/api/v2/cameras. That
     endpoint has returned 404 for some time — and because the block tested
     `res.ok` before doing anything, it failed without even reaching a catch.
     ./florida now serves the state from the working IBI index; this is left
     out rather than kept as a source that can only ever contribute nothing. */


  return cams.filter((c: any) => c.lat && c.lng);
}

// ── EUROPE: Netherlands, Germany, France ──
async function fetchEuropeCameras(): Promise<any[]> {
  const cams: any[] = [];

  /* The Netherlands used to be fetched here from opendata.ndw.nu/cameras.json.
     NDW retired that dataset and it 404s; ./netherlands now serves the country
     from the Rijkswaterstaat feed, which is still published. */
  try {
    cams.push(...await fetchNetherlandsCameras());
  } catch (e) {
    console.warn('[OSIRIS] Netherlands cameras failed — absent from this refresh:', e instanceof Error ? e.message : e);
  }

  cams.push(...await fetchAsfinagCameras());

  return cams.filter((c: any) => c.lat && c.lng);
}

// ── ASIA/PACIFIC ──
async function fetchAsiaCameras(): Promise<any[]> {
  const cams: any[] = [];

  // Singapore Live Traffic Images
  cams.push(...await fetchSingaporeCameras());

  return cams;
}


// ── MIDDLE EAST: Israel, Lebanon ──
async function fetchMiddleEastCameras(): Promise<any[]> {
  const cams: any[] = [];
  
  // Israel Curated (Embedded)
  cams.push(
    {
      id: 'il-israel-multicam', lat: 32.0853, lng: 34.7818,
      name: 'Israel Multi-Cam (Live)', city: 'Tel Aviv', country: 'Israel',
      stream_url: 'https://www.youtube.com/embed/gmtlJ_m2r5A?autoplay=1&mute=1',
      stream_type: 'iframe',
      source: 'YouTube Live',
    },
    {
      id: 'il-jerusalem-live', lat: 31.7767, lng: 35.2345,
      name: 'Jerusalem Western Wall', city: 'Jerusalem', country: 'Israel',
      stream_url: 'https://www.youtube.com/embed/77akujLn4k8?autoplay=1&mute=1',
      stream_type: 'iframe',
      source: 'YouTube Live',
    }
  );

  // Lebanon Curated (Embedded)
  cams.push(
    {
      id: 'lb-beirut-skyline', lat: 33.8938, lng: 35.5018,
      name: 'Beirut Skyline Live', city: 'Beirut', country: 'Lebanon',
      stream_url: 'https://www.youtube.com/embed/qJf4NqPKLjI?autoplay=1&mute=1',
      stream_type: 'iframe',
      source: 'YouTube Live',
    },
    {
      id: 'lb-me-multicam', lat: 33.2721, lng: 35.2033,
      name: 'Middle East Multi-Cam (Live)', city: 'Regional', country: 'Middle East',
      stream_url: 'https://www.youtube.com/embed/oxT5R6I0N6E?autoplay=1&mute=1',
      stream_type: 'iframe',
      source: 'YouTube Live',
    }
  );

  return cams;
}

// ═══ REGION MAPPING ═══
/** Camera records are shaped per source; only `source` is read back here. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type RegionFetcher = () => Promise<any[]>;

const RAW_REGION_FETCHERS: Record<string, RegionFetcher> = {
  'middle-east': fetchMiddleEastCameras,
  'uk': fetchTfLCameras,
  'us-west': async () => { const [w, c] = await Promise.all([fetchWSDOTCameras(), fetchCaltransCameras()]); return [...w, ...c]; },
  'us-east': fetchUSEastCameras,
  'us-central': fetchUSCentralCameras,
  'alabama': fetchAlabamaCameras,
  'south-dakota': fetchSouthDakotaCameras,
  'montana': fetchMontanaCameras,
  'lexington': fetchLexingtonCameras,
  'mississippi': fetchMississippiCameras,
  'west-virginia': fetchWestVirginiaCameras,
  'wisconsin': fetchWisconsinCameras,
  'ohio': fetchOhioCameras,
  'new-mexico': fetchNewMexicoCameras,
  'arlington': fetchArlingtonCameras,
  /* The city's own live cameras, and the county's and Kirkland's beside it;
     WSDOT's, which the same layers repeat, come with 'us-west'. */
  'seattle': fetchSeattleCameras,
  'king-county': fetchKingCountyCameras,
  'north-dakota': fetchNorthDakotaCameras,
  'lawrence': fetchLawrenceCameras,
  'beaufort': fetchBeaufortCameras,
  /* The US Geological Survey's river and volcano cameras. */
  'usgs-rivers': fetchUsgsRiverCameras,
  'usgs-volcanoes': fetchUsgsVolcanoCameras,
  'ireland': fetchIrelandCameras,
  'scotland': fetchScotlandCameras,
  'south-africa': fetchSouthAfricaCameras,
  'canada': fetchCanadaCameras,
  'york-region': fetchYorkRegionCameras,
  /* Manitoba, New Brunswick, Nova Scotia, Newfoundland and Labrador, Yukon,
     Saskatchewan and Prince Edward Island. */
  'canada-511': fetchCanada511Cameras,
  'alaska': fetchAlaskaCameras,
  'calgary': fetchCalgaryCameras,
  'europe': fetchEuropeCameras,
  'netherlands': fetchNetherlandsCameras,
  'asia': fetchAsiaCameras,
  'bulgaria': fetchBulgariaCameras,
  'greece': fetchGreeceCameras,
  'serbia': fetchSerbiaCameras,
  'macedonia': fetchMacedoniaCameras,
  'turkey': fetchTurkeyCameras,
  'romania': fetchRomaniaCameras,
  'australia': fetchAustraliaCameras,
  /* QLDTraffic's traffic and flood cameras. A region of its own, not part of
     'australia', so its picture checks and the NSW feed each get the full budget. */
  'queensland': fetchQueenslandCameras,
  'italy': fetchItalyCameras,
  'czechia': fetchCzechiaCameras,
  'slovakia': fetchSlovakiaCameras,
  'germany': fetchGermanyCameras,
  'france': fetchFranceCameras,
  'spain': fetchSpainCameras,
  'poland': fetchPolandCameras,
  'japan': fetchJapanCameras,
  'japan-rivers': fetchJapanRiverCameras,
  'japan-roads': fetchJapanRoadCameras,
  'seoul': fetchSeoulCameras,
  'daegu': fetchDaeguCameras,
  'semarang': fetchSemarangCameras,
  'switzerland': fetchSwitzerlandCameras,
  'finland': fetchFinlandCameras,
  'sweden': fetchSwedenCameras,
  'hongkong': fetchHongKongCameras,
  'utah': fetchUtahCameras,
  'iceland': fetchIcelandCameras,
  'taiwan': fetchTaiwanCameras,
  'thailand': fetchThailandCameras,
  'asia-live': fetchAsiaLiveCameras,
  'newzealand': fetchNewZealandCameras,
  /* Horizons Regional Council's river and coast cameras; NZTA's are the roads. */
  'horizons': fetchHorizonsCameras,
  'lithuania': fetchLithuaniaCameras,
  'estonia': fetchEstoniaCameras,
  'tallinn': fetchTallinnCameras,
  'edmonton': fetchEdmontonCameras,
  'oregon': fetchOregonCameras,
  'michigan': fetchMichiganCameras,
  'indiana': fetchIndianaCameras,
  'iowa': fetchIowaCameras,
  'nevada': fetchNevadaCameras,
  'louisiana': fetchLouisianaCameras,
  'florida': fetchFloridaCameras,
  'georgia': fetchGeorgiaCameras,
  'southcarolina': fetchSouthCarolinaCameras,
  'northcarolina': fetchNorthCarolinaCameras,
  'arizona': fetchArizonaCameras,
  'idaho': fetchIdahoCameras,
  'maryland': fetchMarylandCameras,
  'texas': fetchTexasCameras,
  'delaware': fetchDelawareCameras,
  'virginia': fetchVirginiaCameras,
  /* MnDOT and CDOT, from their new 511 sites' camera files. */
  'minnesota': fetchMinnesotaCameras,
  'colorado': fetchColoradoCameras,
  'new-york': fetchNewYorkCameras,
  /* The NJ Turnpike Authority's Turnpike and Garden State Parkway cameras. */
  'new-jersey': fetchNewJerseyCameras,
  'nebraska': fetchNebraskaCameras,
  'kansas': fetchKansasCameras,
  /* Vermont, New Hampshire and Maine. */
  'new-england': fetchNewEnglandCameras,
  'pennsylvania': fetchPennsylvaniaCameras,
  'connecticut': fetchConnecticutCameras,
  'missouri': fetchMissouriCameras,
  'austin': fetchAustinCameras,
  'basque': fetchBasqueCameras,
  /* The city's own traffic cameras; the DGT feed behind 'spain' covers the national roads. */
  'madrid': fetchMadridCameras,
  'luxembourg': fetchLuxembourgCameras,
  'andorra': fetchAndorraCameras,
  /* The weather service's cameras; 'germany' has the country's broadcast ones. */
  'dwd': fetchDwdCameras,
  'denmark': fetchDenmarkCameras,
  /* Statens vegvesen's road cameras; Budapest Közút's city cameras; BIHAMK's
     road and border cameras. */
  'norway': fetchNorwayCameras,
  'budapest': fetchBudapestCameras,
  'bosnia': fetchBosniaCameras,
  /* Durham Region's intersection cameras (Ontario); ALERTCalifornia's wildfire
     cameras on California's lookouts and ridgetops. */
  'durham': fetchDurhamCameras,
  'alertcalifornia': fetchAlertCaliforniaCameras,
  /* Tyne and Wear UTMC's junction cameras (North East England); Puerto Rico's
     highway authority; Cologne's and Brno's traffic control centres; the
     canton of Geneva's motorway cameras. */
  'northeast-england': fetchNorthEastCameras,
  'puerto-rico': fetchPuertoRicoCameras,
  'koeln': fetchKoelnCameras,
  'brno': fetchBrnoCameras,
  'geneva': fetchGenevaCameras,
  /* Croatia's motorway cameras: Hrvatske autoceste and the Bina-Istra
     concession, from HAC's LiveTrafficHR map. */
  'croatia': fetchCroatiaCameras,
  /* Macau's transport bureau (DSAT): live traffic cameras placed from the
     streets their names give. */
  'macau': fetchMacauCameras,
  /* Volcano observatories: USGS HVO's 4K webcams on Kīlauea and Mauna Loa;
     INGV's live Etna and Aeolian Islands channels. */
  'hvo': fetchHvoCameras,
  'ingv': fetchIngvCameras,
  /* Live HD traffic cameras of Chungju's and Ansan's traffic information
     centres (South Korea) and of the city of Yogyakarta (Indonesia). */
  'chungju': fetchChungjuCameras,
  'ansan': fetchAnsanCameras,
  'yogyakarta': fetchYogyakartaCameras,
  /* Live traffic cameras of Busan's and Asan's traffic information centres
     (South Korea), of mixed quality. */
  'busan': fetchBusanCameras,
  'asan': fetchAsanCameras,
  /* Live traffic cameras of Geoje, Yeosu and Jecheon (South Korea), Geoje's
     and Jecheon's all HD; the Chilean civil aviation authority's aerodrome
     cameras. */
  'geoje': fetchGeojeCameras,
  'yeosu': fetchYeosuCameras,
  'jecheon': fetchJecheonCameras,
  'chile': fetchChileCameras,
  /* COR.Rio: the city of Rio de Janeiro's own traffic cameras, streamed over
     WebRTC (WHEP) through /api/cctv/corrio. */
  'corrio': fetchCorrioCameras,
  /* Live traffic cameras of Sejong's smart city platform (South Korea), most
     of them HD, and of the city of Magelang (Indonesia). */
  'sejong': fetchSejongCameras,
  'magelang': fetchMagelangCameras,
  /* Weather and observatory webcams: MeteoSwiss's 360° panoramas, NOAA's
     Great Lakes webcams, the National Park Service's air quality webcams
     (most of them 4K) and ESO's webcam at Paranal. */
  'meteoswiss': fetchMeteoSwissCameras,
  'glerl': fetchGlerlCameras,
  'nps': fetchNpsCameras,
  'eso': fetchEsoCameras,
  'nps-parks': fetchNpsParkCameras,
  'japan-parks': fetchJapanParkCameras,
  'shizuoka': fetchShizuokaCameras,
  'mackinac': fetchMackinacCameras,
  'wellington': fetchWellingtonCameras,
  'topr': fetchToprCameras,
  'chmi': fetchChmiCameras,
  'taiwan-rivers': fetchTaiwanRiverCameras,
  'redmond': fetchRedmondCameras,
  'surrey': fetchSurreyCameras,
  'vancouver': fetchVancouverCameras,
  'brisbane-floods': fetchBrisbaneFloodCameras,
  'essex': fetchEssexCameras,
  'cumbria': fetchCumbriaCameras,
  'north-yorkshire': fetchNorthYorkshireCameras,
  'eilean-siar': fetchEileanSiarCameras,
  'queensland-councils': fetchQueenslandCouncilCameras,
  'tweed': fetchTweedCameras,
  'bellingen': fetchBellingenCameras,
  'hiroshima': fetchHiroshimaCameras,
  'hamamatsu': fetchHamamatsuCameras,
  'munakata': fetchMunakataCameras,
  'dupage': fetchDupageCameras,
  'loveland': fetchLovelandCameras,
  'spokane-county': fetchSpokaneCountyCameras,
  'port-houston': fetchPortHoustonCameras,
  'idaho-views': fetchIdahoViewCameras,
  'eastasia': fetchEastAsiaCameras,
  'seasia': fetchSeAsiaCameras,
  'westasia': fetchWestAsiaCameras,
  'latam-live': fetchLatamLiveCameras,
  'africa-live': fetchAfricaLiveCameras,
  'europe-live': fetchEuropeLiveCameras,
  /* Webcams their operators broadcast publicly. Registered here
     only — fetchEuropeCameras must not call these too, or every one of them
     lands on the map twice (GET concatenates regions without deduping on id). */
  'public-webcams-nl': fetchNlPublicWebcams,
  'public-webcams-europe': fetchEuropePublicWebcams,
  'public-webcams-americas': fetchAmericasPublicWebcams,
  'public-webcams-rest': fetchRestPublicWebcams,
};

/**
 * Every region is served from the shared source cache.
 *
 * Six of these modules cached themselves and thirty-three did not, which meant
 * a request with no `region` refetched thirty-three upstreams live — several of
 * them megabytes, two of them long dead. Under real traffic that is one
 * outbound fetch storm per visitor. Caching here rather than in each module
 * means a source added later cannot forget to do it.
 */
const REGION_FETCHERS: Record<string, RegionFetcher> = Object.fromEntries(
  Object.entries(RAW_REGION_FETCHERS).map(([region, fetcher]) => [
    region,
    cachedSource(`cctv:${region}`, fetcher),
  ]),
);

/**
 * A region that will not answer must not hold the other forty-seven hostage.
 * The abandoned fetch keeps running inside the cache, so the frame it was
 * fetching lands in time for the next request rather than being thrown away —
 * this drops a slow region from the current response, not from the map.
 */
const REGION_BUDGET_MS = 12_000;
// Florida and Georgia page through thousands of records and take longer on a cold cache.
const PAGED_REGION_BUDGET_MS = 30_000;
/* The regions given PAGED_REGION_BUDGET_MS. Queensland reads the date on each
   of its ~270 pictures to leave stopped cameras out, about 5s on its own and
   past 12s while every region loads at once on a cold start. Japan's river
   cameras are 51 lists, about 13 MB together. Austin, like Queensland, reads
   the date on each of its ~820 pictures. Missouri waits up to 8s on each
   streaming server that does not answer. Madrid reads the date on each of its
   ~360 pictures and Croatia on each of its ~390, and Seattle and Semarang ask
   for each of their ~390 and ~75 playlists. Chungju and Yogyakarta ask for
   each of their ~55 and ~150 playlists, and Ansan reads each of its ~90
   cameras' details before asking for their playlists. Busan and Asan ask for
   each of their ~355 and ~125 playlists, and Geoje and Yeosu for each of
   their ~65 and ~115. Chile reads each of its ~100 cameras' pages, and Sejong
   each of its ~48 cameras' player pages before asking for their playlists;
   Magelang asks for each of its ~50. Japan's park cameras have a page each,
   ~35 in all. Taiwan's highway list sometimes stalls, and is asked for up to
   three times, 8s each. Queensland's councils' ~450 pictures are each asked for. */
const SLOW_REGIONS = new Set(['florida', 'georgia', 'queensland', 'japan-rivers', 'austin', 'missouri', 'madrid', 'seattle', 'semarang', 'croatia', 'chungju', 'ansan', 'yogyakarta', 'busan', 'asan', 'geoje', 'yeosu', 'chile', 'sejong', 'magelang', 'japan-parks', 'taiwan', 'taiwan-rivers', 'surrey', 'queensland-councils']);

/**
 * Regions are fetched a few at a time, not all forty-eight at once.
 *
 * Several regions fan out again to their own sub-sources, so the old
 * all-at-once dispatch opened well over sixty simultaneous connections and
 * the upstreams started failing on connect. Every host that timed out that
 * way answered in under a second when asked on its own, and because a failed
 * region caches empty for a minute, one storm kept the same regions missing
 * from response after response. Queued regions still run; they just wait
 * their turn, and whatever misses the deadline lands in the cache for the
 * next caller.
 */
/**
 * How long a response waits on regions it does not already have.
 *
 * A catalogue that already holds 35,000 cameras must not be held hostage by
 * one upstream that hangs. us-central does exactly that — it burns the full
 * slot budget on every attempt — and waiting on it turned a 0.2s response
 * into a 12s one for every visitor, which is what made the cameras take so
 * long to appear. With cameras already in hand, wait only briefly for the
 * stragglers and let the rest land in the cache for the next caller. With
 * nothing in hand there is nothing to show anyway, so a cold start still
 * waits properly rather than returning an empty map.
 */
const WARM_GRACE_MS = 2_000;

const REGION_CONCURRENCY = 4;
const regionPool = createPool(REGION_CONCURRENCY);

/**
 * Regions whose upstream is timing out or returning empty get a cooldown so
 * they stop burning pool slots every 60 seconds.  The cooldown is lifted once
 * the backoff window expires, letting the next scheduled refresh try again.
 */
const BACKOFF_MS = 5 * 60 * 1000; // 5 minutes
const backedOff = new Map<string, number>();

/**
 * One refresh per region at a time, and never an unbounded slot.
 *
 * A pool slot held by an upstream that never answers is worse than the storm
 * it replaced: four of those and the catalogue stops refreshing entirely. The
 * budget guarantees the slot comes back. The abandoned fetch keeps running
 * inside the source cache, where it costs no slot and still lands for the
 * next caller. Sharing one refresh per region also stops a hundred
 * simultaneous visitors queueing a hundred copies of the same work.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const refreshing = new Map<string, Promise<any[]>>();

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function refreshRegion(region: string): Promise<any[]> {
  /* If this region recently timed out, skip it entirely until the backoff
     window expires.  This stops a down upstream from burning a pool slot
     every 60s and clogging the event loop with 12s waits. */
  const cooldownUntil = backedOff.get(region);
  if (cooldownUntil && Date.now() < cooldownUntil) {
    return Promise.resolve([]);
  }

  const existing = refreshing.get(region);
  if (existing) return existing;

  const started = regionPool.run(async () => {
    const budgetMs = SLOW_REGIONS.has(region) ? PAGED_REGION_BUDGET_MS : REGION_BUDGET_MS;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let timedOut = false;
    try {
      return await Promise.race([
        REGION_FETCHERS[region](),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        new Promise<any[]>(resolve => {
          timer = setTimeout(() => {
            timedOut = true;
            console.warn(`[OSIRIS] cctv:${region} over ${budgetMs}ms — backing off for 300s`);
            backedOff.set(region, Date.now() + BACKOFF_MS);
            resolve([]);
          }, budgetMs);
        }),
      ]);
    } finally {
      clearTimeout(timer);
      /* If the fetch succeeded (did not time out), clear any lingering backoff
         so a recovered upstream is used immediately. */
      if (!timedOut) backedOff.delete(region);
    }
  }).finally(() => { refreshing.delete(region); });

  refreshing.set(region, started);
  return started;
}

const ALL_REGIONS = () => Object.keys(REGION_FETCHERS);

/** Everything currently held, stale included — what gets written to disk. */
function currentRegions(): RegionCameras {
  const regions: RegionCameras = {};
  for (const region of ALL_REGIONS()) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const cameras = peekSource<any>(`cctv:${region}`, true);
    if (cameras?.length) regions[region] = cameras;
  }
  return regions;
}

/** Serialise the whole-world response once, not per request. */
function rebuildPayload(): Payload | undefined {
  const regions = currentRegions();
  const held = Object.keys(regions);
  if (!held.length) return undefined;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const cameras: any[] = [];
  const sources: Record<string, number> = {};
  for (const region of ALL_REGIONS()) {
    for (const camera of regions[region] ?? []) {
      cameras.push(camera);
      const label = String(camera.source ?? 'unknown');
      sources[label] = (sources[label] || 0) + 1;
    }
  }
  return buildPayload({
    cameras,
    total: cameras.length,
    sources,
    regions: ALL_REGIONS(),
    pendingRegions: ALL_REGIONS().filter(region => !regions[region]),
    timestamp: new Date().toISOString(),
  }, cameras.length, held.length === ALL_REGIONS().length);
}

const PERSIST_EVERY_MS = 60_000;
let lastPersistedAt = 0;
let lastPersistedTotal = 0;

/**
 * Saves only ever move forwards.
 *
 * A boot that starts empty reaches its first request with a handful of
 * cameras, and writing that would replace a good saved catalogue with a
 * near-empty one — the next boot would then restore almost nothing. The
 * restore seeds the high-water mark, so a fresh process cannot regress what
 * an earlier one already learned.
 */
async function persistCatalogue() {
  const cameras = Object.values(currentRegions()).reduce((n, list) => n + list.length, 0);
  if (cameras <= lastPersistedTotal) return;
  if (Date.now() - lastPersistedAt < PERSIST_EVERY_MS) return;
  lastPersistedAt = Date.now();
  lastPersistedTotal = cameras;
  try {
    await writeSnapshot(currentRegions());
  } catch (error) {
    console.warn('[OSIRIS] Could not save the camera catalogue:', error);
  }
}

/**
 * Fill the catalogue before the first visitor arrives, rather than because of
 * one. Without this the first request after a deploy pays the whole cold
 * fan-out and still returns a partial map; with it the pool has usually
 * finished by the time anyone asks. Called from instrumentation at boot.
 */
let restoring: Promise<void> | undefined;

/**
 * Load the saved catalogue into this module, once.
 *
 * The request handler owns this rather than the boot hook: Next loads
 * instrumentation in its own module graph, so a catalogue restored there
 * populated a different copy of these caches and every request still started
 * from nothing. Reading ~2MB from disk costs a few milliseconds and makes the
 * first request as fast as the thousandth.
 */
function ensureRestored(): Promise<void> {
  restoring ??= (async () => {
    const saved = await readSnapshot();
    if (!saved) return;
    let cameras = 0;
    for (const [region, list] of Object.entries(saved.regions)) {
      if (region in REGION_FETCHERS) { seedSource(`cctv:${region}`, list); cameras += list.length; }
    }
    rebuildPayload();
    lastPersistedTotal = cameras;
    console.log(`[OSIRIS] Camera catalogue restored: ${cameras} cameras from disk`);
  })().catch(error => { console.warn('[OSIRIS] Could not restore the camera catalogue:', error); });
  return restoring;
}

export async function warmCctvCatalog() {
  await ensureRestored();
  // Then bring it up to date, and save whatever it became.
  await collectRegions(ALL_REGIONS());
  rebuildPayload();
  await persistCatalogue();
}

/** Test seam — drops queued refreshes between cases. */
export function clearCctvRefreshes() {
  refreshing.clear();
  backedOff.clear();
  regionPool.reset();
  restoring = undefined;
  clearPayload();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function collectRegions(regions: string[]): Promise<{ cameras: Record<string, any[]>; pending: string[] }> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const cameras: Record<string, any[]> = {};
  const missing: string[] = [];

  for (const region of regions) {
    /* Stale cameras beat no cameras: a camera index goes out of date over
       weeks, so serving yesterday's positions while today's are fetched is
       always the better trade. The refresh runs behind the response. */
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const cached = peekSource<any>(`cctv:${region}`, true);
    if (cached) {
      cameras[region] = cached;
      if (isStale(`cctv:${region}`)) void refreshRegion(region).catch(() => {});
    } else {
      missing.push(region);
    }
  }
  if (!missing.length) return { cameras, pending: [] };

  const fetches = missing.map(region => refreshRegion(region)
    .then(result => { if (result.length) cameras[region] = result; })
    .catch(() => { /* the cache logs it and keeps the last good index */ }));

  const slowSingleRegion = missing.length === 1 && SLOW_REGIONS.has(missing[0]);
  const budget = Object.keys(cameras).length ? WARM_GRACE_MS : slowSingleRegion ? PAGED_REGION_BUDGET_MS : REGION_BUDGET_MS;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<void>(resolve => { timer = setTimeout(resolve, budget); });
  await Promise.race([Promise.all(fetches), deadline]);
  clearTimeout(timer);

  const pending = missing.filter(region => !cameras[region]);
  if (pending.length) console.warn(`[OSIRIS] cctv still filling: ${pending.join(", ")}`);
  return { cameras, pending };
}

// Determine which regions to fetch based on viewport bounds
function getRegionsForBounds(lat: number, lng: number, radius: number): string[] {
  const regions: string[] = [];
  // UK
  if (lat > 49 && lat < 61 && lng > -8 && lng < 2) regions.push('uk');
  // US-East
  if (lat > 24 && lat < 49 && lng > -85 && lng < -66) regions.push('us-east');
  // US-West
  if (lat > 24 && lat < 49 && lng > -125 && lng < -100) regions.push('us-west');
  // Utah (UDOT) — explicit, since us-west only covers WA + CA
  if (lat > 36.9 && lat < 42.1 && lng > -114.2 && lng < -108.9) regions.push('utah');
  // Oregon (ODOT) — explicit, since us-west only covers WA + CA
  if (lat > 41.9 && lat < 46.3 && lng > -124.6 && lng < -116.4) regions.push('oregon');
  // Nevada (NDOT) — explicit, since us-west only covers WA + CA
  if (lat > 34.9 && lat < 42.1 && lng > -120.1 && lng < -113.9) regions.push('nevada');
  // Idaho (ITD 511) — explicit, since us-west only covers WA + CA
  if (lat > 41.9 && lat < 49.1 && lng > -117.3 && lng < -111.0) regions.push('idaho');
  // Texas (TxDOT), including El Paso west of the central region.
  if (lat > 25.8 && lat < 36.6 && lng > -106.7 && lng < -93.4) regions.push('texas');
  // US-Central
  if (lat > 24 && lat < 49 && lng > -105 && lng < -80) regions.push('us-central');
  // Michigan (MDOT) — explicit, since us-central only covers Illinois
  if (lat > 41.6 && lat < 48.3 && lng > -90.5 && lng < -82.1) regions.push('michigan');
  // Indiana (INDOT TrafficWise) — explicit, since us-central only covers Illinois
  if (lat > 37.7 && lat < 41.9 && lng > -88.2 && lng < -84.6) regions.push('indiana');
  // Iowa (Iowa DOT 511) — explicit, since us-central only covers Illinois
  if (lat > 40.3 && lat < 43.6 && lng > -96.7 && lng < -90.1) regions.push('iowa');
  // Louisiana (LADOTD 511) — explicit, since neither us-central nor us-east reaches the Gulf coast
  if (lat > 28.8 && lat < 33.1 && lng > -94.2 && lng < -88.6) regions.push('louisiana');
  /* The rest of the southern tier, all on the same IBI 511 stack. Each is
     listed explicitly for the same reason Louisiana is: the broad us-east and
     us-central boxes cover the latitudes but carry none of these agencies. */
  if (lat > 24.4 && lat < 31.1 && lng > -87.7 && lng < -79.9) regions.push('florida');
  if (lat > 30.3 && lat < 35.1 && lng > -85.7 && lng < -80.8) regions.push('georgia');
  // South Carolina (SCDOT 511) — an Iteris build rather than IBI, but listed here with its neighbours
  if (lat > 31.9 && lat < 35.3 && lng > -83.5 && lng < -78.4) regions.push('southcarolina');
  if (lat > 33.8 && lat < 36.6 && lng > -84.4 && lng < -75.4) regions.push('northcarolina');
  // Delaware (DelDOT) — explicit, since us-east covers the latitudes but carries none of its cameras
  if (lat > 38.4 && lat < 39.9 && lng > -75.85 && lng < -74.95) regions.push('delaware');
  // Virginia (VDOT 511) — explicit for the same reason as Delaware
  if (lat > 36.4 && lat < 39.6 && lng > -83.8 && lng < -75.1) regions.push('virginia');
  if (lat > 31.3 && lat < 37.1 && lng > -115.0 && lng < -109.0) regions.push('arizona');
  // Maryland (MDOT SHA CHART) — explicit, since us-east covers the latitudes but carries none of its cameras
  if (lat > 37.85 && lat < 39.8 && lng > -79.55 && lng < -74.95) regions.push('maryland');
  // Canada
  if (lat > 42 && lat < 70 && lng > -141 && lng < -52) regions.push('canada', 'canada-511');
  // Alaska (DOT&PF 511)
  if (lat > 51 && lat < 71.6 && lng > -170 && lng < -129.9) regions.push('alaska');
  if (lat > 53.3 && lat < 53.8 && lng > -114.0 && lng < -113.2) regions.push('edmonton');
  if (lat > 50.8 && lat < 51.3 && lng > -114.4 && lng < -113.8) regions.push('calgary');
  if (lat > 43.4 && lat < 49.5 && lng > -97.3 && lng < -89.4) regions.push('minnesota');
  if (lat > 36.9 && lat < 41.1 && lng > -109.1 && lng < -102.0) regions.push('colorado');
  if (lat > 39.9 && lat < 43.1 && lng > -104.1 && lng < -95.3) regions.push('nebraska');
  if (lat > 36.9 && lat < 40.1 && lng > -102.1 && lng < -94.5) regions.push('kansas');
  if (lat > 42.6 && lat < 47.5 && lng > -73.5 && lng < -66.8) regions.push('new-england');
  if (lat > 40.4 && lat < 45.1 && lng > -79.8 && lng < -71.8) regions.push('new-york');
  if (lat > 38.85 && lat < 41.4 && lng > -75.6 && lng < -73.85) regions.push('new-jersey');
  if (lat > 39.7 && lat < 42.3 && lng > -80.6 && lng < -74.6) regions.push('pennsylvania');
  if (lat > 40.9 && lat < 42.1 && lng > -73.8 && lng < -71.7) regions.push('connecticut');
  if (lat > 35.9 && lat < 40.7 && lng > -95.8 && lng < -89.0) regions.push('missouri');
  if (lat > 29.9 && lat < 30.8 && lng > -98.2 && lng < -97.3) regions.push('austin');
  if (lat > 30.1 && lat < 35.1 && lng > -88.6 && lng < -84.8) regions.push('alabama');
  if (lat > 42.4 && lat < 46.0 && lng > -104.1 && lng < -96.4) regions.push('south-dakota');
  if (lat > 44.3 && lat < 49.1 && lng > -116.1 && lng < -104.0) regions.push('montana');
  if (lat > 37.85 && lat < 38.25 && lng > -84.7 && lng < -84.25) regions.push('lexington');
  if (lat > 30.0 && lat < 35.1 && lng > -91.7 && lng < -88.0) regions.push('mississippi');
  if (lat > 37.1 && lat < 40.7 && lng > -82.7 && lng < -77.6) regions.push('west-virginia');
  if (lat > 43.7 && lat < 44.45 && lng > -79.9 && lng < -79.05) regions.push('york-region');
  if (lat > 42.4 && lat < 47.4 && lng > -93.0 && lng < -86.2) regions.push('wisconsin');
  if (lat > 38.2 && lat < 42.4 && lng > -85.0 && lng < -80.3) regions.push('ohio');
  if (lat > 31.3 && lat < 37.05 && lng > -109.1 && lng < -103.0) regions.push('new-mexico');
  if (lat > 38.8 && lat < 38.95 && lng > -77.2 && lng < -77.0) regions.push('arlington');
  if (lat > 47.45 && lat < 47.8 && lng > -122.5 && lng < -122.2) regions.push('seattle');
  if (lat > 47.05 && lat < 47.85 && lng > -122.6 && lng < -121.0) regions.push('king-county');
  if (lat > 45.8 && lat < 49.1 && lng > -104.2 && lng < -96.4) regions.push('north-dakota');
  if (lat > 38.85 && lat < 39.1 && lng > -95.45 && lng < -95.1) regions.push('lawrence');
  if (lat > 31.95 && lat < 33.0 && lng > -81.4 && lng < -80.3) regions.push('beaufort');
  // USGS river cameras: the states, Alaska, Hawaii and Puerto Rico, and Guam
  if (lat > 13 && lat < 72 && (lng < -60 || (lng > 144 && lng < 146))) regions.push('usgs-rivers');
  // USGS volcano cameras: the Aleutians (across the date line), Alaska, the Cascades, Yellowstone and Hawaii
  if (lat > 18 && lat < 72 && (lng < -109 || lng > 170)) regions.push('usgs-volcanoes');
  // Europe
  const inBulgaria = lat > 41 && lat < 44.5 && lng > 22 && lng < 29.5;
  const inGreece = lat > 34.5 && lat < 41.8 && lng > 19 && lng < 30;
  const inSerbia = lat > 42 && lat < 46.5 && lng > 18.8 && lng < 23.3;
  const inMacedonia = lat > 40.8 && lat < 42.8 && lng > 20.4 && lng < 23.2;
  const inRomania = lat > 43.5 && lat < 48.5 && lng > 20 && lng < 29.8;
  const inTurkey = lat > 35.5 && lat < 42.5 && lng > 25.5 && lng < 45;
  const inItaly = lat > 36 && lat < 47.5 && lng > 6.5 && lng < 18.5;
  const inCzechia = lat > 48.5 && lat < 51.1 && lng > 12 && lng < 18.9;
  const inSlovakia = lat > 47.7 && lat < 49.6 && lng > 16.8 && lng < 22.6;
  const inGermany = lat > 47 && lat < 55.1 && lng > 5.8 && lng < 15.1;
  const inFrance = lat > 42.3 && lat < 51.1 && lng > -5 && lng < 8.3;
  const inSpain = lat > 27 && lat < 43.8 && lng > -18.2 && lng < 4.4;
  const inPoland = lat > 49.0 && lat < 55.0 && lng > 14.1 && lng < 24.1;
  const inFinland = lat > 59.5 && lat < 70.1 && lng > 20 && lng < 31.6;
  const inLithuania = lat > 53.8 && lat < 56.5 && lng > 20.9 && lng < 26.9;
  const inEstonia = lat > 57.4 && lat < 59.9 && lng > 21.6 && lng < 28.3;
  const inIceland = lat > 63.0 && lat < 67.0 && lng > -25.0 && lng < -13.0;
  const inBalkans = inBulgaria || inGreece || inSerbia || inMacedonia || inRomania || inTurkey;
  const inWesternEurope = inItaly || inCzechia || inSlovakia || inGermany || inFrance || inSpain || inPoland || inFinland || inIceland || inLithuania || inEstonia;

  if (lat > 35 && lat < 72 && lng > -11 && lng < 40 && !inBalkans && !inWesternEurope) {
    regions.push('europe');
  }
  if (inBulgaria) regions.push('bulgaria');
  if (inGreece) regions.push('greece');
  if (inSerbia) regions.push('serbia');
  if (inMacedonia) regions.push('macedonia');
  if (inRomania) regions.push('romania');
  if (inTurkey) regions.push('turkey');
  if (inItaly) regions.push('italy');
  if (inCzechia) regions.push('czechia');
  if (inSlovakia) regions.push('slovakia');
  if (inGermany) regions.push('germany', 'dwd');
  // Denmark, beside the broad 'europe' box, which carries none of its cameras
  if (lat > 54.5 && lat < 57.8 && lng > 8.0 && lng < 15.3) regions.push('denmark');
  // Norway, Budapest and Bosnia and Herzegovina, inside the broad 'europe' box, which carries none of their cameras
  if (lat > 57.8 && lat < 71.4 && lng > 4.4 && lng < 31.3) regions.push('norway');
  if (lat > 47.3 && lat < 47.65 && lng > 18.9 && lng < 19.35) regions.push('budapest');
  if (lat > 42.5 && lat < 45.3 && lng > 15.7 && lng < 19.7) regions.push('bosnia');
  if (inFrance) regions.push('france');
  if (inSpain) regions.push('spain');
  // Basque Country (Open Data Euskadi) — explicit, since the DGT feed behind 'spain' does not cover it
  if (lat > 42.4 && lat < 43.6 && lng > -3.6 && lng < -1.6) regions.push('basque');
  // Madrid's own city cameras, which the DGT feed does not carry either
  if (lat > 40.25 && lat < 40.65 && lng > -3.95 && lng < -3.5) regions.push('madrid');
  // Andorra's roads, inside the 'spain' box
  if (lat > 42.4 && lat < 42.7 && lng > 1.38 && lng < 1.82) regions.push('andorra');
  if (inPoland) regions.push('poland');
  if (inFinland) regions.push('finland');
  /* Not folded into inWesternEurope: Sweden's box overlaps Norway, and
     the broad 'europe' region must still load there. */
  if (lat > 55.0 && lat < 69.2 && lng > 10.5 && lng < 24.3) regions.push('sweden');
  if (inIceland) regions.push('iceland');
  if (inLithuania) regions.push('lithuania');
  if (inEstonia) regions.push('estonia', 'tallinn');
  // Luxembourg (CITA) — inside the broad 'europe' box, which carries none of its cameras
  if (lat > 49.4 && lat < 50.2 && lng > 5.7 && lng < 6.6) regions.push('luxembourg');
  // Ireland (TII) and Scotland (Traffic Scotland)
  if (lat > 51.3 && lat < 55.5 && lng > -10.7 && lng < -5.9) regions.push('ireland');
  if (lat > 54.6 && lat < 60.9 && lng > -8.7 && lng < -0.7) regions.push('scotland');

  // Middle East
  const inMiddleEast = lat > 29 && lat < 34.5 && lng > 34 && lng < 36.5;
  if (inMiddleEast) regions.push('middle-east');

  // Japan
  if (lat > 24 && lat < 46 && lng > 122 && lng < 154) regions.push('japan', 'japan-rivers', 'japan-roads', 'japan-parks');

  // Seoul and Daegu, and Semarang in Java: the cities' own live cameras
  if (lat > 37.4 && lat < 37.75 && lng > 126.7 && lng < 127.25) regions.push('seoul');
  if (lat > 35.55 && lat < 36.35 && lng > 128.3 && lng < 128.85) regions.push('daegu');
  if (lat > -7.2 && lat < -6.85 && lng > 110.2 && lng < 110.6) regions.push('semarang');

  // Hong Kong
  if (lat > 22.1 && lat < 22.6 && lng > 113.8 && lng < 114.4) regions.push('hongkong');

  // Taiwan
  if (lat > 21.9 && lat < 25.3 && lng > 119.5 && lng < 122.1) regions.push('taiwan');

  // Thailand — mainland through the Gulf islands
  if (lat > 5.5 && lat < 20.5 && lng > 97.3 && lng < 105.7) regions.push('thailand');

  // Asia live webcams — spans West Asia (Turkey / Levant / Gulf) through Japan and Indonesia
  if (lat > -11 && lat < 46 && lng > 25 && lng < 155) regions.push('asia-live');

  // Asia (includes Middle East, SE Asia, overriding parts of china but that's ok they can both load)
  if ((lat > -10 && lat < 60 && lng > 60 && lng < 150)) regions.push('asia');
  // OpenCCTV across Asia — the countries with no open traffic-authority index
  // of their own. Split so a viewport over Jakarta does not also pay for Japan.
  if (lat > 18 && lat < 46 && lng > 73.5 && lng < 146) regions.push('eastasia');
  if (lat > -11 && lat < 24 && lng > 92 && lng < 130) regions.push('seasia');
  if (lat > 5 && lat < 56 && lng > 25 && lng < 92) regions.push('westasia');
  // Australia explicitly: its own state feeds, and Asia's for the cameras that region carries here
  if (lat > -45 && lat < -10 && lng > 110 && lng < 155) regions.push('australia', 'asia');
  if (lat > -29.3 && lat < -9 && lng > 137.9 && lng < 154) regions.push('queensland');
  // New Zealand (NZTA)
  if (lat > -47.5 && lat < -34 && lng > 166 && lng < 179) regions.push('newzealand');
  if (lat > -41.2 && lat < -38.4 && lng > 174.6 && lng < 177.0) regions.push('horizons');
  // South Africa (SANRAL)
  if (lat > -35 && lat < -22 && lng > 16.3 && lng < 33) regions.push('south-africa');
  // Durham Region (Ontario) and ALERTCalifornia's wildfire cameras
  if (lat > 43.75 && lat < 44.55 && lng > -79.25 && lng < -78.55) regions.push('durham');
  if (lat > 32.4 && lat < 42.1 && lng > -124.6 && lng < -114.0) regions.push('alertcalifornia');
  // North East England, Puerto Rico, Cologne, Brno and Geneva
  if (lat > 54.3 && lat < 55.95 && lng > -2.9 && lng < -1.0) regions.push('northeast-england');
  if (lat > 17.8 && lat < 18.6 && lng > -67.4 && lng < -65.2) regions.push('puerto-rico');
  if (lat > 50.83 && lat < 51.09 && lng > 6.77 && lng < 7.17) regions.push('koeln');
  if (lat > 49.08 && lat < 49.32 && lng > 16.42 && lng < 16.8) regions.push('brno');
  if (lat > 46.12 && lat < 46.38 && lng > 5.93 && lng < 6.33) regions.push('geneva');
  // Croatia
  if (lat > 42.3 && lat < 46.6 && lng > 13.4 && lng < 19.5) regions.push('croatia');
  // Macau
  if (lat > 22.1 && lat < 22.22 && lng > 113.52 && lng < 113.61) regions.push('macau');
  // Volcano observatories: Hawaiʻi; Etna and the Aeolian Islands
  if (lat > 18.8 && lat < 20.4 && lng > -156.2 && lng < -154.7) regions.push('hvo');
  if (lat > 37.3 && lat < 38.95 && lng > 14.5 && lng < 15.5) regions.push('ingv');
  // Chungju, Ansan and Yogyakarta
  if (lat > 36.8 && lat < 37.2 && lng > 127.7 && lng < 128.1) regions.push('chungju');
  if (lat > 37.15 && lat < 37.4 && lng > 126.5 && lng < 126.98) regions.push('ansan');
  if (lat > -7.88 && lat < -7.7 && lng > 110.3 && lng < 110.45) regions.push('yogyakarta');
  // Busan and Asan
  if (lat > 34.95 && lat < 35.45 && lng > 128.75 && lng < 129.35) regions.push('busan');
  if (lat > 36.55 && lat < 37.05 && lng > 126.75 && lng < 127.25) regions.push('asan');
  // Geoje, Yeosu and Jecheon
  if (lat > 34.6 && lat < 35.1 && lng > 128.35 && lng < 128.85) regions.push('geoje');
  if (lat > 34.4 && lat < 35.05 && lng > 127.4 && lng < 127.95) regions.push('yeosu');
  if (lat > 36.9 && lat < 37.3 && lng > 127.9 && lng < 128.5) regions.push('jecheon');
  // Chile, with Easter Island and its Antarctic station
  if (lat < -17 && lng > -110 && lng < -53) regions.push('chile');
  // Sejong and Magelang
  if (lat > 36.4 && lat < 36.75 && lng > 127.15 && lng < 127.45) regions.push('sejong');
  if (lat > -7.56 && lat < -7.39 && lng > 110.17 && lng < 110.27) regions.push('magelang');
  // MeteoSwiss (Switzerland), NOAA's Great Lakes webcams, the NPS webcams
  // (the United States with Hawaiʻi) and ESO's Paranal webcam
  if (lat > 45.75 && lat < 47.9 && lng > 5.9 && lng < 10.6) regions.push('meteoswiss');
  if (lat > 41.3 && lat < 49.1 && lng > -92.3 && lng < -82.3) regions.push('glerl');
  if (lat > 18.8 && lat < 49.5 && lng > -160.5 && lng < -66.5) regions.push('nps');
  if (lat > -25.2 && lat < -24.1 && lng > -70.9 && lng < -69.9) regions.push('eso');
  if (lat > 27.0 && lat < 58.9 && lng > -136.4 && lng < -70.4) regions.push('nps-parks');
  // Shizuoka's Mount Fuji, coast and mountain streams, the Mackinac Bridge, Wellington's
  // harbour entrance and the Polish Tatras
  if (lat > 34.2 && lat < 35.9 && lng > 137.7 && lng < 139.6) regions.push('shizuoka');
  if (lat > 45.2 && lat < 46.4 && lng > -85.3 && lng < -84.1) regions.push('mackinac');
  if (lat > -41.9 && lat < -40.8 && lng > 174.2 && lng < 175.4) regions.push('wellington');
  if (lat > 48.7 && lat < 49.8 && lng > 19.3 && lng < 20.6) regions.push('topr');
  // Czech weather stations, Taiwan's rivers, Redmond, Surrey, Vancouver and Brisbane's flood cameras
  if (lat > 48.5 && lat < 51.1 && lng > 12.0 && lng < 18.9) regions.push('chmi');
  if (lat > 21.9 && lat < 25.4 && lng > 119.9 && lng < 122.1) regions.push('taiwan-rivers');
  if (lat > 47.55 && lat < 47.8 && lng > -122.25 && lng < -122.0) regions.push('redmond');
  if (lat > 48.95 && lat < 49.3 && lng > -123.0 && lng < -122.6) regions.push('surrey');
  if (lat > 49.15 && lat < 49.35 && lng > -123.3 && lng < -122.95) regions.push('vancouver');
  if (lat > -27.75 && lat < -27.25 && lng > 152.7 && lng < 153.3) regions.push('brisbane-floods');
  // Essex, Cumbria and North Yorkshire in England, and Scotland's Western Isles
  if (lat > 51.44 && lat < 52.1 && lng > -0.02 && lng < 1.3) regions.push('essex');
  if (lat > 53.95 && lat < 55.25 && lng > -3.75 && lng < -2.0) regions.push('cumbria');
  if (lat > 53.6 && lat < 54.7 && lng > -2.6 && lng < -0.1) regions.push('north-yorkshire');
  if (lat > 56.7 && lat < 58.6 && lng > -7.8 && lng < -6.1) regions.push('eilean-siar');
  // Council flood cameras in Queensland and New South Wales
  if (lat > -29.3 && lat < -9 && lng > 137.9 && lng < 154) regions.push('queensland-councils');
  if (lat > -28.7 && lat < -28.0 && lng > 153.0 && lng < 153.8) regions.push('tweed');
  if (lat > -30.8 && lat < -30.0 && lng > 152.3 && lng < 153.3) regions.push('bellingen');
  // Hiroshima Prefecture, Hamamatsu and Munakata in Japan
  if (lat > 33.9 && lat < 35.25 && lng > 131.9 && lng < 133.6) regions.push('hiroshima');
  if (lat > 34.5 && lat < 35.4 && lng > 137.4 && lng < 138.1) regions.push('hamamatsu');
  if (lat > 33.6 && lat < 34.0 && lng > 130.3 && lng < 130.8) regions.push('munakata');
  // DuPage County, Loveland, Spokane County's parks, Port Houston, and Idaho's air quality cameras
  if (lat > 41.6 && lat < 42.1 && lng > -88.4 && lng < -87.8) regions.push('dupage');
  if (lat > 40.2 && lat < 40.6 && lng > -105.3 && lng < -104.8) regions.push('loveland');
  if (lat > 47.1 && lat < 48.2 && lng > -118.0 && lng < -116.9) regions.push('spokane-county');
  if (lat > 29.4 && lat < 29.9 && lng > -95.3 && lng < -94.7) regions.push('port-houston');
  if (lat > 41.9 && lat < 49.1 && lng > -117.3 && lng < -111.0) regions.push('idaho-views');

  // Live webcams for regions with no traffic-authority feed of their own
  // Latin America + Caribbean (incl. Bermuda at 32.3N)
  // COR.Rio's traffic cameras, bounded to the city of Rio de Janeiro.
  if (lat > -23.1 && lat < -22.7 && lng > -43.85 && lng < -43.1) regions.push('corrio');
  if (lat > -56 && lat < 33 && lng > -119 && lng < -34) regions.push('latam-live');
  // Africa (Cape Verde in the west through Seychelles in the east)
  if (lat > -35 && lat < 36 && lng > -26 && lng < 57) regions.push('africa-live');
  // European gaps (Azores in the west through northern Norway)
  if (lat > 35 && lat < 72 && lng > -32 && lng < 32) regions.push('europe-live');

  /* Public webcams. The Dutch box is the one netherlands.ts filters on; the other
     three are drawn round what those arrays actually hold, Canaries and Nordkapp
     included, rather than round the continents in the abstract. */
  if (lat > 50.7 && lat < 53.7 && lng > 3.3 && lng < 7.3) regions.push('public-webcams-nl');
  if (lat > 27 && lat < 72 && lng > -18 && lng < 31) regions.push('public-webcams-europe');
  if (lat > 11 && lat < 52 && lng > -124 && lng < -59) regions.push('public-webcams-americas');
  if (lat > -35 && lat < 62 && lng > 30 && lng < 152) regions.push('public-webcams-rest');

  return regions.length > 0 ? regions : ['uk', 'us-east']; // Default fallback
}

/** How old the prebuilt world payload may get before a rebuild is kicked off. */
const PAYLOAD_REFRESH_MS = 5 * 60 * 1000;
const REBUILD_DELAY_MS = 2_000;
let rebuilding: Promise<void> | undefined;

function rebuildInBackground() {
  rebuilding ??= (async () => {
    /* Let the response that triggered this reach the client first. Refreshing
       48 regions is heavy, single-threaded work, and starting it inline made
       the first request after a restart take 13s to flush a payload that was
       already built and sitting in memory. */
    await new Promise(resolve => setTimeout(resolve, REBUILD_DELAY_MS));
    await collectRegions(ALL_REGIONS());
    rebuildPayload();
    await persistCatalogue();
  })().catch(error => { console.warn('[OSIRIS] Camera catalogue rebuild failed:', error); })
    .finally(() => { rebuilding = undefined; });
  return rebuilding;
}

/**
 * The bytes are already serialised, so a request costs a buffer write. An
 * unchanged catalogue answers a returning visitor with a 304.
 *
 * Always plain JSON: Next.js compresses route responses itself (16.4.6) and
 * drops a route's own Content-Encoding (16.4.5), so a pre-gzipped body reached
 * browsers gzipped twice and the camera list failed to parse.
 */
function servePayload(request: Request, ready: Payload) {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'public, max-age=60, stale-while-revalidate=600',
    'Vary': 'Accept-Encoding',
    'ETag': ready.etag,
  };
  if (request.headers.get('if-none-match') === ready.etag) return new Response(null, { status: 304, headers });
  return new Response(new Uint8Array(ready.json), { headers });
}

export async function GET(request: Request) {
  try {
    await ensureRestored();
    const { searchParams } = new URL(request.url);
    const region = searchParams.get('region');
    const lat = parseFloat(searchParams.get('lat') || '0');
    const lng = parseFloat(searchParams.get('lng') || '0');
    const radius = parseFloat(searchParams.get('radius') || '10');

    /* A cut-out asks for the cameras standing in its box. They are read from
       the whole catalogue, since a box can straddle regions, and only the
       ones inside go back: a few dozen rows rather than the world. */
    if (searchParams.has('bbox')) {
      const box = parseBox(searchParams.get('bbox'));
      if (!box) return NextResponse.json({ cameras: [], total: 0, error: 'bbox is west,south,east,north in degrees' }, { status: 400 });
      const collected = await collectRegions(ALL_REGIONS());
      const seen = new Set<string>();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const cameras: any[] = [];
      for (const list of Object.values(collected.cameras)) {
        for (const cam of list) {
          if (typeof cam?.lat !== 'number' || typeof cam?.lng !== 'number' || !inBox(cam.lng, cam.lat, box)) continue;
          const id = String(cam.id);
          if (seen.has(id)) continue;
          seen.add(id);
          cameras.push(cam);
        }
      }
      return NextResponse.json(
        { cameras, total: cameras.length, pendingRegions: collected.pending, timestamp: new Date().toISOString() },
        { headers: { 'Cache-Control': collected.pending.length ? 'no-store, max-age=0' : 'public, max-age=60, stale-while-revalidate=300' } },
      );
    }

    let regionsToFetch: string[];

    if (region === 'all') {
      regionsToFetch = Object.keys(REGION_FETCHERS);
    } else if (region) {
      regionsToFetch = region.split(',').filter(r => r in REGION_FETCHERS);
    } else if (lat !== 0 || lng !== 0) {
      regionsToFetch = getRegionsForBounds(lat, lng, radius);
    } else {
      // Default: load all regions for global coverage
      regionsToFetch = Object.keys(REGION_FETCHERS);
    }

    if (regionsToFetch.length === ALL_REGIONS().length) {
      const ready = getPayload();
      if (ready) {
        void persistCatalogue();
        // Past its TTL, refresh behind the response rather than in front of it.
        /* An incomplete catalogue is chased straight away; a complete one is
           left alone until its regions actually go stale. */
        if (!ready.complete || Date.now() - ready.builtAt > PAYLOAD_REFRESH_MS) void rebuildInBackground();
        return servePayload(request, ready);
      }
    }

    const collected = await collectRegions(regionsToFetch);

    const allCameras: any[] = [];
    const sources: Record<string, number> = {};
    const pendingRegions = collected.pending;

    for (const region of regionsToFetch) {
      for (const cam of collected.cameras[region] ?? []) {
        allCameras.push(cam);
        sources[cam.source] = (sources[cam.source] || 0) + 1;
      }
    }

    /* Cache what was just assembled, so the next caller is served the
       prebuilt bytes instead of paying to build them again — and so the
       catalogue reaches disk even when no payload existed to begin with. */
    if (regionsToFetch.length === ALL_REGIONS().length) {
      const built = rebuildPayload();
      if (built) {
        void persistCatalogue();
        return servePayload(request, built);
      }
    }

    const cacheControl = pendingRegions.length > 0 || allCameras.length < 50
      ? 'no-store, max-age=0' 
      : 'public, s-maxage=300, stale-while-revalidate=600';

    return NextResponse.json({
      cameras: allCameras,
      total: allCameras.length,
      sources,
      regions: regionsToFetch,
      pendingRegions,
      timestamp: new Date().toISOString(),
    }, {
      headers: { 'Cache-Control': cacheControl },
    });
  } catch (error) {
    console.error('CCTV fetch error:', error);
    return NextResponse.json({ cameras: [], error: 'Failed' }, { status: 500 });
  }
}
