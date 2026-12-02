/**
 * The map's click cards: one design for every layer.
 *
 * Each layer used to hand-write its own inline-styled box: a coloured border
 * all the way round, a coloured headline, and two or three of the fields its
 * feed actually sent. This builds every card from one description, styled by
 * the `.osp-*` rules in globals.css. Every string is escaped here, so a layer
 * cannot forget to; the one way to pass markup through is `media`.
 *
 * A card reads like the rest of the HUD: the app's mono, plain rows of label
 * and value, and only the fields the feed filled in. The layer's own colour
 * (the colour of the dot that was clicked) marks only the dot in the header.
 */

export const esc = (s: unknown): string =>
  String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** An http(s) URL, or null: anything else (javascript:, data:, a bare word) never reaches an href. */
export const safeUrl = (s: unknown): string | null => {
  const u = String(s ?? '').trim();
  return /^https?:\/\/[^\s]+$/i.test(u) ? u : null;
};

/** Named colours for figures and chips, so a card never invents its own. */
export type Tone = 'red' | 'orange' | 'yellow' | 'green' | 'blue' | 'gold' | 'muted';

export interface Stat {
  label: string;
  value: string;
  unit?: string;
  /** A word after the figure, dimmer: what the number means (light, shallow). */
  hint?: string;
  tone?: Tone;
}

export interface Fact {
  label: string;
  value: string;
  tone?: Tone;
  /** A dimmer word after the value. */
  hint?: string;
  /** Full-width row, for long values (an address, a list of ports). */
  wide?: boolean;
  /** The value is an address, hash or code: set in mono and allowed to break anywhere. */
  code?: boolean;
}

export interface ListItem {
  text: string;
  href?: string;
  meta?: string;
}

export interface Action {
  label: string;
  href: string;
}

export interface PopupCard {
  /** The colour of the layer's dot. */
  accent: string;
  /** What this is, e.g. EARTHQUAKE. */
  kind: string;
  /** A short state at the right of the header, e.g. ONGOING or PAGER YELLOW. */
  chip?: { text: string; tone?: Tone };
  /** When it happened or was last seen, e.g. "2 h ago". */
  when?: string;
  title: string;
  subtitle?: string;
  /** The headline figures, shown first and brighter. */
  stats?: Stat[];
  facts?: Fact[];
  /** One short caveat the data needs (a hand-kept list, a listing that is not an attack). */
  note?: string;
  list?: { heading: string; items: ListItem[] };
  /** Trusted markup (an image or video the caller has already escaped). */
  media?: string;
  /** Trusted markup for the picture across the top of the card (lib/popup-visuals). */
  visual?: string;
  /** Provider name, shown in the footer. */
  source?: string;
  /** [lng, lat], shown in the footer. */
  coords?: [number, number];
  actions?: Action[];
  /** Wider card, for the ones that carry media or long lists. */
  wide?: boolean;
}

const toneClass = (t?: Tone) => (t ? ` osp-t-${t}` : '');

/** 38.838° N, 56.580° E */
export function formatCoords(lng: number, lat: number, digits = 3): string {
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return '';
  const ns = lat >= 0 ? 'N' : 'S';
  const ew = lng >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(digits)}° ${ns}, ${Math.abs(lng).toFixed(digits)}° ${ew}`;
}

/** "1 Dec 2026, 14:05 UTC"; "1 Dec 2026" for a date with no time; '' for anything that is not a date. */
export function formatUtc(input: unknown): string {
  const t = toTime(input);
  if (t == null) return '';
  const d = new Date(t);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const p = (n: number) => String(n).padStart(2, '0');
  const day = `${d.getUTCDate()} ${months[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  // A date with no time, or a feed's midnight stand-in for one, is shown as a date.
  if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.trim())) return day;
  if (t % 86_400_000 === 0) return day;
  return `${day}, ${p(d.getUTCHours())}:${p(d.getUTCMinutes())} UTC`;
}

/** relativeTime for something that has already happened: a feed stamped a
    few minutes ahead (GDELT stamps the end of its window) reads "just now". */
