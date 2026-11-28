import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {installFakeDom} from './helpers/fakeDom';

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('window', globalThis);
  vi.resetModules();
  installFakeDom();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('toast actions from the keyboard', () => {
  it('runs the action of the toast on screen once, then reports there is none', async () => {
    const {toastAction, runUndoToast} = await import('../src/util');
    const undo = vi.fn();
    expect(runUndoToast()).toBe(false);
    toastAction('Deleted 1 book.', 'Undo', undo, 8000, {undo: true});
    expect(runUndoToast()).toBe(true);
    expect(undo).toHaveBeenCalledTimes(1);
    expect(runUndoToast()).toBe(false);
  });

  it('is gone once the toast has faded', async () => {
    const {toastAction, runUndoToast} = await import('../src/util');
    const undo = vi.fn();
    toastAction('Deleted 1 book.', 'Undo', undo, 1000, {undo: true});
    vi.advanceTimersByTime(1001);
    expect(runUndoToast()).toBe(false);
    expect(undo).not.toHaveBeenCalled();
  });

  it('is replaced by a later toast, which has no action', async () => {
    const {toast, toastAction, runUndoToast} = await import('../src/util');
    const undo = vi.fn();
    toastAction('Deleted 1 book.', 'Undo', undo, 8000, {undo: true});
    toast('Backed up 5 books.');
    expect(runUndoToast()).toBe(false);
    expect(undo).not.toHaveBeenCalled();
  });

  it('a newer action toast wins over an older one', async () => {
    const {toastAction, runUndoToast} = await import('../src/util');
    const first = vi.fn();
    const second = vi.fn();
    toastAction('a', 'Undo', first, 8000, {undo: true});
    toastAction('b', 'Undo', second, 8000, {undo: true});
    runUndoToast();
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
  });

  it('does not run a Reload or Back up now action from the undo shortcut', async () => {
    const {toastAction, runUndoToast} = await import('../src/util');
    const reload = vi.fn();
    const backup = vi.fn();
    toastAction('The shelf was changed in another tab.', 'Reload', reload, 60_000);
    expect(runUndoToast()).toBe(false);
    toastAction('It has been a while since a backup.', 'Back up now', backup, 15_000);
    expect(runUndoToast()).toBe(false);
    expect(reload).not.toHaveBeenCalled();
    expect(backup).not.toHaveBeenCalled();
  });

  it('a later non-undo toast takes the shortcut away from an earlier Undo', async () => {
    const {toastAction, runUndoToast} = await import('../src/util');
    const undo = vi.fn();
    toastAction('Deleted 1 book.', 'Undo', undo, 8000, {undo: true});
    toastAction('The shelf was changed in another tab.', 'Reload', vi.fn(), 60_000);
    expect(runUndoToast()).toBe(false);
    expect(undo).not.toHaveBeenCalled();
  });

  it('puts aria-keyshortcuts on the button when given', async () => {
    const dom = installFakeDom();
    const {toastAction} = await import('../src/util');
    toastAction('Deleted 1 book.', 'Undo (Ctrl+Z)', vi.fn(), 8000, {undo: true, keys: 'Control+Z'});
    const btn = dom.el('toast').children.find((c) => c.className === 'toast-btn');
    expect(btn?.getAttribute('aria-keyshortcuts')).toBe('Control+Z');
    expect(btn?.textContent).toBe('Undo (Ctrl+Z)');
  });
});