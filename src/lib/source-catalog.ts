/**
 * Public sources that need no key, ready to add to the map.
 *
 * Each one is a real feed from a different place: world earthquake services,
 * natural-event, fire and storm trackers, national weather services, a city
 * open-data portal, a police force, a bike share index, and a satellite
 * tracker. The panel also takes any other public JSON or GeoJSON address, so
 * this list is a starting point rather than the limit. The presets are grouped
 * by theme so the longer list is easy to scan.
 */
/**
 * The most feeds one browser saves, and the most /api/sources calls the route
 * allows a minute. One page load asks for every saved feed, so these two
 * numbers must stay the same: raise both, or neither.
 */
export const API_SOURCE_LIMIT = 30;

export type SourceGroup =
  | 'Hazards'
  | 'Weather'
  | 'Aviation'
  | 'Aircraft'
  | 'Shipping'
  | 'Cameras'
  | 'Cities'
  | 'Perth'
  | 'Space';

export interface SourcePreset {
  id: string;
  name: string;
  where: string;
  url: string;
  color: string;
  group: SourceGroup;
}

export const SOURCE_PRESETS: SourcePreset[] = [
  // Hazards
  {
    id: 'usgs-quakes-day',
    name: 'Earthquakes',
    where: 'Worldwide · past day',
    url: 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson',
    color: '#FF6B6B',
    group: 'Hazards',
  },
  {
    id: 'usgs-quakes-week',
    name: 'Strong earthquakes',
    where: 'Worldwide · M4.5+ past week',
    url: 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_week.geojson',
    color: '#FF9800',
    group: 'Hazards',
  },
  {
    id: 'nws-alerts',
    name: 'Severe weather alerts',
    where: 'United States · active',
    url: 'https://api.weather.gov/alerts/active?status=actual&severity=Severe',
    color: '#FFEE58',
    group: 'Hazards',
  },
  {
    id: 'eonet-events',
    name: 'Natural events',
    where: 'Worldwide · open events',
    url: 'https://eonet.gsfc.nasa.gov/api/v3/events/geojson?status=open&limit=100',
    color: '#26C6DA',
    group: 'Hazards',
  },
  {
    id: 'eonet-wildfires',
    name: 'Wildfires',
    where: 'Worldwide · open events',
    url: 'https://eonet.gsfc.nasa.gov/api/v3/events/geojson?status=open&category=wildfires&limit=100',
    color: '#FF7043',
    group: 'Hazards',
  },
  {
    id: 'eonet-storms',
    name: 'Severe storms',
    where: 'Worldwide · open events',
    url: 'https://eonet.gsfc.nasa.gov/api/v3/events/geojson?status=open&category=severeStorms&limit=100',
    color: '#5C6BC0',
    group: 'Hazards',
  },
  {
    id: 'emsc-quakes',
    name: 'Global earthquakes',
    where: 'Worldwide · latest 100',
    url: 'https://www.seismicportal.eu/fdsnws/event/1/query?format=json&limit=100',
    color: '#EF5350',
    group: 'Hazards',
  },
  {
    id: 'mrwa-road-incidents',
    name: 'Road incidents · WA',
    where: 'Western Australia · live incidents',
    url: 'https://services2.arcgis.com/cHGEnmsJ165IBJRM/arcgis/rest/services/WebEoc_RoadIncidents/FeatureServer/1/query?where=1%3D1&outFields=*&f=geojson&resultRecordCount=5000',
    color: '#FF7043',
    group: 'Hazards',
  },
  {
    id: 'mrwa-road-closures',
    name: 'Road closures · WA',
    where: 'Western Australia · live closures',
    url: 'https://services2.arcgis.com/cHGEnmsJ165IBJRM/arcgis/rest/services/WebEoc_RoadClosures/FeatureServer/4/query?where=1%3D1&outFields=*&f=geojson&resultRecordCount=5000',
    color: '#EF5350',
    group: 'Hazards',
  },
  // Weather
  {
    id: 'nws-stations',
    name: 'Weather stations',
    where: 'United States · 500 stations',
    url: 'https://api.weather.gov/stations?limit=500',
    color: '#66BB6A',
    group: 'Weather',
  },
  {
    id: 'nws-radar',
    name: 'Weather radar · NWS',
    where: 'United States · live stations',
    url: 'https://api.weather.gov/radar/stations',
    color: '#66BB6A',
    group: 'Weather',
  },
  // Aviation
  {
    id: 'metar-europe',
    name: 'METAR · Europe',
    where: 'Europe · latest reports',
    url: 'https://aviationweather.gov/api/data/metar?format=json&bbox=34,-12,62,32&hours=1',
    color: '#42A5F5',
    group: 'Aviation',
  },
  {
    id: 'metar-us-east',
    name: 'METAR · US East',
    where: 'US East · latest reports',
    url: 'https://aviationweather.gov/api/data/metar?format=json&bbox=25,-82,47,-67&hours=1',
    color: '#29B6F6',
    group: 'Aviation',
  },
  {
    id: 'metar-us-west',
    name: 'METAR · US West',
    where: 'US West · latest reports',
    url: 'https://aviationweather.gov/api/data/metar?format=json&bbox=32,-125,49,-104&hours=1',
    color: '#26C6DA',
    group: 'Aviation',
  },
  {
    id: 'metar-us-midwest',
    name: 'METAR · US Midwest',
    where: 'US Midwest · latest reports',
    url: 'https://aviationweather.gov/api/data/metar?format=json&bbox=30,-104,49,-82&hours=1',
    color: '#4DD0E1',
    group: 'Aviation',
  },
  {
    id: 'taf-europe',
    name: 'TAF · Europe',
    where: 'Europe · terminal forecasts',
    url: 'https://aviationweather.gov/api/data/taf?format=json&bbox=34,-12,62,32',
    color: '#AB47BC',
    group: 'Aviation',
  },
  {
    id: 'pirep-europe',
    name: 'PIREP · Europe',
    where: 'Europe · last hour',
    url: 'https://aviationweather.gov/api/data/pirep?format=json&bbox=34,-12,62,32&age=1',
    color: '#FFA726',
    group: 'Aviation',
  },
  {
    id: 'sigmet-world',
    name: 'SIGMET · worldwide',
    where: 'Worldwide · active areas',
    url: 'https://aviationweather.gov/api/data/isigmet?format=json',
    color: '#EF5350',
    group: 'Aviation',
  },
  {
    id: 'gairmet-us',
    name: 'G-AIRMET · US',
    where: 'United States · graphical AIRMETs',
    url: 'https://aviationweather.gov/api/data/gairmet?format=json',
    color: '#FFCA28',
    group: 'Aviation',
  },
  {
    id: 'faa-airport-status',
    name: 'FAA airport status',
    where: 'United States · delays and closures',
    url: 'https://nasstatus.faa.gov/api/airport-events',
    color: '#FF7043',
    group: 'Aviation',
  },
  // Aircraft
  {
    id: 'adsb-london',
    name: 'Live aircraft · adsb.lol',
    where: 'London · 250 nm',
    url: 'https://api.adsb.lol/v2/point/51.5/0.1/250',
    color: '#29B6F6',
    group: 'Aircraft',
  },
  {
    id: 'adsbfi-london',
    name: 'Live aircraft · adsb.fi',
    where: 'London · 250 nm',
    url: 'https://opendata.adsb.fi/api/v2/lat/51.5/lon/0.1/dist/250',
    color: '#FFB300',
    group: 'Aircraft',
  },
  {
    id: 'adsb-military',
    name: 'Military aircraft · adsb.lol',
    where: 'Worldwide · live military',
    url: 'https://api.adsb.lol/v2/mil',
    color: '#EF5350',
    group: 'Aircraft',
  },
  {
    id: 'adsb-emergency',
    name: 'Emergency aircraft · 7700',
    where: 'Worldwide · live emergency',
    url: 'https://api.adsb.lol/v2/squawk/7700',
    color: '#D32F2F',
    group: 'Aircraft',
  },
  // Shipping
  {
    id: 'ais-finland',
    name: 'AIS vessels · Finland',
    where: 'Baltic Sea · live AIS',
    url: 'https://meri.digitraffic.fi/api/ais/v1/locations',
    color: '#4FC3F7',
    group: 'Shipping',
  },
  {
    id: 'ais-north-sea',
    name: 'AIS vessels · North Sea',
    where: 'North Sea · live AIS',
    url: 'https://ais.openwaters.io/v1/vessels?bbox=51,-2,53,2&max_age=30m',
    color: '#29B6F6',
    group: 'Shipping',
  },
  {
    id: 'ais-singapore',
    name: 'AIS vessels · Singapore',
    where: 'Singapore · live AIS',
    url: 'https://ais.openwaters.io/v1/vessels?bbox=1.1,103.5,1.5,104.2&max_age=30m',
    color: '#26C6DA',
    group: 'Shipping',
  },
  {
    id: 'world-ports',
    name: 'World ports · NGA',
    where: 'Worldwide · NGA index',
    url: 'https://services2.arcgis.com/jUpNdisbWqRpMo35/arcgis/rest/services/WPI_Ports2017/FeatureServer/0/query?where=1%3D1&outFields=World_Port_Index_Number,Main_Port_Name,Alternate_Port_Name,UN_LOCODE,Country_Code,World_Water_Body,Region_Name&f=geojson&resultRecordCount=5000',
    color: '#8D6E63',
    group: 'Shipping',
  },
  // Cameras
  {
    id: 'tfl-cameras',
    name: 'Traffic cameras · London',
    where: 'London · live JamCams',
    url: 'https://api.tfl.gov.uk/Place/Type/JamCam',
    color: '#FFA726',
    group: 'Cameras',
  },
  {
    id: 'nyc-cameras',
    name: 'Traffic cameras · New York',
    where: 'New York City · live cameras',
    url: 'https://webcams.nyctmc.org/api/cameras',
    color: '#FF7043',
    group: 'Cameras',
  },
  {
    id: 'digitraffic-cameras',
    name: 'Weather cameras · Finland',
    where: 'Finland · live road cameras',
    url: 'https://tie.digitraffic.fi/api/weathercam/v1/stations',
    color: '#42A5F5',
    group: 'Cameras',
  },
  {
    id: 'wa-cameras',
    name: 'Traffic cameras · Washington',
    where: 'Washington · live cameras',
    url: 'https://livetrafficcam.com/api/cams.json?state=WA',
    color: '#FFCA28',
    group: 'Cameras',
  },
  // Cities
  {
    id: 'nyc-311',
    name: 'NYC 311 requests',
    where: 'New York City · newest 500',
    url: 'https://data.cityofnewyork.us/resource/erm2-nwe9.json?$limit=500',
    color: '#AB47BC',
    group: 'Cities',
  },
  {
    id: 'chicago-crime',
    name: 'Chicago crimes',
    where: 'Chicago · newest 500',
    url: 'https://data.cityofchicago.org/resource/ijzp-q8t2.json?$limit=500',
    color: '#EC407A',
    group: 'Cities',
  },
  {
    id: 'uk-crime',
    name: 'Street crime',
    where: 'London · latest month',
    url: 'https://data.police.uk/api/crimes-street/all-crime?lat=51.5074&lng=-0.1278',
    color: '#D4AF37',
    group: 'Cities',
  },
  {
    id: 'bike-networks',
    name: 'City bike networks',
    where: 'Worldwide',
    url: 'https://api.citybik.es/v2/networks',
    color: '#00E676',
    group: 'Cities',
  },
  // Perth
  {
    id: 'perth-security-cameras',
    name: 'Perth security cameras',
    where: 'City of Perth · camera sites',
    url: 'https://services7.arcgis.com/v8XBa2naYNQGOjlG/arcgis/rest/services/INF_AST_SECURITYCAMERAS_PV/FeatureServer/0/query?where=1%3D1&outFields=*&f=geojson&resultRecordCount=5000',
    color: '#FFA726',
    group: 'Perth',
  },
  {
    id: 'perth-car-parks',
    name: 'Perth car parks',
    where: 'City of Perth · 32 car parks',
    url: 'https://services7.arcgis.com/v8XBa2naYNQGOjlG/arcgis/rest/services/PS_OTH_CARPARKCENTROID_PV/FeatureServer/0/query?where=1%3D1&outFields=*&f=geojson&resultRecordCount=5000',
    color: '#42A5F5',
    group: 'Perth',
  },
  {
    id: 'perth-parking-bays',
    name: 'Perth parking bays',
    where: 'City of Perth · on-street bays',
    url: 'https://services7.arcgis.com/v8XBa2naYNQGOjlG/arcgis/rest/services/PS_LOC_PARKINGBAYCENTROIDS_PV/FeatureServer/0/query?where=1%3D1&outFields=*&f=geojson&resultRecordCount=5000',
    color: '#26C6DA',
    group: 'Perth',
  },
  {
    id: 'perth-traffic-counts',
    name: 'Perth traffic counts',
    where: 'City of Perth · 2022 counts',
    url: 'https://services7.arcgis.com/v8XBa2naYNQGOjlG/arcgis/rest/services/TRN_RD_TRAFFICCOUNT_TVW_PV/FeatureServer/0/query?where=1%3D1&outFields=*&f=geojson&resultRecordCount=5000',
    color: '#AB47BC',
    group: 'Perth',
  },
  {
    id: 'perth-events',
    name: 'Perth events',
    where: 'City of Perth · current permits',
    url: 'https://services7.arcgis.com/v8XBa2naYNQGOjlG/arcgis/rest/services/EVT_LOC_EVENTSCURRENT_PV/FeatureServer/0/query?where=1%3D1&outFields=*&f=geojson&resultRecordCount=5000',
    color: '#EC407A',
    group: 'Perth',
  },
  {
    id: 'perth-road-works',
    name: 'Road works · Perth',
    where: 'Perth metro · live road works',
    url: 'https://services2.arcgis.com/cHGEnmsJ165IBJRM/arcgis/rest/services/WebEoc_Roadworks/FeatureServer/2/query?where=1%3D1&outFields=*&f=geojson&resultRecordCount=5000&geometry=115.4,-32.4,116.3,-31.6&geometryType=esriGeometryEnvelope&inSR=4326&spatialRel=esriSpatialRelIntersects',
    color: '#FFCA28',
    group: 'Perth',
  },
  {
    id: 'perth-road-events',
    name: 'Road events · Perth',
    where: 'Perth metro · road events',
    url: 'https://services2.arcgis.com/cHGEnmsJ165IBJRM/arcgis/rest/services/WebEoc_Events/FeatureServer/0/query?where=1%3D1&outFields=*&f=geojson&resultRecordCount=5000&geometry=115.4,-32.4,116.3,-31.6&geometryType=esriGeometryEnvelope&inSR=4326&spatialRel=esriSpatialRelIntersects',
    color: '#8D6E63',
    group: 'Perth',
  },
  {
    id: 'ais-fremantle',
    name: 'AIS vessels · Fremantle',
    where: 'Fremantle · live AIS',
    url: 'https://ais.openwaters.io/v1/vessels?bbox=-32.2,115.5,-31.8,116.0&max_age=30m',
    color: '#29B6F6',
    group: 'Perth',
  },
  // Space
  {
    id: 'iss',
    name: 'ISS position',
    where: 'Low Earth orbit',
    url: 'https://api.wheretheiss.at/v1/satellites/25544',
    color: '#00E5FF',
    group: 'Space',
  },
];
