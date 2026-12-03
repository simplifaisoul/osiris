/**
 * The picture at the top of an earthquake or weather card, and the
 * seismology and NWS readings behind it.
 *
 * Everything drawn comes from the event itself: an earthquake's magnitude and
 * depth set the cross-section, its moment tensor sets the fault diagram, and a
 * weather card's scene is chosen by the kind of hazard the warning names.
 * Colours are muted earth and sky tones, never the layer's neon dot colour.
 * The markup is trusted (built here, values escaped) and goes in a card's
 * `visual` slot. Animations are CSS and SVG, and stop under reduced motion.
 */

import { depthClass, esc } from './map-popup';

/* ── Earthquakes ───────────────────────────────────────────────────────── */

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

/** Modified Mercalli intensity as a numeral: 6.75 → VII. */
export function mmiRoman(mmi: number): string {
  if (!Number.isFinite(mmi) || mmi < 0.5) return '';
  return ROMAN[Math.min(10, Math.max(1, Math.round(mmi))) - 1];
}

/** ShakeMap's words for perceived shaking. */
export function mmiWord(mmi: number): string {
  if (!Number.isFinite(mmi) || mmi < 0.5) return '';
  const i = Math.round(mmi);
  if (i <= 1) return 'not felt';
  if (i <= 3) return 'weak';
  return ['light', 'moderate', 'strong', 'very strong', 'severe', 'violent', 'extreme'][Math.min(i, 10) - 4];
}

/** Shaking colours for the cards and the ShakeMap contours: sage to oxblood, no neon. */
export const MMI_COLORS: [number, string][] = [
  [2, '#7F8A7C'], [3, '#9A9C78'], [4, '#B9AE74'], [5, '#CB9C55'], [6, '#CF7F40'],
  [7, '#C45F30'], [8, '#AA4428'], [9, '#8C2F20'], [10, '#701F17'],
];

/** The highest whole-number MMI among ShakeMap contours (the ones the map labels); undefined if none. */
export function topContour(geojson: unknown): number | undefined {
  const features = (geojson as { features?: { properties?: { value?: unknown } }[] })?.features ?? [];
  const whole = features.map(f => Number(f.properties?.value)).filter(v => Number.isFinite(v) && v >= 1 && v % 1 === 0);
  return whole.length ? Math.min(10, Math.max(...whole)) : undefined;
}

export function mmiColor(mmi: number): string {
  let c = MMI_COLORS[0][1];
  for (const [v, col] of MMI_COLORS) if (mmi >= v - 0.25) c = col;
  return c;
}

/** The fault's sense of motion from its rake. */
export function faultType(rake: number): string {
  if (!Number.isFinite(rake)) return '';
  const r = ((((rake + 180) % 360) + 360) % 360) - 180;
  if (Math.abs(r) <= 30 || Math.abs(r) >= 150) return 'Strike-slip';
  return r > 0 ? 'Reverse (thrust)' : 'Normal';
}

/**
 * The fault-plane diagram ("beachball"): lower-hemisphere equal-area
 * projection of the P-wave first motion for a double-couple source.
 * Returns size×size cells: 1 compressional, -1 dilatational, 0 outside.
 * Aki & Richards convention, north up and east right.
 */
export function beachballMask(strike: number, dip: number, rake: number, size: number): Int8Array {
  const rad = Math.PI / 180;
  const [f, d, l] = [strike * rad, dip * rad, rake * rad];
  const n = [-Math.sin(d) * Math.sin(f), Math.sin(d) * Math.cos(f), -Math.cos(d)];
  const s = [
    Math.cos(l) * Math.cos(f) + Math.cos(d) * Math.sin(l) * Math.sin(f),
    Math.cos(l) * Math.sin(f) - Math.cos(d) * Math.sin(l) * Math.cos(f),
    -Math.sin(l) * Math.sin(d),
  ];
  const out = new Int8Array(size * size);
  const h = size / 2;
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const x = (px + 0.5 - h) / h; // east
      const y = (h - py - 0.5) / h; // north
      const rho = Math.hypot(x, y);
      if (rho > 1) continue;
      const inc = 2 * Math.asin(Math.min(1, rho / Math.SQRT2));
      const az = Math.atan2(x, y);
      const r = [Math.sin(inc) * Math.cos(az), Math.sin(inc) * Math.sin(az), Math.cos(inc)];
      const a = (n[0] * r[0] + n[1] * r[1] + n[2] * r[2]) * (s[0] * r[0] + s[1] * r[1] + s[2] * r[2]);
      out[py * size + px] = a >= 0 ? 1 : -1;
    }
  }
  return out;
}

