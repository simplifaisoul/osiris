'use client';

/**
 * OSIRIS — the universe behind the Earth.
 *
 * A fixed, non-interactive night sky drawn on two canvases: a still one (deep
 * space gradient, soft nebulae, a Milky Way band, a field of coloured stars)
 * that drifts very slowly with a CSS transform, and a light animated one on
 * top (twinkling stars and an occasional shooting star).
 *
 * It shows through wherever the map canvas is transparent, which is the empty
 * space around the globe. Flat (2D) and satellite views fill the whole screen,
 * so they hide it. It only mounts on the dashboard ("/"); the other pages are
 * left alone.
 *
 * Dashboard <main> has a solid background of its own, so while the backdrop is
 * mounted this makes that background transparent (html[data-space="on"]).
 */
import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';

const PALETTE = ['#ffffff', '#d6e4ff', '#fff2d9', '#ffd8b0', '#bcd0ff'];

/** A small seeded random generator, so the sky is the same on every load and every resize. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(items: T[], r: number): T {
  return items[Math.floor(r * items.length) % items.length] as T;
}

function paintStatic(canvas: HTMLCanvasElement, w: number, h: number, dpr: number) {
  canvas.width = Math.max(1, Math.round(w * dpr));
  canvas.height = Math.max(1, Math.round(h * dpr));
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const rand = rng(20261208);
  const big = Math.max(w, h);

  // Deep space, a little lighter toward the middle where the Earth sits.
  const base = ctx.createRadialGradient(w * 0.5, h * 0.55, 0, w * 0.5, h * 0.55, big * 0.8);
  base.addColorStop(0, '#0a0c1c');
  base.addColorStop(0.55, '#05060f');
  base.addColorStop(1, '#010104');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);

  // Nebulae: large, faint clouds of colour that add together.
  ctx.globalCompositeOperation = 'lighter';
  const clouds: [number, number, number, string][] = [
    [0.18, 0.28, 0.5, 'rgba(110,64,190,0.17)'],
    [0.82, 0.70, 0.5, 'rgba(20,140,170,0.13)'],
    [0.72, 0.16, 0.4, 'rgba(190,60,140,0.09)'],
    [0.30, 0.84, 0.45, 'rgba(40,80,200,0.12)'],
  ];
  for (const [cx, cy, r, color] of clouds) {
    const g = ctx.createRadialGradient(cx * w, cy * h, 0, cx * w, cy * h, r * big);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.globalCompositeOperation = 'source-over';

  // The Milky Way: a tilted band of haze and thousands of faint stars.
  const diag = Math.hypot(w, h);
  ctx.save();
  ctx.translate(w * 0.5, h * 0.5);
  ctx.rotate(-0.5);
  const band = ctx.createLinearGradient(0, -h * 0.24, 0, h * 0.24);
  band.addColorStop(0, 'rgba(170,176,235,0)');
  band.addColorStop(0.5, 'rgba(170,176,235,0.075)');
  band.addColorStop(1, 'rgba(170,176,235,0)');
  ctx.fillStyle = band;
  ctx.fillRect(-diag, -h * 0.24, diag * 2, h * 0.48);
  const dust = Math.round(diag * 1.6);
  for (let i = 0; i < dust; i++) {
    const x = (rand() * 2 - 1) * diag;
    const y = ((rand() + rand() + rand()) / 3 - 0.5) * h * 0.5;
    const s = 0.3 + rand() * 0.7;
    ctx.fillStyle = `rgba(210,218,255,${(0.1 + rand() * 0.35).toFixed(2)})`;
    ctx.fillRect(x, y, s, s);
  }
  ctx.restore();

  // The star field. Most are pinpricks; a few are large and bright with a glow.
  const count = Math.min(1100, Math.max(260, Math.round((w * h) / 2600)));
  for (let i = 0; i < count; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const size = 0.35 + Math.pow(rand(), 5) * 1.9;
    const alpha = 0.35 + rand() * 0.65;
    const color = pick(PALETTE, rand());
    if (size > 1.2) {
      const g = ctx.createRadialGradient(x, y, 0, x, y, size * 5);
      g.addColorStop(0, color);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = alpha * 0.25;
      ctx.fillStyle = g;
      ctx.fillRect(x - size * 5, y - size * 5, size * 10, size * 10);
    }
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, size / 2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

type Twinkle = { x: number; y: number; r: number; base: number; speed: number; phase: number; color: string; spark: boolean };

function makeTwinkles(): Twinkle[] {
  const rand = rng(77123);
  const out: Twinkle[] = [];
  for (let i = 0; i < 80; i++) {
    out.push({
      x: rand(),
      y: rand(),
      r: 0.5 + rand() * 0.9,
      base: 0.5 + rand() * 0.5,
      speed: 0.6 + rand() * 1.8,
      phase: rand() * Math.PI * 2,
      color: pick(PALETTE, rand()),
      spark: i < 10,
    });
  }
  return out;
}

function Backdrop() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const stillRef = useRef<HTMLCanvasElement>(null);
  const liveRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    document.documentElement.setAttribute('data-space', 'on');
    const wrap = wrapRef.current;
    const still = stillRef.current;
    const live = liveRef.current;
    if (!wrap || !still || !live) return;
    const liveCtx = live.getContext('2d');
    if (!liveCtx) return;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const twinkles = makeTwinkles();
    const rand = rng(991);
    let raf = 0;
    let last = 0;
    let liveW = 0;
    let liveH = 0;
    let shot: { x: number; y: number; dx: number; dy: number; life: number; max: number } | null = null;
    let nextShot = 5000 + rand() * 6000;

    const size = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      // The still layer is a little larger than the screen, so it can drift without showing an edge.
      const sw = wrap.clientWidth || window.innerWidth;
      const sh = wrap.clientHeight || window.innerHeight;
      paintStatic(still, sw, sh, dpr);
      liveW = window.innerWidth;
      liveH = window.innerHeight;
      const ldpr = Math.min(window.devicePixelRatio || 1, 2);
      live.width = Math.round(liveW * ldpr);
      live.height = Math.round(liveH * ldpr);
      liveCtx.setTransform(ldpr, 0, 0, ldpr, 0, 0);
      if (reduced) frame(0, true);
    };

    const frame = (now: number, once = false) => {
      if (!once) raf = requestAnimationFrame(t => frame(t));
      const dt = (now - last) / 1000;
      if (!once && now - last < 40) return; // about 25 frames a second is plenty for a twinkle
      last = now;
      liveCtx.clearRect(0, 0, liveW, liveH);
      const t = now / 1000;
      for (const s of twinkles) {
        const a = once ? s.base : s.base * (0.45 + 0.55 * Math.sin(t * s.speed + s.phase));
        const x = s.x * liveW;
        const y = s.y * liveH;
        liveCtx.globalAlpha = Math.max(0, a);
        liveCtx.fillStyle = s.color;
        liveCtx.beginPath();
        liveCtx.arc(x, y, s.r, 0, Math.PI * 2);
        liveCtx.fill();
        if (s.spark) {
          liveCtx.globalAlpha = Math.max(0, a * 0.5);
          liveCtx.fillRect(x - s.r * 5, y - 0.4, s.r * 10, 0.8);
          liveCtx.fillRect(x - 0.4, y - s.r * 5, 0.8, s.r * 10);
        }
      }
      liveCtx.globalAlpha = 1;
      if (once) return;

      // A shooting star now and then.
      if (!shot && now > nextShot) {
        const angle = Math.PI * (0.15 + rand() * 0.2);
        const dir = rand() < 0.5 ? 1 : -1;
        shot = {
          x: dir > 0 ? liveW * (0.05 + rand() * 0.5) : liveW * (0.5 + rand() * 0.45),
          y: liveH * (0.03 + rand() * 0.35),
          dx: Math.cos(angle) * dir,
          dy: Math.sin(angle),
          life: 0,
          max: 0.9,
        };
      }
      if (shot) {
        shot.life += dt;
        shot.x += shot.dx * 900 * dt;
        shot.y += shot.dy * 900 * dt;
        const p = shot.life / shot.max;
        if (p >= 1) {
          shot = null;
          nextShot = now + 7000 + rand() * 9000;
        } else {
          const len = 130;
          const g = liveCtx.createLinearGradient(shot.x, shot.y, shot.x - shot.dx * len, shot.y - shot.dy * len);
          g.addColorStop(0, 'rgba(255,255,255,0.9)');
          g.addColorStop(1, 'rgba(255,255,255,0)');
          liveCtx.globalAlpha = 1 - p;
          liveCtx.strokeStyle = g;
          liveCtx.lineWidth = 1.3;
          liveCtx.beginPath();
          liveCtx.moveTo(shot.x, shot.y);
          liveCtx.lineTo(shot.x - shot.dx * len, shot.y - shot.dy * len);
          liveCtx.stroke();
          liveCtx.globalAlpha = 1;
        }
      }
    };

    size();
    if (!reduced) raf = requestAnimationFrame(t => frame(t));

    let timer: ReturnType<typeof setTimeout> | undefined;
    const onResize = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(size, 150);
    };
    window.addEventListener('resize', onResize);

    return () => {
      document.documentElement.removeAttribute('data-space');
      cancelAnimationFrame(raf);
      if (timer) clearTimeout(timer);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  return (
    <>
      <style>{`
        html[data-space="on"] main { background: transparent !important; }
        @keyframes osirisSpaceDrift {
          from { transform: translate3d(-1.2%, -0.8%, 0) scale(1.01); }
          to   { transform: translate3d(1.2%, 0.8%, 0) scale(1.03); }
        }
        .osiris-space-still { animation: osirisSpaceDrift 140s ease-in-out infinite alternate; will-change: transform; }
        @media (prefers-reduced-motion: reduce) { .osiris-space-still { animation: none; } }
      `}</style>
      <div
        aria-hidden="true"
        style={{ position: 'fixed', inset: 0, zIndex: 0, overflow: 'hidden', pointerEvents: 'none', background: '#010104' }}
      >
        <div ref={wrapRef} className="osiris-space-still" style={{ position: 'absolute', inset: '-3%' }}>
          <canvas ref={stillRef} style={{ width: '100%', height: '100%', display: 'block' }} />
        </div>
        <canvas ref={liveRef} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} />
      </div>
    </>
  );
}

/** The night sky behind the globe, on the dashboard only. */
export default function SpaceBackdrop() {
  const pathname = usePathname();
  if (pathname !== '/') return null;
  return <Backdrop />;
}
