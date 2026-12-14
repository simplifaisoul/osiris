import { Map as MlMap } from 'maplibre-gl';

/**
 * OSIRIS — the camera icon.
 *
 * Cameras on the CCTV layer used to be coloured dots, tinted by the theme. They
 * are now a white bullet-camera icon at every zoom, from the whole globe down
 * to the street, whatever the theme.
 *
 * OsirisMap adds the layer as a circle layer called `cctv-dots`. Rather than
 * rewrite that 200 KB component, this module stands in for just that one call:
 * when the map is asked for the `cctv-dots` circle layer it adds a symbol layer
 * of the same id and source instead, with the icon drawn below. Everything that
 * refers to the layer by id (click, hover, show and hide) goes on working, and
 * a later attempt to tint it with `circle-color` is ignored, since the icon is
 * white on purpose.
 *
 * It is imported for its effect, by live-clouds-layer.ts, which OsirisMap loads
 * before it creates the map. To fold this into OsirisMap proper later, replace
 * its `cctv-dots` addLayer call with cameraLayer('cctv') and call ensureIcon(map)
 * first; then this file's patch can go.
 */

export const CCTV_ICON_ID = 'osiris-cctv';
const SIZE = 96; // bitmap pixels
const PIXEL_RATIO = 3; // so the icon is 32 CSS pixels at icon-size 1
const FLAG = '__osirisCctvIcon';

const WHITE = '#ffffff';
const BODY_DARK = '#0b121a';

function draw(): { width: number; height: number; data: Uint8Array } | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const g = canvas.getContext('2d');
  if (!g) return null;
  const s = SIZE;

  const poly = (pts: [number, number][], fill: string) => {
    g.fillStyle = fill;
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x * s, y * s) : g.moveTo(x * s, y * s)));
    g.closePath();
    g.fill();
  };
  const oval = (cx: number, cy: number, rx: number, ry: number, fill: string) => {
    g.fillStyle = fill;
    g.beginPath();
    g.ellipse(cx * s, cy * s, rx * s, ry * s, 0, 0, Math.PI * 2);
    g.fill();
  };

  // A dark disc under it, so the white reads on bright satellite imagery too.
  oval(0.5, 0.5, 0.46, 0.46, 'rgba(5,8,12,0.62)');
  g.strokeStyle = 'rgba(255,255,255,0.22)';
  g.lineWidth = s * 0.012;
  g.beginPath();
  g.arc(s / 2, s / 2, s * 0.46, 0, Math.PI * 2);
  g.stroke();

  // Mount and base.
  poly([[0.375, 0.55], [0.425, 0.55], [0.425, 0.74], [0.375, 0.74]], WHITE);
  poly([[0.27, 0.73], [0.53, 0.73], [0.53, 0.79], [0.27, 0.79]], WHITE);
  // Body, with a dark panel set into it.
  poly([[0.16, 0.36], [0.66, 0.28], [0.70, 0.54], [0.20, 0.62]], WHITE);
  poly([[0.20, 0.40], [0.62, 0.33], [0.65, 0.50], [0.23, 0.57]], BODY_DARK);
  // Sun shield along the top.
  poly([[0.14, 0.33], [0.66, 0.25], [0.67, 0.29], [0.15, 0.37]], WHITE);
  // Lens barrel, lens and glint.
  oval(0.72, 0.42, 0.10, 0.16, WHITE);
  oval(0.72, 0.42, 0.06, 0.10, BODY_DARK);
  oval(0.72, 0.41, 0.02, 0.03, WHITE);
  oval(0.69, 0.36, 0.012, 0.018, 'rgba(255,255,255,0.9)');
  // The status light.
  oval(0.84, 0.20, 0.04, 0.04, '#ff3b3b');

  return { width: s, height: s, data: new Uint8Array(g.getImageData(0, 0, s, s).data) };
}

/** Puts the icon on the map's style, once; a new style starts without it, so this is asked again each time the layer is added. */
export function ensureIcon(map: MlMap): void {
  if (map.hasImage(CCTV_ICON_ID)) return;
  const image = draw();
  if (image) map.addImage(CCTV_ICON_ID, image, { pixelRatio: PIXEL_RATIO });
}

/** The layer that shows cameras: the icon at every zoom, a little larger as you come in. */
export function cameraLayer(source: string) {
  return {
    id: 'cctv-dots',
    type: 'symbol',
    source,
    layout: {
      'icon-image': CCTV_ICON_ID,
      'icon-size': ['interpolate', ['linear'], ['zoom'], 1, 0.42, 4, 0.5, 8, 0.62, 12, 0.8, 15, 1],
      'icon-allow-overlap': true,
      'icon-ignore-placement': true,
    },
  };
}

/* eslint-disable @typescript-eslint/no-explicit-any */
const proto = MlMap.prototype as any;
if (!proto[FLAG]) {
  proto[FLAG] = true;

  const addLayer = proto.addLayer;
  proto.addLayer = function (this: MlMap, layer: any, before?: string) {
    if (layer && layer.id === 'cctv-dots' && layer.type === 'circle') {
      try {
        ensureIcon(this);
        return addLayer.call(this, cameraLayer(layer.source), before);
      } catch (e) {
        console.warn('[OSIRIS] Camera icon unavailable, using the dot:', e instanceof Error ? e.message : e);
      }
    }
    return addLayer.call(this, layer, before);
  };

  const setPaintProperty = proto.setPaintProperty;
  proto.setPaintProperty = function (this: MlMap, id: string, name: string, value: unknown, options?: unknown) {
    // The icon is white whatever the theme, so the theme's tint is not applied to it.
    if (id === 'cctv-dots' && name === 'circle-color') return this;
    return setPaintProperty.call(this, id, name, value, options);
  };
}