/** The beachball as a PNG data URL (browser only). */
export function beachballDataUrl(strike: number, dip: number, rake: number, size = 112): string {
  if (typeof document === 'undefined') return '';
  const mask = beachballMask(strike, dip, rake, size);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  const img = ctx.createImageData(size, size);
  const fill = [196, 110, 58];   // compressional: rust
  const empty = [16, 13, 11];    // dilatational: near black
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue;
    const c = mask[i] > 0 ? fill : empty;
    img.data.set([c[0], c[1], c[2], 255], i * 4);
  }
  ctx.putImageData(img, 0, 0);
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size / 2 - 1, 0, Math.PI * 2);
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#8C7A66';
  ctx.stroke();
  return canvas.toDataURL('image/png');
}

/** Hypocentre depth on the cross-section: square-root scale, so shallow quakes still sit below the line. */
export function depthY(km: number, top: number, span: number): number {
  const d = Math.max(0, Math.min(700, Number.isFinite(km) ? km : 0));
  return top + span * Math.sqrt(d / 700);
}

/**
 * Magnitude on the left; on the right a slice of the crust with the focus at
 * its real depth and waves leaving it. With a moment tensor, the fault
 * diagram sits at the far right.
 */
export function quakeVisual(o: { mag: number; magType?: string; depthKm: number; beachball?: string; className?: string }): string {
  const mag = Number.isFinite(o.mag) ? o.mag.toFixed(1) : '?';
  const ground = 24;
  const right = o.beachball ? 222 : 288;
  const hx = 126 + (right - 126) * 0.55;
  const hy = depthY(o.depthKm, ground, 56);
  const depthText = Number.isFinite(o.depthKm) ? `${o.depthKm < 10 ? o.depthKm.toFixed(1) : Math.round(o.depthKm)} km` : '';
  const rings = [0, 0.8, 1.6].map(b => `<circle class="osp-anim" cx="${hx}" cy="${hy}" r="3" fill="none" stroke="#CF7F40" stroke-width="1.2">
      <animate attributeName="r" values="3;54" dur="2.4s" begin="${b}s" repeatCount="indefinite"/>
      <animate attributeName="opacity" values="0.85;0" dur="2.4s" begin="${b}s" repeatCount="indefinite"/></circle>`).join('');
  const strata = [38, 52, 66, 80].map((y, i) => `<path d="M126 ${y} Q ${(126 + right) / 2} ${y + (i % 2 ? 3 : -3)} ${right} ${y}" stroke="#2A231D" stroke-width="1" fill="none"/>`).join('');
  return `<div class="osp-visual osp-quake" data-key="quake${o.beachball ? '-mt' : ''}">
    <svg viewBox="0 0 300 96" width="100%" height="96" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id="oq-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0B0907"/><stop offset="1" stop-color="#140F0B"/></linearGradient>
        <clipPath id="oq-crust"><rect x="120" y="${ground}" width="${right - 120 + 4}" height="${96 - ground}"/></clipPath>
      </defs>
      <rect width="300" height="96" fill="url(#oq-sky)"/>
      <text x="14" y="58" fill="#F1E7D6" font-size="38" font-weight="700">${esc(mag)}</text>
      <text x="16" y="22" fill="#8C7A66" font-size="9" letter-spacing="1.5">MAGNITUDE${o.magType ? ` · ${esc(o.magType.toUpperCase())}` : ''}</text>
      ${o.className ? `<text x="16" y="78" fill="#CB9C55" font-size="10" letter-spacing="1.5">${esc(o.className.toUpperCase())}</text>` : ''}
      <g clip-path="url(#oq-crust)">${strata}${rings}</g>
      <line x1="122" y1="${ground}" x2="${right + 2}" y2="${ground}" stroke="#6B5A48" stroke-width="1.2"/>
      <path d="M${hx - 4} ${ground - 7} L${hx + 4} ${ground - 7} L${hx} ${ground - 1} Z" fill="#CB9C55"/>
      <line x1="${hx}" y1="${ground}" x2="${hx}" y2="${hy}" stroke="#8C7A66" stroke-width="1" stroke-dasharray="2 2"/>
      <circle cx="${hx}" cy="${hy}" r="3.5" fill="#E08A48"/>
      ${depthText ? `<text x="${hx + 8}" y="${Math.min(78, hy + 4)}" fill="#C9B9A2" font-size="10" stroke="#0B0907" stroke-width="3" paint-order="stroke">${esc(depthText)}<tspan x="${hx + 8}" dy="11" fill="#8C7A66" font-size="9">${esc(depthClass(o.depthKm))}</tspan></text>` : ''}
    </svg>
    ${o.beachball ? `<img class="osp-beachball" src="${esc(o.beachball)}" alt="Fault-plane solution">` : ''}
  </div>`;
}

