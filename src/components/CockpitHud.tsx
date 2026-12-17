'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from 'lucide-react';
import type { Map as MlMap } from 'maplibre-gl';
import {
  flightPathDeg, getAircraftView, getLook, getViewMode, LOOK_REST, lookIsOffset, lookKeyStep, lookReadout, poseAt,
  resetLook, setLook, setViewMode, stepLook, subscribeContactsOnScreen, subscribeLook, subscribeViewMode, wrapLookYaw,
  type ContactOnScreen, type LookStep,
} from '@/lib/aircraft-view';
import { getVision, nextVision, setVision, subscribeVision, visionLabel } from '@/lib/cockpit-vision';
import CockpitVision from '@/components/CockpitVision';

/**
 * OSIRIS — flight HUD for the 3D and cockpit views
 *
 * A heading tape, speed and altitude readouts and the controls to look
 * around, switch vision and leave. In the cockpit it also draws a horizon
 * line, a pitch ladder and the flight-path marker.
 *
 * The feed has no roll or pitch, so the horizon is level and the ladder
 * shows the view's angle to it; the flight-path marker is where the aircraft
 * is heading, which is what the feed does know.
 *
 * Keys, while a view is open: arrows look (Shift: 45°), R resets the look,
 * V cycles the vision, Esc leaves the view. They are taken before the map
 * sees them, so an arrow does not pan the map out of the view. Dragging the
 * map looks around too (see aircraft-follow).
 *
 * Other aircraft nearby are tagged where they fly: callsign, height and
 * distance, with an arrow when they are above or below.
 */

const HUD = 'var(--cyan-primary, #00E5FF)';
const EDGE = 'rgba(0,229,255,0.4)';
const GLOW = { textShadow: '0 0 6px rgba(0,229,255,0.55)' } as const;
/** The map camera's vertical field of view, degrees. */
const FOV_DEG = 36.87;
const TAPE_PX = 6;
const TAPE_SPAN = 60;
const FT_PER_M = 1 / 0.3048;

interface Snap {
  trackDeg: number;
  gsKt: number | null;
  altFt: number;
  vsFpm: number | null;
  lat: number;
  lng: number;
  onGround: boolean;
  viewBearing: number;
  /** Degrees the camera looks below the horizon. */
  lookDown: number;
  pathDeg: number;
}

const pad3 = (n: number) => String(((Math.round(n) % 360) + 360) % 360).padStart(3, '0');
const hemi = (v: number, pos: string, neg: string) => `${Math.abs(v).toFixed(3)}°${v >= 0 ? pos : neg}`;

function HeadingTape({ view, track }: { view: number; track: number }) {
  const marks = [];
  for (let d = Math.floor((view - TAPE_SPAN) / 5) * 5; d <= view + TAPE_SPAN; d += 5) {
    const x = (d - view) * TAPE_PX;
    const n = ((d % 360) + 360) % 360;
    const major = n % 10 === 0;
    const named = ({ 0: 'N', 90: 'E', 180: 'S', 270: 'W' } as Record<number, string>)[n];
    const label = n % 30 === 0 ? named ?? String(n / 10).padStart(2, '0') : null;
    marks.push(
      <g key={d}>
        <line x1={x} x2={x} y1={major ? 14 : 18} y2={24} strokeWidth={1} />
        {label && <text x={x} y={11} textAnchor="middle" fontSize={9} fill={HUD} stroke="none" className="font-mono">{label}</text>}
      </g>,
    );
  }
  const off = wrapLookYaw(track - view);
  const width = TAPE_SPAN * 2 * TAPE_PX;
  const mask = 'linear-gradient(90deg, transparent, #000 15%, #000 85%, transparent)';
  return (
    <div className="relative mx-auto h-[38px] w-[min(720px,92vw)] overflow-hidden" style={{ maskImage: mask, WebkitMaskImage: mask }} aria-hidden="true">
      <svg className="absolute left-1/2 top-0 -translate-x-1/2" width={width} height={38} viewBox={`${-width / 2} 0 ${width} 38`} fill="none" stroke={HUD}>
        {marks}
        <path d="M0 26 L-4 33 L4 33 Z" fill={HUD} stroke="none" />
        {Math.abs(off) >= 2 && Math.abs(off) <= TAPE_SPAN && (
          <path d="M0 -3.5 L3.5 0 L0 3.5 L-3.5 0 Z" transform={`translate(${off * TAPE_PX} 29)`} strokeWidth={1.2} />
        )}
      </svg>
    </div>
  );
}