export function ago(input: unknown, now = Date.now()): string {
  const t = toTime(input);
  // A time well ahead (a forecast start) is not something that has happened: say nothing.
  if (t == null || t > now + 3_600_000) return '';
  return relativeTime(Math.min(t, now), now);
}

/** Epoch ms from a number (ms), a numeric string or a date string; null when there is none.
    A date and time with no zone (GDELT, abuse.ch) is read as UTC, as the feeds mean it. */
export function toTime(input: unknown): number | null {
  if (input == null || input === '') return null;
  if (typeof input === 'number') return Number.isFinite(input) && input > 0 ? input : null;
  const s = String(input).trim();
  if (/^\d{10,13}$/.test(s)) return Number(s.length === 10 ? `${s}000` : s);
  const zoneless = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(s);
  const t = Date.parse(zoneless ? `${s.replace(' ', 'T')}Z` : s);
  return Number.isFinite(t) ? t : null;
}

/** "just now", "12 min ago", "3 h ago", "4 d ago"; "in 2 h" for a time still ahead. */
export function relativeTime(input: unknown, now = Date.now()): string {
  const t = toTime(input);
  if (t == null) return '';
  const diff = now - t;
  const ahead = diff < 0;
  const s = Math.abs(diff) / 1000;
  const v = s < 60 ? null
    : s < 3600 ? `${Math.round(s / 60)} min`
    : s < 86400 ? `${Math.round(s / 3600)} h`
    : `${Math.round(s / 86400)} d`;
  if (!v) return ahead ? 'in under a minute' : 'just now';
  return ahead ? `in ${v}` : `${v} ago`;
}

/** United Kingdom for GB; the code itself when the browser has no name for it. */
export function countryName(code: unknown): string {
  const c = String(code ?? '').trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(c)) return String(code ?? '');
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(c) ?? c;
  } catch {
    return c;
  }
}