/**
 * How far to look for aftershocks: one and a half times the rupture length
 * Wells & Coppersmith (1994) give for the magnitude, kept between 15 and 250 km.
 */
export function aftershockRadiusKm(mag: number): number {
  const m = Number.isFinite(mag) ? mag : 4;
  return Math.round(Math.min(250, Math.max(15, 1.5 * 10 ** (0.59 * m - 2.44))));
}

/**
 * The sequence since the mainshock as a magnitude–time plot: one stem per
 * aftershock, the mainshock at the left edge, faint lines at whole
 * magnitudes, the largest aftershock named. Time runs left to right from the
 * mainshock to now.
 */
export function sequenceChart(o: { mainMag: number; mainTime: number; events: { t: number; mag: number }[]; minMag: number; now?: number }): string {
  const now = o.now ?? Date.now();
  const W = 272, H = 64, top = 8, base = 56;
  const span = Math.max(60_000, now - o.mainTime);
  const hi = Math.max(o.minMag + 1, Math.ceil(Math.max(o.mainMag, ...o.events.map(e => e.mag))));
  const x = (t: number) => 2 + ((t - o.mainTime) / span) * (W - 4);
  const y = (m: number) => base - ((m - o.minMag) / (hi - o.minMag)) * (base - top);
  const tone = (m: number) => (m >= o.mainMag - 1.5 ? '#CF7F40' : m >= 4 ? '#B9925C' : '#7E7262');
  const grid: string[] = [];
  // A line at each whole magnitude; with many, every other one is named.
  const first = Math.ceil(o.minMag);
  const every = hi - first > 3 ? 2 : 1;
  for (let m = first; m <= hi; m++) {
    const gy = y(m).toFixed(1);
    grid.push(`<line x1="0" x2="${W}" y1="${gy}" y2="${gy}" stroke="#1E1A16"/>${(hi - m) % every === 0 ? `<text x="${W - 1}" y="${(y(m) - 2).toFixed(1)}" text-anchor="end" fill="#5E554A" font-size="8">M${m}</text>` : ''}`);
  }
  const stems = [...o.events].sort((a, b) => a.mag - b.mag).map(e => {
    const ex = x(e.t).toFixed(1), ey = y(e.mag).toFixed(1);
    return `<line x1="${ex}" x2="${ex}" y1="${base}" y2="${ey}" stroke="${tone(e.mag)}" stroke-opacity="0.55"/><circle cx="${ex}" cy="${ey}" r="${e.mag >= 4 ? 2 : 1.4}" fill="${tone(e.mag)}"/>`;
  }).join('');
  const big = o.events.reduce<{ t: number; mag: number } | null>((b, e) => (!b || e.mag > b.mag ? e : b), null);
  const label = big ? `<text x="${Math.min(W - 34, x(big.t) + 5).toFixed(1)}" y="${(y(big.mag) + 3).toFixed(1)}" fill="#D9C8AE" font-size="9" stroke="#0B0907" stroke-width="3" paint-order="stroke">M${big.mag.toFixed(1)}</text>` : '';
  const main = `<line x1="2" x2="2" y1="${base}" y2="${y(o.mainMag).toFixed(1)}" stroke="#E08A48" stroke-width="2"/><circle cx="2" cy="${y(o.mainMag).toFixed(1)}" r="3" fill="#E08A48"/>`;
  return `<svg class="osp-seq-plot" viewBox="0 0 ${W} ${H}" width="100%" aria-hidden="true">${grid.join('')}<line x1="0" x2="${W}" y1="${base}" y2="${base}" stroke="#3A322A"/>${stems}${main}${label}</svg>`;
}

