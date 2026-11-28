import {describe, expect, it} from 'vitest';
import {generateBooks} from '../src/dev/seedBooks';

describe('generateBooks', () => {
  it('gives the same books on every call, ids included, so two loads of ?books=N look alike', () => {
    expect(generateBooks(40)).toEqual(generateBooks(40));
  });

  it('keeps ids unique', () => {
    const ids = generateBooks(500).map((b) => b.id);
    expect(new Set(ids).size).toBe(500);
  });
});
