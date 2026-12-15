import type * as ThreeNS from 'three';
import { modelFor } from './flights3d';

/**
 * OSIRIS — the God's Eye View aircraft fleet, for the 3D view
 *
 * The models are the fleet from the God's Eye View project (MIT licence), the
 * same files /flights3d draws, loaded from its repository at a pinned commit so
 * nothing is bundled here. types.json says which model draws an ICAO type and
 * how long that type really is. Each GLB is fetched once and cloned per use.
 *
 * The fleet's frame is x along the length with the nose toward -X; z is up,
 * though a file may arrive with y up, so the smaller of y and z is taken as
 * "up" (as /flights3d does). The model returned here is in this app's frame:
 * +X the nose, +Y up, centred on its bounding box and scaled to the type's real
 * length. Anything that fails to load returns null, and the caller draws its
 * own simple model instead.
 */

type Three = typeof ThreeNS;
type TypeTable = Record<string, [string, number]>;
interface Table { aircraft: TypeTable; helicopters: TypeTable }
interface Loaded { scene: ThreeNS.Object3D; sizeX: number; heightIsZ: boolean }

export const FLEET_BASE =
  'https://raw.githubusercontent.com/arjyaavisuals-dev/Bilawal-gods-eye/0045d2176a007ac701ab3ea75f52096da58d38aa/public/models/fleet';

/** Give up on the network after this long; the caller falls back. */
const TIMEOUT_MS = 6000;

let tablePromise: Promise<Table | null> | null = null;
const files = new Map<string, Promise<Loaded | null>>();

function readTable(): Promise<Table | null> {
  if (!tablePromise) {
    tablePromise = fetch(`${FLEET_BASE}/types.json`)
      .then(async r => {
        if (!r.ok) return null;
        const t = (await r.json()) as { aircraft?: TypeTable; helicopters?: TypeTable };
        return { aircraft: t.aircraft ?? {}, helicopters: t.helicopters ?? {} };
      })
      .catch(() => null)
      .then(t => { if (!t) tablePromise = null; return t; }); // a failure may be tried again later
  }
  return tablePromise;
}

function readFile(THREE: Three, heli: boolean, name: string): Promise<Loaded | null> {
  const key = `${heli ? 'h' : 'a'}/${name}`;
  let p = files.get(key);
  if (!p) {
    p = (async () => {
      const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
        import('three/examples/jsm/loaders/GLTFLoader.js'),
        import('three/examples/jsm/libs/meshopt_decoder.module.js'),
      ]);
      const loader = new GLTFLoader();
      loader.setMeshoptDecoder(MeshoptDecoder);
      const gltf = await loader.loadAsync(`${FLEET_BASE}/${heli ? 'helicopters' : 'aircraft'}/${name}.glb`);
      const sz = new THREE.Box3().setFromObject(gltf.scene).getSize(new THREE.Vector3());
      return { scene: gltf.scene, sizeX: Math.max(0.01, sz.x), heightIsZ: sz.z < sz.y };
    })().catch(() => { files.delete(key); return null; });
    files.set(key, p);
  }
  return p;
}

export interface FleetModel {
  object: ThreeNS.Object3D;
  /** The type's real length, metres. */
  lengthM: number;
  /** The geometry and materials are shared between uses, so there is nothing to free. */
  dispose: () => void;
}

/** The fleet model for an aircraft type, in this app's frame, or null if it cannot be had. */
export async function loadFleetModel(
  THREE: Three, typeCode: string | null | undefined, helicopter: boolean,
): Promise<FleetModel | null> {
  const work = (async () => {
    const table = await readTable();
    if (!table) return null;
    const entry = modelFor(typeCode ?? '', helicopter, table);
    const file = await readFile(THREE, entry.heli, entry.name);
    if (!file) return null;

    const root = file.scene.clone(true);
    const box = new THREE.Box3().setFromObject(root);
    root.position.sub(box.getCenter(new THREE.Vector3()));
    const upright = new THREE.Group();
    upright.add(root);
    if (file.heightIsZ) upright.rotation.x = -Math.PI / 2;
    // The fleet's nose is toward -X; here it is +X.
    const facing = new THREE.Group();
    facing.add(upright);
    facing.rotation.y = Math.PI;
    const fit = new THREE.Group();
    fit.add(facing);
    fit.scale.setScalar(entry.length / file.sizeX);
    const object = new THREE.Group();
    object.add(fit);
    return { object, lengthM: entry.length, dispose: () => {} } satisfies FleetModel;
  })().catch(() => null);
  return Promise.race([
    work,
    new Promise<null>(resolve => setTimeout(() => resolve(null), TIMEOUT_MS)),
  ]);
}
