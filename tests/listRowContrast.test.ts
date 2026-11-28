import {readFileSync} from 'node:fs';
import {describe, expect, it} from 'vitest';
import {BACKGROUNDS} from '../src/presets';
import {contrastRatio, luminance} from '../src/textures/contrast';

const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
type Rgb = [number, number, number];
const hex = (h: string): Rgb => [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb;
const rootVar = (name: string): Rgb => {
  const m = new RegExp(`--${name}:#([0-9a-f]{6})`, 'i').exec(css)?.[1];
  if (!m) throw new Error(`--${name} not found in style.css`);
  return hex(m);
};
const lum = (c: Rgb): number => luminance(c[0], c[1], c[2]);
const over = (fg: Rgb, a: number, bg: Rgb): Rgb => fg.map((v, i) => v * a + (bg[i] ?? 0) * (1 - a)) as Rgb;

/** The background written as rgba(r,g,b,a) in the first rule whose selector starts with this text. */
function rowFill(selector: string): {tint: Rgb; alpha: number} {
  const at = css.indexOf(`${selector}{`);
  const m = /background:rgba\((\d+),(\d+),(\d+),([\d.]+)\)/.exec(css.slice(at, css.indexOf('}', at)));
  if (at < 0 || !m) throw new Error(`no rgba background in ${selector}`);
  return {tint: [Number(m[1]), Number(m[2]), Number(m[3])], alpha: Number(m[4])};
}
/** The colour variable a rule gives its text. */
function textVar(selector: string): string {
  const at = css.indexOf(`${selector}{`);
  const m = /[;{]color:var\(--([a-z-]+)\)/.exec(css.slice(at, css.indexOf('}', at) + 1));
  if (at < 0 || !m?.[1]) throw new Error(`no colour variable in ${selector}`);
  return m[1];
}
const STATES = ['.list-row', '.list-row:hover', '.list-row.picked', '.list-row[aria-current=true]'];
/** The hover rule must not repaint an open row: same weight, so it has to come first. */
const hoverBeforeOpen = css.indexOf('.list-row:hover{') < css.indexOf('.list-row[aria-current=true]{');

describe('list row contrast', () => {
  it('lets the open rule come after the hover rule, so hover does not change an open row', () => {
    expect(hoverBeforeOpen).toBe(true);
  });

  for (const bg of BACKGROUNDS) {
    it(`keeps title and author at 4.5:1 in every row state, and the open bar at 3:1, on the ${bg.label} background at each gradient stop`, () => {
      const stops = [...bg.css.matchAll(/#([0-9a-f]{6})/gi)].map((m) => hex(m[1] ?? '000000'));
      expect(stops.length).toBeGreaterThan(0);
      const title = lum(rootVar('ink'));
      const author = lum(rootVar(textVar('.list-meta')));
      for (const stop of stops) {
        for (const state of STATES) {
          const {tint, alpha} = rowFill(state);
          const row = lum(over(tint, alpha, stop));
          expect(contrastRatio(title, row), `title ${state}`).toBeGreaterThanOrEqual(4.5);
          expect(contrastRatio(author, row), `author ${state}`).toBeGreaterThanOrEqual(4.5);
        }
        const {tint, alpha} = rowFill('.list-row[aria-current=true]');
        expect(contrastRatio(lum(rootVar('acc')), lum(over(tint, alpha, stop))), 'open bar').toBeGreaterThanOrEqual(3);
      }
    });
  }
});
