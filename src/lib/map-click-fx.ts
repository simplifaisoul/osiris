/**
 * What the map does when an earthquake or a weather warning is clicked.
 *
 * Earthquake: the map gives a short shake sized to the magnitude, seismic
 * rings leave the epicentre, and USGS's event record is read for its ShakeMap
 * (drawn as shaking-intensity contours) and moment tensor (the fault diagram).
 * Weather: the warning's own area is outlined and breathes on the map, and
 * the NWS record is read for its hazard, impact, measured values and advice.
 *
 * Both read public, CORS-open feeds from the browser, only on a click. Each
 * returns stop(), which the caller runs when the card closes: it cancels the
 * requests and the animation and takes everything back off the map.
 */

import { LngLatBounds, Marker, type Map as MlMap } from 'maplibre-gl';
import { MMI_COLORS, SCENE_COLOR, firstSentences, nwsParameterRows, nwsSections, type WeatherScene } from './popup-visuals';

export interface Fx { stop(): void }

const SHAKEMAP_SRC = 'osp-fx-shakemap';
const ALERT_SRC = 'osp-fx-alert';
const FX_LAYERS = ['osp-fx-shakemap-line', 'osp-fx-shakemap-label', 'osp-fx-alert-glow', 'osp-fx-alert-fill', 'osp-fx-alert-line'];
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

const reducedMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Takes every effect layer and source off the map; safe after a style change. */
function clearFx(map: MlMap) {
  for (const id of FX_LAYERS) if (map.getLayer(id)) map.removeLayer(id);
  for (const id of [SHAKEMAP_SRC, ALERT_SRC]) if (map.getSource(id)) map.removeSource(id);
}

/** Rings leaving a point, as a DOM marker that never takes a click. */
function ripple(map: MlMap, lngLat: [number, number], color: string, sizePx: number, kind: string): Marker {
  const el = document.createElement('div');
  el.className = `osp-ripple osp-ripple-${kind}`;
  el.style.setProperty('--osp-ripple-size', `${Math.round(sizePx)}px`);
  el.style.setProperty('--osp-ripple-color', color);
  el.innerHTML = '<i></i><i></i><i></i>';
  return new Marker({ element: el, anchor: 'center' }).setLngLat(lngLat).addTo(map);
}

/** Bounds of every coordinate in a GeoJSON geometry tree. */
function boundsOf(geojson: unknown): LngLatBounds | null {
  let b: LngLatBounds | null = null;
  const walk = (c: unknown): void => {
    if (!Array.isArray(c)) return;
    if (typeof c[0] === 'number' && typeof c[1] === 'number') {
      const p: [number, number] = [c[0], c[1]];
      b = b ? b.extend(p) : new LngLatBounds(p, p);
      return;
    }
    c.forEach(walk);
  };
  const g = geojson as { type?: string; features?: { geometry?: { coordinates?: unknown } }[]; geometry?: { coordinates?: unknown }; coordinates?: unknown };
  if (g?.features) g.features.forEach(f => walk(f.geometry?.coordinates));
  else if (g?.geometry) walk(g.geometry.coordinates);
  else walk(g?.coordinates);
  return b;
}

/** Frames an area while leaving room above it for the card. */
function frame(map: MlMap, b: LngLatBounds, maxZoom: number) {
  const c = map.getContainer();
  const h = c.clientHeight, w = c.clientWidth;
  const top = Math.min(420, Math.round(h * 0.45));
  const side = Math.min(80, Math.round(w * 0.08));
  if (h - top - 40 < 120 || w - side * 2 < 160) return;
  map.fitBounds(b, { padding: { top, bottom: 40, left: side, right: side }, maxZoom, duration: reducedMotion() ? 0 : 1600 });
}

/* ── Earthquakes ───────────────────────────────────────────────────────── */

export interface QuakeDetails {
  /** ShakeMap's strongest shaking (MMI). */
  maxMmi?: number;
  /** Nodal plane 1 of the moment tensor or focal mechanism. */
  fault?: { strike: number; dip: number; rake: number };
  /** The ShakeMap contours are on the map. */
  shakemap: boolean;
  /** The event has a ShakeMap and its contours are still on their way. */
  shakemapPending?: boolean;
  /** The event record could not be read; the card stays as it is. */
  failed?: boolean;
  /** Review status of the solution: automatic or reviewed. */
  reviewed?: boolean;
}

