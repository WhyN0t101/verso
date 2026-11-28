import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {FakeElement, installFakeDom, type FakeDom} from './helpers/fakeDom';
import {BACKGROUNDS, LIGHTS, WOODS} from '../src/presets';
import {STUDY} from '../src/data/settings';

const toast = vi.fn();
vi.mock('../src/util', async (orig) => ({...(await orig<typeof import('../src/util')>()), toast: (...a: unknown[]) => toast(...a)}));

let dom: FakeDom;
const saved = vi.fn();
beforeEach(() => {
  vi.stubGlobal('localStorage', {getItem: () => null, setItem: (...a: unknown[]) => saved(...a)});
  // ui/style.ts asks `ev.target instanceof Element`; the fake DOM has no Element, so its element class stands in.
  vi.stubGlobal('Element', FakeElement);
  dom = installFakeDom();
  toast.mockReset();
  saved.mockReset();
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function open() {
  const style = await import('../src/ui/style');
  const {state} = await import('../src/state');
  const changed = vi.fn();
  style.initStyle(changed);
  style.openStyle();
  return {style, state, changed};
}

/** Clicks the swatch with this id inside a group, the way the page's single listener per group sees it. */
function clickOption(group: string, id: string): void {
  const el = dom.el(group);
  const btn = el.children.find((c) => c.dataset.id === id);
  if (!btn) throw new Error(`no option ${id} in ${group}`);
  el.fire('click', {target: btn});
}

describe('style dialog', () => {
  it('lists every wood, light and background and marks the current one', async () => {
    const {state} = await open();
    expect(dom.el('stWood').children).toHaveLength(Object.keys(WOODS).length);
    expect(dom.el('stLight').children).toHaveLength(Object.keys(LIGHTS).length);
    expect(dom.el('stBg').children.length).toBeGreaterThanOrEqual(BACKGROUNDS.length);
    const on = dom.el('stWood').children.filter((c) => c.className.includes(' on'));
    expect(on).toHaveLength(1);
    expect(on[0]?.dataset.id).toBe(state.settings.wood);
  });

  it('picking a wood saves, tells the shelf and moves the mark', async () => {
    const {state, changed} = await open();
    const other = Object.keys(WOODS).find((id) => id !== state.settings.wood) ?? '';
    clickOption('stWood', other);
    expect(state.settings.wood).toBe(other);
    expect(saved).toHaveBeenCalled();
    expect(changed).toHaveBeenCalledTimes(1);
    expect(dom.el('stWood').children.find((c) => c.className.includes(' on'))?.dataset.id).toBe(other);
  });

  it('ignores a click on something that is not a known swatch', async () => {
    const {state, changed} = await open();
    const before = state.settings.wood;
    dom.el('stWood').fire('click', {target: new FakeElement()});
    const rogue = new FakeElement();
    rogue.className = 'opt';
    rogue.dataset.id = 'not-a-wood';
    dom.el('stWood').fire('click', {target: rogue});
    expect(state.settings.wood).toBe(before);
    expect(changed).not.toHaveBeenCalled();
  });

  it('toggles the armchair and lamp setting both ways', async () => {
    const {state} = await open();
    const was = !!state.settings.props;
    dom.el('stProps').click();
    expect(!!state.settings.props).toBe(!was);
    dom.el('stProps').click();
    expect(!!state.settings.props).toBe(was);
    expect(dom.el('stProps').getAttribute('aria-pressed')).toBe(String(was));
  });

  it('Study resets wood, light and background and leaves grouping alone', async () => {
    const {state} = await open();
    state.settings.groupByGenre = true;
    clickOption('stLight', 'neutral');
    dom.el('stStudy').click();
    expect(state.settings.wood).toBe(STUDY.wood);
    expect(state.settings.light).toBe(STUDY.light);
    expect(state.settings.background).toEqual(STUDY.background);
    expect(state.settings.groupByGenre).toBe(true);
  });

  it('says so when an uploaded image cannot be read, and keeps the background', async () => {
    const {state} = await open();
    vi.stubGlobal('createImageBitmap', async () => {
      throw new Error('bad image');
    });
    const before = state.settings.background;
    const upload = dom.el('stUpload');
    (upload as unknown as {files: unknown[]}).files = [{}]; // test double: only presence is read before createImageBitmap
    upload.fire('change');
    await new Promise((r) => setTimeout(r, 0));
    expect(toast).toHaveBeenCalledWith(expect.stringMatching(/Could not read that image/));
    expect(state.settings.background).toEqual(before);
  });

  it('opens and closes', async () => {
    const {style} = await open();
    expect(dom.el('style').hidden()).toBe(false);
    style.closeStyle();
    expect(dom.el('style').hidden()).toBe(true);
  });
});
