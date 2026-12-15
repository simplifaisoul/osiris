/**
 * AEGIS MARTIN — the white globe.
 *
 * The base map is CARTO's Dark Matter over our own OpenStreetMap tiles. The
 * light look is the same map with its colours turned over at run time: the
 * greys flip to their opposites, the colour is washed out, and water gets a
 * pale blue. Nothing is reloaded, so every layer drawn on top of the base map
 * (flights, cameras, satellites, the day/night shade) stays exactly where it is.
 *
 * Only base-map layers are touched: backgrounds, and layers that read from a
 * vector tile source. Everything drawn from GeoJSON, raster or image sources
 * keeps its own colours.
 */
import type { Map as MlMap } from 'maplibre-gl';

export type BasemapLook = 'dark' | 'light';

export interface Hsla { h: number; s: number; l: number; a: number }

const COLOR = /^\s*(#[0-9a-f]{3,8}\s*$|rgba?\(|hsla?\()/i;
/** Water on the light map: a pale blue-grey that sits quietly under the land. */
export const WATER_LIGHT = '#cddbe6';

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

function rgbToHsla(r: number, g: number, b: number, a: number): Hsla {
  const R = r / 255, G = g / 255, B = b / 255;
  const max = Math.max(R, G, B), min = Math.min(R, G, B), d = max - min;
  const l = (max + min) / 2;
  if (d === 0) return { h: 0, s: 0, l, a };
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === R ? ((G - B) / d) % 6 : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
  return { h: (h * 60 + 360) % 360, s, l, a };
}

/** A CSS colour as hue, saturation, lightness and alpha; null when it is not one this reads. */
export function parseColor(input: string): Hsla | null {
  const s = input.trim().toLowerCase();
  const hex = /^#([0-9a-f]{3,8})$/.exec(s);
  if (hex) {
    let h = hex[1];
    if (h.length === 3 || h.length === 4) h = [...h].map(c => c + c).join('');
    if (h.length !== 6 && h.length !== 8) return null;
    const full = h;
    const byte = (i: number) => parseInt(full.slice(i, i + 2), 16);
    return rgbToHsla(byte(0), byte(2), byte(4), full.length === 8 ? byte(6) / 255 : 1);
  }
  const fn = /^(rgba?|hsla?)\(([^)]+)\)$/.exec(s);
  if (!fn) return null;
  const parts = fn[2].split(/[\s,/]+/).filter(Boolean);
  if (parts.length < 3) return null;
  const num = (t: string, full: number) => (t.endsWith('%') ? (parseFloat(t) / 100) * full : parseFloat(t));
  const alpha = parts[3] === undefined ? 1 : clamp(num(parts[3], 1), 0, 1);
  if (parts.slice(0, 3).some(p => Number.isNaN(parseFloat(p)))) return null;
  if (fn[1].startsWith('rgb')) return rgbToHsla(clamp(num(parts[0], 255), 0, 255), clamp(num(parts[1], 255), 0, 255), clamp(num(parts[2], 255), 0, 255), alpha);
  return { h: ((parseFloat(parts[0]) % 360) + 360) % 360, s: clamp(num(parts[1], 1), 0, 1), l: clamp(num(parts[2], 1), 0, 1), a: alpha };
}

/** The light-map counterpart of a dark-map colour. */
export function lighten(color: string): string {
  const c = parseColor(color);
  if (!c) return color;
  const l = clamp(1 - c.l, 0.14, 0.97);
  return `hsla(${Math.round(c.h)}, ${(c.s * 55).toFixed(1)}%, ${(l * 100).toFixed(1)}%, ${+c.a.toFixed(3)})`;
}

/**
 * A paint value with every colour in it replaced. Colours sit inside style
 * expressions (match, interpolate, step) as well as on their own, so this walks
 * arrays and legacy `stops`, and leaves every other string alone.
 */
export function mapColors(value: unknown, fn: (color: string) => string): unknown {
  if (typeof value === 'string') return COLOR.test(value) ? fn(value) : value;
  if (Array.isArray(value)) return value[0] === 'literal' ? value : value.map(v => mapColors(v, fn));
  if (value && typeof value === 'object') {
    const stops = (value as { stops?: unknown }).stops;
    if (Array.isArray(stops)) return { ...(value as Record<string, unknown>), stops: mapColors(stops, fn) };
  }
  return value;
}

const COLOR_PROPS: Record<string, string[]> = {
  background: ['background-color'],
  fill: ['fill-color', 'fill-outline-color'],
  line: ['line-color'],
  symbol: ['text-color', 'text-halo-color', 'icon-color', 'icon-halo-color'],
  circle: ['circle-color', 'circle-stroke-color'],
  'fill-extrusion': ['fill-extrusion-color'],
};

interface Spec { id: string; type: string; source?: string; 'source-layer'?: string; paint?: Record<string, unknown> }

const isWater = (l: Spec) => l.type === 'fill' && (/^(water|ocean)/.test(l['source-layer'] ?? '') || /water|ocean/i.test(l.id));

/** Each map's own colours, kept when the light look first replaces them. */
const originals = new WeakMap<MlMap, Map<string, unknown>>();

/** Puts the base map in the dark or the light look. Safe to call again and again. */
export function setBasemapLook(map: MlMap, look: BasemapLook): void {
  const layers = (map.getStyle() as unknown as { layers?: Spec[] } | undefined)?.layers;
  if (!layers) return;
  const kept: Map<string, unknown> = originals.get(map) ?? new Map<string, unknown>();
  originals.set(map, kept);
  for (const layer of layers) {
    const props = COLOR_PROPS[layer.type];
    if (!props) continue;
    if (layer.type !== 'background' && (!layer.source || map.getSource(layer.source)?.type !== 'vector')) continue;
    for (const prop of props) {
      const key = `${layer.id}\u0000${prop}`;
      if (look === 'light') {
        const dark = kept.has(key) ? kept.get(key) : layer.paint?.[prop];
        if (dark === undefined) continue;
        kept.set(key, dark);
        map.setPaintProperty(layer.id, prop, prop === 'fill-color' && isWater(layer) ? WATER_LIGHT : mapColors(dark, lighten));
      } else if (kept.has(key)) {
        map.setPaintProperty(layer.id, prop, kept.get(key));
        kept.delete(key);
      }
    }
  }
}
