import { describe, expect, it } from 'vitest';
import {
  beachballMask, depthY, faultType, firstSentences, mmiColor, mmiRoman, mmiWord, nwsParameterRows, nwsSections,
  aftershockRadiusKm, quakeVisual, sequenceChart, topContour, weatherScene, weatherVisual,
} from './popup-visuals';

describe('ShakeMap scale', () => {
  // The contour levels of USGS us6000uf91 (M5.6 southeast of Easter Island): its on-land maximum is
  // "nan" and the feed's mmi is 0, but the map draws IV, V and VI, so the card's scale must reach VI.
  const levels = (...v: (number | string)[]) => ({ features: v.map(value => ({ properties: { value } })) });
  it('tops out at the strongest whole-number contour the map labels', () => {
    expect(topContour(levels(3.5, 4, 4.5, 5, 5.5, 6, 6.5))).toBe(6);
    expect(topContour(levels('2.0', '3.0', '3.5'))).toBe(3);
  });
  it('has no top without labelled contours', () => {
    expect(topContour(levels(3.5, 4.5))).toBeUndefined();
    expect(topContour({ features: [] })).toBeUndefined();
    expect(topContour(null)).toBeUndefined();
  });
});

describe('earthquake readings', () => {
  it('names intensities the way ShakeMap does', () => {
    expect(mmiRoman(7.875)).toBe('VIII');
    expect(mmiRoman(4.462)).toBe('IV');
    expect(mmiRoman(0)).toBe('');
    expect(mmiWord(7.875)).toBe('severe');
    expect(mmiWord(6.2)).toBe('strong');
    expect(mmiWord(2.6)).toBe('weak');
    expect(mmiWord(12)).toBe('extreme');
    expect(mmiColor(8)).toBe('#AA4428');
  });

  it('reads the fault type from the rake', () => {
    expect(faultType(-157)).toBe('Strike-slip');
    expect(faultType(5)).toBe('Strike-slip');
    expect(faultType(90)).toBe('Reverse (thrust)');
    expect(faultType(-90)).toBe('Normal');
    expect(faultType(270)).toBe('Normal');
    expect(faultType(NaN)).toBe('');
  });

  it('draws the fault-plane diagram with the right quadrants', () => {
    // A vertical north–south fault slipping left-laterally: the east block moves
    // north, so the north-east and south-west quadrants are compressional.
    const n = 41;
    const m = beachballMask(0, 90, 0, n);
    const at = (east: number, north: number) => m[Math.round((1 - north) * (n - 1) / 2) * n + Math.round((east + 1) * (n - 1) / 2)];
    expect(at(0.5, 0.5)).toBe(1);
    expect(at(-0.5, -0.5)).toBe(1);
    expect(at(-0.5, 0.5)).toBe(-1);
    expect(at(0.5, -0.5)).toBe(-1);
    expect(m[0]).toBe(0); // the corner is outside the circle
  });

  it('puts a thrust fault’s compression in the middle', () => {
    const n = 41;
    const m = beachballMask(0, 45, 90, n);
    expect(m[20 * n + 20]).toBe(1);
  });

  it('places the focus deeper for deeper quakes, and never off the slice', () => {
    expect(depthY(0, 24, 56)).toBe(24);
    expect(depthY(700, 24, 56)).toBe(80);
    expect(depthY(5000, 24, 56)).toBe(80);
    expect(depthY(10, 24, 56)).toBeLessThan(depthY(100, 24, 56));
  });

  it('builds the earthquake picture from the event, escaped', () => {
    const html = quakeVisual({ mag: 7.4, magType: 'mww<', depthKm: 19.2, className: 'major' });
    expect(html).toContain('7.4');
    expect(html).toContain('19 km');
    expect(html).toContain('MWW&lt;');
    expect(html).not.toContain('osp-beachball');
    expect(quakeVisual({ mag: 5, depthKm: 10, beachball: 'data:image/png;base64,AAA' })).toContain('osp-beachball');
  });
});

describe('weather scenes', () => {
  it('picks a scene from the warning name', () => {
    expect(weatherScene('Flash Flood Warning')).toBe('flood');
    expect(weatherScene('Severe Thunderstorm Warning')).toBe('storm');
    expect(weatherScene('Tornado Warning')).toBe('tornado');
    expect(weatherScene('Winter Storm Warning')).toBe('winter');
    expect(weatherScene('Heavy Freezing Spray Warning')).toBe('winter');
    expect(weatherScene('Small Craft Advisory')).toBe('marine');
    expect(weatherScene('Special Marine Warning')).toBe('marine');
    expect(weatherScene('Wind Advisory')).toBe('wind');
    expect(weatherScene('Red Flag Warning')).toBe('fire');
    expect(weatherScene('Excessive Heat Warning')).toBe('heat');
    expect(weatherScene('Dense Fog Advisory')).toBe('fog');
    expect(weatherScene('Air Quality Alert')).toBe('fog');
    expect(weatherScene('Tropical Cyclone Fina Severe Storm')).toBe('cyclone');
    expect(weatherScene('Volcano Eruption')).toBe('volcano');
    expect(weatherScene('Ash plume over Etna')).toBe('volcano');
    expect(weatherScene('Ashfall Advisory')).toBe('volcano');
    expect(weatherScene('Flash Flood Statement')).toBe('flood');
    expect(weatherScene('Iceberg B22K Sea and Lake Ice')).toBe('ice');
    expect(weatherScene('Drought')).toBe('drought');
    expect(weatherScene('Something else')).toBe('rain');
  });

  it('builds a scene that loops and carries the warning’s own figure', () => {
    const html = weatherVisual('storm', { value: '60', label: 'mph gusts' });
    expect(html).toContain('wx-storm');
    expect(html).toContain('wx-loop wx-down');
    expect(html).toContain('<b>60</b>mph gusts');
    expect(weatherVisual('winter')).toContain('wx-snow');
    expect(weatherVisual('fog')).not.toContain('wx-figure');
  });
});

