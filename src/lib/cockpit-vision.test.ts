import { describe, it, expect } from 'vitest';
import { getVision, nextVision, setVision, visionLabel } from './cockpit-vision';

describe('cockpit vision cycle', () => {
  it('goes NORMAL, NVG, FLIR and round again', () => {
    expect(nextVision(null)).toBe('night_vision');
    expect(nextVision('night_vision')).toBe('thermal');
    expect(nextVision('thermal')).toBe('none');
    expect(nextVision('none')).toBe('night_vision');
  });

  it('names each look, and calls handed-back control NORMAL', () => {
    expect(visionLabel(null)).toBe('NORMAL');
    expect(visionLabel('none')).toBe('NORMAL');
    expect(visionLabel('night_vision')).toBe('NVG');
    expect(visionLabel('thermal')).toBe('FLIR');
  });

  it('keeps what it is given', () => {
    setVision('thermal');
    expect(getVision()).toBe('thermal');
    setVision(null);
    expect(getVision()).toBe(null);
  });
});
