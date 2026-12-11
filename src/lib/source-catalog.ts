/**
 * Public sources that need no key, ready to add to the map.
 *
 * Each one is a real feed from a different place: world earthquake services,
 * natural-event, fire and storm trackers, national weather services, a city
 * open-data portal, a police force, a bike share index, and a satellite
 * tracker. The panel also takes any other public JSON or GeoJSON address, so
 * this list is a starting point rather than the limit.
 */
/**
 * The most feeds one browser saves, and the most /api/sources calls the route
 * allows a minute. One page load asks for every saved feed, so these two
 * numbers must stay the same: raise both, or neither.
 */
export const API_SOURCE_LIMIT = 30;

export interface SourcePreset {
  id: string;
  name: string;
  where: string;
  url: string;
  color: string;
}

export const SOURCE_PRESETS: SourcePreset[] = [
  {
    id: 'usgs-quakes-day',
    name: 'Earthquakes',
    where: 'Worldwide · past day',
    url: 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson',
    color: '#FF6B6B',
  },
  {
    id: 'usgs-quakes-week',
    name: 'Strong earthquakes',
    where: 'Worldwide · M4.5+ past week',
    url: 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_week.geojson',
    color: '#FF9800',
  },
  {
    id: 'nws-alerts',
    name: 'Severe weather alerts',
    where: 'United States · active',
    url: 'https://api.weather.gov/alerts/active?status=actual&severity=Severe',
    color: '#FFEE58',
  },
  {
    id: 'iss',
    name: 'ISS position',
    where: 'Low Earth orbit',
    url: 'https://api.wheretheiss.at/v1/satellites/25544',
    color: '#00E5FF',
  },
  {
    id: 'adsb-london',
    name: 'Live aircraft · adsb.lol',
    where: 'London · 250 nm',
    url: 'https://api.adsb.lol/v2/point/51.5/0.1/250',
    color: '#29B6F6',
  },
  {
    id: 'adsbfi-london',
    name: 'Live aircraft · adsb.fi',
    where: 'London · 250 nm',
    url: 'https://opendata.adsb.fi/api/v2/lat/51.5/lon/0.1/dist/250',
    color: '#FFB300',
  },
  {
    id: 'nyc-311',
    name: 'NYC 311 requests',
    where: 'New York City · newest 500',
    url: 'https://data.cityofnewyork.us/resource/erm2-nwe9.json?$limit=500',
    color: '#AB47BC',
  },
  {
    id: 'chicago-crime',
    name: 'Chicago crimes',
    where: 'Chicago · newest 500',
    url: 'https://data.cityofchicago.org/resource/ijzp-q8t2.json?$limit=500',
    color: '#EC407A',
  },
  {
    id: 'uk-crime',
    name: 'Street crime',
    where: 'London · latest month',
    url: 'https://data.police.uk/api/crimes-street/all-crime?lat=51.5074&lng=-0.1278',
    color: '#D4AF37',
  },
  {
    id: 'bike-networks',
    name: 'City bike networks',
    where: 'Worldwide',
    url: 'https://api.citybik.es/v2/networks',
    color: '#00E676',
  },
  {
    id: 'eonet-events',
    name: 'Natural events',
    where: 'Worldwide · open events',
    url: 'https://eonet.gsfc.nasa.gov/api/v3/events/geojson?status=open&limit=100',
    color: '#26C6DA',
  },
  {
    id: 'eonet-wildfires',
    name: 'Wildfires',
    where: 'Worldwide · open events',
    url: 'https://eonet.gsfc.nasa.gov/api/v3/events/geojson?status=open&category=wildfires&limit=100',
    color: '#FF7043',
  },
  {
    id: 'eonet-storms',
    name: 'Severe storms',
    where: 'Worldwide · open events',
    url: 'https://eonet.gsfc.nasa.gov/api/v3/events/geojson?status=open&category=severeStorms&limit=100',
    color: '#5C6BC0',
  },
  {
    id: 'emsc-quakes',
    name: 'Global earthquakes',
    where: 'Worldwide · latest 100',
    url: 'https://www.seismicportal.eu/fdsnws/event/1/query?format=json&limit=100',
    color: '#EF5350',
  },
  {
    id: 'nws-stations',
    name: 'Weather stations',
    where: 'United States · 500 stations',
    url: 'https://api.weather.gov/stations?limit=500',
    color: '#66BB6A',
  },
  {
    id: 'metar-europe',
    name: 'METAR · Europe',
    where: 'Europe · latest reports',
    url: 'https://aviationweather.gov/api/data/metar?format=json&bbox=34,-12,62,32&hours=1',
    color: '#42A5F5',
  },
  {
    id: 'metar-us-east',
    name: 'METAR · US East',
    where: 'US East · latest reports',
    url: 'https://aviationweather.gov/api/data/metar?format=json&bbox=25,-82,47,-67&hours=1',
    color: '#29B6F6',
  },
  {
    id: 'metar-us-west',
    name: 'METAR · US West',
    where: 'US West · latest reports',
    url: 'https://aviationweather.gov/api/data/metar?format=json&bbox=32,-125,49,-104&hours=1',
    color: '#26C6DA',
  },
  {
    id: 'metar-us-midwest',
    name: 'METAR · US Midwest',
    where: 'US Midwest · latest reports',
    url: 'https://aviationweather.gov/api/data/metar?format=json&bbox=30,-104,49,-82&hours=1',
    color: '#4DD0E1',
  },
  {
    id: 'taf-europe',
    name: 'TAF · Europe',
    where: 'Europe · terminal forecasts',
    url: 'https://aviationweather.gov/api/data/taf?format=json&bbox=34,-12,62,32',
    color: '#AB47BC',
  },
  {
    id: 'pirep-europe',
    name: 'PIREP · Europe',
    where: 'Europe · last hour',
    url: 'https://aviationweather.gov/api/data/pirep?format=json&bbox=34,-12,62,32&age=1',
    color: '#FFA726',
  },
  {
    id: 'sigmet-world',
    name: 'SIGMET · worldwide',
    where: 'Worldwide · active areas',
    url: 'https://aviationweather.gov/api/data/isigmet?format=json',
    color: '#EF5350',
  },
  {
    id: 'gairmet-us',
    name: 'G-AIRMET · US',
    where: 'United States · graphical AIRMETs',
    url: 'https://aviationweather.gov/api/data/gairmet?format=json',
    color: '#FFCA28',
  },
  {
    id: 'faa-airport-status',
    name: 'FAA airport status',
    where: 'United States · delays and closures',
    url: 'https://nasstatus.faa.gov/api/airport-events',
    color: '#FF7043',
  },
];
