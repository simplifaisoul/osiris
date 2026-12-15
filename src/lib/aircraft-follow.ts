import type { Map as MlMap } from 'maplibre-gl';
import { aircraftModelSpec } from './aircraft-models';
import { createAircraftLayer } from './aircraft-3d-layer';
import {
  approachPose, blendPlans, chasePlan, cockpitPlan, easeLook, flightPathDeg, getAircraftView, getLook, getViewMode,
  LOOK_REST, MAX_PITCH_DEG, MODEL_SCALE, poseAt, resetLook, setViewMode, subscribeAircraftView, subscribeViewMode,
  type AircraftPose, type CameraPlan, type Look,
} from './aircraft-view';

/**
 * OSIRIS — the camera that flies with the selected aircraft
 *
 * Watches the view mode the aircraft card sets (off, 3D, cockpit) and, while
 * one is on, moves the map's camera every frame to where that view puts it,
 * from the position the card publishes each second carried on at the
 * aircraft's own speed. In 3D it also draws the model; in cockpit the camera
 * is the aircraft, so there is nothing to draw.
 *
 * Moving the map by hand, or with the zoom and pan buttons, leaves the view.
 */

const LAYER_ID = 'ac-3d';
/** The flat marker and ring of the selected aircraft, hidden while the model stands in for them. */
const MARKER_LAYERS = ['sel-ac-icon', 'sel-ac-ring'];
const FLY_IN_MS = 1400;

const smoothstep = (t: number) => t * t * (3 - 2 * t);

export function attachAircraftFollow(map: MlMap): () => void {
  const layer = createAircraftLayer(LAYER_ID);
  let raf = 0;
  let entry: { at: number; from: CameraPlan } | null = null;
  let shown: AircraftPose | null = null;
  let lastFrame = 0;
  let shownLook: Look = LOOK_REST;

  const setMarkers = (show: boolean) => {
    for (const id of MARKER_LAYERS) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', show ? 'visible' : 'none');
  };
  const readCamera = (): CameraPlan => {
    const c = map.getCenter();
    return { center: { lng: c.lng, lat: c.lat }, zoom: map.getZoom(), bearing: map.getBearing(), pitch: map.getPitch() };
  };

  const frame = (now: number) => {
    raf = 0;
    const mode = getViewMode();
    const state = getAircraftView();
    if (mode === 'off' || !state) return;

    const dt = lastFrame ? Math.min(0.25, (now - lastFrame) / 1000) : 0;
    lastFrame = now;
    shown = approachPose(shown, poseAt(state, now), dt);
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    shownLook = easeLook(shownLook, getLook(), dt * 1000, reduceMotion);

    // Terrain caps the tilt at 60°, and the cockpit looks nearly level.
    if (map.getMaxPitch() < MAX_PITCH_DEG) map.setMaxPitch(MAX_PITCH_DEG);
    const height = map.getCanvas().clientHeight || 800;
    const spec = aircraftModelSpec(state.typeCode, { helicopter: state.helicopter });
    const plan = mode === 'cockpit'
      ? cockpitPlan(shown, flightPathDeg(state), height, 0, shownLook)
      : chasePlan(shown, spec.lengthM * MODEL_SCALE, height, 0, shownLook);

    const t = entry ? Math.min(1, (now - entry.at) / FLY_IN_MS) : 1;
    const cam = entry && t < 1 ? blendPlans(entry.from, plan, smoothstep(t)) : plan;
    map.jumpTo({ center: [cam.center.lng, cam.center.lat], zoom: cam.zoom, bearing: cam.bearing, pitch: cam.pitch });

    layer.setModel(mode === 'chase' ? spec : null, { typeCode: state.typeCode, helicopter: state.helicopter });
    layer.setPose(shown);
    raf = requestAnimationFrame(frame);
  };

  const onMode = () => {
    const mode = getViewMode();
    // Each view starts looking straight ahead (cockpit) or from behind (3D).
    resetLook();
    shownLook = LOOK_REST;
    if (mode === 'off') {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      entry = null;
      shown = null;
      lastFrame = 0;
      layer.setPose(null);
      layer.setModel(null);
      if (map.getLayer(LAYER_ID)) map.removeLayer(LAYER_ID);
      setMarkers(true);
      return;
    }
    if (!map.getLayer(LAYER_ID)) map.addLayer(layer as unknown as Parameters<MlMap['addLayer']>[0]);
    setMarkers(false);
    entry = { at: performance.now(), from: readCamera() };
    lastFrame = 0;
    if (!raf) raf = requestAnimationFrame(frame);
  };

  const onAircraft = (state: unknown) => {
    // The card is gone: so is anything to follow.
    if (!state) { setViewMode('off'); return; }
    if (getViewMode() !== 'off' && !raf) raf = requestAnimationFrame(frame);
  };

  // A move with an originalEvent is the operator's; ours has none.
  const onMoveStart = (e: { originalEvent?: unknown }) => {
    if (e.originalEvent && getViewMode() !== 'off') setViewMode('off');
  };
  // The zoom and pan buttons move the map without an event of that kind.
  const onPointerDown = (e: PointerEvent) => {
    if (getViewMode() !== 'off' && e.target instanceof Element && e.target.closest('[data-map-controls]')) setViewMode('off');
  };

  const offMode = subscribeViewMode(onMode);
  const offAircraft = subscribeAircraftView(onAircraft);
  map.on('movestart', onMoveStart);
  document.addEventListener('pointerdown', onPointerDown, true);

  return () => {
    offMode();
    offAircraft();
    map.off('movestart', onMoveStart);
    document.removeEventListener('pointerdown', onPointerDown, true);
    if (raf) cancelAnimationFrame(raf);
    try {
      if (map.getLayer(LAYER_ID)) map.removeLayer(LAYER_ID);
      setMarkers(true);
    } catch { /* the map is already gone */ }
    setViewMode('off');
  };
}
