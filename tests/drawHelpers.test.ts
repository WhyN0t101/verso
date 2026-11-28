import {describe, expect, it} from 'vitest';
import {accOf, paletteOf, roundRect, sat, spineLightness, spineSize, wrapAll, wrapLines} from '../src/textures/draw';
import type {Book} from '../src/types';

/** Ten pixels per character, so widths are easy to reason about. */
const g = {measureText: (t: string) => ({width: t.length * 10})} as unknown as CanvasRenderingContext2D;
const book = (extra: Partial<Book> = {}) => ({id: 'x', hue: 200, pattern: 1, ...extra}) as Book;

describe('wrapAll', () => {
  it('breaks on word boundaries at the width and collapses whitespace', () => {
    expect(wrapAll(g, 'one  two\nthree four', 80)).toEqual(['one two', 'three', 'four']);
  });

  it('breaks a word wider than the line by character instead of letting it spill, and returns nothing for blank text', () => {
    expect(wrapAll(g, 'extraordinarily short', 50)).toEqual(['extra', 'ordin', 'arily', 'short']);
    expect(wrapAll(g, '   ', 50)).toEqual([]);
  });

  it('wraps CJK text, which has no spaces, to the line width without losing a character', () => {
    const text = '吾輩は猫である名前はまだ無い';
    const out = wrapAll(g, text, 50);
    expect(out.join('')).toBe(text);
    for (const line of out) expect(Array.from(line).length * 10).toBeLessThanOrEqual(50);
  });

  it('never splits a surrogate pair when it breaks a word', () => {
    const out = wrapAll(g, '😀😀😀😀', 40); // the stub measures UTF-16 units, so two emoji fit a line
    expect(out.join('')).toBe('😀😀😀😀');
    for (const line of out) expect(Array.from(line).every((ch) => ch === '😀')).toBe(true);
  });
});

describe('wrapLines', () => {
  it('leaves text that fits alone', () => {
    expect(wrapLines(g, 'a b c', 100, 3)).toEqual(['a b c']);
  });

  it('cuts to the line limit and ends the last line with an ellipsis that still fits', () => {
    const out = wrapLines(g, 'alpha beta gamma delta epsilon', 60, 2);
    expect(out).toHaveLength(2);
    expect(out[1]?.endsWith('…')).toBe(true);
    for (const line of out) expect(line.length * 10).toBeLessThanOrEqual(60);
  });

  it('does not leave dangling punctuation before the ellipsis', () => {
    const out = wrapLines(g, 'one, two, three, four', 40, 1);
    expect(out[0]).not.toMatch(/[,.;:]…$/);
  });
});

describe('palette helpers', () => {
  it('takes the hue from the cover tone and keeps its saturation inside the spine band', () => {
    expect(paletteOf(book({tone: {h: 120.4, s: 100, l: 50}}))).toEqual({h: 120, s: 48});
    expect(paletteOf(book({tone: {h: 10, s: 0, l: 50}}))).toEqual({h: 10, s: 22});
    expect(paletteOf(book())).toEqual({h: 200, s: 40});
  });

  it('keeps lightness inside the band whatever the cover or pattern', () => {
    for (const l of [0, 10, 50, 100]) for (const pattern of [0, 1, 2, 3]) {
      const v = spineLightness(book({tone: {h: 0, s: 40, l}, pattern}));
      expect(v).toBeGreaterThanOrEqual(28);
      expect(v).toBeLessThanOrEqual(52);
    }
  });

  it('clamps shifted saturation and wraps the accent hue', () => {
    expect(sat({h: 0, s: 40}, 90)).toBe(100);
    expect(sat({h: 0, s: 40}, -90)).toBe(0);
    expect(accOf(book({hue: 350}))).toBe('hsl(18,55%,66%)');
  });
});

describe('roundRect', () => {
  it('draws one closed path of four arcs', () => {
    const calls: string[] = [];
    const rec = new Proxy({}, {get: (_t, k) => (..._a: unknown[]) => void calls.push(String(k))}) as unknown as CanvasRenderingContext2D;
    roundRect(rec, 0, 0, 10, 10, 2);
    expect(calls).toEqual(['beginPath', 'moveTo', 'arcTo', 'arcTo', 'arcTo', 'arcTo', 'closePath']);
  });
});

describe('spineSize', () => {
  it('stores a spine at under half the area it is drawn at, with the same proportions', () => {
    for (const [w, h] of [[0.27, 1.55], [0.41, 1.9], [0.55, 2.2]] as const) {
      const {W, H, texW, texH} = spineSize(book({w, h}));
      expect(texW * texH).toBeLessThan((W * H) / 2);
      expect(Math.abs(texW / texH - W / H)).toBeLessThan(0.01);
    }
  });

  it('keeps the largest spine under 0.5 MB of GPU memory with mipmaps', () => {
    const {texW, texH} = spineSize(book({w: 0.55, h: 2.2}));
    expect((texW * texH * 4 * 4) / 3).toBeLessThan(0.5 * 1024 * 1024);
  });
});
