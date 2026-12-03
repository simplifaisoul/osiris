import { describe, expect, it } from 'vitest';
import {
  ago, compactNumber, compassPoint, countryName, depthClass, esc, fireConfidence, firmsSatellite, firmsTime,
  formatCoords, formatDuration, formatUtc, hostOf, magnitudeClass, placeName, popupCard, quakePlace, relativeTime, safeUrl,
  spanBar, splitFigure, titleCase, toneWord,
} from './map-popup';

describe('place names', () => {
  it('drops a part GDELT repeats, and only a repeat in a row', () => {
    expect(placeName('Luanda, Luanda, Angola')).toBe('Luanda, Angola');
    expect(placeName('Kyiv, Kyiv, Kyiv, Ukraine')).toBe('Kyiv, Ukraine');
    expect(placeName('Mexico City, Distrito Federal, Mexico')).toBe('Mexico City, Distrito Federal, Mexico');
    expect(placeName('Georgia, Tbilisi, Georgia')).toBe('Georgia, Tbilisi, Georgia');
    expect(placeName(' Azerbaijan ')).toBe('Azerbaijan');
    expect(placeName(undefined)).toBe('');
  });

  it('reads a USGS place at 0 km as the place itself', () => {
    expect(quakePlace('0 km SSE of Honmachi, Japan')).toBe('Honmachi, Japan');
    expect(quakePlace('0 km N of Ridgecrest, CA')).toBe('Ridgecrest, CA');
    expect(quakePlace('30 km S of Mulatupo, Panama')).toBe('30 km S of Mulatupo, Panama');
    expect(quakePlace('10 km SSE of Honmachi, Japan')).toBe('10 km SSE of Honmachi, Japan');
    expect(quakePlace('southeast of Easter Island')).toBe('southeast of Easter Island');
  });
});

describe('popupCard', () => {
  it('escapes every string a feed supplies', () => {
    const html = popupCard({
      accent: '#FF9500',
      kind: '<b>KIND</b>',
      title: '<img src=x onerror=alert(1)>',
      subtitle: '"quoted"',
      stats: [{ label: 'A<', value: '1<2', unit: '<u>' }],
      facts: [{ label: 'F', value: "it's <here>" }],
      note: '<script>x</script>',
      list: { heading: 'H', items: [{ text: '<i>t</i>', href: 'https://ok.example/a"b', meta: '<m>' }] },
      actions: [{ label: '<go>', href: 'https://ok.example/?q=<x>' }],
      source: '<src>',
    });
    expect(html).not.toMatch(/<(b|img|script|u|m|go|src)[\s>]/);
    expect(html).not.toContain('<i>t</i>');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).toContain('it&#39;s &lt;here&gt;');
  });

  it('drops links that are not http(s)', () => {
    const html = popupCard({
      accent: '#fff', kind: 'K', title: 'T',
      list: { heading: 'H', items: [{ text: 'bad', href: 'javascript:alert(1)' }] },
      actions: [{ label: 'bad', href: 'javascript:alert(1)' }, { label: 'good', href: 'https://example.org/' }],
    });
    expect(html).not.toContain('javascript:');
    expect(html).toContain('href="https://example.org/"');
    expect(html.match(/osp-link/g)).toHaveLength(1);
  });

  it('refuses an accent that is not a colour', () => {
    const html = popupCard({ accent: 'red;background:url(x)', kind: 'K', title: 'T' });
    expect(html).toContain('--osp-accent:#D4AF37');
  });

  it('gives a field with no data no row', () => {
    const html = popupCard({ accent: '#000', kind: 'K', title: 'T', stats: [{ label: 'S', value: '' }, { label: 'D', value: '—' }], facts: [{ label: 'F', value: ' ' }] });
    expect(html).not.toContain('osp-rows');
    expect(html).not.toContain('osp-foot');
  });

  it('lists a lone figure first, then details, then the status line', () => {
    const html = popupCard({
      accent: '#000', kind: 'K', title: 'T', source: 'USGS', ref: 'us6000', coords: [56.58, 38.838],
      stats: [{ label: 'Depth', value: '29', unit: 'km', hint: 'shallow' }],
      facts: [{ label: 'Fault', value: 'Normal' }],
      actions: [{ label: 'Page', href: 'https://example.org/' }],
    });
    expect(html).not.toContain('osp-figs');
    const at = ['<dt>Depth</dt>', '<dt>Fault</dt>', 'osp-foot', 'osp-meta'].map(s => html.indexOf(s));
    expect(at.every((v, i) => v > 0 && (i === 0 || v > at[i - 1]))).toBe(true);
    expect(html).toContain('<dd class="osp-key">29 km <em>shallow</em></dd>');
    expect(html).not.toContain('<dt>Position</dt>');
    expect(html).toContain('data-osp-copy="38.83800, 56.58000"');
    expect(html).toContain('>38.838° N, 56.580° E</button>');
    expect(html).toContain('<span class="osp-ref">us6000</span><span class="osp-src">USGS</span>');
  });

  it('sets two or three short headline figures side by side', () => {
    const html = popupCard({
      accent: '#000', kind: 'K', title: 'T',
      stats: [
        { label: 'Max shaking', value: 'VIII', hint: 'severe', tone: 'red' },
        { label: 'Depth', value: '10', unit: 'km' },
        { label: 'Felt', value: '', unit: 'reports' },
        { label: 'Note', value: 'Much too long for a figure' },
        { label: 'Air', value: '4', unit: '°C' },
      ],
    });
    const strip = html.slice(html.indexOf('osp-figs'), html.indexOf('</dl>'));
    expect(strip).toContain('<dt>Max shaking</dt><dd><b class="osp-t-red">VIII</b></dd><dd class="osp-hint">severe</dd>');
    expect(strip).toContain('<b>10</b><small>km</small>');
    expect(strip).toContain('<b>4</b><small>°C</small>');
    expect(strip).not.toContain('Felt');
    // The long one does not fit, so it leads the rows instead.
    expect(html).toContain('<dt>Note</dt><dd class="osp-key">Much too long for a figure</dd>');
  });

  it('folds long text behind "more"', () => {
    const long = 'Flooding of washes and creeks will occur. '.repeat(5);
    const html = popupCard({ accent: '#000', kind: 'K', title: 'T', facts: [{ label: 'What to do', value: long, wide: true }, { label: 'Short', value: 'ok', wide: true }] });
    expect(html).toContain('<dd class="osp-clamp"><span>');
    expect(html).toContain('data-osp-more>more</button>');
    expect(html.match(/osp-clamp/g)).toHaveLength(1);
  });
});