/* ── Weather ───────────────────────────────────────────────────────────── */

export type WeatherScene =
  | 'storm' | 'tornado' | 'flood' | 'winter' | 'wind' | 'marine' | 'heat' | 'fire'
  | 'fog' | 'cyclone' | 'drought' | 'volcano' | 'ice' | 'rain';

/** Which scene a hazard gets, from the name of the warning or event. */
export function weatherScene(name: unknown): WeatherScene {
  const s = String(name ?? '').toLowerCase();
  if (/tornado|waterspout/.test(s)) return 'tornado';
  if (/hurricane|typhoon|tropical|cyclone/.test(s)) return 'cyclone';
  if (/volcan|\bash\b|ashfall/.test(s)) return 'volcano';
  if (/iceberg|sea ice|lake ice/.test(s)) return 'ice';
  if (/drought/.test(s)) return 'drought';
  if (/thunderstorm|severe storm|severe weather|lightning|hail|special weather/.test(s)) return 'storm';
  if (/flood|hydrologic|rain|surge|tsunami/.test(s)) return 'flood';
  if (/winter|snow|blizzard|ice|freez|frost|cold|chill|sleet/.test(s)) return 'winter';
  if (/red flag|fire/.test(s)) return 'fire';
  if (/heat|hot/.test(s)) return 'heat';
  if (/fog|smoke|dust|air quality|haze|ashfall/.test(s)) return 'fog';
  if (/marine|small craft|gale|seas|surf|rip current|beach|storm warning|hurricane force|spray/.test(s)) return 'marine';
  if (/wind/.test(s)) return 'wind';
  return 'rain';
}

export const SCENE_LABEL: Record<WeatherScene, string> = {
  storm: 'Thunderstorm', tornado: 'Tornado', flood: 'Flooding', winter: 'Winter weather', wind: 'High wind',
  marine: 'Marine hazard', heat: 'Extreme heat', fire: 'Fire weather', fog: 'Low visibility', cyclone: 'Tropical cyclone',
  drought: 'Drought', volcano: 'Volcanic activity', ice: 'Sea ice', rain: 'Weather',
};

/** The colour a scene's area is drawn in on the map: muted, never the layer's neon. */
export const SCENE_COLOR: Record<WeatherScene, string> = {
  storm: '#8EA3BF', tornado: '#B9A0C8', flood: '#5E9DAE', winter: '#C9D7E3', wind: '#B8B09A',
  marine: '#6E9FB8', heat: '#D08A52', fire: '#C8663A', fog: '#9EA3A8', cyclone: '#8FB1C9',
  drought: '#C2A06A', volcano: '#B0553A', ice: '#BFD3E0', rain: '#8FA7B8',
};

