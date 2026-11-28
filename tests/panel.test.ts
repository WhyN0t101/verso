import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {FakeElement, installFakeDom, type FakeDom} from './helpers/fakeDom';
import {makeBook} from '../src/data/books';
import type {Book} from '../src/types';

vi.mock('../src/textures/draw', () => ({spineLook: () => ({h: 10, s: 20, l: 30})}));

let dom: FakeDom;
/** pagehide listeners the panel registered on the window. */
const pagehide: (() => void)[] = [];
beforeEach(() => {
  vi.useFakeTimers();
  vi.resetModules(); // the panel binds its elements when the module loads, and every test has a fresh fake page
  vi.stubGlobal('window', globalThis);
  pagehide.length = 0;
  vi.stubGlobal('addEventListener', (type: string, fn: () => void) => type === 'pagehide' && pagehide.push(fn));
  vi.stubGlobal('HTMLElement', FakeElement);
  dom = installFakeDom();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function setup(b: Book = makeBook({title: 'Dune', author: 'Frank Herbert', summary: 'Sand.'})) {
  const mod = await import('../src/ui/panel');
  const hooks = {onClose: vi.fn(), onEdit: vi.fn(), onDelete: vi.fn(), onExport: vi.fn(), onChange: vi.fn()};
  mod.initPanel(hooks);
  mod.showPanel(b);
  return {mod, hooks, b};
}

const star = (n: number): FakeElement => dom.el('pStars').children[n - 1] as FakeElement;
const chip = (i: number): FakeElement => dom.el('pStatus').children[i] as FakeElement;

describe('book panel', () => {
  it('shows the book and opens', async () => {
    await setup();
    expect(dom.el('pTitle').textContent).toBe('Dune');
    expect(dom.el('pAuthor').textContent).toBe('by Frank Herbert');
    expect(dom.el('panel').classes.has('open')).toBe(true);
  });

  it('says there is no summary instead of showing a blank', async () => {
    await setup(makeBook({title: 'X'}));
    expect(dom.el('pSummary').textContent).toMatch(/No summary yet/);
  });

  it('sets the rating, clears it on a second click, and reports each change', async () => {
    const {b, hooks} = await setup();
    star(4).click();
    expect(b.rating).toBe(4);
    star(4).click();
    expect(b.rating).toBe(0);
    expect(hooks.onChange).toHaveBeenCalledTimes(2);
    expect(star(1).getAttribute('aria-label')).toBe('1 star');
    expect(star(2).getAttribute('aria-label')).toBe('2 stars');
  });

  it('stamps today when a book is marked finished, shows the date row, and drops it when the status is cleared', async () => {
    vi.setSystemTime(new Date(2026, 3, 9, 12));
    const {b} = await setup();
    chip(2).click();
    expect(b.status).toBe('finished');
    expect(b.finishedOn).toBe('2026-04-09');
    expect(dom.el('pFinishedRow').hidden()).toBe(false);
    chip(2).click();
    expect(b.status).toBeUndefined();
    expect(b.finishedOn).toBeUndefined();
    expect(dom.el('pFinishedRow').hidden()).toBe(true);
  });

  it('keeps only a real date typed into the finished field', async () => {
    const {b} = await setup();
    chip(2).click();
    const input = dom.el('pFinished');
    input.value = '2025-02-30';
    input.fire('change');
    expect(b.finishedOn).toBeUndefined();
    input.value = '2025-02-28';
    input.fire('change');
    expect(b.finishedOn).toBe('2025-02-28');
  });

  it('stores notes at once but saves after a short pause, once for a burst of typing', async () => {
    const {b, hooks} = await setup();
    const notes = dom.el('pNotes');
    for (const v of ['a', 'ab', 'abc']) {
      notes.value = v;
      notes.fire('input', {target: notes});
    }
    expect(b.notes).toBe('abc');
    expect(hooks.onChange).not.toHaveBeenCalled();
    vi.advanceTimersByTime(300);
    expect(hooks.onChange).toHaveBeenCalledTimes(1);
  });

  it('saves pending notes when the page is hidden, once, and not again when the timer fires', async () => {
    const {hooks} = await setup();
    const notes = dom.el('pNotes');
    notes.value = 'last words';
    notes.fire('input', {target: notes});
    pagehide.forEach((fn) => fn());
    expect(hooks.onChange).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(300);
    expect(hooks.onChange).toHaveBeenCalledTimes(1);
  });

  it('does not save on pagehide when nothing was typed', async () => {
    const {hooks} = await setup();
    pagehide.forEach((fn) => fn());
    expect(hooks.onChange).not.toHaveBeenCalled();
  });

  it('needs two clicks to delete, and the first one expires', async () => {
    const {b, hooks} = await setup();
    const del = dom.el('pDelete');
    del.click();
    expect(hooks.onDelete).not.toHaveBeenCalled();
    expect(del.textContent).toBe('Tap again to confirm');
    vi.advanceTimersByTime(3000);
    expect(del.textContent).toBe('Delete');
    del.click();
    expect(hooks.onDelete).not.toHaveBeenCalled();
    del.click();
    expect(hooks.onDelete).toHaveBeenCalledWith(b);
  });

  it('does not carry an armed delete over to the next book that is opened', async () => {
    const {mod, hooks} = await setup();
    dom.el('pDelete').click();
    mod.showPanel(makeBook({title: 'Another'}));
    expect(dom.el('pDelete').textContent).toBe('Delete');
    dom.el('pDelete').click();
    expect(hooks.onDelete).not.toHaveBeenCalled();
  });

  it('does nothing for edit, export and delete once the panel is hidden', async () => {
    const {mod, hooks} = await setup();
    mod.hidePanel();
    dom.el('pEdit').click();
    dom.el('pExport').click();
    dom.el('pDelete').click();
    expect(hooks.onEdit).not.toHaveBeenCalled();
    expect(hooks.onExport).not.toHaveBeenCalled();
    expect(hooks.onDelete).not.toHaveBeenCalled();
  });

  /** Fake focus: focus() on an element makes it document.activeElement, like the browser; the panel contains the Close button. */
  function focusRig() {
    const row = new FakeElement('row');
    const other = new FakeElement('q');
    const close = dom.el('close');
    dom.el('panel').children = [close];
    const doc = document as unknown as {activeElement: FakeElement | null}; // test double: the fake document has no activeElement of its own
    const focused: string[] = [];
    for (const el of [row, other, close]) el.focus = () => void (doc.activeElement = el, focused.push(el.id));
    doc.activeElement = row;
    return {row, other, close, doc, focused};
  }

  it('moves focus to the Close button on open and gives it back to the opener on close', async () => {
    const {mod} = await setup();
    mod.hidePanel();
    const {focused} = focusRig();
    mod.showPanel(makeBook({title: 'Dune'}));
    expect(focused).toEqual(['close']);
    mod.hidePanel();
    expect(focused).toEqual(['close', 'row']);
  });

  it('does not steal focus from another field the person moved to while the panel was open', async () => {
    const {mod} = await setup();
    mod.hidePanel();
    const {other, doc, focused} = focusRig();
    mod.showPanel(makeBook({title: 'Dune'}));
    // Typing in the search box: it has focus when the filter closes the panel.
    other.focus();
    focused.length = 0;
    mod.hidePanel();
    expect(doc.activeElement).toBe(other);
    expect(focused).toEqual([]);
  });

  it('returns focus when it was dropped to the page body', async () => {
    const {mod} = await setup();
    mod.hidePanel();
    const {doc, focused} = focusRig();
    mod.showPanel(makeBook({title: 'Dune'}));
    doc.activeElement = document.body as unknown as FakeElement; // test double: the fake body stands for "nothing focused"
    mod.hidePanel();
    expect(focused).toEqual(['close', 'row']);
  });

  it('keeps the first opener when the open book changes, and does not move focus when asked not to (pointer and shelf-key opens)', async () => {
    const {mod} = await setup();
    mod.hidePanel();
    const {focused} = focusRig();
    mod.showPanel(makeBook({title: 'A'}), false);
    mod.hidePanel();
    expect(focused).toEqual([]);
    mod.showPanel(makeBook({title: 'A'}));
    mod.showPanel(makeBook({title: 'B'}));
    mod.hidePanel();
    expect(focused.filter((f) => f === 'row')).toHaveLength(1);
  });

  it('does not focus an opener that has left the page', async () => {
    const {mod} = await setup();
    mod.hidePanel();
    const {row, focused} = focusRig();
    mod.showPanel(makeBook({title: 'A'}));
    row.isConnected = false;
    focused.length = 0;
    mod.hidePanel();
    expect(focused).toEqual([]);
  });
});