function Attitude({ w, h, snap }: { w: number; h: number; snap: Snap }) {
  const ppd = h / FOV_DEG;
  const cx = w / 2;
  const cy = h / 2;
  const yFor = (elevationDeg: number) => cy - (elevationDeg + snap.lookDown) * ppd;
  const horizon = yFor(0);
  const fpvX = cx + wrapLookYaw(snap.trackDeg - snap.viewBearing) * ppd;
  const fpvY = yFor(snap.pathDeg);
  const rungs = [-30, -25, -20, -15, -10, -5, 5, 10, 15, 20, 25, 30].filter(e => Math.abs(yFor(e) - cy) < h / 2 - 150); // clear of the tape, the pad and the app's own bars
  return (
    <svg className="absolute inset-0" width={w} height={h} fill="none" stroke={HUD} strokeWidth={1} aria-hidden="true">
      {horizon > 0 && horizon < h && (
        <>
          <line x1={0} x2={cx - 110} y1={horizon} y2={horizon} strokeOpacity={0.55} />
          <line x1={cx + 110} x2={w} y1={horizon} y2={horizon} strokeOpacity={0.55} />
        </>
      )}
      {rungs.map(e => {
        const y = yFor(e);
        const half = e % 10 === 0 ? 46 : 28;
        return (
          <g key={e} strokeOpacity={0.6} strokeDasharray={e < 0 ? '5 4' : undefined}>
            <line x1={cx - half} x2={cx + half} y1={y} y2={y} />
            {e % 10 === 0 && (
              <>
                <text x={cx - half - 5} y={y + 3} textAnchor="end" fontSize={9} fill={HUD} stroke="none" className="font-mono">{Math.abs(e)}</text>
                <text x={cx + half + 5} y={y + 3} fontSize={9} fill={HUD} stroke="none" className="font-mono">{Math.abs(e)}</text>
              </>
            )}
          </g>
        );
      })}
      <path d={`M${cx - 7} ${cy} H${cx - 2} M${cx + 2} ${cy} H${cx + 7} M${cx} ${cy - 7} V${cy - 2} M${cx} ${cy + 2} V${cy + 7}`} strokeOpacity={0.8} />
      {fpvX > 14 && fpvX < w - 14 && fpvY > (w >= 768 ? 200 : 252) && fpvY < h - 14 && (
        <g strokeWidth={1.4} style={{ filter: 'drop-shadow(0 0 3px rgba(0,229,255,0.7))' }}>
          <circle cx={fpvX} cy={fpvY} r={7} />
          <path d={`M${fpvX - 17} ${fpvY} H${fpvX - 7} M${fpvX + 7} ${fpvY} H${fpvX + 17} M${fpvX} ${fpvY - 7} V${fpvY - 13}`} />
        </g>
      )}
    </svg>
  );
}

const FT_PER_M_TAG = 1 / 0.3048;
/** About how wide a tag's text runs to the right of its marker. */
const TAG_W = 96;

function heightTag(altM: number): string {
  const ft = altM * FT_PER_M_TAG;
  return ft >= 10_000 ? `FL${String(Math.round(ft / 100)).padStart(3, '0')}` : `${(Math.round(ft / 100) * 100).toLocaleString('en-US')} FT`;
}

function distanceTag(m: number): string {
  const km = m / 1000;
  return km < 10 ? `${km.toFixed(1)} KM` : `${Math.round(km)} KM`;
}

/**
 * The tags of the aircraft around, moved every frame without React: the 3D
 * layer publishes where each one lands as it draws, and this places a pool of
 * elements there, so the tags never lag the picture.
 */
