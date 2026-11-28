import {describe, expect, it} from 'vitest';
import {LAST_CASE_KEY, parseCaseIndex, readLastCase, saveLastCase} from '../src/data/viewMemory';

describe('last bookcase', () => {
  it('reads a whole number and treats anything else as the first bookcase', () => {
    expect(parseCaseIndex('3')).toBe(3);
    for (const raw of [null, '', '-1', '2.5', 'x', '1e3', '123456', ' 4']) expect(parseCaseIndex(raw)).toBe(0);
  });

  it('saves and reads back through a store, and shrugs off a store that throws', () => {
    const data = new Map<string, string>();
    const store = {getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v)};
    saveLastCase(store, 7.9);
    expect(data.get(LAST_CASE_KEY)).toBe('7');
    expect(readLastCase(store)).toBe(7);
    const blocked = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
    };
    expect(readLastCase(blocked)).toBe(0);
    expect(() => saveLastCase(blocked, 2)).not.toThrow();
  });
});
