import { describe, it, expect } from 'vitest';
import { getVision, nextVision, setVision, subscribeVision, visionLabel } from './cockpit-vision';

describe('cockpit vision cycle', () => {
  it('goes NORMAL, NVG, FLIR and round again', () => {
    expect(nextVision('none')).toBe('night_vision');
    expect(nextVision('night_vision')).toBe('thermal');
    expect(nextVision('thermal')).toBe('none');
  });

  it('names each look', () => {
    expect(visionLabel('none')).toBe('NORMAL');
    expect(visionLabel('night_vision')).toBe('NVG');
    expect(visionLabel('thermal')).toBe('FLIR');
  });

  it('keeps what it is given and tells listeners only of a change', () => {
    let calls = 0;
    const off = subscribeVision(() => { calls += 1; });
    setVision('thermal');
    setVision('thermal');
    expect(getVision()).toBe('thermal');
    setVision('none');
    expect(getVision()).toBe('none');
    off();
    expect(calls).toBe(2);
  });
});
