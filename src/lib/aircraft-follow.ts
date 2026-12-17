import type { Map as MlMap } from 'maplibre-gl';
import { aircraftModelSpec } from './aircraft-models';
import { createAircraftLayer } from './aircraft-3d-layer';
import { sunElevation } from './live-clouds';
import {
  approachPose, blendPlans, chasePlan, cockpitPlan, dragLook, easeLook, flightPathDeg, getAircraftView, getChaseScale,
  earthEdgeY, getLook, getTraffic, getViewMode, LOOK_REST, MAX_PITCH_DEG, MODEL_SCALE, nearbyContacts, planAltM, poseAt, resetLook,
  setChaseScale, setLook, setViewMode, skyBackdrop, skyStrength, subscribeAircraftView, subscribeViewMode, viewSky, wheelChaseScale,
  type AircraftPose, type CameraPlan, type Look, type ViewSky,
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
 * While a view is open the map's own handling of the pointer is held back:
 * dragging looks around, the wheel moves the 3D camera nearer or further, and
 * a tap does nothing (on the map a tap would let the aircraft go). The sky is
 * lit by the sun where the aircraft is, and the other aircraft nearby are
 * placed at their altitude for the HUD to tag, in place of their flat icons.
 * The zoom and pan buttons leave the view.
 */

const LAYER_ID = 'ac-3d';
/** The flat marker and ring of the selected aircraft, hidden while the model stands in for them. */
const MARKER_LAYERS = ['sel-ac-icon', 'sel-ac-ring'];
/** Every aircraft's flat icon: drawn on the ground, they would read as ground traffic from the air. */
const FLIGHT_LAYERS = ['fl-commercial', 'fl-private', 'fl-jets', 'fl-military'];
const FLY_IN_MS = 1400;
const CONTACTS_EVERY_MS = 1000;
const SKY_EVERY_MS = 30_000;
/** Pointer events the map must not see while a view is open. */
const HELD_EVENTS = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'mousedown', 'mousemove', 'mouseup', 'click', 'dblclick', 'contextmenu', 'touchstart', 'touchmove', 'touchend', 'wheel'] as const;

const smoothstep = (t: number) => t * t * (3 - 2 * t);

