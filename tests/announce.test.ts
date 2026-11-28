import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {installFakeDom} from './helpers/fakeDom';

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetModules();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('announce', () => {
  it('makes one polite status region and puts the message in it after a short pause', async () => {
    installFakeDom();
    const body = document.body as unknown as {children: {textContent: string; attrs: Map<string, string>}[]};
    const {announce} = await import('../src/ui/announce');
    announce('Bookcase 2 of 5');
    announce('Bookcase 3 of 5');
    expect(body.children).toHaveLength(1);
    expect(body.children[0]?.attrs.get('role')).toBe('status');
    expect(body.children[0]?.textContent).toBe('');
    vi.advanceTimersByTime(50);
    expect(body.children[0]?.textContent).toBe('Bookcase 3 of 5');
  });

  it('clears the region before repeating the same text, so it is spoken again', async () => {
    installFakeDom();
    const body = document.body as unknown as {children: {textContent: string}[]};
    const {announce} = await import('../src/ui/announce');
    announce('3 matches');
    vi.advanceTimersByTime(50);
    announce('3 matches');
    expect(body.children[0]?.textContent).toBe('');
    vi.advanceTimersByTime(50);
    expect(body.children[0]?.textContent).toBe('3 matches');
  });
});
