'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import type { Group, Vector3 } from 'three';
import {
  PLACES, busiest, enu, modelFor, readFixes, yawFor,
  type Fix, type Place,
} from '@/lib/flights3d';

/**
 * OSIRIS, 3D flights.
 *
 * The aircraft from /api/flights, drawn as 3D models flying over a ground
 * grid around one place: drag to look round, tap a plane to follow it. The
 * models are the fleet from the God's Eye View project (MIT licence), loaded
 * from its public repository at a pinned commit, so nothing is bundled here.
 * A plane whose model will not load is drawn as a simple stand-in.
 */

const FLEET = 'https://raw.githubusercontent.com/arjyaavisuals-dev/Bilawal-gods-eye/0045d2176a007ac701ab3ea75f52096da58d38aa/public/models/fleet';
const RADIUS_M = 100_000;
const MAX_PLANES = 200;
const REFRESH_MS = 30_000;

type TypeTable = Record<string, [string, number]>;

interface Plane {
  fix: Fix;
  group: Group;
  lengthM: number;
  /** The loaded model's length in its own units; 0 until it has loaded. */
  sizeX: number;
  shown: Vector3 | null;
}

interface Controls {
  place(p: Place | null): void;
  release(): void;
}

export default function Flights3D() {
  const boxRef = useRef<HTMLDivElement>(null);
  const ctl = useRef<Controls | null>(null);
  const live = useRef({ size: 40, flip: false });
  const [status, setStatus] = useState('Loading…');
  const [count, setCount] = useState(0);
  const [place, setPlace] = useState('Busiest area');
  const [size, setSize] = useState(40);
  const [flip, setFlip] = useState(false);
  const [info, setInfo] = useState<string | null>(null);

  useEffect(() => { live.current = { size, flip }; }, [size, flip]);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    let gone = false;
    let teardown = () => {};

    (async () => {
      const THREE = await import('three');
      const { OrbitControls } = await import('three/examples/jsm/controls/OrbitControls.js');
      const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
      const { MeshoptDecoder } = await import('three/examples/jsm/libs/meshopt_decoder.module.js');
      if (gone) return;

      const renderer = new THREE.WebGLRenderer({ antialias: true, logarithmicDepthBuffer: true });
      renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
      renderer.setSize(box.clientWidth, box.clientHeight);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.domElement.style.display = 'block';
      renderer.domElement.style.touchAction = 'none';
      box.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      const sky = new THREE.Color(0x07111d);
      scene.background = sky;
      scene.fog = new THREE.Fog(sky, 150_000, 420_000);
      scene.add(new THREE.HemisphereLight(0xcfe3ff, 0x1a2a3d, 1.6));
      const sun = new THREE.DirectionalLight(0xffffff, 2.2);
      sun.position.set(40_000, 60_000, 30_000);
      scene.add(sun);

      const ground = new THREE.Mesh(
        new THREE.PlaneGeometry(1_200_000, 1_200_000),
        new THREE.MeshBasicMaterial({ color: 0x0a1624 }),
      );
      ground.rotation.x = -Math.PI / 2;
      scene.add(ground);
      const grid = new THREE.GridHelper(400_000, 40, 0x2b6a9b, 0x163350);
      grid.position.y = 20;
      scene.add(grid);

      const camera = new THREE.PerspectiveCamera(50, box.clientWidth / Math.max(1, box.clientHeight), 30, 1_500_000);
      const controls = new OrbitControls(camera, renderer.domElement);
      controls.enableDamping = true;
      controls.minDistance = 300;
      controls.maxDistance = 400_000;
      controls.maxPolarAngle = Math.PI * 0.49;
      const resetCamera = () => {
        camera.position.set(0, 45_000, 85_000);
        controls.target.set(0, 4_000, 0);
      };
      resetCamera();

      // A thin line from each plane to the ground, so height reads at a glance.
      const polePos = new Float32Array(MAX_PLANES * 6);
      const poleGeo = new THREE.BufferGeometry();
      const poleAttr = new THREE.BufferAttribute(polePos, 3);
      poleGeo.setAttribute('position', poleAttr);
      const poles = new THREE.LineSegments(
        poleGeo,
        new THREE.LineBasicMaterial({ color: 0x3f8fd0, transparent: true, opacity: 0.35 }),
      );
      poles.frustumCulled = false;
      scene.add(poles);

      // Models: the GLBs are meshopt-packed. The long axis is taken as X with the
      // nose toward -X, and the smaller of Y and Z as "up" (see public/models/README.md
      // in the source project); the "Flip" button turns them round if that is wrong.
      const loader = new GLTFLoader();
      loader.setMeshoptDecoder(MeshoptDecoder);
      const cache = new Map<string, Promise<{ obj: Group; sizeX: number } | null>>();
      const loadModel = (heli: boolean, name: string) => {
        const key = `${heli ? 'h' : 'a'}/${name}`;
        let p = cache.get(key);
        if (!p) {
          p = new Promise<{ obj: Group; sizeX: number } | null>(resolve => {
            loader.load(
              `${FLEET}/${heli ? 'helicopters' : 'aircraft'}/${name}.glb`,
              gltf => {
                const root = gltf.scene;
                const bb = new THREE.Box3().setFromObject(root);
                const sz = bb.getSize(new THREE.Vector3());
                root.position.sub(bb.getCenter(new THREE.Vector3()));
                const wrap = new THREE.Group();
                wrap.add(root);
                if (sz.z < sz.y) wrap.rotation.x = -Math.PI / 2;
                resolve({ obj: wrap, sizeX: Math.max(0.01, sz.x) });
              },
              undefined,
              () => resolve(null),
            );
          });
          cache.set(key, p);
        }
        return p;
      };
      const standIn = () => {
        const g = new THREE.Group();
        const mat = new THREE.MeshStandardMaterial({ color: 0xdfe8f2, roughness: 0.6 });
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1, 10), mat);
        body.rotation.z = Math.PI / 2;
        const wing = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.015, 0.95), mat);
        const tail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, 0.3), mat);
        tail.position.set(0.42, 0.06, 0);
        g.add(body, wing, tail);
        return { obj: g, sizeX: 1 };
      };

      let table: { aircraft: TypeTable; helicopters: TypeTable } = { aircraft: {}, helicopters: {} };
      try {
        const r = await fetch(`${FLEET}/types.json`);
        if (r.ok) {
          const t = (await r.json()) as { aircraft?: TypeTable; helicopters?: TypeTable };
          table = { aircraft: t.aircraft ?? {}, helicopters: t.helicopters ?? {} };
        }
      } catch {
        // The stand-in plane is used when the table cannot be read.
      }
      if (gone) return;

      const planes = new Map<string, Plane>();
      let center: Place | null = null;
      let followId: string | null = null;
      let latest: Fix[] = [];

      const addPlane = (f: Fix) => {
        const spec = modelFor(f.type, f.heli, table);
        const group = new THREE.Group();
        scene.add(group);
        const plane: Plane = { fix: f, group, lengthM: spec.length, sizeX: 0, shown: null };
        planes.set(f.id, plane);
        void loadModel(spec.heli, spec.name).then(r => {
          if (gone || planes.get(f.id) !== plane) return;
          const ready = r ?? standIn();
          group.add(ready.obj.clone(true));
          plane.sizeX = ready.sizeX;
        });
      };
      const removePlane = (id: string) => {
        const p = planes.get(id);
        if (!p) return;
        scene.remove(p.group);
        planes.delete(id);
      };

      const applyFixes = () => {
        if (!center) {
          const b = busiest(latest);
          if (b) { center = b; setPlace(b.name); }
        }
        const c = center;
        if (!c) { setStatus('Waiting for flights…'); return; }
        const near: { f: Fix; d: number }[] = [];
        for (const f of latest) {
          const e = enu(c.lat, c.lng, f.lat, f.lng);
          const d = Math.hypot(e.x, e.n);
          if (d <= RADIUS_M || f.id === followId) near.push({ f, d });
        }
        near.sort((a, b) => a.d - b.d);
        const keep = new Set<string>();
        for (const { f } of near.slice(0, MAX_PLANES)) {
          keep.add(f.id);
          const have = planes.get(f.id);
          if (have) have.fix = f; else addPlane(f);
        }
        for (const id of [...planes.keys()]) if (!keep.has(id)) removePlane(id);
        setCount(keep.size);
        setStatus(keep.size ? 'Live' : 'No aircraft in range');
      };

      const refresh = async () => {
        try {
          const res = await fetch('/api/flights');
          if (!res.ok) throw new Error(String(res.status));
          const payload: unknown = await res.json();
          if (gone) return;
          latest = readFixes(payload, performance.now());
          applyFixes();
        } catch {
          if (!gone) setStatus('Flight feed unavailable, retrying…');
        }
      };
      void refresh();
      const refreshTimer = window.setInterval(refresh, REFRESH_MS);

      const pushInfo = () => {
        if (followId && !planes.has(followId)) followId = null;
        const p = followId ? planes.get(followId) : undefined;
        if (!p) { setInfo(null); return; }
        const f = p.fix;
        const ft = Math.round((f.alt * 3.28084) / 100) * 100;
        setInfo(`${f.callsign} · ${f.type || 'unknown type'} · ${ft} ft · ${f.kts == null ? '—' : Math.round(f.kts)} kt · heading ${Math.round(f.heading)}°`);
      };
      const infoTimer = window.setInterval(pushInfo, 2000);

      const follow = (p: Plane) => {
        followId = p.fix.id;
        const dist = Math.max(900, p.lengthM * live.current.size * 5);
        if (p.shown) {
          const hr = (p.fix.heading * Math.PI) / 180;
          controls.target.copy(p.shown);
          camera.position.set(
            p.shown.x - Math.sin(hr) * dist,
            p.shown.y + dist * 0.35,
            p.shown.z + Math.cos(hr) * dist,
          );
        }
        controls.minDistance = 200;
        pushInfo();
      };

      ctl.current = {
        place: p => {
          center = p;
          followId = null;
          controls.minDistance = 300;
          for (const id of [...planes.keys()]) removePlane(id);
          if (p) setPlace(p.name);
          resetCamera();
          setInfo(null);
          applyFixes();
        },
        release: () => {
          followId = null;
          controls.minDistance = 300;
          setInfo(null);
        },
      };

      // Tap to follow: the plane nearest the finger on screen, within a thumb's width.
      const el = renderer.domElement;
      const tmp = new THREE.Vector3();
      let down: { x: number; y: number; t: number } | null = null;
      const onDown = (e: PointerEvent) => { down = { x: e.clientX, y: e.clientY, t: performance.now() }; };
      const onUp = (e: PointerEvent) => {
        const d = down;
        down = null;
        if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8 || performance.now() - d.t > 600) return;
        const r = el.getBoundingClientRect();
        let best: Plane | null = null;
        let bestPx = 36;
        for (const p of planes.values()) {
          if (!p.shown) continue;
          tmp.copy(p.shown).project(camera);
          if (tmp.z > 1) continue;
          const px = (tmp.x * 0.5 + 0.5) * r.width + r.left;
          const py = (-tmp.y * 0.5 + 0.5) * r.height + r.top;
          const dd = Math.hypot(px - e.clientX, py - e.clientY);
          if (dd < bestPx) { bestPx = dd; best = p; }
        }
        if (best) follow(best);
      };
      el.addEventListener('pointerdown', onDown);
      el.addEventListener('pointerup', onUp);

      const resize = new ResizeObserver(() => {
        if (!box.clientWidth || !box.clientHeight) return;
        renderer.setSize(box.clientWidth, box.clientHeight);
        camera.aspect = box.clientWidth / box.clientHeight;
        camera.updateProjectionMatrix();
      });
      resize.observe(box);

      let last = performance.now();
      renderer.setAnimationLoop(now => {
        const dt = Math.min(0.1, (now - last) / 1000);
        last = now;
        const c = center;
        const { size: factor, flip: flipped } = live.current;
        let n = 0;
        if (c) {
          for (const p of planes.values()) {
            const f = p.fix;
            // Between refreshes a plane carries on along its heading at its speed.
            const age = Math.min(150, Math.max(0, (now - f.at) / 1000));
            const run = f.speedMs * age;
            const hr = (f.heading * Math.PI) / 180;
            const e = enu(c.lat, c.lng, f.lat, f.lng);
            tmp.set(e.x + Math.sin(hr) * run, f.alt, -(e.n + Math.cos(hr) * run));
            if (!p.shown) p.shown = tmp.clone();
            else p.shown.lerp(tmp, 1 - Math.exp(-dt * 4));
            p.group.position.copy(p.shown);
            p.group.rotation.y = yawFor(f.heading, flipped);
            if (p.sizeX > 0) p.group.scale.setScalar((p.lengthM * factor) / p.sizeX);
            if (n < MAX_PLANES) {
              const o = n * 6;
              polePos[o] = p.shown.x; polePos[o + 1] = 0; polePos[o + 2] = p.shown.z;
              polePos[o + 3] = p.shown.x; polePos[o + 4] = p.shown.y; polePos[o + 5] = p.shown.z;
              n++;
            }
          }
        }
        poleGeo.setDrawRange(0, n * 2);
        poleAttr.needsUpdate = true;

        // Following: the view travels with the plane.
        const fp = followId ? planes.get(followId) : undefined;
        if (fp && fp.shown) {
          tmp.copy(fp.shown).sub(controls.target);
          controls.target.add(tmp);
          camera.position.add(tmp);
        }
        controls.update();
        renderer.render(scene, camera);
      });

      teardown = () => {
        renderer.setAnimationLoop(null);
        window.clearInterval(refreshTimer);
        window.clearInterval(infoTimer);
        resize.disconnect();
        el.removeEventListener('pointerdown', onDown);
        el.removeEventListener('pointerup', onUp);
        controls.dispose();
        renderer.dispose();
        renderer.forceContextLoss();
        renderer.domElement.remove();
        ctl.current = null;
      };
    })().catch(() => { if (!gone) setStatus('3D view unavailable on this device'); });

    return () => { gone = true; teardown(); };
  }, []);

  return (
    <div className="fixed inset-0 bg-black text-white">
      <div ref={boxRef} className="absolute inset-0" />

      <div className="pointer-events-none absolute left-2 top-2 flex max-w-[calc(100%-16px)] items-center gap-2 font-mono text-[11px]" style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}>
        <Link href="/" className="pointer-events-auto shrink-0 rounded bg-black/60 px-2 py-1">← Map</Link>
        <span className="truncate rounded bg-black/60 px-2 py-1">3D FLIGHTS · {place} · {count} aircraft · {status}</span>
      </div>

      {info && (
        <div className="pointer-events-none absolute left-2 right-2 top-12 rounded bg-black/70 px-2 py-1 font-mono text-[11px]" style={{ marginTop: 'env(safe-area-inset-top, 0px)' }}>
          FOLLOWING · {info}
        </div>
      )}

      <div className="absolute inset-x-0 bottom-0 space-y-2 bg-black/65 p-2 text-[11px]" style={{ paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom, 0px))' }}>
        <div className="flex gap-1 overflow-x-auto whitespace-nowrap">
          <button className="rounded bg-white/15 px-2 py-1" onClick={() => ctl.current?.place(null)}>Busiest</button>
          {PLACES.map(p => (
            <button key={p.name} className="rounded bg-white/15 px-2 py-1" onClick={() => ctl.current?.place(p)}>{p.name}</button>
          ))}
          <button className="rounded bg-sky-600/70 px-2 py-1" onClick={() => ctl.current?.release()}>Free view</button>
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor="plane-size" className="shrink-0 font-mono">SIZE ×{size}</label>
          <input id="plane-size" type="range" min={5} max={150} value={size} onChange={e => setSize(Number(e.target.value))} className="min-w-0 flex-1" />
          <button className="shrink-0 rounded bg-white/15 px-2 py-1" onClick={() => setFlip(f => !f)}>Flip nose{flip ? ' ✓' : ''}</button>
        </div>
        <div className="text-[9px] leading-snug text-white/50">
          Tap a plane to follow it; drag to look round. Planes are drawn {size}× life size so they can be seen from far away. Aircraft that the live feed has not reached yet will not appear.
        </div>
      </div>
    </div>
  );
}
