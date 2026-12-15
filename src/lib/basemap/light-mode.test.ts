import { describe, expect, it } from 'vitest';
import { lighten, mapColors, parseColor } from './light-mode';

describe('parseColor', () => {
  it('reads hex, rgb and hsl', () => {
    expect(parseColor('#fff')?.l).toBeCloseTo(1);
    expect(parseColor('#000000')?.l).toBe(0);
    expect(parseColor('rgba(255, 0, 0, 0.5)')).toMatchObject({ h: 0, s: 1, a: 0.5 });
    expect(parseColor('hsl(210, 40%, 20%)')).toMatchObject({ h: 210, a: 1 });
    expect(parseColor('#ff000080')?.a).toBeCloseTo(0.5, 1);
  });
  it('gives null for what is not a colour', () => {
    expect(parseColor('banana')).toBeNull();
    expect(parseColor('#12345')).toBeNull();
  });
});

describe('lighten', () => {
  it('turns a near-black background near-white', () => {
    expect(parseColor(lighten('#0e0e0e'))!.l).toBeGreaterThan(0.9);
  });
  it('turns light text dark, so labels stay readable', () => {
    expect(parseColor(lighten('#b0b0b0'))!.l).toBeLessThan(0.4);
  });
  it('keeps the alpha and washes out the colour', () => {
    const out = parseColor(lighten('rgba(255, 0, 0, 0.5)'))!;
    expect(out.a).toBe(0.5);
    expect(out.s).toBeLessThan(1);
  });
  it('leaves what it cannot read alone', () => {
    expect(lighten('banana')).toBe('banana');
  });
});

describe('mapColors', () => {
  it('reaches colours inside expressions and leaves other strings', () => {
    const out = mapColors(['match', ['get', 'class'], 'wood', '#223322', '#000000'], lighten) as unknown[];
    expect(out[0]).toBe('match');
    expect(out[2]).toBe('wood');
    expect(out[3]).not.toBe('#223322');
    expect(out[4]).not.toBe('#000000');
  });
  it('reaches legacy stops', () => {
    const out = mapColors({ stops: [[5, '#111111']] }, lighten) as { stops: [number, string][] };
    expect(out.stops[0][0]).toBe(5);
    expect(out.stops[0][1]).not.toBe('#111111');
  });
  it('does not touch literals', () => {
    expect(mapColors(['literal', ['#111']], lighten)).toEqual(['literal', ['#111']]);
  });
});