describe('NWS alert text', () => {
  it('reads the HAZARD / SOURCE / IMPACT block of a convective warning', () => {
    const d = `* At 812 PM PST, Doppler radar indicated heavy rain.

HAZARD...Flash flooding caused by thunderstorms.

SOURCE...Radar and automated gauges.

IMPACT...Flash flooding of small creeks and streams, urban areas,
highways, streets and underpasses.

* Some locations that will experience flooding include...`;
    const s = nwsSections(d);
    expect(s.HAZARD).toBe('Flash flooding caused by thunderstorms.');
    expect(s.SOURCE).toBe('Radar and automated gauges.');
    expect(s.IMPACT).toBe('Flash flooding of small creeks and streams, urban areas, highways, streets and underpasses.');
  });

  it('reads the WHAT / WHERE / WHEN / IMPACTS bullets', () => {
    const d = `* WHAT...Snow expected. Total snow accumulations of 4 to 8 inches.

* WHERE...Portions of central Montana.

* WHEN...Until 5 AM MST Wednesday.

* IMPACTS...Travel could be very difficult.`;
    const s = nwsSections(d);
    expect(s.WHAT).toBe('Snow expected. Total snow accumulations of 4 to 8 inches.');
    expect(s.WHERE).toBe('Portions of central Montana.');
    expect(s.WHEN).toBe('Until 5 AM MST Wednesday.');
    expect(s.IMPACT).toBe('Travel could be very difficult.');
  });

  it('shortens the instruction at a sentence', () => {
    const t = 'Turn around, don\'t drown when encountering flooded roads. Most flood deaths occur in vehicles. Move to higher ground now. Act quickly to protect your life and stay away from creeks and streams until the water recedes.';
    expect(firstSentences(t, 120)).toBe('Turn around, don\'t drown when encountering flooded roads. Most flood deaths occur in vehicles.');
    expect(firstSentences('Short.', 120)).toBe('Short.');
  });

  it('lists the measured values a warning carries', () => {
    const rows = nwsParameterRows({ maxWindGust: ['60 MPH'], maxHailSize: ['1.00'], tornadoDetection: ['RADAR INDICATED'], AWIPSidentifier: ['X'] });
    expect(rows).toEqual([
      { label: 'Wind gusts', value: '60 MPH' },
      { label: 'Hail', value: '1.00 in' },
      { label: 'Tornado', value: 'Radar indicated' },
    ]);
    expect(nwsParameterRows({ maxHailSize: ['0.00'] })).toEqual([]);
    expect(nwsParameterRows(undefined)).toEqual([]);
  });
});

describe('picture keys and captions', () => {
  it('keys a picture by what it shows, so an update can keep it running', () => {
    expect(quakeVisual({ mag: 5, depthKm: 10 })).toContain('data-key="quake"');
    expect(quakeVisual({ mag: 5, depthKm: 10, beachball: 'data:x' })).toContain('data-key="quake-mt"');
    expect(weatherVisual('flood')).toContain('data-key="wx-flood"');
  });

  it('takes a caption with a tone in place of the scene name', () => {
    const html = weatherVisual('flood', { value: '2 h', label: 'left' }, { text: 'Severe · Flooding', tone: 'orange' });
    expect(html).toContain('wx-caption osp-t-orange');
    expect(html).toContain('Severe · Flooding');
    expect(html).not.toContain('>Flooding<');
    expect(weatherVisual('flood')).toContain('>Flooding<');
  });
});

describe('captions', () => {
  it('shows none when asked for an empty one', () => {
    expect(weatherVisual('fire', undefined, { text: '' })).not.toContain('wx-caption');
    expect(weatherVisual('fire')).toContain('wx-caption');
  });
});

describe('aftershocks', () => {
  it('looks further for bigger quakes, within limits', () => {
    expect(aftershockRadiusKm(7.4)).toBe(127);
    expect(aftershockRadiusKm(4.3)).toBe(15);
    expect(aftershockRadiusKm(9.5)).toBe(250);
    expect(aftershockRadiusKm(6)).toBeGreaterThan(aftershockRadiusKm(5.5));
  });

  it('plots each aftershock by time and magnitude and names the largest', () => {
    const t = Date.UTC(2026, 10, 30, 3, 7);
    const svg = sequenceChart({
      mainMag: 7.4, mainTime: t, minMag: 2.5, now: t + 48 * 3_600_000,
      events: [{ t: t + 5 * 60_000, mag: 6 }, { t: t + 24 * 3_600_000, mag: 3.1 }, { t: t + 47 * 3_600_000, mag: 2.6 }],
    });
    expect(svg.match(/<circle/g)).toHaveLength(4); // three aftershocks and the mainshock
    expect(svg).toContain('>M6.0</text>');
    expect(svg).toContain('>M8</text>');
    expect(svg).not.toContain('>M7</text>'); // with six lines, every other one is named
    // The aftershock a day in sits halfway across.
    expect(svg).toContain('x1="136.0"');
  });
});
