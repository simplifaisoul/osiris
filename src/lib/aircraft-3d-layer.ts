import type { CustomLayerInterface, CustomRenderMethodInput, Map as MlMap } from 'maplibre-gl';
import { MercatorCoordinate } from 'maplibre-gl';
import type * as ThreeNS from 'three';
import { buildAircraftModel, type AircraftSpec } from './aircraft-models';
import { MODEL_SCALE, publishContactsOnScreen, yawForHeading, type AircraftPose, type Contact, type ContactOnScreen } from './aircraft-view';

/**
 * OSIRIS — the selected aircraft as a 3D model on the map
 *
 * A MapLibre custom layer that draws one aircraft with three.js, in the map's
 * own WebGL context so the terrain and buildings hide it where they should.
 * The model is the one the card's 3D MODEL view shows (buildAircraftModel),
 * drawn at the aircraft's real position, altitude and track, MODEL_SCALE times
 * life size so it can be seen from the chase camera.
 *
 * three.js draws in a frame of X east, Y up, Z south. The layer's projection
 * matrix is MapLibre's mercator matrix times a translation to the aircraft, a
 * scale from metres to mercator units, and a swap of Y and Z into mercator's
 * east, south, up. That swap is a mirror, which is right: mercator is itself
 * a mirror of east, north, up. The heading is a rotation of the model, not of
 * the matrix, so the light stays fixed to the world rather than turning with
 * the aircraft.
 *
 * The mercator matrix is used throughout. On the globe projection it is exact
 * only once the map is zoomed in past about 12, where the chase and cockpit
 * views mostly are; further out the model sits a little off.
 */

export interface AircraftLayer extends CustomLayerInterface {
  /** Which model to draw; null draws none. */
  setModel(spec: AircraftSpec | null): void;
  /** Where it is and which way it points; null draws none. */
  setPose(pose: AircraftPose | null): void;
  /**
   * Other aircraft to place on screen. Each frame the layer works out where
   * the camera draws them, at their altitude, and publishes that for the HUD.
   */
  setContacts(list: Contact[]): void;
}

/**
 * Where a point at `altM` lands on screen, in CSS pixels, through the map's
 * matrix; null behind the camera or well off screen.
 */
function toScreen(m: ArrayLike<number>, c: Contact, w: number, h: number): { x: number; y: number } | null {
  const p = MercatorCoordinate.fromLngLat({ lng: c.lng, lat: c.lat }, c.altM);
  const cw = m[3] * p.x + m[7] * p.y + m[11] * p.z + m[15];
  if (!(cw > 0)) return null;
  const nx = (m[0] * p.x + m[4] * p.y + m[8] * p.z + m[12]) / cw;
  const ny = (m[1] * p.x + m[5] * p.y + m[9] * p.z + m[13]) / cw;
  if (Math.abs(nx) > 1.05 || Math.abs(ny) > 1.05) return null;
  return { x: ((nx + 1) / 2) * w, y: ((1 - ny) / 2) * h };
}

interface Shown { object: ThreeNS.Object3D; dispose: () => void; tick: (dt: number) => void }

