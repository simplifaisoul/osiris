'use client';

import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { motion } from 'framer-motion';
import { LayoutGrid, Maximize2, Minus, PictureInPicture2, ScanSearch, Timer, X } from 'lucide-react';
import { WALL_MAX, spotlightGrid, wallColumns, wallTotals, type WallMode } from '@/lib/camera-wall';
import { clearLook, look, prime, sourceOf, useLooks } from '@/lib/vision/store';
import { CameraCard, type CameraCardProps } from './CameraViewer';
import { WallReport } from './CameraVision';

/**
 * OSIRIS camera wall: every camera the reader has open, up to eight, side by
 * side. One camera is the familiar viewer; a second click on the map makes it
 * a wall, each camera a numbered tile (its marker on the map carries the same
 * number) with its own Analyze and Watch. Analyze All and Watch All look
 * through every camera whose picture can be read at once, each counted on this
 * device, and the totals across them are told under the tiles.
 *
 * It is shown three ways: minimized to a strip of small live tiles out of the
 * map's way, docked in a panel beside the map, or across the whole screen,
 * where one camera can be put in the spotlight with the rest beside it.
 *
 * The tiles keep their place in one grid whatever the count or the view, so a
 * camera already playing, or being watched, carries on while others are added
 * and while the wall is minimized.
 */

const WATCH_SECONDS = 30;
/** The wall's width on a larger screen, by its columns. */
const WIDTH: Record<number, number> = { 1: 480, 2: 760, 3: 960, 4: 1180 };

const MODES: { mode: WallMode; Icon: typeof Minus; label: string; wide?: boolean }[] = [
  { mode: 'min', Icon: Minus, label: 'Minimize: keep the cameras playing in a small strip' },
  { mode: 'dock', Icon: PictureInPicture2, label: 'Dock: the cameras in a panel beside the map' },
  // A phone's docked wall already spans the screen.
  { mode: 'full', Icon: Maximize2, label: 'Fullscreen', wide: true },
];

/** Minimize, dock, fullscreen: the one switch for every view of the wall. */
function ModeSwitch({ mode, onMode }: { mode: WallMode; onMode: (m: WallMode) => void }) {
  return (
    <div role="group" aria-label="Camera view" className="flex items-center border border-white/10 bg-white/5">
      {MODES.map(({ mode: m, Icon, label, wide }) => (
        <button key={m} onClick={() => onMode(m)} aria-label={label} aria-pressed={mode === m} title={label}
          className={`${wide ? 'hidden md:flex' : 'flex'} items-center justify-center w-6 h-6 transition-colors ${mode === m ? 'bg-[var(--gold-primary)] text-black' : 'text-[var(--text-secondary)] hover:text-white hover:bg-white/10'}`}>
          <Icon className="w-3 h-3" />
        </button>
      ))}
    </div>
  );
}

interface CameraWallProps {
  cameras: CameraCardProps['camera'][];
  onClose: (id: string) => void;
  onCloseAll: () => void;
  onLocate: (lat: number, lng: number) => void;
  /** The OI panel is open on the right: sit beside it. */
  besideOi?: boolean;
  /** Something to tell the reader for a moment, such as a full wall. */
  notice?: { text: string; ts: number } | null;
  /** A camera clicked again: its tile flashes. */
  pulse?: { id: string; ts: number } | null;
}

