import { cachedSource } from '@/lib/sourceCache';
import { onePerSite } from './norway';
import type { CctvCamera } from './types';

/**
 * OSIRIS — Macau's traffic cameras (DSAT, Direcção dos Serviços para os
 * Assuntos de Tráfego).
 *
 * Macau's transport bureau shows the live video of its traffic cameras on its
 * real-time traffic page, about 110 of them, each an HLS stream on
 * streaming1.dsatmacau.com (Access-Control-Allow-Origin: *). The page names
 * each camera's spot, in Chinese, but gives no position.
 *
 * PLACES holds the cameras whose spot could be placed with confidence: the
 * junction of the two streets a name gives, the roundabout or square it
 * names, the end or middle of a bridge, or the frontier post. Positions come
 * from OpenStreetMap's street lines and were checked against the street
 * names found there. Cameras on long avenues, in tunnels, or at frontier
 * posts outside Macau are left out until they can be placed. The page is
 * read for the current list and names; a camera it no longer lists is left
 * out.
 */

const UA = 'OSIRIS/5.0 (+https://osirisai.live)';
export const LIST_URL = 'https://www.dsat.gov.mo/dsat/realtime.aspx?lang=tc';
const STREAMS = 'https://streaming1.dsatmacau.com/traffic';
/** Below this latitude the camera is on Taipa or Cotai. */
const TAIPA = 22.168;

/** DSAT camera number → latitude, longitude and stream name. */
export const PLACES: Readonly<Record<number, readonly [number, number, string]>> = {
  49: [22.192248, 113.540853, 'm2181'], // 新馬路與南灣大馬路交界
  50: [22.192630, 113.543583, 'm2086'], // 水坑尾街與南灣大馬路交界路口
  51: [22.204546, 113.561141, 'b1015'], // 友誼大橋近港澳碼頭出口交匯處
  52: [22.163809, 113.562402, 'b1039'], // 友誼大橋近北安入口交匯處
  58: [22.197046, 113.559210, 'm1001'], // 外港客運碼頭 A
  59: [22.197046, 113.559210, 'm1002'], // 外港客運碼頭 B
  60: [22.162785, 113.573335, 't1014'], // 北安圓形地
  61: [22.216460, 113.549030, 'm1028'], // 關閘口岸往珠海通關車道
  62: [22.188603, 113.543467, 'm2061'], // 亞馬喇前地
  65: [22.201901, 113.552290, 'm2067'], // 美副將大馬路與士多鳥拜斯大馬路交界
  66: [22.205301, 113.544221, 'm2063'], // 提督馬路與高士德大馬路交界
  67: [22.197692, 113.546383, 'm2013'], // 高偉樂街與荷蘭園大馬路交界
  68: [22.196485, 113.536459, 'm2070'], // 新馬路與巴素打爾古街交界
  71: [22.156550, 113.541952, 't1019'], // 東亞運街往東亞運大馬路方向
  72: [22.152441, 113.551238, 't1023'], // 奧林匹克游泳館圓形地往望德聖母灣大馬路方向
  73: [22.150991, 113.563976, 't1030'], // 路氹連貫公路圓形地
  74: [22.192248, 113.540853, 'm2134'], // 新馬路(近議事亭前地)向南灣大馬路方向
  76: [22.191304, 113.539469, 'm2277'], // 南灣大馬路與區華利前地交界
  77: [22.200135, 113.537242, 'm1035'], // 沙梨頭海邊街與魚鰓巷交界(向新馬路方向)
  79: [22.198157, 113.536790, 'm2120'], // 巴素打爾古街近栢港停車場出口(向火船頭街方向)
  81: [22.192278, 113.540928, 'm2090'], // 南灣大馬路與殷皇子大馬路(向八角亭方向)
  82: [22.192278, 113.540928, 'm2091'], // 南灣大馬路與殷皇子大馬路(向殷皇子大馬路方向)
  84: [22.190420, 113.532580, 'm1064'], // 比厘喇馬忌士街與貨倉巷交界(向十六浦方向)
  86: [22.190689, 113.533555, 'm2129'], // 河邊新街與鹽巷交界（向媽閣方向）
  87: [22.161514, 113.540568, 'b1234'], // 東亞運圓形地(向西灣大橋入口)
  88: [22.181009, 113.537678, 'm1090'], // 西灣湖廣場(向西灣湖景大馬路)
  91: [22.181009, 113.537678, 'm1091'], // 西灣湖廣場(向孫逸仙大馬路)
  94: [22.189854, 113.543347, 'm2062'], // 殷皇子大馬路與葡京路交界
  95: [22.191180, 113.541963, 'm2009'], // 殷皇子大馬路與約翰四世大馬路交界
  98: [22.185701, 113.549393, 'm2202'], // 孫逸仙大馬路與城市日大馬路交界
  99: [22.211762, 113.559521, 'm2029'], // 友誼圓形地與友誼橋大馬路交界(向港珠澳大橋入口方向)
  101: [22.188428, 113.532007, 'm2110'], // 河邊新街與航海學校街交界(向媽閣方向)
  102: [22.192193, 113.534008, 'm1067'], // 比厘喇馬忌士街與馬博士巷交界
  103: [22.202508, 113.538044, 'm2116'], // 沙梨頭海邊街與林茂巷交界
  104: [22.203994, 113.542548, 'm2054'], // 提督馬路與罅些喇海軍上將巷交界
  107: [22.176988, 113.533777, 'b1245'], // 西灣大橋中段望澳門方向
  108: [22.210302, 113.547392, 'm2259'], // 巴坡沙大馬路與青洲大馬路交界
  109: [22.163809, 113.562402, 'b1041'], // 友誼大橋近氹仔端出口
  110: [22.213172, 113.554151, 'm1033'], // 馬場北大馬路與馬場東大馬路交界
  111: [22.198195, 113.536557, 'm1166'], // 爹美刁斯拿地大馬路近栢港停車場
  112: [22.206686, 113.550321, 'm2051'], // 馬交石斜坡與俾利喇街交界
  113: [22.202341, 113.538047, 'm2179'], // 沙梨頭海邊街與爹美刁施拿地大馬路交界
  114: [22.206279, 113.547172, 'm2303'], // 美副將大馬路與連勝馬路交界
  116: [22.203358, 113.550754, 'm2310'], // 美副將大馬路與荷蘭園大馬路交界
  118: [22.205301, 113.544221, 'm2065'], // 提督馬路與高士德大馬路交界（向高士德大馬路方向）
  123: [22.213160, 113.541880, 'm2331'], // 青茂口岸-A
  124: [22.213160, 113.541880, 'm2332'], // 青茂口岸-B
  128: [22.164279, 113.548659, 't1053'], // 蘇利安圓形地
  136: [22.146718, 113.560165, 't2016'], // 威尼斯人
  140: [22.155890, 113.569450, 't2019'], // 偉龍馬路與飛機場圓形地交界
  159: [22.200061, 113.573833, 'b1514'], // 澳門大橋近人工島澳門口岸交匯處
  160: [22.200061, 113.573833, 'b1406'], // 澳門大橋近澳門端入口
  161: [22.200061, 113.573833, 'b1411'], // 澳門大橋近澳門端(向氹仔方向)
  162: [22.186819, 113.573211, 'b1436'], // 澳門大橋中段澳門往氹仔方向
  163: [22.186819, 113.573211, 'b1439'], // 澳門大橋中段氹仔往澳門方向
  164: [22.163784, 113.571602, 'b1466'], // 澳門大橋近氹仔端出入口
  166: [22.205875, 113.564415, 'a1008'], // 泰安大馬路與馬萬祺博士大馬路交界
  167: [22.206890, 113.568458, 'a1039'], // 澳門橋大馬路與泰安大馬路交界
};

