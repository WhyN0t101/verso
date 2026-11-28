import {describe, expect, it} from 'vitest';
import {toneFromPixels} from '../src/covers';

/** RGBA bytes for a picture made of (count, [r, g, b]) runs. */
const picture = (...runs: [number, [number, number, number]][]): Uint8ClampedArray => {
  const out: number[] = [];
  for (const [n, [r, g, b]] of runs) for (let i = 0; i < n; i++) out.push(r, g, b, 255);
  return Uint8ClampedArray.from(out);
};

describe('toneFromPixels', () => {
  it('reads a red cover as red even with a large white title block', () => {
    const tone = toneFromPixels(picture([600, [200, 30, 30]], [900, [255, 255, 255]]));
    expect(tone.h === 0 || tone.h >= 355 || tone.h <= 5).toBe(true);
    expect(tone.s).toBeGreaterThan(50);
  });

  it('picks the hue with the most weight and returns an average of that hue', () => {
    const tone = toneFromPixels(picture([800, [30, 60, 200]], [200, [30, 200, 60]]));
    expect(tone.h).toBeGreaterThan(200);
    expect(tone.h).toBeLessThan(250);
  });

  it('gives a low-saturation tone for a grey picture, following its lightness', () => {
    const dark = toneFromPixels(picture([100, [40, 40, 40]]));
    const light = toneFromPixels(picture([100, [220, 220, 220]]));
    expect(dark.s).toBe(6);
    expect(light.s).toBe(6);
    expect(light.l).toBeGreaterThan(dark.l);
  });

  it('copes with an empty picture', () => {
    expect(toneFromPixels(new Uint8ClampedArray(0)).s).toBe(6);
  });
});
