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
    const {toastAction, runToastAction} = await import('../src/util');
    const undo = vi.fn();
    expect(runToastAction()).toBe(false);
    toastAction('Deleted 1 book.', 'Undo', undo);
    expect(runToastAction()).toBe(true);
    expect(undo).toHaveBeenCalledTimes(1);
    expect(runToastAction()).toBe(false);
  });

  it('is gone once the toast has faded', async () => {
    const {toastAction, runToastAction} = await import('../src/util');
    const undo = vi.fn();
    toastAction('Deleted 1 book.', 'Undo', undo, 1000);
    vi.advanceTimersByTime(1001);
    expect(runToastAction()).toBe(false);
    expect(undo).not.toHaveBeenCalled();
  });

  it('is replaced by a later toast, which has no action', async () => {
    const {toast, toastAction, runToastAction} = await import('../src/util');
    const undo = vi.fn();
    toastAction('Deleted 1 book.', 'Undo', undo);
    toast('Backed up 5 books.');
    expect(runToastAction()).toBe(false);
    expect(undo).not.toHaveBeenCalled();
  });

  it('a newer action toast wins over an older one', async () => {
    const {toastAction, runToastAction} = await import('../src/util');
    const first = vi.fn();
    const second = vi.fn();
    toastAction('a', 'Undo', first);
    toastAction('b', 'Undo', second);
    runToastAction();
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
  });
});
