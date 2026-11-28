import {readFileSync} from 'node:fs';
import {describe, expect, it} from 'vitest';

/** The block of `public/_headers` that applies to every path. */
const allPaths = (): string => {
  const text = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8');
  return text.split(/\r?\n/).filter((l) => !l.startsWith('#')).join('\n').split(/^\/\S*$/m)[1] ?? '';
};

describe('security headers', () => {
  it('stops content sniffing and the referrer leak for every path', () => {
    const h = allPaths();
    expect(h).toMatch(/X-Content-Type-Options: nosniff/);
    expect(h).toMatch(/Referrer-Policy: no-referrer/);
  });

  it('keeps the policy to this origin, with only the blob and data sources the app needs', () => {
    const csp = /Content-Security-Policy: (.*)/.exec(allPaths())?.[1] ?? '';
    const dir = (name: string): string[] => (new RegExp(`(?:^|; )${name} ([^;]*)`).exec(csp)?.[1] ?? '').split(' ');
    expect(dir('default-src')).toEqual(["'self'"]);
    expect(dir('script-src')).not.toContain("'unsafe-inline'");
    expect(dir('script-src')).not.toContain("'unsafe-eval'");
    expect(dir('object-src')).toEqual(["'none'"]);
    // The glTF loader fetches the textures it unpacks as blob: URLs; without this the models load without their pictures.
    expect(dir('connect-src')).toContain('blob:');
    expect(dir('img-src')).toEqual(expect.arrayContaining(['data:', 'blob:']));
    expect(dir('script-src')).toContain("'wasm-unsafe-eval'");
  });
});
