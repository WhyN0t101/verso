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
