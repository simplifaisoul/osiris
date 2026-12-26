import { cachedSource } from '@/lib/sourceCache';
import { onePerSite } from './norway';
import { currentOnly } from './queensland';
import type { CctvCamera } from './types';

/**
 * OSIRIS — the National Park Service's park webcams (United States)
 *
 * Besides its air quality webcams (./nps), the NPS keeps webcams at entrance
 * stations, visitor centers, lookouts, harbors and monuments in about thirty
 * parks. Each posts a picture to one address on www.nps.gov every few
 * minutes, most of them 1920×1080 or larger and Boston's 3840×2160. WEBCAMS
 * lists the HD ones the NPS serves itself; webcams a park's partners host
 * elsewhere, and its video streams, are not in it, nor are the ones the USGS
 * volcano observatories already show (./usgs-volcanoes): Crater Lake's
 * Sinnott Overlook and Mount Rainier's Paradise webcams.
 *
 * The NPS's list of webcams gives each one a point, and most are exact. Where
 * it gives one point for webcams in different places, the webcam is placed at
 * the place the NPS names for it: from the NPS's own map of park places
 * (Yellowstone's maps every webcam), otherwise from OpenStreetMap. Webcams
 * that look out in different directions from one building share its spot, and
 * a spot shows one current webcam. Haleakalā's crater webcam, Rocky
 * Mountain's Longs Peak and Kawuneeche Valley webcams and one of Devils
 * Tower's prairie dog town webcams are left out because nothing places them
 * closely enough. Some webcams only post in summer or by day: a picture
 * older than STALE_MS is left out (see ./queensland) until the webcam posts
 * again.
 */

const PICTURES = 'https://www.nps.gov/webcams-';
const PAGE = 'https://www.nps.gov/media/webcam/view.htm?id=';
/** Pictures come every few minutes; three hours without one means the webcam has stopped. */
export const STALE_MS = 3 * 60 * 60 * 1000;
const CHECK_BUDGET_MS = 8000;