export function startQuakeFx(
  map: MlMap,
  o: { id: string; lng: number; lat: number; mag: number; detail?: string; fetchDetail?: boolean },
  onDetails: (d: QuakeDetails) => void,
): Fx {
  const abort = new AbortController();
  const timers: ReturnType<typeof setTimeout>[] = [];
  let frameId = 0;
  let stopped = false;
  clearFx(map);

  const mag = Number.isFinite(o.mag) ? o.mag : 3;
  const marker = ripple(map, [o.lng, o.lat], '#CF7F40', Math.max(90, Math.min(280, 30 + mag * 30)), 'quake');

  // A shake sized to the magnitude: the canvas moves, the card does not.
  if (!reducedMotion()) {
    const canvas = map.getCanvasContainer();
    canvas.style.setProperty('--osp-shake', `${Math.max(1.5, Math.min(9, (mag - 2) * 1.6)).toFixed(1)}px`);
    canvas.classList.remove('osp-shake');
    void canvas.offsetWidth;
    canvas.classList.add('osp-shake');
    timers.push(setTimeout(() => canvas.classList.remove('osp-shake'), 900));
  }

  const detailUrl = /^https:\/\/earthquake\.usgs\.gov\//.test(o.detail ?? '')
    ? o.detail!
    : `https://earthquake.usgs.gov/earthquakes/feed/v1.0/detail/${encodeURIComponent(o.id)}.geojson`;

  let delivered: QuakeDetails | null = null;
  if (o.fetchDetail !== false && o.id) (async () => {
    const res = await fetch(detailUrl, { signal: abort.signal });
    if (!res.ok) { if (!stopped) onDetails({ shakemap: false, failed: true }); return; }
    const ev = await res.json();
    const products = ev?.properties?.products ?? {};
    const shakemap = products.shakemap?.[0];
    const mt = products['moment-tensor']?.[0] ?? products['focal-mechanism']?.[0];
    const np = (k: string) => Number(mt?.properties?.[`nodal-plane-1-${k}`]);
    const fault = mt && [np('strike'), np('dip'), np('rake')].every(Number.isFinite)
      ? { strike: np('strike'), dip: np('dip'), rake: np('rake') } : undefined;
    const contUrl: string | undefined = shakemap?.contents?.['download/cont_mmi.json']?.url;
    const maxMmi = Number(shakemap?.properties?.maxmmi);
    if (stopped) return;
    const drawable = !!contUrl && /^https:\/\/earthquake\.usgs\.gov\//.test(contUrl);
    const details: QuakeDetails = {
      maxMmi: Number.isFinite(maxMmi) && maxMmi > 0 ? maxMmi : undefined,
      fault,
      shakemap: false,
      shakemapPending: drawable,
      reviewed: ev?.properties?.status === 'reviewed',
    };
    delivered = details;
    onDetails(details);
    if (!drawable) return;

    const cont = await fetch(contUrl!, { signal: abort.signal }).then(r => (r.ok ? r.json() : null)).catch(() => null);
    if (stopped) return;
    if (!cont?.features?.length) { onDetails({ ...details, shakemapPending: false }); return; }
    clearFx(map);
    map.addSource(SHAKEMAP_SRC, { type: 'geojson', data: cont });
    // Under the earthquake dots, so the epicentre stays on top.
    const below = map.getLayer('eq-circles') ? 'eq-circles' : undefined;
    const whole = ['==', ['%', ['to-number', ['get', 'value']], 1], 0];
    map.addLayer({
      id: 'osp-fx-shakemap-line', type: 'line', source: SHAKEMAP_SRC,
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': ['interpolate', ['linear'], ['to-number', ['get', 'value']], ...MMI_COLORS.flat()] as any,
        'line-width': ['case', whole, 1.8, 0.9] as any,
        'line-opacity': 0,
      },
    }, below);
    map.addLayer({
      id: 'osp-fx-shakemap-label', type: 'symbol', source: SHAKEMAP_SRC,
      filter: whole as any,
      layout: {
        'symbol-placement': 'line', 'symbol-spacing': 260,
        'text-field': ['match', ['to-number', ['get', 'value']], ...ROMAN.flatMap((r, i) => (i ? [i, r] : [])), ''] as any,
        'text-font': ['Noto Sans Bold'], 'text-size': 11, 'text-keep-upright': true,
      },
      paint: {
        'text-color': ['interpolate', ['linear'], ['to-number', ['get', 'value']], ...MMI_COLORS.flat()] as any,
        'text-halo-color': '#000', 'text-halo-width': 1.4, 'text-opacity': 0,
      },
    }, below);
    // Fade the contours in as the camera frames them.
    const start = performance.now();
    const fade = (now: number) => {
      if (stopped || !map.getLayer('osp-fx-shakemap-line')) return;
      const t = Math.min(1, (now - start) / 900);
      map.setPaintProperty('osp-fx-shakemap-line', 'line-opacity', 0.9 * t);
      map.setPaintProperty('osp-fx-shakemap-label', 'text-opacity', t);
      if (t < 1) frameId = requestAnimationFrame(fade);
    };
    frameId = requestAnimationFrame(fade);
    const b = boundsOf(cont);
    if (b) frame(map, b, 8.5);
    onDetails({ ...details, shakemap: true, shakemapPending: false });
  })().catch(() => {
    // Offline, a broken record or a map error: the card keeps what it has and
    // drops its loading line. Aborted: nothing to do.
    if (!stopped) onDetails(delivered ? { ...delivered, shakemapPending: false } : { shakemap: false, failed: true });
  });

  return {
    stop() {
      stopped = true;
      abort.abort();
      timers.forEach(clearTimeout);
      cancelAnimationFrame(frameId);
      marker.remove();
      map.getCanvasContainer().classList.remove('osp-shake');
      try { clearFx(map); } catch { /* map already gone */ }
    },
  };
}