function ContactTags() {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const make = () => {
      const tag = document.createElement('div');
      tag.className = 'absolute left-0 top-0 font-mono leading-tight will-change-transform';
      tag.style.color = HUD;
      tag.style.textShadow = GLOW.textShadow;
      tag.innerHTML = '<span style="position:absolute;left:-4px;top:-4px;width:8px;height:8px;border:1px solid currentColor;transform:rotate(45deg)"></span>'
        + '<span style="position:absolute;left:9px;top:-10px;white-space:nowrap"><b style="font-size:9px;letter-spacing:0.08em"></b><br><span style="font-size:8px;letter-spacing:0.06em;opacity:0.8"></span></span>';
      return tag;
    };
    return subscribeContactsOnScreen((list: ContactOnScreen[]) => {
      const el = box.current;
      if (!el) return;
      while (el.children.length < list.length) el.appendChild(make());
      const own = getAircraftView();
      const ownAlt = own ? poseAt(own, performance.now()).altM : null;
      // Tags stay where the picture is clear: off the header and heading tape, the side rails,
      // the controls along the bottom and the aircraft card.
      const host = el.getBoundingClientRect();
      const wide = host.width >= 768;
      const top = wide ? 146 : 222, bottom = host.height - (wide ? 130 : 200);
      const left = wide ? 60 : 8, right = host.width - (wide ? 80 : 8) - TAG_W;
      // The track, position and look lines under the heading tape.
      const textBottom = wide ? 200 : 258, mid = host.width / 2;
      const underText = (x: number, y: number) => y < textBottom && x > mid - 130 - TAG_W && x < mid + 130;
      const card = document.querySelector('[role="dialog"][aria-label^="Aircraft "]')?.getBoundingClientRect();
      const underCard = (x: number, y: number) => !!card && x + host.left > card.left - TAG_W && x + host.left < card.right
        && y + host.top > card.top - 12 && y + host.top < card.bottom + 12;
      for (let i = 0; i < el.children.length; i++) {
        const tag = el.children[i] as HTMLElement;
        const c = list[i];
        if (!c || c.x < left || c.x > right || c.y < top || c.y > bottom || underText(c.x, c.y) || underCard(c.x, c.y)) { tag.style.display = 'none'; continue; }
        tag.style.display = '';
        tag.style.transform = `translate(${c.x.toFixed(1)}px, ${c.y.toFixed(1)}px)`;
        tag.style.opacity = String(Math.max(0.45, 1 - c.distM / 200_000));
        const rel = ownAlt === null ? '' : c.altM > ownAlt + 300 ? '▲ ' : c.altM < ownAlt - 300 ? '▼ ' : '';
        const name = tag.querySelector('b')!;
        const line = tag.querySelector('b + br + span')!;
        if (name.textContent !== c.callsign) name.textContent = c.callsign;
        const text = `${rel}${heightTag(c.altM)} · ${distanceTag(c.distM)}`;
        if (line.textContent !== text) line.textContent = text;
      }
    });
  }, []);
  return <div ref={box} className="absolute inset-0 overflow-hidden" aria-hidden="true" />;
}

function Readout({ label, value, sub, align = 'left' }: { label: string; value: string; sub?: string; align?: 'left' | 'right' }) {
  return (
    <div className="min-w-[78px] rounded border bg-black/45 px-2 py-1 font-mono backdrop-blur-sm" style={{ borderColor: EDGE, color: HUD, textAlign: align }}>
      <div className="text-[8px] tracking-[0.18em] opacity-70">{label}</div>
      <div className="text-[15px] font-bold leading-tight tabular-nums" style={GLOW}>{value}</div>
      <div className="h-[11px] text-[8px] tracking-[0.1em] tabular-nums opacity-80">{sub ?? ''}</div>
    </div>
  );
}

