import {readFileSync} from 'node:fs';
import {describe, expect, it} from 'vitest';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

/** The opening tag of the element with this id. */
const tagOf = (id: string): string => new RegExp(`<[a-z0-9]+[^>]*\\bid="${id}"[^>]*>`).exec(html)?.[0] ?? '';

describe('index.html live regions', () => {
  it.each(['toast', 'exMsg', 'fStatus', 'loading'])('%s is announced by screen readers when its text changes', (id) => {
    expect(tagOf(id)).toMatch(/role="status"/);
  });
});

describe('index.html names', () => {
  it('names the book list, which is the keyboard and screen reader twin of the shelf', () => {
    const tag = tagOf('listView');
    expect(tag).toMatch(/role="list"/);
    expect(tag).toMatch(/aria-label="[^"]+"/);
  });
});

describe('index.html search stepper', () => {
  it.each([
    ['searchPrev', 'Previous match'],
    ['searchNext', 'Next match'],
  ])('%s is a real button with a name', (id, name) => {
    const tag = tagOf(id);
    expect(tag).toMatch(/^<button /);
    expect(tag).toContain(`aria-label="${name}"`);
  });

  it('shows the count in a plain element, not a live region, because main.ts already announces matches', () => {
    expect(tagOf('searchCount')).not.toMatch(/aria-live|role=/);
    expect(tagOf('searchCount')).not.toBe('');
  });
});