/** A small fixed-seed generator, so a scene looks the same every time it opens. */
function seeded(seed: number) {
  let s = seed % 2147483647 || 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/**
 * A field of particles that loops without a seam: the set is drawn twice, the
 * copy one band-height (or width) away, and the pair slides by that distance.
 */
function field(cls: string, n: number, seed: number, axis: 'down' | 'up' | 'right', draw: (x: number, y: number, r: number) => string): string {
  const rnd = seeded(seed);
  const items: string[] = [];
  for (let i = 0; i < n; i++) items.push(draw(rnd() * 300, rnd() * 96, rnd()));
  const set = items.join('');
  const shift = axis === 'down' ? 'translate(0,-96)' : axis === 'up' ? 'translate(0,96)' : 'translate(-300,0)';
  return `<svg class="wx-field ${cls}" viewBox="0 0 300 96" preserveAspectRatio="none" aria-hidden="true"><g class="wx-loop wx-${axis}">${set}<g transform="${shift}">${set}</g></g></svg>`;
}

const f1 = (n: number) => n.toFixed(1);
const rain = (seed: number, n: number, cls = '') => field(`wx-rain ${cls}`, n, seed, 'down', (x, y, r) => `<line x1="${f1(x)}" y1="${f1(y)}" x2="${f1(x - 3)}" y2="${f1(y + 9 + r * 6)}"/>`);
const snow = (seed: number, n: number, cls = '') => field(`wx-snow ${cls}`, n, seed, 'down', (x, y, r) => `<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(0.8 + r * 1.6)}"/>`);
const embers = (seed: number, n: number) => field('wx-embers', n, seed, 'up', (x, y, r) => `<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(0.6 + r * 1.4)}" opacity="${f1(0.4 + r * 0.6)}"/>`);
const streaks = (seed: number, n: number, cls = '') => field(`wx-streaks ${cls}`, n, seed, 'right', (x, y, r) => `<line x1="${f1(x)}" y1="${f1(y)}" x2="${f1(x + 18 + r * 40)}" y2="${f1(y)}"/>`);
// Irregular slabs of ice, lower ones larger, as if seen across the water.
const floes = (seed: number, n: number) => field('wx-floes', n, seed, 'right', (x, y, r) => {
  const top = 34 + y * 0.6, w = 10 + r * 26 + (top - 34) * 0.4, h = 3 + r * 3 + (top - 34) * 0.08;
  return `<polygon points="${f1(x)},${f1(top + 1)} ${f1(x + w * 0.35)},${f1(top)} ${f1(x + w)},${f1(top + h * 0.3)} ${f1(x + w * 0.9)},${f1(top + h)} ${f1(x + w * 0.1)},${f1(top + h * 0.9)}"/>`;
});
const waves = (cls: string, amp: number, y: number, len: number) => {
  let d = `M0 ${y}`;
  for (let x = 0; x < 600; x += len) d += ` Q ${x + len / 4} ${y - amp} ${x + len / 2} ${y} T ${x + len} ${y}`;
  return `<path class="${cls}" d="${d} V96 H0 Z"/>`;
};

/**
 * An animated scene for the top of a weather card, with an optional figure
 * (wind gust, hail, time left) and caption over it. Without a caption the
 * scene is named; an empty caption shows none.
 */
export function weatherVisual(scene: WeatherScene, figure?: { value: string; label: string }, caption?: { text: string; tone?: string }): string {
  const sea = (a: number, b: number) => `<svg class="wx-sea" viewBox="0 0 600 96" preserveAspectRatio="none" aria-hidden="true">${waves('w1', a, 62, 120)}${waves('w2', b, 72, 160)}</svg>`;
  const layers: Record<WeatherScene, string> = {
    storm: `<i class="wx-cloud"></i>${rain(7, 70)}<i class="wx-flash"></i><svg class="wx-bolt" viewBox="0 0 20 44" aria-hidden="true"><path d="M12 0 L2 24 H9 L5 44 L18 16 H11 Z"/></svg>`,
    tornado: `<i class="wx-cloud"></i><svg class="wx-funnel" viewBox="0 0 60 90" aria-hidden="true"><g>${[0, 1, 2, 3, 4, 5].map(i => `<ellipse cx="${30 + i * 0.8}" cy="${8 + i * 14}" rx="${28 - i * 4.6}" ry="${6 - i * 0.8}"/>`).join('')}</g></svg>${streaks(11, 14, 'wx-dust')}`,
    flood: `${rain(13, 36, 'wx-light')}${sea(10, 7)}`,
    winter: `${snow(17, 46)}${snow(19, 26, 'wx-near')}<i class="wx-drift"></i>`,
    wind: `${streaks(23, 26)}${streaks(29, 14, 'wx-near')}`,
    marine: `${streaks(31, 16)}${sea(13, 9)}`,
    heat: '<i class="wx-sun"></i><i class="wx-shimmer"></i>',
    fire: `<i class="wx-glow"></i>${embers(37, 40)}`,
    fog: '<i class="wx-haze h1"></i><i class="wx-haze h2"></i><i class="wx-haze h3"></i>',
    cyclone: `<svg class="wx-spiral" viewBox="-50 -50 100 100" aria-hidden="true"><g><path d="M0 0 C 10 -14 30 -12 38 2"/><path d="M0 0 C 14 10 12 30 -2 38"/><path d="M0 0 C -10 14 -30 12 -38 -2"/><path d="M0 0 C -14 -10 -12 -30 2 -38"/><circle r="3.5"/></g></svg>${rain(41, 24, 'wx-light')}`,
    drought: '<i class="wx-sun"></i><svg class="wx-cracks" viewBox="0 0 300 30" preserveAspectRatio="none" aria-hidden="true"><path d="M0 12 L30 16 L55 8 L80 18 L110 10 L140 20 L170 9 L200 17 L230 11 L260 19 L300 12 M55 8 L60 0 M140 20 L136 30 M230 11 L238 0 M80 18 L76 30"/></svg>',
    volcano: `<i class="wx-plume p1"></i><i class="wx-plume p2"></i><i class="wx-glow wx-vent"></i>${embers(43, 14)}<svg class="wx-cone" viewBox="0 0 300 40" preserveAspectRatio="none" aria-hidden="true"><path d="M70 40 L135 8 L165 8 L230 40 Z"/></svg>`,
    ice: `${floes(47, 18)}<i class="wx-drift wx-cold"></i>`,
    rain: `<i class="wx-cloud"></i>${rain(53, 50)}`,
  };
  return `<div class="osp-visual osp-wx wx-${scene}" data-key="wx-${scene}">${layers[scene]}
    ${(caption ? caption.text : SCENE_LABEL[scene]) ? `<span class="wx-caption${caption?.tone ? ` osp-t-${esc(caption.tone)}` : ''}">${esc(caption ? caption.text : SCENE_LABEL[scene])}</span>` : ''}
    ${figure && figure.value ? `<span class="wx-figure"><b>${esc(figure.value)}</b>${esc(figure.label)}</span>` : ''}
  </div>`;
}

/* ── NWS alert text ────────────────────────────────────────────────────── */

const squash = (s: string) => s.replace(/\s+/g, ' ').trim();

/**
 * The labelled parts of an NWS alert description: the "HAZARD... SOURCE...
 * IMPACT..." block of convective warnings and the "* WHAT... * WHERE...
 * * WHEN... * IMPACTS..." bullets of most others.
 */
export function nwsSections(description: unknown): Record<string, string> {
  const text = String(description ?? '').replace(/\r/g, '');
  const out: Record<string, string> = {};
  const re = /(?:^|\n)\s*\*?\s*(HAZARD|SOURCE|IMPACTS?|WHAT|WHERE|WHEN|ADDITIONAL DETAILS)\.\.\.([\s\S]*?)(?=\n\s*\n|\n\s*\*\s|\n\s*[A-Z ]{4,}\.\.\.|$)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const key = m[1] === 'IMPACTS' ? 'IMPACT' : m[1];
    if (!out[key]) out[key] = squash(m[2]);
  }
  return out;
}

