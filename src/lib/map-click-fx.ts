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
import { MMI_COLORS, SCENE_COLOR, aftershockRadiusKm, firstSentences, nwsParameterRows, nwsSections, topContour, type WeatherScene } from './popup-visuals';

export interface Fx { stop(): void }

const SHAKEMAP_SRC = 'osp-fx-shakemap';
const ALERT_SRC = 'osp-fx-alert';
const SEQ_SRC = 'osp-fx-seq';
const FX_LAYERS = ['osp-fx-seq', 'osp-fx-shakemap-line', 'osp-fx-shakemap-label', 'osp-fx-alert-glow', 'osp-fx-alert-fill', 'osp-fx-alert-line'];
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

const reducedMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Takes every effect layer and source off the map; safe after a style change. */
function clearFx(map: MlMap) {
  for (const id of FX_LAYERS) if (map.getLayer(id)) map.removeLayer(id);
  for (const id of [SHAKEMAP_SRC, SEQ_SRC, ALERT_SRC]) if (map.getSource(id)) map.removeSource(id);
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

export interface QuakeSequence {
  /** Search radius around the epicentre, km. */
  radiusKm: number;
  /** Smallest magnitude counted. */
  minMag: number;
  /** Every M≥minMag event inside the radius since the mainshock, oldest first. */
  events: { t: number; mag: number; lng: number; lat: number }[];
  /** USGS returned as many as it was asked for: there are more. */
  capped: boolean;
}

export interface QuakeDetails {
  /** ShakeMap's strongest shaking on land (MMI); absent for a quake whose shaking stays at sea. */
  maxMmi?: number;
  /** The strongest whole-number contour drawn on the map: the top of the card's ShakeMap scale. */
  shakemapTop?: number;
  /** Nodal plane 1 of the moment tensor or focal mechanism. */
  fault?: { strike: number; dip: number; rake: number };
  /** The ShakeMap contours are on the map. */
  shakemap: boolean;
  /** The USGS event record is still being read. */
  recordPending?: boolean;
  /** The event has a ShakeMap and its contours are still on their way. */
  shakemapPending?: boolean;
  /** Review status of the solution: automatic or reviewed. */
  reviewed?: boolean;
  /** The aftershocks so far, once counted. */
  sequence?: QuakeSequence;
  /** The aftershocks are still being counted. */
  sequencePending?: boolean;
}

const SEQUENCE_MIN_MAG = 2.5;
const SEQUENCE_LIMIT = 2000;

export function startQuakeFx(
  map: MlMap,
  o: { id: string; lng: number; lat: number; mag: number; time?: number | null; detail?: string; fetchDetail?: boolean },
  onDetails: (d: QuakeDetails) => void,
): Fx {
  const abort = new AbortController();
  const timers: ReturnType<typeof setTimeout>[] = [];
  const frames = new Set<number>();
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

  /** Fades a layer's paint property up to `to`. */
  const fadeIn = (layer: string, props: Parameters<MlMap['setPaintProperty']>[1][], to: number, ms = 900) => {
    const start = performance.now();
    const step = (now: number) => {
      if (stopped || !map.getLayer(layer)) return;
      // A frame can be stamped a little before the fade began.
      const t = Math.max(0, Math.min(1, (now - start) / ms));
      for (const p of props) map.setPaintProperty(layer, p, to * t);
      if (t < 1) frames.add(requestAnimationFrame(step));
    };
    frames.add(requestAnimationFrame(step));
  };

  const wantRecord = o.fetchDetail !== false && !!o.id;
  const wantSequence = wantRecord && Number.isFinite(o.time) && (o.time as number) > 0 && mag >= 3.5;
  let state: QuakeDetails = { shakemap: false, recordPending: wantRecord, sequencePending: wantSequence };
  const emit = (patch: Partial<QuakeDetails>) => {
    state = { ...state, ...patch };
    if (!stopped) onDetails(state);
  };

  // The camera frames the ShakeMap; with none, the aftershocks.
  let framed = false;
  let shakeBounds: LngLatBounds | null = null;
  let seqBounds: LngLatBounds | null = null;
  const tryFrame = () => {
    if (framed || stopped) return;
    if (shakeBounds) { framed = true; frame(map, shakeBounds, 8.5); return; }
    if (!state.recordPending && !state.shakemapPending && seqBounds) { framed = true; frame(map, seqBounds, 9); }
  };

  // Under the earthquake dots, so the epicentre stays on top; the contours
  // under the aftershocks.
  const dots = () => (map.getLayer('eq-circles') ? 'eq-circles' : undefined);

  const detailUrl = /^https:\/\/earthquake\.usgs\.gov\//.test(o.detail ?? '')
    ? o.detail!
    : `https://earthquake.usgs.gov/earthquakes/feed/v1.0/detail/${encodeURIComponent(o.id)}.geojson`;

  if (wantRecord) (async () => {
    const res = await fetch(detailUrl, { signal: abort.signal });
    if (!res.ok) { emit({ recordPending: false }); tryFrame(); return; }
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
    emit({
      recordPending: false,
      maxMmi: Number.isFinite(maxMmi) && maxMmi > 0 ? maxMmi : undefined,
      fault,
      shakemapPending: drawable,
      reviewed: ev?.properties?.status === 'reviewed',
    });
    if (!drawable) { tryFrame(); return; }

    const cont = await fetch(contUrl!, { signal: abort.signal }).then(r => (r.ok ? r.json() : null)).catch(() => null);
    if (stopped) return;
    if (!cont?.features?.length) { emit({ shakemapPending: false }); tryFrame(); return; }
    map.addSource(SHAKEMAP_SRC, { type: 'geojson', data: cont });
    const below = map.getLayer('osp-fx-seq') ? 'osp-fx-seq' : dots();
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
        'text-font': ['Open Sans Bold', 'Noto Sans Bold'], 'text-size': 11, 'text-keep-upright': true,
      },
      paint: {
        'text-color': ['interpolate', ['linear'], ['to-number', ['get', 'value']], ...MMI_COLORS.flat()] as any,
        'text-halo-color': '#000', 'text-halo-width': 1.4, 'text-opacity': 0,
      },
    }, below);
    // Fade the contours in as the camera frames them.
    fadeIn('osp-fx-shakemap-line', ['line-opacity'], 0.9);
    fadeIn('osp-fx-shakemap-label', ['text-opacity'], 1);
    shakeBounds = boundsOf(cont);
    emit({ shakemap: true, shakemapPending: false, shakemapTop: topContour(cont) });
    tryFrame();
  })().catch(() => {
    // Offline, a broken record or a map error: the card keeps what it has and
    // drops its loading line. Aborted: nothing to do.
    if (!stopped) emit({ recordPending: false, shakemapPending: false });
  });

  // The aftershocks: every M2.5+ event USGS has inside the radius since the mainshock.
  if (wantSequence) (async () => {
    const radiusKm = aftershockRadiusKm(mag);
    const q = new URLSearchParams({
      format: 'geojson', starttime: new Date(o.time as number).toISOString(),
      latitude: o.lat.toFixed(4), longitude: o.lng.toFixed(4), maxradiuskm: String(radiusKm),
      minmagnitude: String(SEQUENCE_MIN_MAG), orderby: 'time-asc', limit: String(SEQUENCE_LIMIT),
    });
    const res = await fetch(`https://earthquake.usgs.gov/fdsnws/event/1/query?${q}`, { signal: abort.signal });
    // 204 is the FDSN answer for "no events".
    const j = res.status === 204 ? { features: [] } : res.ok ? await res.json() : null;
    if (stopped) return;
    if (!Array.isArray(j?.features)) { emit({ sequencePending: false }); return; }
    type Row = { id?: string; properties?: { mag?: number; time?: number }; geometry?: { coordinates?: number[] } };
    const events = (j.features as Row[])
      .map(f => ({ id: f.id, t: Number(f.properties?.time), mag: Number(f.properties?.mag), lng: Number(f.geometry?.coordinates?.[0]), lat: Number(f.geometry?.coordinates?.[1]) }))
      // Not the mainshock itself, under its own ID or another network's.
      .filter(e => e.id !== o.id && [e.t, e.mag, e.lng, e.lat].every(Number.isFinite) && !(Math.abs(e.t - (o.time as number)) < 5000 && Math.abs(e.mag - mag) < 0.4))
      .map(({ t, mag: m, lng, lat }) => ({ t, mag: m, lng, lat }));
    const sequence: QuakeSequence = { radiusKm, minMag: SEQUENCE_MIN_MAG, events, capped: j.features.length >= SEQUENCE_LIMIT };
    if (events.length) {
      map.addSource(SEQ_SRC, {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: events.map(e => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [e.lng, e.lat] }, properties: { mag: e.mag } })) },
      });
      map.addLayer({
        id: 'osp-fx-seq', type: 'circle', source: SEQ_SRC,
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['get', 'mag'], 2.5, 2, 5, 4.5, 7, 8] as any,
          'circle-color': ['step', ['get', 'mag'], '#9A8C78', 4, '#CB9C55', 5.5, '#CF7F40'] as any,
          'circle-opacity': 0,
          'circle-stroke-color': '#0B0907',
          'circle-stroke-width': 0.8,
          'circle-stroke-opacity': 0,
        },
      }, dots());
      fadeIn('osp-fx-seq', ['circle-opacity', 'circle-stroke-opacity'], 0.85, 700);
      if (events.length >= 3) seqBounds = boundsOf({ type: 'MultiPoint', coordinates: [[o.lng, o.lat], ...events.map(e => [e.lng, e.lat])] });
    }
    emit({ sequence, sequencePending: false });
    tryFrame();
  })().catch(() => {
    if (!stopped) emit({ sequencePending: false });
  });

  return {
    stop() {
      stopped = true;
      abort.abort();
      timers.forEach(clearTimeout);
      frames.forEach(cancelAnimationFrame);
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
      instruction: firstSentences(props.instruction, 700),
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