export function createAircraftLayer(id: string): AircraftLayer {
  let map: MlMap | null = null;
  let gl: WebGL2RenderingContext | null = null;
  let three: typeof ThreeNS | null = null;
  let renderer: ThreeNS.WebGLRenderer | null = null;
  let scene: ThreeNS.Scene | null = null;
  let camera: ThreeNS.PerspectiveCamera | null = null;
  let current: { built: Shown } | null = null;
  let spec: AircraftSpec | null = null;
  /** What the last rebuild was for, so a repeat request changes nothing. */
  let requested = '';
  let pose: AircraftPose | null = null;
  let gone = true;
  let lastTick = 0;
  let contacts: Contact[] = [];

  const install = (built: Shown) => {
    if (!scene) { built.dispose(); return; }
    // The projection is not a camera three.js understands, so its own culling would guess wrong.
    built.object.traverse(o => { o.frustumCulled = false; });
    scene.add(built.object);
    current = { built };
  };

  const rebuild = () => {
    if (!three || !scene) return;
    const key = spec ? `${spec.family}:${spec.label}:${spec.lengthM}` : '';
    if (key === requested) return;
    requested = key;
    if (current) {
      scene.remove(current.built.object);
      current.built.dispose();
      current = null;
    }
    if (spec) install(buildAircraftModel(three, spec));
  };

  return {
    id,
    type: 'custom',
    // '3d' so the map's depth buffer hides the model behind terrain.
    renderingMode: '3d',

    onAdd(m: MlMap, context: WebGL2RenderingContext) {
      map = m;
      gl = context;
      gone = false;
      import('three').then(mod => {
        if (gone || !map || !gl) return;
        three = mod;
        renderer = new mod.WebGLRenderer({ canvas: map.getCanvas(), context: gl, antialias: true });
        renderer.autoClear = false;
        scene = new mod.Scene();
        camera = new mod.PerspectiveCamera();
        scene.add(new mod.HemisphereLight(0xdde8ff, 0x2a3340, 1.5));
        const sun = new mod.DirectionalLight(0xffffff, 2.4);
        sun.position.set(0.5, 1, 0.35);
        scene.add(sun);
        rebuild();
        map.triggerRepaint();
      }).catch(err => console.error('[OSIRIS] aircraft 3D layer:', err instanceof Error ? err.message : err));
    },

    onRemove() {
      gone = true;
      contacts = [];
      publishContactsOnScreen([]);
      if (current && scene) { scene.remove(current.built.object); current.built.dispose(); }
      current = null;
      requested = '';
      // The context belongs to the map: free three.js's resources, not the context.
      renderer?.dispose();
      renderer = null;
      scene = null;
      camera = null;
      three = null;
      gl = null;
      map = null;
    },

    setModel(next: AircraftSpec | null) {
      spec = next;
      rebuild();
      map?.triggerRepaint();
    },

    setPose(next: AircraftPose | null) {
      pose = next;
      map?.triggerRepaint();
    },

    setContacts(list: Contact[]) {
      contacts = list;
      if (!list.length) publishContactsOnScreen([]);
      map?.triggerRepaint();
    },

    render(_context: WebGL2RenderingContext | WebGLRenderingContext, args: CustomRenderMethodInput) {
      const proj = args?.defaultProjectionData;
      const matrix = proj?.fallbackMatrix ?? proj?.mainMatrix;
      if (!matrix) return;

      // Traffic first: the cockpit draws no model but still wants its tags.
      if (contacts.length && map) {
        const canvas = map.getCanvas();
        const w = canvas.clientWidth, h = canvas.clientHeight;
        const shown: ContactOnScreen[] = [];
        for (const c of contacts) {
          const at = toScreen(matrix as ArrayLike<number>, c, w, h);
          if (at) shown.push({ ...c, ...at });
        }
        publishContactsOnScreen(shown);
      }

      if (!three || !renderer || !scene || !camera || !current || !pose || !gl) return;

      const at = MercatorCoordinate.fromLngLat({ lng: pose.lng, lat: pose.lat }, Math.max(pose.altM, 0));
      const s = at.meterInMercatorCoordinateUnits() * MODEL_SCALE;
      const place = new three.Matrix4().makeTranslation(at.x, at.y, at.z)
        .multiply(new three.Matrix4().makeScale(s, s, s))
        // Scene (east, up, south) onto mercator (east, south, up).
        .multiply(new three.Matrix4().set(
          1, 0, 0, 0,
          0, 0, 1, 0,
          0, 1, 0, 0,
          0, 0, 0, 1,
        ));
      camera.projectionMatrix.fromArray(Array.from(matrix as ArrayLike<number>)).multiply(place);
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();

      current.built.object.rotation.y = yawForHeading(pose.headingDeg);
      const now = performance.now();
      if (lastTick) current.built.tick(Math.min(0.1, (now - lastTick) / 1000));
      lastTick = now;

      // The canvas may have been resized or rescaled since three.js last looked.
      renderer.setViewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      renderer.resetState();
      renderer.render(scene, camera);
      renderer.resetState();
    },
  };
}
