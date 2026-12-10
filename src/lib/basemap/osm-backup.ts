/**
 * OSIRIS — the basemap when our tile server can't be reached: OpenStreetMap's
 * own map, loaded by the browser straight from openstreetmap.org.
 *
 * A local copy of OSIRIS with no tile server set up gets this map, and so does
 * any copy whose tile server stops answering. Its tiles are pictures, not data,
 * so it is the plain OpenStreetMap look, not Dark Matter. OSIRIS draws its own
 * labels (quake magnitudes, camera names…) in Noto Sans, which this style takes
 * from MapLibre's font server.
 */
import type { StyleSpecification } from 'maplibre-gl';

export const OSM_BACKUP_STYLE: StyleSpecification = {
  version: 8,
  name: 'OpenStreetMap (backup)',
  sources: {
    osm: {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      maxzoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    },
  },
  glyphs: 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf',
  layers: [
    { id: 'background', type: 'background', paint: { 'background-color': '#0e0e0e' } },
    { id: 'osm', type: 'raster', source: 'osm' },
  ],
};