/* ── Weather warnings ──────────────────────────────────────────────────── */

export interface AlertDetails {
  sections: Record<string, string>;
  params: { label: string; value: string }[];
  instruction: string;
  /** The warning's area is on the map. */
  area: boolean;
  /** The warning has an area and it is still being drawn. */
  areaPending?: boolean;
  /** The NWS record could not be read; the card stays as it is. */
  failed?: boolean;
}

export function startAlertFx(
  map: MlMap,
  o: { url?: string; lng: number; lat: number; scene: WeatherScene },
  onDetails: (d: AlertDetails) => void,
): Fx {
  const abort = new AbortController();
  let frameId = 0;
  let stopped = false;
  clearFx(map);
  const color = SCENE_COLOR[o.scene];
  const marker = ripple(map, [o.lng, o.lat], color, 120, 'wx');

  const nws = /^https:\/\/api\.weather\.gov\/alerts\//.test(o.url ?? '');
  let delivered: AlertDetails | null = null;
  if (nws) (async () => {
    const get = async (u: string) => {
      const r = await fetch(u, { signal: abort.signal, headers: { Accept: 'application/geo+json' } });
      return r.ok ? r.json() : null;
    };
    const alert = await get(o.url!);
    if (stopped) return;
    if (!alert) { onDetails({ sections: {}, params: [], instruction: '', area: false, failed: true }); return; }
    const props = alert.properties ?? {};
    // Most warnings carry their own polygon; the rest name forecast zones.
    let area: unknown = alert.geometry ? { type: 'FeatureCollection', features: [{ type: 'Feature', geometry: alert.geometry, properties: {} }] } : null;
    if (!area && Array.isArray(props.affectedZones)) {
      const zones = (await Promise.all(props.affectedZones.slice(0, 6)
        .filter((z: unknown) => /^https:\/\/api\.weather\.gov\/zones\//.test(String(z)))
        .map((z: string) => get(z).catch(() => null))))
        .filter((z: { geometry?: unknown } | null) => z?.geometry);
      if (zones.length) area = { type: 'FeatureCollection', features: zones.map((z: { geometry: unknown }) => ({ type: 'Feature', geometry: z.geometry, properties: {} })) };
    }
    if (stopped) return;
    const details: AlertDetails = {
      sections: nwsSections(props.description),
      params: nwsParameterRows(props.parameters),
      instruction: firstSentences(props.instruction),
      area: false,
      areaPending: !!area,
    };
    delivered = details;
    onDetails(details);
    if (!area) return;

    clearFx(map);
    map.addSource(ALERT_SRC, { type: 'geojson', data: area as any });
    // Under the warning dots, so the one that was clicked stays on top.
    const below = map.getLayer('weather-dots') ? 'weather-dots' : undefined;
    map.addLayer({ id: 'osp-fx-alert-fill', type: 'fill', source: ALERT_SRC, paint: { 'fill-color': color, 'fill-opacity': 0.2 } }, below);
    map.addLayer({ id: 'osp-fx-alert-glow', type: 'line', source: ALERT_SRC, paint: { 'line-color': color, 'line-width': 12, 'line-blur': 8, 'line-opacity': 0.35 } }, below);
    map.addLayer({ id: 'osp-fx-alert-line', type: 'line', source: ALERT_SRC, layout: { 'line-join': 'round' }, paint: { 'line-color': color, 'line-width': 2, 'line-dasharray': [3, 2], 'line-opacity': 1 } }, below);
    // The area breathes while the card is open.
    if (!reducedMotion()) {
      let last = 0;
      const breathe = (now: number) => {
        if (stopped || !map.getLayer('osp-fx-alert-fill')) return;
        if (now - last > 80) {
          last = now;
          const k = (Math.sin(now / 520) + 1) / 2;
          map.setPaintProperty('osp-fx-alert-fill', 'fill-opacity', 0.12 + 0.2 * k);
          map.setPaintProperty('osp-fx-alert-glow', 'line-opacity', 0.2 + 0.3 * k);
        }
        frameId = requestAnimationFrame(breathe);
      };
      frameId = requestAnimationFrame(breathe);
    }
    const b = boundsOf(area);
    if (b) frame(map, b, 10);
    onDetails({ ...details, area: true, areaPending: false });
  })().catch(() => {
    if (!stopped) onDetails(delivered ? { ...delivered, areaPending: false } : { sections: {}, params: [], instruction: '', area: false, failed: true });
  });

  return {
    stop() {
      stopped = true;
      abort.abort();
      cancelAnimationFrame(frameId);
      marker.remove();
      try { clearFx(map); } catch { /* map already gone */ }
    },
  };
}

/** A soft ring at a point, for hazards with no area to draw (GDACS, EONET). */
export function startPulseFx(map: MlMap, o: { lng: number; lat: number; scene: WeatherScene }): Fx {
  clearFx(map);
  const marker = ripple(map, [o.lng, o.lat], SCENE_COLOR[o.scene], 130, 'wx');
  return { stop() { marker.remove(); } };
}

