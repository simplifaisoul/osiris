/**
 * OSIRIS — the fallback basemap: a dark style over OpenFreeMap's keyless vector tiles.
 *
 * /api/basemap serves this when BASEMAP_URL / BASEMAP_TILESET are not set, so a
 * deployment with no self-hosted Martin tile server (Vercel, say) still draws
 * the Earth. Set both variables and the self-hosted Dark Matter style is used
 * instead; this file is not consulted.
 *
 * Why OpenFreeMap and not CARTO: CARTO's basemaps now need an API key, so they
 * are not keyless any more. OpenFreeMap needs no key, no account and no quota
 * (https://openfreemap.org), and its tiles use the OpenMapTiles schema, which
 * OsirisMap already handles: the 3D-building layer looks for a `building`
 * source-layer and the clouds layer for `place`.
 *
 * The style sets no projection, sky or fog. OsirisMap applies the globe
 * projection and its own atmosphere after load, so nothing here competes.
 * Glyphs come from OpenFreeMap's font server, which has the Noto Sans Regular
 * and Noto Sans Bold stacks that OsirisMap's own label layers ask for.
 *
 * Attribution is required by OpenFreeMap and OpenMapTiles; it rides on the source.
 */

const FONT_REGULAR = ['Noto Sans Regular'];
const FONT_BOLD = ['Noto Sans Bold'];
const NAME = ['coalesce', ['get', 'name:latin'], ['get', 'name']];

const LAND = '#151515';
const WATER = '#07101a';
const HALO = '#0e0e0e';

const SOURCE = 'openmaptiles';

export const FALLBACK_ATTRIBUTION =
  '<a href="https://openfreemap.org" target="_blank" rel="noopener noreferrer">OpenFreeMap</a> ' +
  '&copy; <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener noreferrer">OpenMapTiles</a> ' +
  'Data from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>';

export const fallbackStyle = {
  version: 8,
  name: 'OSIRIS Dark (OpenFreeMap fallback)',
  metadata: {
    'osiris:about': 'Fallback basemap used when BASEMAP_URL is not set. Tiles: OpenFreeMap (OpenMapTiles schema, OpenStreetMap data).',
  },
  glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sources: {
    [SOURCE]: {
      type: 'vector',
      url: 'https://tiles.openfreemap.org/planet',
      attribution: FALLBACK_ATTRIBUTION,
    },
  },
  layers: [
    { id: 'background', type: 'background', paint: { 'background-color': LAND } },

    {
      id: 'landcover', type: 'fill', source: SOURCE, 'source-layer': 'landcover',
      filter: ['in', ['get', 'class'], ['literal', ['wood', 'grass', 'farmland']]],
      paint: { 'fill-color': '#121712', 'fill-opacity': 0.7 },
    },
    {
      id: 'park', type: 'fill', source: SOURCE, 'source-layer': 'park',
      paint: { 'fill-color': '#111611', 'fill-opacity': 0.6 },
    },
    {
      id: 'water', type: 'fill', source: SOURCE, 'source-layer': 'water',
      paint: { 'fill-color': WATER },
    },
    {
      id: 'waterway', type: 'line', source: SOURCE, 'source-layer': 'waterway', minzoom: 8,
      paint: { 'line-color': WATER, 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 0.5, 14, 2] },
    },

    {
      id: 'boundary_state', type: 'line', source: SOURCE, 'source-layer': 'boundary', minzoom: 3,
      filter: ['all', ['in', ['get', 'admin_level'], ['literal', [3, 4]]], ['!=', ['get', 'maritime'], 1]],
      layout: { 'line-join': 'round' },
      paint: { 'line-color': '#333333', 'line-width': 0.8, 'line-dasharray': [2, 2] },
    },
    {
      id: 'boundary_country', type: 'line', source: SOURCE, 'source-layer': 'boundary',
      filter: ['all', ['<=', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]],
      layout: { 'line-join': 'round' },
      paint: { 'line-color': '#5a5a5a', 'line-width': ['interpolate', ['linear'], ['zoom'], 1, 0.5, 6, 1.2, 10, 2] },
    },

    {
      id: 'road_minor', type: 'line', source: SOURCE, 'source-layer': 'transportation', minzoom: 12,
      filter: ['in', ['get', 'class'], ['literal', ['minor', 'service', 'track', 'path']]],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#262626', 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 0.4, 16, 2.5] },
    },
    {
      id: 'road_major', type: 'line', source: SOURCE, 'source-layer': 'transportation', minzoom: 5,
      filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary', 'tertiary']]],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#3a3a3a', 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 0.3, 10, 1, 16, 5] },
    },

    {
      id: 'building', type: 'fill', source: SOURCE, 'source-layer': 'building', minzoom: 13,
      paint: { 'fill-color': '#1e1e1e', 'fill-opacity': 0.85 },
    },

    {
      id: 'water_name', type: 'symbol', source: SOURCE, 'source-layer': 'water_name', minzoom: 2,
      layout: { 'text-field': NAME, 'text-font': FONT_REGULAR, 'text-size': 11, 'text-max-width': 8 },
      paint: { 'text-color': '#3f5f7a', 'text-halo-color': HALO, 'text-halo-width': 1 },
    },

    {
      id: 'place_country', type: 'symbol', source: SOURCE, 'source-layer': 'place', maxzoom: 7,
      filter: ['==', ['get', 'class'], 'country'],
      layout: {
        'text-field': NAME, 'text-font': FONT_BOLD, 'text-max-width': 8,
        'text-size': ['interpolate', ['linear'], ['zoom'], 1, 10, 4, 14, 7, 18],
      },
      paint: { 'text-color': '#c8c8c8', 'text-halo-color': HALO, 'text-halo-width': 1.2 },
    },
    {
      id: 'place_state', type: 'symbol', source: SOURCE, 'source-layer': 'place', minzoom: 4, maxzoom: 8,
      filter: ['==', ['get', 'class'], 'state'],
      layout: { 'text-field': NAME, 'text-font': FONT_REGULAR, 'text-size': 11, 'text-max-width': 8 },
      paint: { 'text-color': '#7d7d7d', 'text-halo-color': HALO, 'text-halo-width': 1 },
    },
    {
      id: 'place_city', type: 'symbol', source: SOURCE, 'source-layer': 'place', minzoom: 4,
      filter: ['==', ['get', 'class'], 'city'],
      layout: {
        'text-field': NAME, 'text-font': FONT_REGULAR, 'text-max-width': 8,
        'symbol-sort-key': ['get', 'rank'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 4, 11, 10, 17],
      },
      paint: { 'text-color': '#d6d6d6', 'text-halo-color': HALO, 'text-halo-width': 1.2 },
    },
    {
      id: 'place_town', type: 'symbol', source: SOURCE, 'source-layer': 'place', minzoom: 8,
      filter: ['==', ['get', 'class'], 'town'],
      layout: { 'text-field': NAME, 'text-font': FONT_REGULAR, 'text-size': 12, 'text-max-width': 8 },
      paint: { 'text-color': '#a8a8a8', 'text-halo-color': HALO, 'text-halo-width': 1.1 },
    },
    {
      id: 'place_village', type: 'symbol', source: SOURCE, 'source-layer': 'place', minzoom: 11,
      filter: ['in', ['get', 'class'], ['literal', ['village', 'suburb', 'hamlet', 'neighbourhood']]],
      layout: { 'text-field': NAME, 'text-font': FONT_REGULAR, 'text-size': 11, 'text-max-width': 8 },
      paint: { 'text-color': '#8a8a8a', 'text-halo-color': HALO, 'text-halo-width': 1 },
    },
  ],
};