/** The streams this module places, so that copies elsewhere (./opencctv) can leave them to it. */
export const MACAU_STREAMS: ReadonlySet<string> = new Set(Object.values(PLACES).map(([, , stream]) => `${STREAMS}/${stream}.m3u8`));

/** The cameras the page lists, by number, with their names. Exported for tests. */
export function listedCameras(html: string): Map<number, string> {
  const listed = new Map<number, string>();
  for (const m of html.matchAll(/realtime_core4\.aspx\?lang=tc&amp;cam_id=(\d{1,4})"\s+style=[^>]*>([^<]{1,120})<\/a>/g)) {
    const name = m[2].replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
    if (name && !listed.has(Number(m[1]))) listed.set(Number(m[1]), name);
  }
  return listed;
}

/** The placed cameras among those listed. Exported for tests. */
export function macauCameras(listed: Map<number, string>): CctvCamera[] {
  const cams: CctvCamera[] = [];
  for (const [n, name] of listed) {
    const place = PLACES[n];
    if (!place) continue;
    const [lat, lng, stream] = place;
    cams.push({
      id: `macau-dsat-${n}`,
      lat,
      lng,
      name,
      city: lat < TAIPA ? 'Taipa' : 'Macau',
      country: 'Macau',
      stream_url: `${STREAMS}/${stream}.m3u8`,
      stream_type: 'hls',
      external_url: 'https://www.dsat.gov.mo/dsat/realtime.aspx',
      source: 'DSAT Macau',
    });
  }
  return onePerSite(cams);
}

export const fetchMacauCameras = cachedSource('macau', async (): Promise<CctvCamera[]> => {
  const res = await fetch(LIST_URL, { headers: { 'User-Agent': UA, Accept: 'text/html' }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`DSAT cameras HTTP ${res.status}`);
  const listed = listedCameras(await res.text());
  if (!listed.size) throw new Error('DSAT cameras: no list');
  const cams = macauCameras(listed);
  console.log(`[OSIRIS] Macau cameras — DSAT: ${cams.length} sites from ${listed.size} listed`);
  return cams;
});
