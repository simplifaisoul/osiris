import type { CustomLayerInterface, CustomRenderMethodInput, Map as MlMap } from 'maplibre-gl';
import { MercatorCoordinate } from 'maplibre-gl';
import type * as ThreeNS from 'three';
import { buildAircraftModel, type AircraftSpec } from './aircraft-models';
import { loadFleetModel } from './fleet-models';
import { MODEL_SCALE, yawForHeading, type AircraftPose } from './aircraft-view';

/**
 * OSIRIS — the selected aircraft as a 3D model on the map
 *
 * A MapLibre custom layer that draws one aircraft with three.js, in the map's
 * own WebGL context so the terrain and buildings hide it where they should.
 * The model is the God's Eye View fleet model for the aircraft's type (see
 * fleet-models.ts) when it can be had, else the simple one the card shows
 * (buildAircraftModel). It is drawn at the aircraft's real position, altitude
 * and track, MODEL_SCALE times life size so it can be seen from the chase camera.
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
  /**
   * Which model to draw; null draws none. With a hint the fleet model of that
   * type is tried first, and the simple model for the spec stands in if it fails.
   */
  setModel(spec: AircraftSpec | null, hint?: ModelHint): void;
  /** Where it is and which way it points; null draws none. */
  setPose(pose: AircraftPose | null): void;
}

export interface ModelHint { typeCode: string | null | undefined; helicopter: boolean }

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
  let hint: ModelHint | undefined;
  /** What the last rebuild was for, so a repeat request changes nothing. */
  let requested = '';
  let token = 0;
  let pose: AircraftPose | null = null;
  let gone = true;
  let lastTick = 0;

  const install = (built: Shown) => {
    if (!scene) { built.dispose(); return; }
    // The projection is not a camera three.js understands, so its own culling would guess wrong.
    built.object.traverse(o => { o.frustumCulled = false; });
    scene.add(built.object);
    current = { built };
  };

  const rebuild = () => {
    if (!three || !scene) return;
    const key = spec ? `${spec.family}:${spec.label}:${spec.lengthM}:${hint ? `${hint.typeCode ?? ''}:${hint.helicopter}` : ''}` : '';
    if (key === requested) return;
    requested = key;
    token += 1;
    if (current) {
      scene.remove(current.built.object);
      current.built.dispose();
      current = null;
    }
    if (!spec) return;
    const mine = token;
    const want = spec;
    const simple = () => install(buildAircraftModel(three!, want));
    if (!hint) { simple(); return; }
    // Nothing is drawn until the fleet model arrives, so the plane never changes shape under the eye.
    void loadFleetModel(three, hint.typeCode, hint.helicopter).then(fleet => {
      if (mine !== token || !three || !scene) { fleet?.dispose(); return; }
      if (fleet) install({ object: fleet.object, dispose: fleet.dispose, tick: () => {} });
      else simple();
      map?.triggerRepaint();
    });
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
      if (current && scene) { scene.remove(current.built.object); current.built.dispose(); }
      current = null;
      requested = '';
      token += 1;
      // The context belongs to the map: free three.js's resources, not the context.
      renderer?.dispose();
      renderer = null;
      scene = null;
      camera = null;
      three = null;
      gl = null;
      map = null;
    },

    setModel(next: AircraftSpec | null, nextHint?: ModelHint) {
      spec = next;
      hint = nextHint;
      rebuild();
      map?.triggerRepaint();
    },

    setPose(next: AircraftPose | null) {
      pose = next;
      map?.triggerRepaint();
    },

    render(_context: WebGL2RenderingContext | WebGLRenderingContext, args: CustomRenderMethodInput) {
      if (!three || !renderer || !scene || !camera || !current || !pose || !gl) return;
      const proj = args?.defaultProjectionData;
      const matrix = proj?.fallbackMatrix ?? proj?.mainMatrix;
      if (!matrix) return;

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