export default function CameraWall({ cameras, onClose, onCloseAll, onLocate, besideOi = false, notice = null, pulse = null }: CameraWallProps) {
  const [mode, setMode] = useState<WallMode>('dock');
  /** The larger view the strip goes back to. */
  const [back, setBack] = useState<Exclude<WallMode, 'min'>>('dock');
  /** The camera in the spotlight, on the fullscreen wall. */
  const [spot, setSpot] = useState<string | null>(null);
  const fullscreen = mode === 'full';
  const mini = mode === 'min';
  const n = cameras.length;
  const solo = n === 1;
  const cols = wallColumns(n);
  const rows = Math.ceil(n / cols);
  const ids = useMemo(() => cameras.map(c => String(c.id)), [cameras]);
  const looks = useLooks(ids);
  const spotlit = fullscreen && !solo && spot && ids.includes(spot) ? spot : null;

  const go = (m: WallMode) => {
    setMode(m);
    if (m !== 'min') setBack(m);
    if (m === 'dock') setSpot(null);
  };

  // Which tiles have their picture up, so Analyze All asks only cameras it can read.
  const [ready, setReady] = useState<Record<string, boolean>>({});
  const [onReady] = useState(() => {
    const handlers = new Map<string, (r: boolean) => void>();
    return (id: string) => {
      let f = handlers.get(id);
      if (!f) {
        f = r => setReady(m => (m[id] === r ? m : { ...m, [id]: r }));
        handlers.set(id, f);
      }
      return f;
    };
  });
  const readable = cameras.filter(c => sourceOf(c) && ready[c.id]);
  const busy = looks.filter(l => l?.status === 'working').length;
  const looking = looks.some(Boolean);

  const startAll = (watch: number) => {
    readable.forEach(c => {
      if (looks[ids.indexOf(c.id)]?.status !== 'working') look(c, { watch, by: 'you' }).catch(() => {});
    });
  };
  const stopAll = () => ids.forEach(clearLook);
  const warm = () => { if (readable[0]) prime(readable[0]); };

  // A notice reads for a few seconds.
  const [readTs, setReadTs] = useState(0);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setReadTs(notice.ts), 3500);
    return () => clearTimeout(t);
  }, [notice]);
  const noticeText = notice && notice.ts !== readTs ? notice.text : null;

  /* A tile flashes when it is asked for: a camera clicked again on the map
     (pulse), a thumbnail opened, or a camera added while the wall is
     minimized, so the reader sees where it went. */
  const [flash, setFlash] = useState<{ id: string; n: number } | null>(null);
  const [seen, setSeen] = useState(ids);
  if (seen !== ids) {
    setSeen(ids);
    const fresh = ids.filter(id => !seen.includes(id));
    if (mini && fresh.length) setFlash(f => ({ id: fresh[fresh.length - 1], n: (f?.n ?? 0) + 1 }));
  }
  const open = (id: string) => {
    go(back);
    if (back === 'full') setSpot(id);
    setFlash(f => ({ id, n: (f?.n ?? 0) + 1 }));
  };

  // A tile asked for is brought into view.
  useEffect(() => {
    if (pulse) document.querySelector(`[data-wall-tile="${CSS.escape(pulse.id)}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [pulse]);
  useEffect(() => {
    if (flash) document.querySelector(`[data-wall-tile="${CSS.escape(flash.id)}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [flash]);

  // Escape steps back: out of the spotlight, then out of fullscreen.
  useEffect(() => {
    if (!fullscreen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || ['INPUT', 'TEXTAREA'].includes((e.target as Element)?.tagName)) return;
      if (spotlit) setSpot(null);
      else { setMode('dock'); setBack('dock'); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fullscreen, spotlit]);

  const spotlight = (id: string) => {
    if (fullscreen) setSpot(s => (s === id ? null : id));
    else { setSpot(id); go('full'); }
  };

  // What the strip says while minimized: a notice, or what is being read and counted.
  const t = mini ? wallTotals(looks) : null;
  const status = noticeText ?? (t ? [
    solo ? cameras[0].name?.toUpperCase() : '',
    t.working ? `${t.working} READING` : '',
    t.counted ? `${t.counted.vehicles} COUNTED` : t.analysed ? `${t.vehicles} IN VIEW` : '',
  ].filter(Boolean).join(' · ') : '');

  const place = fullscreen
    ? 'inset-2 md:inset-4'
    : `bottom-[70px] left-2 right-2 md:bottom-6 ${besideOi ? 'md:right-[500px] md:max-w-[calc(100vw-524px)]' : 'md:right-6 md:max-w-[calc(100vw-48px)]'} md:left-auto ${mini ? 'md:w-auto md:min-w-[280px]' : 'md:w-[var(--wall-w)]'}`;
  const framed = !solo || mini;
  const grid = spotlit ? spotlightGrid(n) : null;
  const tiles = mini
    ? 'grid grid-flow-col auto-cols-[112px] md:auto-cols-[128px] gap-1 p-1 overflow-x-auto'
    : solo ? 'grid grid-cols-1' : 'grid grid-cols-2 gap-1.5 p-1.5 md:grid-cols-[repeat(var(--wall-cols),minmax(0,1fr))]';

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95, y: 10 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={{ duration: 0.3, type: 'spring', bounce: 0 }}
      className={`fixed z-[500] ${place}`}
      style={{ '--wall-w': `${WIDTH[cols]}px`, '--wall-cols': cols } as CSSProperties}
    >
      <div
        className={`h-full flex flex-col ${framed ? `overflow-hidden bg-black/85 backdrop-blur-xl border border-[var(--border-primary)] ${fullscreen ? '' : 'max-h-[calc(100vh-140px)] md:max-h-[calc(100vh-3rem)]'}` : ''}`}
        style={framed ? { boxShadow: '0 20px 50px rgba(0,0,0,0.9), inset 0 0 30px rgba(0,0,0,0.8)' } : undefined}
      >
        {!solo && !mini && (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2 border-b border-[var(--border-primary)] bg-black/60 font-mono relative z-10">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <LayoutGrid className="w-3.5 h-3.5 flex-shrink-0 text-[var(--gold-primary)]" />
              <span className="text-[10px] font-bold tracking-[0.3em] text-[var(--gold-primary)] whitespace-nowrap">CAMERA WALL</span>
              <span className="text-[9px] tracking-[0.2em] text-white/70 tabular-nums">{n}/{WALL_MAX}</span>
              <span className={`${noticeText ? 'block text-[var(--gold-primary)]' : 'hidden md:block text-[var(--text-muted)]'} truncate text-[9px] tracking-[0.15em]`} aria-live="polite">
                {noticeText ?? (n < WALL_MAX ? 'CLICK MORE CAMERAS ON THE MAP TO ADD THEM' : 'FULL: CLOSE ONE TO ADD ANOTHER')}
              </span>
            </div>
            {/* On a phone the actions take a row of their own, under the title and the view switch. */}
            <div className="order-last w-full md:order-none md:w-auto flex flex-wrap items-center gap-1">
              <button onClick={() => startAll(0)} onPointerEnter={warm} onFocus={warm} disabled={!readable.length}
                className="flex items-center gap-1.5 px-2.5 py-1.5 bg-black/80 border text-[9px] font-bold tracking-[0.2em] transition-all hover:bg-[var(--gold-primary)] hover:text-black hover:shadow-[0_0_18px_var(--gold-primary)] disabled:opacity-40 disabled:pointer-events-none"
                style={{ borderColor: 'var(--gold-primary)', color: 'var(--gold-primary)' }}
                title={readable.length ? `Count what is in view on the ${readable.length === 1 ? 'camera' : `${readable.length} cameras`} whose picture can be read, all at once: free, on this device` : 'None of these cameras has a picture that can be read yet'}>
                <ScanSearch className="w-3 h-3" /> ANALYZE ALL <span className="opacity-70 tabular-nums">{readable.length}</span>
              </button>
              <button onClick={() => startAll(WATCH_SECONDS)} onPointerEnter={warm} onFocus={warm} disabled={!readable.length}
                className="flex items-center gap-1.5 px-2.5 py-1.5 bg-black/75 border border-white/15 text-[9px] tracking-[0.2em] text-[var(--text-secondary)] transition-colors hover:text-white hover:border-white/40 disabled:opacity-40 disabled:pointer-events-none"
                title={`Follow every camera that can be read for ${WATCH_SECONDS} seconds at once, counting each vehicle that passes on the live streams`}>
                <Timer className="w-3 h-3" /> WATCH ALL {WATCH_SECONDS}S
              </button>
              {looking && (
                <button onClick={stopAll} className="flex items-center gap-1 px-2 py-1.5 border border-white/15 text-[9px] tracking-[0.2em] text-white hover:border-white/40"
                  title={busy ? 'Stop every look in progress' : 'Back to the live feeds'}>
                  <X className="w-3 h-3" /> {busy ? 'STOP ALL' : 'ALL LIVE'}
                </button>
              )}
            </div>
            <div className="flex items-center gap-1 flex-shrink-0 md:ml-1">
              <ModeSwitch mode={mode} onMode={go} />
              <button onClick={onCloseAll} aria-label="Close every camera" title="Close every camera"
                className="p-1.5 rounded-sm bg-red-900/30 border border-red-500/30 hover:bg-red-500/30 hover:border-red-500 transition-all ml-1">
                <X className="w-3 h-3 text-red-400" />
              </button>
            </div>
          </div>
        )}

        {mini && (
          <div className="flex items-center gap-2 px-2 py-1.5 border-b border-[var(--border-primary)] bg-black/60 font-mono relative z-10">
            <LayoutGrid className="w-3.5 h-3.5 flex-shrink-0 text-[var(--gold-primary)]" />
            <span className="text-[10px] font-bold tracking-[0.25em] text-[var(--gold-primary)] whitespace-nowrap tabular-nums">{solo ? 'CAMERA' : `CAMERAS ${n}`}</span>
            <span className={`min-w-0 flex-1 truncate text-[9px] tracking-[0.15em] tabular-nums ${noticeText ? 'text-[var(--gold-primary)]' : 'text-white/70'}`} aria-live="polite">{status}</span>
            <ModeSwitch mode={mode} onMode={go} />
            <button onClick={onCloseAll} aria-label={solo ? 'Close camera' : 'Close every camera'} title={solo ? 'Close camera' : 'Close every camera'}
              className="p-1.5 rounded-sm bg-red-900/30 border border-red-500/30 hover:bg-red-500/30 hover:border-red-500 transition-all">
              <X className="w-3 h-3 text-red-400" />
            </button>
          </div>
        )}

        <div
          className={`${tiles} ${fullscreen ? 'flex-1 min-h-0' : solo || mini ? '' : 'min-h-0 overflow-y-auto'}`}
          style={fullscreen
            ? grid ? { gridTemplateColumns: grid.columns, gridTemplateRows: grid.rows } : { gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))` }
            : undefined}
        >
          {cameras.map((c, i) => (
            /* Fullscreen rows share the screen; docked, a tile keeps its full height and the wall scrolls. */
            <div key={c.id} data-wall-tile={c.id} className={`relative flex flex-col ${fullscreen ? 'min-h-0' : ''}`}
              style={spotlit === c.id ? { gridColumn: 1, gridRow: '1 / -1' } : undefined}
              onDoubleClick={solo || mini ? undefined : e => { if (!(e.target as Element).closest('button, a')) spotlight(c.id); }}>
              <CameraCard
                camera={c}
                onClose={() => onClose(c.id)}
                onLocate={onLocate}
                fullscreen={fullscreen}
                mini={mini}
                controls={solo ? <ModeSwitch mode={mode} onMode={go} /> : undefined}
                tile={solo && !mini ? undefined : { slot: i + 1, onReady: onReady(c.id), spotlit: spotlit === c.id, side: !!spotlit && spotlit !== c.id, onSpotlight: solo ? undefined : () => spotlight(c.id) }}
              />
              {mini && (
                <button onClick={() => open(c.id)} aria-label={`Open ${c.name ?? 'camera'}`} title={c.name}
                  className="absolute inset-0 z-[45] border border-transparent hover:border-[var(--gold-primary)] transition-colors">
                  {!solo && <span className="absolute top-1 left-1 min-w-4 h-4 px-1 flex items-center justify-center text-[9px] font-mono font-bold text-black bg-[var(--gold-primary)]">{i + 1}</span>}
                </button>
              )}
              {pulse && pulse.id === c.id && (
                <motion.div key={pulse.ts} className="pointer-events-none absolute inset-0 z-[50] border-2" style={{ borderColor: 'var(--gold-primary)' }}
                  initial={{ opacity: 1 }} animate={{ opacity: 0 }} transition={{ duration: 1.4 }} />
              )}
              {flash && flash.id === c.id && (
                <motion.div key={`f${flash.n}`} className="pointer-events-none absolute inset-0 z-[50] border-2" style={{ borderColor: 'var(--gold-primary)' }}
                  initial={{ opacity: 1 }} animate={{ opacity: 0 }} transition={{ duration: 1.4 }} />
              )}
            </div>
          ))}
        </div>

        {!solo && !mini && <WallReport cameras={cameras} looks={looks} />}
      </div>
    </motion.div>
  );
}