describe('spanBar', () => {
  const t0 = Date.UTC(2026, 11, 2, 10, 2);
  const t1 = Date.UTC(2026, 11, 2, 15, 0);
  it('marks now between issue and expiry', () => {
    const html = spanBar({ start: t0, end: t1, startLabel: 'Issued' }, Date.UTC(2026, 11, 2, 12, 31));
    expect(html).toContain('width:50.0%');
    expect(html).toContain('<b style="left:50.0%">');
    expect(html).toContain('<span>Issued 10:02</span><em>2 h 29 min left</em><span>15:00 UTC</span>');
  });
  it('says when it ended or has not begun, and dates another day', () => {
    expect(spanBar({ start: t0, end: t1 }, t1 + 2 * 3_600_000)).toContain('<em>ended 2 h ago</em>');
    expect(spanBar({ start: t0, end: t1 }, t1 + 2 * 3_600_000)).toContain('osp-span-over');
    expect(spanBar({ start: t0, end: t1 }, t0 - 3 * 3_600_000)).toContain('<em>starts in 3 h</em>');
    expect(spanBar({ start: t0, end: t1 }, Date.UTC(2026, 11, 3, 1))).toContain('From 2 Dec 10:02');
  });
  it('draws nothing without both ends', () => {
    expect(spanBar({ start: t0, end: '' })).toBe('');
    expect(spanBar({ start: t1, end: t0 })).toBe('');
  });
});