/** A button that steps once on press and keeps stepping while held. */
function PadButton({ label, onStep, className = '', children }: { label: string; onStep: () => void; className?: string; children: React.ReactNode }) {
  const timers = useRef<{ wait?: ReturnType<typeof setTimeout>; repeat?: ReturnType<typeof setInterval> }>({});
  const stop = () => {
    clearTimeout(timers.current.wait);
    clearInterval(timers.current.repeat);
    timers.current = {};
  };
  useEffect(() => () => stop(), []);
  return (
    <button
      type="button"
      aria-label={label}
      title={`${label} — hold to keep going`}
      className={`${className} flex h-7 w-7 touch-none select-none items-center justify-center rounded border bg-black/50 transition-colors hover:bg-white/10`}
      style={{ borderColor: EDGE, color: HUD }}
      onPointerDown={e => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        onStep();
        timers.current.wait = setTimeout(() => { timers.current.repeat = setInterval(onStep, 90); }, 350);
      }}
      onPointerUp={stop}
      onPointerCancel={stop}
      onLostPointerCapture={stop}
      onClick={e => { if (e.detail === 0) onStep(); }}
    >
      {children}
    </button>
  );
}

const textButton = 'rounded border bg-black/50 px-2.5 text-[9px] font-bold tracking-[0.14em] transition-colors hover:bg-white/10 disabled:opacity-35 disabled:hover:bg-black/50';