/** The host a link points at, without www: reuters.com. */
export function hostOf(url: unknown): string {
  const u = safeUrl(url);
  if (!u) return '';
  try {
    return new URL(u).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

/** A value worth a row: not empty and not a placeholder dash. */
const present = (v: string) => v.trim() !== '' && v.trim() !== '—';

/** Builds a card's HTML. */
export function popupCard(c: PopupCard): string {
  const parts: string[] = [];

  if (c.visual) parts.push(c.visual);
  parts.push(`<header class="osp-head"><span class="osp-kind"><i></i>${esc(c.kind)}</span>${
    c.chip ? `<span class="osp-chip${toneClass(c.chip.tone)}">${esc(c.chip.text)}</span>` : ''}${
    c.when ? `<span class="osp-when">${esc(c.when)}</span>` : ''}</header>`);

  parts.push(`<h3 class="osp-title">${esc(c.title)}</h3>`);
  if (c.subtitle) parts.push(`<p class="osp-sub">${esc(c.subtitle)}</p>`);

  // One list of label and value rows: the headline figures first, then the
  // details, then where it is and who reports it. A field with no data has no row.
  const where = c.coords ? formatCoords(c.coords[0], c.coords[1]) : '';
  const rows: { label: string; value: string; hint?: string; tone?: Tone; key?: boolean; code?: boolean; wide?: boolean }[] = [
    ...(c.stats ?? []).filter(s => present(s.value)).map(s => ({ label: s.label, value: s.unit ? `${s.value} ${s.unit}` : s.value, hint: s.hint, tone: s.tone, key: true })),
    ...(c.facts ?? []).filter(f => present(f.value)),
    ...(where ? [{ label: 'Position', value: where }] : []),
    ...(c.source ? [{ label: 'Source', value: c.source }] : []),
  ];
  if (rows.length) {
    parts.push(`<dl class="osp-rows">${rows.map(r => {
      const cls = [r.key ? 'osp-key' : '', r.code ? 'osp-code' : '', r.tone ? `osp-t-${r.tone}` : ''].filter(Boolean).join(' ');
      return `<div${r.wide ? ' class="osp-wide"' : ''}><dt>${esc(r.label)}</dt><dd${cls ? ` class="${cls}"` : ''}>${esc(r.value)}${r.hint ? ` <em>${esc(r.hint)}</em>` : ''}</dd></div>`;
    }).join('')}</dl>`);
  }

  if (c.media) parts.push(`<div class="osp-media">${c.media}</div>`);

  const items = c.list?.items.filter(i => i.text) ?? [];
  if (c.list && items.length) {
    parts.push(`<section class="osp-list"><h4>${esc(c.list.heading)}</h4>${items.map(i => {
      const href = safeUrl(i.href);
      const body = `<span>${esc(i.text)}</span>${i.meta ? `<em>${esc(i.meta)}</em>` : ''}`;
      return href
        ? `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${body}</a>`
        : `<div>${body}</div>`;
    }).join('')}</section>`);
  }

  if (c.note) parts.push(`<p class="osp-note">${esc(c.note)}</p>`);

  const actions = (c.actions ?? []).map(a => ({ ...a, href: safeUrl(a.href) })).filter(a => a.href);
  if (actions.length) {
    parts.push(`<footer class="osp-foot">${actions.map(a => `<a class="osp-link" href="${esc(a.href)}" target="_blank" rel="noopener noreferrer">${esc(a.label)} ↗</a>`).join('')}</footer>`);
  }

  return `<article class="osp${c.wide ? ' osp-wide-card' : ''}${c.visual ? ' osp-has-visual' : ''}" style="--osp-accent:${esc(cssColor(c.accent))}">${parts.join('')}</article>`;
}

/** A colour a feed handed us is only used if it is plainly a colour. */
function cssColor(c: string): string {
  return /^#[0-9a-f]{3,8}$/i.test(c) || /^rgba?\([\d\s.,%]+\)$/i.test(c) ? c : '#D4AF37';
}

/** "45 min", "3 h 20 min", "2 d 4 h"; '' when either end is missing or the span is negative. */
export function formatDuration(start: unknown, end: unknown = Date.now()): string {
  const a = toTime(start);
  const b = toTime(end);
  if (a == null || b == null || b < a) return '';
  const min = Math.round((b - a) / 60_000);
  if (min < 60) return `${Math.max(1, min)} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return min % 60 ? `${h} h ${min % 60} min` : `${h} h`;
  const d = Math.floor(h / 24);
  return h % 24 ? `${d} d ${h % 24} h` : `${d} d`;
}

/** 1.5M, 10.5K, 950. */
export function compactNumber(n: unknown): string {
  const v = Number(n);
  if (!Number.isFinite(v)) return '';
  return new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(v);
}

/** "21M bpd oil" → { value: '21M', unit: 'bpd oil' }; null when it does not lead with a number. */
export function splitFigure(s: unknown): { value: string; unit: string } | null {
  const m = String(s ?? '').trim().match(/^([\d.,]+\s?[%MKkB]?)\s+(.+)$/);
  return m ? { value: m[1].replace(/\s/g, ''), unit: m[2] } : null;
}

/** "UKRAINE WAR" → "Ukraine War", keeping short acronyms (DRC, DMZ) as they are. */
export function titleCase(s: unknown, keep: string[] = ['DRC', 'DMZ', 'UK', 'US', 'USA', 'UAE', 'EU', 'NATO']): string {
  return String(s ?? '').toLowerCase().replace(/[a-z][a-z'’]*/g, w => (keep.includes(w.toUpperCase()) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1)));
}

/** 0–360° as a compass point: 248 → WSW. */
export function compassPoint(deg: unknown): string {
  const d = Number(deg);
  if (!Number.isFinite(d)) return '';
  const pts = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  return pts[Math.round((((d % 360) + 360) % 360) / 22.5) % 16];
}

/* ── What the numbers mean ─────────────────────────────────────────────── */

/** USGS magnitude classes. */
export function magnitudeClass(m: number): string {
  if (!Number.isFinite(m)) return '';
  if (m >= 8) return 'great';
  if (m >= 7) return 'major';
  if (m >= 6) return 'strong';
  if (m >= 5) return 'moderate';
  if (m >= 4) return 'light';
  if (m >= 2) return 'minor';
  return 'micro';
}

/** Seismologists' depth bands. */
export function depthClass(km: number): string {
  if (!Number.isFinite(km)) return '';
  if (km < 70) return 'shallow';
  if (km < 300) return 'intermediate';
  return 'deep';
}

/** CAMEO root event codes, the top level of GDELT's event taxonomy. */
export const CAMEO_ROOTS: Record<string, string> = {
  '01': 'Made a public statement',
  '02': 'Appealed',
  '03': 'Expressed intent to cooperate',
  '04': 'Consulted',
  '05': 'Engaged in diplomatic cooperation',
  '06': 'Engaged in material cooperation',
  '07': 'Provided aid',
  '08': 'Yielded',
  '09': 'Investigated',
  '10': 'Demanded',
  '11': 'Disapproved',
  '12': 'Rejected',
  '13': 'Threatened',
  '14': 'Protested',
  '15': 'Showed military posture',
  '16': 'Reduced relations',
  '17': 'Coerced',
  '18': 'Assaulted',
  '19': 'Fought',
  '20': 'Used mass violence',
};

/** What an average document tone says, in words. */
export function toneWord(tone: number): string {
  if (!Number.isFinite(tone)) return '';
  if (tone <= -5) return 'Very negative coverage';
  if (tone < -1) return 'Negative coverage';
  if (tone <= 1) return 'Neutral coverage';
  if (tone < 5) return 'Positive coverage';
  return 'Very positive coverage';
}

/** FIRMS confidence, VIIRS (l/n/h) or MODIS (0–100), as a word. */
export function fireConfidence(raw: unknown): string {
  const s = String(raw ?? '').trim().toLowerCase();
  if (s === 'h' || s === 'high') return 'High';
  if (s === 'n' || s === 'nominal') return 'Nominal';
  if (s === 'l' || s === 'low') return 'Low';
  const n = Number(s);
  if (s !== '' && Number.isFinite(n)) return n >= 80 ? 'High' : n >= 30 ? 'Nominal' : 'Low';
  return '';
}

/** FIRMS acq_date (YYYY-MM-DD) and acq_time (HHMM, UTC) as epoch ms. */
export function firmsTime(date: unknown, time: unknown): number | null {
  const d = String(date ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return null;
  const t = String(time ?? '').trim().padStart(4, '0');
  const hh = /^\d{4}$/.test(t) ? t.slice(0, 2) : '00';
  const mm = /^\d{4}$/.test(t) ? t.slice(2) : '00';
  const ms = Date.parse(`${d}T${hh}:${mm}:00Z`);
  return Number.isFinite(ms) ? ms : null;
}

/** Satellite codes in the FIRMS CSVs. */
export function firmsSatellite(code: unknown): string {
  const c = String(code ?? '').trim();
  const names: Record<string, string> = { N: 'Suomi NPP', '1': 'NOAA-20', N20: 'NOAA-20', '2': 'NOAA-21', N21: 'NOAA-21', T: 'Terra', A: 'Aqua', Terra: 'Terra', Aqua: 'Aqua' };
  return names[c] ?? c;
}

/**
 * Puts a rebuilt card in place of the open one without restarting its
 * picture: when both pictures are of the same kind, the running one stays and
 * only what the update adds to it (a figure, a caption) comes across. The
 * card keeps its scroll position. Returns false when it cannot, so the caller
 * can fall back to replacing the whole popup content.
 */
export function swapCard(root: Element | null | undefined, html: string): boolean {
  if (!root || typeof document === 'undefined') return false;
  const tpl = document.createElement('template');
  tpl.innerHTML = html.trim();
  const next = tpl.content.firstElementChild;
  if (!next) return false;
  const oldVis = root.querySelector(':scope > .osp-visual');
  const newVis = next.querySelector(':scope > .osp-visual');
  if (oldVis && newVis && oldVis.getAttribute('data-key') === newVis.getAttribute('data-key')) {
    for (const sel of ['.wx-figure', '.wx-caption']) {
      const add = newVis.querySelector(`:scope > ${sel}`);
      const had = oldVis.querySelector(`:scope > ${sel}`);
      if (add && had) had.replaceWith(add);
      else if (add) oldVis.appendChild(add);
      else had?.remove();
    }
    newVis.replaceWith(oldVis);
  }
  const top = root.scrollTop;
  root.replaceWith(next);
  next.scrollTop = top;
  return true;
}