describe('helpers', () => {
  it('esc and safeUrl', () => {
    expect(esc(`<a href="x">'&'</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
    expect(safeUrl('https://a.b/c')).toBe('https://a.b/c');
    expect(safeUrl('javascript:alert(1)')).toBeNull();
    expect(safeUrl('')).toBeNull();
  });

  it('formats coordinates with hemispheres', () => {
    expect(formatCoords(-75.78, 45.435)).toBe('45.435° N, 75.780° W');
    expect(formatCoords(151.2, -33.87, 2)).toBe('33.87° S, 151.20° E');
    expect(formatCoords(NaN, 1)).toBe('');
  });

  it('reads times in every shape the feeds send', () => {
    expect(formatUtc(Date.UTC(2026, 11, 1, 14, 5))).toBe('1 Dec 2026, 14:05 UTC');
    expect(formatUtc('Mon, 30 Nov 2026 13:36:01 GMT')).toBe('30 Nov 2026, 13:36 UTC');
    expect(formatUtc('1764597900')).toBe(formatUtc(1764597900000));
    expect(formatUtc('2026-11-30')).toBe('30 Nov 2026');
    expect(formatUtc('2026-10-30T00:00:00Z')).toBe('30 Oct 2026');
    expect(formatUtc('2026-12-02T02:15:00')).toBe('2 Dec 2026, 02:15 UTC');
    expect(formatUtc('2026-11-30 13:05:09')).toBe('30 Nov 2026, 13:05 UTC');
    expect(formatUtc('not a date')).toBe('');
    expect(formatUtc(null)).toBe('');
  });

  it('says how long ago, or how long until', () => {
    const now = Date.UTC(2026, 11, 1, 12);
    expect(relativeTime(now - 20_000, now)).toBe('just now');
    expect(relativeTime(now - 12 * 60_000, now)).toBe('12 min ago');
    expect(relativeTime(now - 3 * 3_600_000, now)).toBe('3 h ago');
    expect(relativeTime(now - 4 * 86_400_000, now)).toBe('4 d ago');
    expect(relativeTime(now + 2 * 3_600_000, now)).toBe('in 2 h');
    expect(relativeTime(undefined, now)).toBe('');
    expect(ago(now + 5 * 60_000, now)).toBe('just now');
    expect(ago(now + 5 * 86_400_000, now)).toBe(''); // a forecast start, not a past event
    expect(ago(now - 3 * 3_600_000, now)).toBe('3 h ago');
  });

  it('names countries and hosts', () => {
    expect(countryName('GB')).toBe('United Kingdom');
    expect(countryName('Unknown')).toBe('Unknown');
    expect(hostOf('https://www.reuters.com/world/x')).toBe('reuters.com');
    expect(hostOf('ftp://x')).toBe('');
  });

  it('classifies magnitude and depth', () => {
    expect(magnitudeClass(4.3)).toBe('light');
    expect(magnitudeClass(6.8)).toBe('strong');
    expect(magnitudeClass(8.1)).toBe('great');
    expect(magnitudeClass(1.2)).toBe('micro');
    expect(depthClass(10)).toBe('shallow');
    expect(depthClass(138.6)).toBe('intermediate');
    expect(depthClass(550)).toBe('deep');
  });

  it('reads FIRMS fields', () => {
    expect(fireConfidence('h')).toBe('High');
    expect(fireConfidence('n')).toBe('Nominal');
    expect(fireConfidence('85')).toBe('High');
    expect(fireConfidence('45')).toBe('Nominal');
    expect(fireConfidence('unknown')).toBe('');
    expect(firmsTime('2026-12-01', '142')).toBe(Date.UTC(2026, 11, 1, 1, 42));
    expect(firmsTime('2026-12-01', '1405')).toBe(Date.UTC(2026, 11, 1, 14, 5));
    expect(firmsTime('', '1405')).toBeNull();
    expect(firmsSatellite('N')).toBe('Suomi NPP');
    expect(firmsSatellite('Aqua')).toBe('Aqua');
  });

  it('formats spans, counts and labels', () => {
    const t0 = Date.UTC(2026, 11, 1, 0, 0);
    expect(formatDuration(t0, t0 + 45 * 60_000)).toBe('45 min');
    expect(formatDuration(t0, t0 + 200 * 60_000)).toBe('3 h 20 min');
    expect(formatDuration(t0, t0 + 52 * 3_600_000)).toBe('2 d 4 h');
    expect(formatDuration(t0 + 1, t0)).toBe('');
    expect(compactNumber(1485313)).toBe('1.5M');
    expect(compactNumber('x')).toBe('');
    expect(splitFigure('21M bpd oil')).toEqual({ value: '21M', unit: 'bpd oil' });
    expect(splitFigure('12% world trade')).toEqual({ value: '12%', unit: 'world trade' });
    expect(splitFigure('Alt route Suez')).toBeNull();
    expect(titleCase('DRC EASTERN CONFLICT')).toBe('DRC Eastern Conflict');
    expect(titleCase('KOREAN DMZ')).toBe('Korean DMZ');
    expect(compassPoint(248)).toBe('WSW');
    expect(compassPoint(359)).toBe('N');
  });

  it('describes tone', () => {
    expect(toneWord(-0.52)).toBe('Neutral coverage');
    expect(toneWord(-7)).toBe('Very negative coverage');
    expect(toneWord(3)).toBe('Positive coverage');
  });
});