export default function CockpitHud({ mapRef }: { mapRef: React.RefObject<MlMap | null> }) {
  const mode = useSyncExternalStore(subscribeViewMode, getViewMode, () => 'off' as const);
  const look = useSyncExternalStore(subscribeLook, getLook, () => LOOK_REST);
  const vision = useSyncExternalStore(subscribeVision, getVision, () => 'none' as const);
  const active = mode !== 'off';
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [snap, setSnap] = useState<Snap | null>(null);

  // The map's size, for the ladder.
  useEffect(() => {
    const el = box.current;
    if (!active || !el) return;
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [active]);

  // The readouts, twenty times a second: the aircraft carried on, and the camera as it is.
  useEffect(() => {
    // Off, the HUD draws nothing; on again, the first tick below replaces what is left from before.
    if (!active) return;
    const tick = () => {
      const st = getAircraftView();
      const map = mapRef.current;
      if (!st || !map) return;
      const p = poseAt(st, performance.now());
      setSnap({
        trackDeg: p.headingDeg, gsKt: st.gsKt, altFt: p.altM * FT_PER_M, vsFpm: st.vertRateFpm,
        lat: p.lat, lng: p.lng, onGround: st.onGround,
        viewBearing: map.getBearing(), lookDown: 90 - map.getPitch(), pathDeg: flightPathDeg(st),
      });
    };
    tick();
    const id = setInterval(tick, 50);
    return () => clearInterval(id);
  }, [active, mapRef]);

  // Each view opens in NORMAL vision, and leaving it takes the filter off the map.
  useEffect(() => {
    if (!active) setVision('none');
  }, [active]);
  useEffect(() => () => setVision('none'), []);

  // Keys, taken before the map sees them: a panning arrow would take the map out of the view.
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const take = () => { e.preventDefault(); e.stopPropagation(); };
      if (e.key === 'Escape') { take(); setViewMode('off'); return; }
      const step = lookKeyStep(e.key, e.shiftKey);
      if (step) { take(); setLook(stepLook(getLook(), step)); return; }
      if (e.key === 'r' || e.key === 'R' || e.key === 'Home') { take(); resetLook(); return; }
      if (e.key === 'v' || e.key === 'V') { take(); setVision(nextVision(getVision())); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [active]);

  if (!active) return null;

  const stepBy = (axis: LookStep['axis'], sign: 1 | -1) => () => setLook(stepLook(getLook(), { axis, sign, stepDeg: 5 }));
  const readout = lookReadout(look);
  const speedKt = snap?.gsKt ?? null;
  const vs = snap?.vsFpm ?? null;
  const levelFlight = vs !== null && Math.abs(vs) < 100;

  return (
    <div ref={box} className="pointer-events-none absolute inset-0 z-[300]" role="group" aria-label="Flight HUD">
      <CockpitVision mapRef={mapRef} vision={vision} />
      <ContactTags />
      {snap && mode === 'cockpit' && size.w > 0 && <Attitude w={size.w} h={size.h} snap={snap} />}

      <div className="absolute inset-x-0 top-[180px] md:top-[104px]" style={{ color: HUD }}>
        {snap && <HeadingTape view={snap.viewBearing} track={snap.trackDeg} />}
        <div className="mt-0.5 flex flex-col items-center font-mono text-[10px] tracking-[0.14em]" style={GLOW}>
          <span className="font-bold">{snap ? `TRK ${pad3(snap.trackDeg)}°` : 'LOCATING…'}</span>
          {snap && <span className="text-[8px] opacity-70">{hemi(snap.lat, 'N', 'S')} {hemi(snap.lng, 'E', 'W')}</span>}
          {readout && <span className="mt-0.5 rounded border bg-black/45 px-1.5 text-[9px]" style={{ borderColor: EDGE }}>LOOK {readout}</span>}
        </div>
      </div>

      {snap && (
        <div className="absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 justify-between" style={{ width: 'min(560px, 94vw)' }}>
          <Readout label="SPEED KT" value={speedKt === null ? '—' : String(Math.round(speedKt))} sub={speedKt === null ? undefined : `${Math.round(speedKt * 1.852)} KM/H`} />
          <Readout
            label="ALT FT"
            value={snap.onGround ? 'GND' : Math.round(snap.altFt / 10) * 10 >= 0 ? (Math.round(snap.altFt / 10) * 10).toLocaleString() : '—'}
            sub={vs === null ? undefined : levelFlight ? 'LEVEL' : `${vs > 0 ? '↑' : '↓'} ${Math.abs(Math.round(vs)).toLocaleString()} FPM`}
            align="right"
          />
        </div>
      )}

      <div className="pointer-events-auto absolute bottom-[124px] md:bottom-[68px] left-1/2 flex w-max -translate-x-1/2 items-stretch gap-1.5 whitespace-nowrap font-mono">
        <div className="grid grid-cols-3 grid-rows-2 gap-[3px]">
          <PadButton className="col-start-2 row-start-1" label="Look up" onStep={stepBy('pitch', 1)}><ChevronUp className="h-3.5 w-3.5" strokeWidth={1.6} /></PadButton>
          <PadButton className="col-start-1 row-start-2" label="Look left" onStep={stepBy('yaw', -1)}><ChevronLeft className="h-3.5 w-3.5" strokeWidth={1.6} /></PadButton>
          <PadButton className="col-start-2 row-start-2" label="Look down" onStep={stepBy('pitch', -1)}><ChevronDown className="h-3.5 w-3.5" strokeWidth={1.6} /></PadButton>
          <PadButton className="col-start-3 row-start-2" label="Look right" onStep={stepBy('yaw', 1)}><ChevronRight className="h-3.5 w-3.5" strokeWidth={1.6} /></PadButton>
        </div>
        <button type="button" className={textButton} style={{ borderColor: EDGE, color: HUD }} disabled={!lookIsOffset(look)} onClick={resetLook} title="Look straight ahead (R)">RESET</button>
        <button type="button" className={textButton} style={{ borderColor: EDGE, color: HUD }} onClick={() => setVision(nextVision(getVision()))} title="Cycle the vision: normal, night vision, thermal (V)">
          VISION · {visionLabel(vision)}
        </button>
        <button type="button" className={textButton} style={{ borderColor: 'rgba(255,255,255,0.35)', color: '#fff' }} onClick={() => setViewMode('off')} title="Leave the view (Esc)">EXIT</button>
      </div>
      <div className="absolute bottom-12 left-1/2 hidden -translate-x-1/2 whitespace-nowrap font-mono text-[8px] tracking-[0.14em] opacity-70 md:block" style={{ color: HUD }}>
        DRAG OR ARROWS LOOK · SHIFT 45° · {mode === 'chase' ? 'WHEEL DISTANCE · ' : ''}R RESET · V VISION · ESC EXIT
      </div>
    </div>
  );
}