/** Picture (under PICTURES) → latitude, longitude, view, park and the NPS's id for the webcam. */
export const WEBCAMS: Readonly<Record<string, readonly [number, number, string, string, string]>> = {
  'amis/camera0.jpg': [29.476698, -101.015584, 'Diablo East boat ramp', 'Amistad National Recreation Area', '4ED7E784-E554-570A-7AC4CCE7CA349051'],
  'arch/arch_traffic.jpg': [38.61655, -109.616158, 'Entrance station', 'Arches National Park', '81B46BDB-1DD8-B71B-0B250E8F4CC1E74A'],
  'blca/sres.jpg': [38.541166, -107.693355, 'South Rim entrance station', 'Black Canyon of the Gunnison National Park', 'E7315AD6-834F-4731-848D-3903508DEE75'],
  'blca/srvc.jpg': [38.554991, -107.686584, 'Gunnison Point', 'Black Canyon of the Gunnison National Park', '0FA6F288-B063-7618-DF540382B0C0A179'],
  'boha/east-001.jpeg': [42.327926, -70.890107, 'Boston Light, looking east', 'Boston Harbor Islands National Recreation Area', 'D5BED697-F515-890D-5B26E4B45F0CE3D8'],
  'boha/north-001.jpeg': [42.327926, -70.890107, 'Boston Light, looking north', 'Boston Harbor Islands National Recreation Area', 'D64C5AE8-0B37-21E1-5B7A8BE3F83A5E9C'],
  'boha/south-001.jpeg': [42.327926, -70.890107, 'Boston Light, looking south', 'Boston Harbor Islands National Recreation Area', 'D5607165-B7B3-D1D0-E3C4108889ED095E'],
  'boha/west-001.jpeg': [42.327926, -70.890107, 'Boston Light, looking west', 'Boston Harbor Islands National Recreation Area', 'CFA25A47-F869-239A-B5B838DCE750B775'],
  'bost/east-001.jpeg': [42.332822, -71.045752, 'Dorchester Heights Monument, looking east', 'Boston National Historical Park', '5A35A7A4-0CCF-4AF4-A02A-545094FB42E1'],
  'bost/ne-ts.jpeg': [42.376332, -71.060713, 'Bunker Hill Monument, looking east', 'Boston National Historical Park', 'B157B8BD-C808-C652-965AA8D1EC0CCCA4'],
  'bost/north-001.jpeg': [42.332822, -71.045752, 'Dorchester Heights Monument, looking north', 'Boston National Historical Park', 'EC95E4C8-7524-4F4F-8B5E-993B4BAEAD6F'],
  'bost/nw-ts.jpeg': [42.376332, -71.060713, 'Bunker Hill Monument, looking north', 'Boston National Historical Park', 'B168A52D-A28F-0833-AB8832CB627D347E'],
  'bost/se-ts.jpeg': [42.376332, -71.060713, 'Bunker Hill Monument, looking south', 'Boston National Historical Park', 'B1447BC9-A568-BC47-B0BE8A051F9D441E'],
  'bost/sw-ts.jpeg': [42.376332, -71.060713, 'Bunker Hill Monument, looking west', 'Boston National Historical Park', 'B17835F2-AC01-8A62-F2F0EC85B33643D3'],
  'bost/west-001.jpeg': [42.332822, -71.045752, 'Dorchester Heights Monument, looking west', 'Boston National Historical Park', '9AAE89A9-533B-47A4-A5C4-A568562EFB62'],
  'colm/image.jpg': [39.10117, -108.734512, 'Saddlehorn Visitor Center', 'Colorado National Monument', '81B46AB6-1DD8-B71B-0B12AA5101C4657E'],
  'crla/cameraHQ0.jpg': [42.896898, -122.133976, 'Steel Information Center', 'Crater Lake National Park', '81B462AA-1DD8-B71B-0BAC82E1AFD3CC1D'],
  'crla/hwy62&munson.jpg': [42.866041, -122.168634, 'Crater Lake Highway at Annie Spring', 'Crater Lake National Park', 'A790BA3E-D6C0-40E2-BB4B-56C3C23820E9'],
  'crla/southentrance.jpg': [42.866041, -122.168634, 'Annie Spring entrance station', 'Crater Lake National Park', '81B4628D-1DD8-B71B-0B183DA83E05154F'],
  'cure/eccg.jpg': [38.465552, -107.170901, 'Elk Creek', 'Curecanti National Recreation Area', '41636348-0A31-A112-AC4E14F276579B6F'],
  'deto/deto1.jpg': [44.583122, -104.708225, 'Prairie Dog Town from the amphitheater', 'Devils Tower National Monument', '34A2E299-D1A6-73B6-83317D912825FDF8'],
  'deto/deto3.jpg': [44.58938, -104.70048, 'Entrance station, entering the park', 'Devils Tower National Monument', 'B350FEC9-B0A9-1A69-A42E3BF75F21E821'],
  'deto/deto4.jpg': [44.58938, -104.70048, 'Entrance station, leaving the park', 'Devils Tower National Monument', 'AF525760-D248-7B9D-833CFB922312238E'],
  'deto/deto5.jpg': [44.590497, -104.720117, 'Visitor center parking lot', 'Devils Tower National Monument', '353840EE-9D49-67A6-C3D2292B5251E4DD'],
  'deto/deto6.jpg': [44.583122, -104.708225, 'The amphitheater', 'Devils Tower National Monument', '16DF9F7C-D3A3-4123-8F1D-A749B7672758'],
  'dino/quarrycamera.jpg': [40.440464, -109.30096, 'Split Mountain from the Quarry', 'Dinosaur National Monument', '81B46AC7-1DD8-B71B-0B3C3482E2AE8259'],
  'flfo/valley2.jpg': [38.912865, -105.280991, 'Florissant valley', 'Florissant Fossil Beds National Monument', '81B46A0D-1DD8-B71B-0B72FB1B0E64468B'],
  'glac/ApgarLookout-01.jpg': [48.518073, -114.020491, 'Lake McDonald from Apgar Lookout', 'Glacier National Park', '81B4691B-1DD8-B71B-0BB9DBEE21A59335'],
  'glac/ApgarVillage.jpg': [48.528284, -113.993483, 'Apgar Village', 'Glacier National Park', '81B4692D-1DD8-B71B-0B9AE4B7C186B022'],
  'glac/ApgarVisitorCenter.jpg': [48.523099, -113.988412, 'Apgar Visitor Center plaza', 'Glacier National Park', '7290EA71-A74E-A7B4-74805070A3996FAC'],
  'glac/Headquarters.jpg': [48.502462, -113.986498, 'Park headquarters', 'Glacier National Park', '81B46943-1DD8-B71B-0B46D68861599592'],
  'glac/LakeMcDonald1.jpg': [48.528695, -113.991554, 'Lake McDonald from Apgar', 'Glacier National Park', '81B4690A-1DD8-B71B-0B2D069E1CB02E6A'],
  'glac/MiddleForkBridge.jpg': [48.502462, -113.986498, 'Middle Fork of the Flathead River', 'Glacier National Park', '81B46955-1DD8-B71B-0B698C4D88410C05'],
  'glac/StMaryPTZ.jpg': [48.747484, -113.439092, 'St. Mary Visitor Center', 'Glacier National Park', 'AE7C9B53-910E-6D3A-D6133266826C6977'],
  'glac/TwoMedicine1.jpg': [48.492549, -113.363779, 'Rising Wolf Mountain from Two Medicine', 'Glacier National Park', '1F7197E2-FF96-18D7-0AC05A501EBA2571'],
  'glac/WestEntrance.jpg': [48.50643, -113.987668, 'West entrance', 'Glacier National Park', '33478DF3-1DD8-B71B-0B8C97DB0A03B0F7'],
  'glba/BartlettLagoon.jpg': [58.456031, -135.868954, 'Bartlett Cove lagoon and the Fairweather Range', 'Glacier Bay National Park & Preserve', '81B46702-1DD8-B71B-0BF47E9DB5A237C2'],
  'glba/LowerBay.jpg': [58.455087, -135.888717, 'Lower Glacier Bay', 'Glacier Bay National Park & Preserve', '81B4672D-1DD8-B71B-0B04336F55ECDD47'],
  'glba/TlingitTrail.jpg': [58.454321, -135.885156, 'Bartlett Cove dock and Tlingit Trail', 'Glacier Bay National Park & Preserve', '81B46720-1DD8-B71B-0B4AA07A2DC9D393'],
  'glca/po1.jpg': [36.882565, -111.587547, 'Paria Overlook', 'Glen Canyon National Recreation Area', '81B467B9-1DD8-B71B-0BA34037897F857D'],
  'glca/ww2.jpg': [36.995312, -111.486092, 'Wahweap main launch ramp', 'Glen Canyon National Recreation Area', '81B467A0-1DD8-B71B-0B51A102635DCA0A'],
  'glca/ww3.jpg': [37.003151, -111.498535, 'Stateline auxiliary launch ramp', 'Glen Canyon National Recreation Area', '81B467AE-1DD8-B71B-0B226302ED38EEA5'],
  'gumo/gumo2.jpg': [31.923355, -104.871384, 'El Capitan', 'Guadalupe Mountains National Park', '9849DE2B-BC23-1110-33CED7C04E8AAF05'],
  'gumo/gumo4.jpg': [31.977623, -104.752159, 'McKittrick Canyon', 'Guadalupe Mountains National Park', '422DD5D2-9580-4AA5-8140-B98006F693D3'],
  'gumo/gumo5.jpg': [31.977623, -104.752159, 'McKittrick Canyon parking lot', 'Guadalupe Mountains National Park', '487362D9-489D-4F46-9632-783DD76C4A87'],
  'home/image.jpg': [40.285682, -96.826621, 'Homestead', 'Homestead National Historical Park', '82CF8A4F-FC18-26F2-F8B22CD2649A1E1C'],
  'isro/GreenstoneRidgeSW.jpg': [48.108477, -88.606488, 'Mount Ojibway, Greenstone Ridge southwest', 'Isle Royale National Park', '0EE1CA55-EE60-AA3D-094562D38610B700'],
  'isro/WashingtonHarbor.jpg': [47.911796, -89.1572, 'Washington Harbor from Windigo', 'Isle Royale National Park', 'C97C8431-A655-D5A3-13742820024E5899'],
  'isro/greenstoneridgene.jpg': [48.108477, -88.606488, 'Mount Ojibway, Greenstone Ridge northeast', 'Isle Royale National Park', 'A4B08269-BE8A-67B6-5AA047AB05CE4814'],
  'isro/middleislands.jpg': [48.108477, -88.606488, 'Mount Ojibway, Middle Islands Passage', 'Isle Royale National Park', 'A3F24CFE-E4F1-7EB2-F802285F953253C2'],
  'isro/mottmain.jpg': [48.110679, -88.539476, 'Mott Island dock', 'Isle Royale National Park', 'FB2B5F92-E9F6-6BE9-6DD9CEE73DB0E31C'],
  'isro/mottsw.jpg': [48.111443, -88.538475, 'Mott Island, looking southwest', 'Isle Royale National Park', 'AB97D925-E45D-295C-F7C13BBDC35AF9E5'],
  'isro/northshore.jpg': [48.108477, -88.606488, 'Mount Ojibway, north shore', 'Isle Royale National Park', 'A3720AFA-E940-6127-6902E95ED431184B'],
  'isro/smithwick.jpg': [48.139172, -88.480625, 'Smithwick Channel', 'Isle Royale National Park', 'EEC7A140-A320-5EC7-9344207E9416A87C'],
  'isro/tobin.jpg': [48.147139, -88.483591, 'Rock Harbor', 'Isle Royale National Park', '81B46B18-1DD8-B71B-0B6741D09D58BA2A'],
  'isro/tobinseaplanelz.jpg': [48.147127, -88.487165, 'Tobin Harbor', 'Isle Royale National Park', '41516A2F-B710-0362-EFEECACAA00F1EF0'],
  'joda/PaintedHills.jpg': [44.654096, -120.252013, 'Painted Hills from Carroll Rim', 'John Day Fossil Beds National Monument', '4BC3A7AF-C4DB-8BD8-30708A8A456E516F'],
  'joda/SheepRock.jpg': [44.552987, -119.646145, 'Sheep Rock', 'John Day Fossil Beds National Monument', '15B22A0E-F526-C37A-F2E0A25C4B0BE663'],
  'lamr/LAMR1.jpg': [35.706227, -101.557066, 'Sanford-Yake', 'Lake Meredith National Recreation Area', 'D1C22258-A615-AAB8-5494D5C329941F4C'],
  'lamr/LAMR2.jpg': [35.556904, -101.74231, 'Lake Meredith', 'Lake Meredith National Recreation Area', '31A9FB85-E7D0-D3B2-90FF5EFCC577CEB7'],
  'lamr/LAMR3.jpg': [35.579319, -101.70334, 'Alibates', 'Lake Meredith National Recreation Area', '44567E09-9C96-4B2C-E42F46BE1C1A059A'],
  'lavo/kyvc_webcam1.jpg': [40.435724, -121.533903, 'Kohm Yah-mah-nee Visitor Center', 'Lassen Volcanic National Park', '9DFC6A5A-04A9-4982-806C-26C2B9FEC6D4'],
  'mora/longmire.jpg': [46.750175, -121.811699, 'Longmire', 'Mount Rainier National Park', '81B46445-1DD8-B71B-0BB0376A8482E275'],
  'neri/image.jpg': [38.067254, -81.078053, 'Canyon Rim', 'New River Gorge National Park & Preserve', '03D5B344-9A69-16BC-F00004463B3C22F8'],
  'olym/southcam.jpg': [47.969409, -123.496783, 'Hurricane Ridge', 'Olympic National Park', '81B46251-1DD8-B71B-0B29B9750DE273B5'],
  'pais/camera.jpg': [27.423915, -97.299095, 'Malaquite Beach', 'Padre Island National Seashore', '81B467E2-1DD8-B71B-0B91DCA0B089397B'],
  'redw/Bald_Hills.jpg': [41.151391, -123.883032, 'Bald Hills and Redwood Creek', 'Redwood National and State Parks', '02E6B14D-AF74-6C67-7AF43C0AC3FA23CE'],
  'redw/Elk_Prairie.jpg': [41.361808, -124.025495, 'Elk Prairie, Prairie Creek Redwoods', 'Redwood National and State Parks', '7553A227-AAEA-6A87-2496155B0FB5BE97'],
  'redw/Jed_Smith.jpg': [41.798596, -124.084547, 'Jedediah Smith Redwoods', 'Redwood National and State Parks', 'BB7B050A-BE3B-E7FE-BFED58CB2E874B0F'],
  'redw/KVC_Pacific_Ocean.jpg': [41.286905, -124.091097, 'Thomas H. Kuchel Visitor Center', 'Redwood National and State Parks', 'BD37BB78-0E56-34CE-3270526D6CCC87CA'],
  'romo/Grand_Lake_Entrance.jpg': [40.272232, -105.834968, 'Grand Lake entrance', 'Rocky Mountain National Park', '3F33B673-957B-51DD-612B99E4A9FDF417'],
  'romo/bme.jpeg': [40.36661, -105.58118, 'Beaver Meadows entrance', 'Rocky Mountain National Park', '81B4686B-1DD8-B71B-0B122CB864D072FC'],
  'romo/fre.jpg': [40.404236, -105.591987, 'Fall River entrance', 'Rocky Mountain National Park', '81B46856-1DD8-B71B-0B8636427EFFC938'],
  'romo/glacier_basin.jpeg': [40.32859, -105.59518, 'Continental Divide from Glacier Basin', 'Rocky Mountain National Park', '81B4683A-1DD8-B71B-0B01974CAAE7F372'],
  'vall/valle_grande_cabin_webcam.jpg': [35.864389, -106.518957, 'Valle Grande from the Cabin District', 'Valles Caldera National Preserve', 'A6FB0323-FCA4-211B-12314249C522ED57'],
  'whis/VC-Cam.jpg': [40.615009, -122.520248, 'Whiskeytown Visitor Center', 'Whiskeytown National Recreation Area', '81B4659E-1DD8-B71B-0B6B520E1760F1A2'],
  'yell/east_in.jpg': [44.489854, -110.001113, 'East entrance', 'Yellowstone National Park', 'E3772256-9585-4859-A1FD-FC47F15F7226'],
  'yell/mammoth_arch.jpg': [45.025364, -110.700828, 'North entrance, leaving the park', 'Yellowstone National Park', '81B468BC-1DD8-B71B-0BBA4C383E179188'],
  'yell/mammoth_electric.jpg': [45.025364, -110.700828, 'Electric Peak from the north entrance', 'Yellowstone National Park', '81B468AB-1DD8-B71B-0BE84D8E8E0F1112'],
  'yell/mammoth_parade.jpg': [44.976473, -110.69973, 'Mammoth Hot Springs terraces', 'Yellowstone National Park', '696F20E1-F421-B232-FE72D6D85B157422'],
  'yell/washburn_ne.jpg': [44.797523, -110.433768, 'Mount Washburn, looking northeast', 'Yellowstone National Park', '81B46891-1DD8-B71B-0B6575944D4DECD5'],
  'yell/west_gate.jpg': [44.656891, -111.08975, 'West entrance, leaving the park', 'Yellowstone National Park', '81B468C8-1DD8-B71B-0BFE5983E4D2E421'],
  'yell/west_into.jpg': [44.656891, -111.08975, 'West entrance, entering the park', 'Yellowstone National Park', '81B468D6-1DD8-B71B-0B9C2E324EF5F9F8'],
  'zion/camera2.jpg': [37.208572, -112.982395, 'Temples and Towers of the Virgin', 'Zion National Park', 'A4068FB2-DB05-82B5-F242852BBAA0A971'],
};

/** The webcams as cameras, before the freshness check. Exported for tests. */
export function npsParkCameras(): CctvCamera[] {
  return Object.entries(WEBCAMS).map(([picture, [lat, lng, view, park, webcam]]) => ({
    id: `nps-${picture.replace(/\.\w+$/, '').replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`,
    lat,
    lng,
    name: view,
    city: park,
    country: 'US',
    feed_url: `${PICTURES}${picture}`,
    external_url: `${PAGE}${webcam}`,
    source: 'National Park Service',
  }));
}

export const fetchNpsParkCameras = cachedSource('nps-parks', async (): Promise<CctvCamera[]> => {
  const listed = npsParkCameras();
  const current = await currentOnly(listed, Date.now(), CHECK_BUDGET_MS, { staleMs: STALE_MS });
  const cams = onePerSite(current);
  console.log(`[OSIRIS] NPS park webcams: ${cams.length} spots from ${current.length} current of ${listed.length}`);
  return cams;
});
