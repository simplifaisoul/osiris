import type { Map as MlMap } from 'maplibre-gl';

/**
 * OSIRIS — submarine cables drawn the way God's Eye View draws them
 *
 * God's Eye View (MIT) draws each cable as a thin, even line in the cable's own
 * colour, as cable maps do, with a glowing dot at each landing that fades in as
 * the camera nears the coast. The map here built its cable layer ('sdk-sea')
 * with every cable painted one dark blue, widths and opacity that fade with
 * zoom, and no landings. This restyles that layer in place, once it exists, and
 * adds the landing dots; it changes nothing else.
 *
 * The colours are the bundled TeleGeography data's own, looked up by cable id.
 * Landings are the ends of each cable's lines, which is where a cable comes
 * ashore (a branch's end is drawn too). The data is CC BY-NC-SA 3.0,
 * © TeleGeography, submarinecablemap.com.
 */

const CABLE_LAYER = 'sdk-sea';
const NODE_SOURCE = 'cable-landings';
const NODE_GLOW = 'cable-landings-glow';
const NODE_CORE = 'cable-landings-core';
/** God's Eye's fallback cable colour and landing colour. */
export const CABLE_FALLBACK = '#39d5ff';
export const LANDING_COLOR = '#72e8ff';
/** Marks a layer already restyled, so the check on each style change is cheap. */
const STYLED_OPACITY = 0.92;

interface CableFeature {
  properties?: { id?: unknown; color?: unknown } | null;
  geometry?: { type?: string; coordinates?: unknown } | null;
}

const isHex = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{3,8}$/i.test(v);

/** A MapLibre expression giving each cable its own colour by id. */
export function cableColorExpression(features: CableFeature[]): unknown[] | string {
  const seen = new Set<string>();
  const pairs: string[] = [];
  for (const f of features) {
    const id = f.properties?.id;
    const color = f.properties?.color;
    if (typeof id !== 'string' || !isHex(color) || seen.has(id)) continue;
    seen.add(id);
    pairs.push(id, color);
  }
  if (!pairs.length) return CABLE_FALLBACK;
  return ['match', ['get', 'id'], ...pairs, CABLE_FALLBACK];
}

type Pos = [number, number];
const isPos = (p: unknown): p is Pos =>
  Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]);

/** The two ends of every line of every cable, one point per 0.05° cell. */
export function landingPoints(features: CableFeature[]): Pos[] {
  const out = new Map<string, Pos>();
  const add = (p: unknown) => {
    if (!isPos(p)) return;
    const key = `${Math.round(p[0] / 0.05)},${Math.round(p[1] / 0.05)}`;
    if (!out.has(key)) out.set(key, [p[0], p[1]]);
  };
  for (const f of features) {
    const g = f.geometry;
    if (!g || !Array.isArray(g.coordinates)) continue;
    const lines: unknown[] = g.type === 'MultiLineString' ? g.coordinates : g.type === 'LineString' ? [g.coordinates] : [];
    for (const line of lines) {
      if (!Array.isArray(line) || line.length < 2) continue;
      add(line[0]);
      add(line[line.length - 1]);
    }
  }
  return [...out.values()];
}

export function attachCableStyle(map: MlMap): () => void {
  let gone = false;
  let colors: unknown[] | string | null = null;
  let landings: Pos[] = [];
  let loading: Promise<void> | null = null;

  const load = () => {
    if (!loading) {
      loading = fetch('/data/submarine-cables.json')
        .then(r => (r.ok ? r.json() : null))
        .then((d: { features?: CableFeature[] } | null) => {
          if (gone || !d?.features) return;
          colors = cableColorExpression(d.features);
          landings = landingPoints(d.features);
        })
        .catch(() => { loading = null; });
    }
    return loading;
  };

  const apply = () => {
    if (gone || !colors) return;
    try {
      if (!map.getLayer(CABLE_LAYER)) return;
      if (map.getPaintProperty(CABLE_LAYER, 'line-opacity') !== STYLED_OPACITY) {
        // One even 2 px line in the cable's own colour, as God's Eye draws it.
        map.setPaintProperty(CABLE_LAYER, 'line-color', colors as never);
        map.setPaintProperty(CABLE_LAYER, 'line-width', 2);
        map.setPaintProperty(CABLE_LAYER, 'line-opacity', STYLED_OPACITY);
        map.setLayoutProperty(CABLE_LAYER, 'line-cap', 'round');
        map.setLayoutProperty(CABLE_LAYER, 'line-join', 'round');
      }
      if (!map.getSource(NODE_SOURCE)) {
        map.addSource(NODE_SOURCE, {
          type: 'geojson',
          data: {
            type: 'FeatureCollection',
            features: landings.map(c => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: c } })),
          },
        });
      }
      if (!map.getLayer(NODE_GLOW)) {
        // Directly above the cables, so nothing else on the map is covered.
        const order = map.getStyle().layers.map(l => l.id);
        const above = order[order.indexOf(CABLE_LAYER) + 1];
        // Hidden past about 2,000 km out, fading in toward the coast.
        const fade = ['interpolate', ['linear'], ['zoom'], 3, 0, 5, 0.96] as never;
        map.addLayer({
          id: NODE_GLOW, type: 'circle', source: NODE_SOURCE,
          paint: {
            'circle-color': LANDING_COLOR,
            'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 4, 8, 9, 12, 12] as never,
            'circle-blur': 1,
            'circle-opacity': ['interpolate', ['linear'], ['zoom'], 3, 0, 5, 0.42] as never,
          },
        }, above);
        map.addLayer({
          id: NODE_CORE, type: 'circle', source: NODE_SOURCE,
          paint: {
            'circle-color': '#ffffff',
            'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 1.5, 8, 2.5, 12, 3.2] as never,
            'circle-opacity': fade,
            'circle-stroke-color': LANDING_COLOR,
            'circle-stroke-width': 1.5,
            'circle-stroke-opacity': fade,
          },
        }, above);
      }
      // The layer panel's switch hides the cables; the landings go with them.
      const vis = map.getLayoutProperty(CABLE_LAYER, 'visibility') ?? 'visible';
      for (const id of [NODE_GLOW, NODE_CORE]) {
        if (map.getLayer(id) && map.getLayoutProperty(id, 'visibility') !== vis) map.setLayoutProperty(id, 'visibility', vis);
      }
    } catch {
      // The style is mid-change; the next event tries again.
    }
  };

  const onChange = () => { if (colors) apply(); else void load().then(apply); };
  map.on('styledata', onChange);
  map.on('idle', onChange);
  onChange();

  return () => {
    gone = true;
    map.off('styledata', onChange);
    map.off('idle', onChange);
    try {
      for (const id of [NODE_CORE, NODE_GLOW]) if (map.getLayer(id)) map.removeLayer(id);
      if (map.getSource(NODE_SOURCE)) map.removeSource(NODE_SOURCE);
    } catch { /* the map is already gone */ }
  };
}
