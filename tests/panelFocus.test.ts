import {readFileSync} from 'node:fs';
import {describe, expect, it} from 'vitest';
import {contrastRatio, hslToRgb, luminance} from '../src/textures/contrast';
import {SPINE_LIGHT, SPINE_SAT} from '../src/textures/draw';

const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
/** A custom property of :root written as a 6-digit hex colour. */
const hexVar = (name: string): [number, number, number] => {
  const m = new RegExp(`--${name}:#([0-9a-f]{6})`, 'i').exec(css)?.[1];
  if (!m) throw new Error(`--${name} not found in style.css`);
  return [0, 2, 4].map((i) => parseInt(m.slice(i, i + 2), 16)) as [number, number, number];
};
/** The panel's top edge mixes the spine tint into --panel by this share (color-mix in style.css). */
const TINT_SHARE = Number(/color-mix\(in srgb,var\(--tint\) (\d+)%/.exec(css)?.[1]) / 100;
/** The colour the rule for #close:focus-visible gives its ring. */
const ringVar = /#close:focus-visible\{outline-color:var\(--([a-z-]+)\)\}/.exec(css)?.[1] ?? 'acc';
const lum = (c: readonly number[]): number => luminance(c[0] ?? 0, c[1] ?? 0, c[2] ?? 0);

describe('Close button focus ring on the tinted panel', () => {
  it('keeps the ring at 3:1 or more (WCAG 1.4.11) on every spine tint the panel can take', () => {
    expect(TINT_SHARE).toBeGreaterThan(0);
    const ring = lum(hexVar(ringVar));
    const panel = hexVar('panel');
    let worst = Infinity;
    for (let h = 0; h < 360; h++) {
      for (const s of SPINE_SAT) {
        for (const l of SPINE_LIGHT) {
          const tint = hslToRgb(h, s, l);
          const bg = tint.map((v, i) => v * TINT_SHARE + (panel[i] ?? 0) * (1 - TINT_SHARE));
          worst = Math.min(worst, contrastRatio(ring, lum(bg)));
        }
      }
    }
    expect(worst).toBeGreaterThanOrEqual(3);
  });
});

describe('canvas focus ring', () => {
  it('is a dark band and a gold band, each at 3:1 against the other and the dark band against a white wall', () => {
    expect(css).toMatch(/body:has\(canvas#gl:focus-visible\)::after\{[^}]*inset 0 0 0 3px var\(--ring-dark\),inset 0 0 0 6px var\(--acc\)/);
    const dark = lum(hexVar('ring-dark'));
    expect(contrastRatio(lum(hexVar('acc')), dark)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(1, dark)).toBeGreaterThanOrEqual(3);
  });
});