export function attachAircraftFollow(map: MlMap): () => void {
  const layer = createAircraftLayer(LAYER_ID);
  let raf = 0;
  let entry: { at: number; from: CameraPlan } | null = null;
  let shown: AircraftPose | null = null;
  let lastFrame = 0;
  let shownLook: Look = LOOK_REST;
  let contactsAt = 0;
  let skyAt = 0;
  /** What the map had before the view changed it, to put back after. */
  let saved: { sky: unknown; visibility: Map<string, unknown> } | null = null;
  let sky: ViewSky | null = null;
  let backdrop = '';
  let drag: { id: number; x: number; y: number; look: Look } | null = null;

  const setMarkers = (show: boolean) => {
    for (const id of MARKER_LAYERS) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', show ? 'visible' : 'none');
  };
  const readCamera = (): CameraPlan => {
    const c = map.getCenter();
    return { center: { lng: c.lng, lat: c.lat }, zoom: map.getZoom(), bearing: map.getBearing(), pitch: map.getPitch() };
  };

  // ── What the view changes on the map, and puts back ──────────────────────
  const takeOver = () => {
    if (saved) return;
    const visibility = new Map<string, unknown>();
    for (const id of FLIGHT_LAYERS) {
      if (!map.getLayer(id)) continue;
      visibility.set(id, map.getLayoutProperty(id, 'visibility'));
      map.setLayoutProperty(id, 'visibility', 'none');
    }
    saved = { sky: map.getSky(), visibility };
    skyAt = 0;
  };
  const giveBack = () => {
    if (!saved) return;
    for (const [id, value] of saved.visibility) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', value === 'none' ? 'none' : 'visible');
    try { map.setSky((saved.sky ?? {}) as Parameters<MlMap['setSky']>[0]); } catch { /* the style is going */ }
    saved = null;
    sky = null;
    setBackdrop('');
  };
  const paintSky = (pose: AircraftPose) => {
    const sun = sunElevation(Date.now())((pose.lat * Math.PI) / 180, (pose.lng * Math.PI) / 180);
    sky = viewSky(sun);
    try { map.setSky(sky); } catch { /* sky not supported here */ }
  };
  // The sky behind the map, which the globe leaves black (see skyBackdrop).
  const setBackdrop = (css: string) => {
    if (css === backdrop) return;
    backdrop = css;
    map.getCanvas().style.background = css;
  };

  // ── The pointer, while a view is open ────────────────────────────────────
  const container = map.getContainer();
  const onCanvas = (e: Event) => e.target instanceof Node && map.getCanvasContainer().contains(e.target);
  const hold = (e: Event) => {
    if (getViewMode() === 'off' || !onCanvas(e)) return;
    e.stopPropagation();
    if (e.type === 'wheel') {
      e.preventDefault();
      if (getViewMode() === 'chase') setChaseScale(wheelChaseScale(getChaseScale(), (e as WheelEvent).deltaY));
      return;
    }
    if (e.type === 'contextmenu') { e.preventDefault(); return; }
    if (!(e instanceof PointerEvent)) return;
    if (e.type === 'pointerdown') {
      if (drag || (e.pointerType === 'mouse' && e.button !== 0)) return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, look: getLook() };
      (e.target as Element).setPointerCapture?.(e.pointerId);
    } else if (drag && e.pointerId === drag.id) {
      if (e.type === 'pointermove') {
        setLook(dragLook(drag.look, e.clientX - drag.x, e.clientY - drag.y, map.getCanvas().clientHeight || 800));
      } else {
        drag = null;
      }
    }
  };
  const holdInput = (on: boolean) => {
    for (const type of HELD_EVENTS) {
      if (on) container.addEventListener(type, hold, { capture: true, passive: false });
      else container.removeEventListener(type, hold, { capture: true });
    }
    container.style.cursor = on ? 'grab' : '';
    if (!on) drag = null;
  };

  // ── Each frame ───────────────────────────────────────────────────────────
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
      : chasePlan(shown, spec.lengthM * MODEL_SCALE, height, 0, shownLook, getChaseScale());

    const t = entry ? Math.min(1, (now - entry.at) / FLY_IN_MS) : 1;
    const cam = entry && t < 1 ? blendPlans(entry.from, plan, smoothstep(t)) : plan;
    map.jumpTo({ center: [cam.center.lng, cam.center.lat], zoom: cam.zoom, bearing: cam.bearing, pitch: cam.pitch });

    if (now - skyAt > SKY_EVERY_MS) { skyAt = now; paintSky(shown); }
    if (sky) {
      const altM = planAltM(cam, height);
      setBackdrop(skyBackdrop(sky, earthEdgeY(altM, 90 - cam.pitch, height), height, skyStrength(altM)));
    }
    if (now - contactsAt > CONTACTS_EVERY_MS) {
      contactsAt = now;
      layer.setContacts(nearbyContacts(getTraffic(), { icao24: state.icao24, lng: shown.lng, lat: shown.lat }, Date.now()));
    }

    layer.setModel(mode === 'chase' ? spec : null);
    layer.setPose(shown);
    raf = requestAnimationFrame(frame);
  };

  const onMode = () => {
    const mode = getViewMode();
    // Each view starts looking straight ahead (cockpit) or from behind (3D), at the usual distance.
    resetLook();
    setChaseScale(1);
    shownLook = LOOK_REST;
    if (mode === 'off') {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      entry = null;
      shown = null;
      lastFrame = 0;
      layer.setContacts([]);
      layer.setPose(null);
      layer.setModel(null);
      if (map.getLayer(LAYER_ID)) map.removeLayer(LAYER_ID);
      setMarkers(true);
      holdInput(false);
      giveBack();
      return;
    }
    if (!map.getLayer(LAYER_ID)) map.addLayer(layer as unknown as Parameters<MlMap['addLayer']>[0]);
    setMarkers(false);
    holdInput(true);
    takeOver();
    contactsAt = 0;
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
    holdInput(false);
    if (raf) cancelAnimationFrame(raf);
    try {
      if (map.getLayer(LAYER_ID)) map.removeLayer(LAYER_ID);
      setMarkers(true);
      giveBack();
    } catch { /* the map is already gone */ }
    setViewMode('off');
  };
}