/** The first sentence or two of an instruction, at most `max` characters. */
export function firstSentences(text: unknown, max = 200): string {
  const t = squash(String(text ?? ''));
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '));
  return end > 60 ? cut.slice(0, end + 1) : `${cut.replace(/\s+\S*$/, '')}…`;
}

/** The measured or forecast values NWS attaches to a warning, as label and value. */
export function nwsParameterRows(params: unknown): { label: string; value: string }[] {
  const p = (params ?? {}) as Record<string, unknown>;
  const one = (k: string) => (Array.isArray(p[k]) ? String((p[k] as unknown[])[0] ?? '') : '');
  const rows: { label: string; value: string }[] = [];
  const gust = one('maxWindGust');
  if (gust) rows.push({ label: 'Wind gusts', value: gust.replace(/(\d)\s*(MPH|KT)/i, '$1 $2').replace(/^Up to /i, 'up to ') });
  const hail = one('maxHailSize');
  if (hail && hail !== '0.00') rows.push({ label: 'Hail', value: /^[\d.]+$/.test(hail) ? `${hail} in` : hail });
  const tornado = one('tornadoDetection');
  if (tornado) rows.push({ label: 'Tornado', value: tornado.toLowerCase().replace(/^\w/, c => c.toUpperCase()) });
  const ff = one('flashFloodDetection');
  if (ff) rows.push({ label: 'Detection', value: ff.toLowerCase().replace(/^\w/, c => c.toUpperCase()) });
  const damage = one('thunderstormDamageThreat') || one('tornadoDamageThreat') || one('flashFloodDamageThreat');
  if (damage) rows.push({ label: 'Damage threat', value: damage.toLowerCase().replace(/^\w/, c => c.toUpperCase()) });
  return rows;
}
