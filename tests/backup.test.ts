import {describe, expect, it} from 'vitest';
import {paletteOf} from '../src/textures/draw';
import {applyImport, buildBackup, mergeBooks, parseBackup} from '../src/data/backup';
import {applyStatus, finishedLabel, isoDate, makeBook, sanitizeBook, todayIso, updateBook} from '../src/data/books';
import {DEFAULT_SETTINGS, sanitizeSettings} from '../src/data/settings';

const book = (title: string) => makeBook({title, author: 'A', genre: 'Fantasy', summary: 's'});

describe('backup round trip', () => {
  it('restores books and settings exactly', () => {
    const books = [book('One'), book('Two')];
    books[0]!.notes = 'my notes';
    books[0]!.rating = 4;
    const settings = {...DEFAULT_SETTINGS, wood: 'oak' as const, light: 'evening' as const};
    const parsed = parseBackup(buildBackup(books, settings));
    expect(parsed.books).toHaveLength(2);
    expect(parsed.books[0]).toMatchObject({title: 'One', notes: 'my notes', rating: 4, id: books[0]!.id});
    expect(parsed.settings).toMatchObject({wood: 'oak', light: 'evening'});
  });

  it('rejects files that are not Verso backups', () => {
    expect(() => parseBackup('not json')).toThrow(/valid JSON/);
    expect(() => parseBackup('{"books":[]}')).toThrow(/not a Verso backup/);
    expect(() => parseBackup('{"app":"verso","version":99,"books":[]}')).toThrow(/newer version/);
  });

  it('drops unusable entries and counts them', () => {
    const text = JSON.stringify({app: 'verso', version: 1, books: [{title: 'Ok'}, {title: ''}, 5, null]});
    const p = parseBackup(text);
    expect(p.books.map((b) => b.title)).toEqual(['Ok']);
    expect(p.skipped).toBe(3);
    expect(p.settings).toBeNull();
  });
});

describe('sanitizeBook', () => {
  it('only keeps same-origin cover paths and clamps numbers', () => {
    const b = sanitizeBook({title: 'X', cover: 'https://evil.example/x.jpg', rating: 99, w: -5});
    expect(b?.cover).toBeUndefined();
    expect(b?.rating).toBe(5);
    expect(b?.w).toBe(0.2);
    expect(sanitizeBook({title: 'Y', cover: '/api/cover?id=1'})?.cover).toBe('/api/cover?id=1');
  });
});

describe('mergeBooks', () => {
  it('adds new ids, overwrites matching ones and bumps their version', () => {
    const a = book('A');
    a.v = 3;
    const aNew = {...a, notes: 'imported', v: 1};
    const c = book('C');
    const r = mergeBooks([a], [aNew, c]);
    expect(r).toMatchObject({added: 1, updated: 1});
    expect(r.books.find((b) => b.id === a.id)).toMatchObject({notes: 'imported', v: 4});
    expect(r.books).toHaveLength(2);
  });
});

describe('reading status', () => {
  it('is absent on books saved before the field existed', () => {
    expect(sanitizeBook({title: 'Old', rating: 3})).not.toHaveProperty('status');
  });
  it('keeps a valid status and drops anything else', () => {
    expect(sanitizeBook({title: 'A', status: 'reading'})?.status).toBe('reading');
    expect(sanitizeBook({title: 'B', status: 'abandoned'})).not.toHaveProperty('status');
    expect(sanitizeBook({title: 'C', status: 5})).not.toHaveProperty('status');
    expect(sanitizeBook({title: 'D', status: 'toString'})).not.toHaveProperty('status');
  });
  it('survives a backup round trip, and an old backup still imports', () => {
    const b = book('S');
    b.status = 'finished';
    expect(parseBackup(buildBackup([b], DEFAULT_SETTINGS)).books[0]?.status).toBe('finished');
    const old = JSON.stringify({app: 'verso', version: 1, books: [{title: 'Legacy', author: 'X', rating: 2}]});
    expect(parseBackup(old).books[0]).toMatchObject({title: 'Legacy', rating: 2});
  });
});

describe('groupByGenre setting', () => {
  it('is off by default and survives only as a real true', () => {
    expect(sanitizeSettings(undefined)).not.toHaveProperty('groupByGenre');
    expect(sanitizeSettings({groupByGenre: 'yes'})).not.toHaveProperty('groupByGenre');
    expect(sanitizeSettings({groupByGenre: true}).groupByGenre).toBe(true);
  });
  it('round trips through a backup', () => {
    const parsed = parseBackup(buildBackup([book('G')], {...DEFAULT_SETTINGS, groupByGenre: true}));
    expect(parsed.settings?.groupByGenre).toBe(true);
  });
});

describe('stored tone', () => {
  it('round trips through a backup and drives the spine palette', () => {
    const b = book('Toned');
    b.tone = {h: 200, s: 50, l: 40};
    const back = parseBackup(buildBackup([b], DEFAULT_SETTINGS)).books[0]!;
    expect(back.tone).toEqual({h: 200, s: 50, l: 40});
    expect(paletteOf(back)).toEqual({h: 200, s: 48}); // 50 held to the top of the band
  });
  it('is optional: an older backup imports and falls back to the title hue', () => {
    const old = JSON.stringify({app: 'verso', version: 1, books: [{title: 'Old', cover: '/api/cover?id=5', hue: 77}]});
    const b = parseBackup(old).books[0]!;
    expect(b.tone).toBeUndefined();
    expect(paletteOf(b).h).toBe(77);
  });
});

describe('finishedOn', () => {
  const day = new Date(2026, 3, 9); // 9 April 2026, local time

  it('formats a valid day and rejects anything else', () => {
    expect(finishedLabel('2026-04-09')).toBe('Finished April 2026');
    expect(finishedLabel('2026-02-30')).toBe('');
    expect(finishedLabel('April')).toBe('');
    expect(finishedLabel(undefined)).toBe('');
    expect(isoDate('2024-02-29')).toBe('2024-02-29');
    expect(isoDate('2026-13-01')).toBeNull();
    expect(todayIso(day)).toBe('2026-04-09');
  });

  it('is stamped when a book becomes finished, kept on a repeat, and dropped when it leaves finished', () => {
    const b = book('F');
    applyStatus(b, 'finished', '2026-04-09');
    expect(b).toMatchObject({status: 'finished', finishedOn: '2026-04-09'});
    b.finishedOn = '2026-01-15'; // edited by hand
    applyStatus(b, 'finished', '2026-05-01');
    expect(b.finishedOn).toBe('2026-01-15');
    applyStatus(b, 'reading');
    expect(b).not.toHaveProperty('finishedOn');
    applyStatus(b, undefined);
    expect(b).not.toHaveProperty('status');
  });

  it('round trips through a backup, and old data without it still imports', () => {
    const b = book('G');
    applyStatus(b, 'finished', '2026-04-09');
    expect(parseBackup(buildBackup([b], DEFAULT_SETTINGS)).books[0]).toMatchObject({status: 'finished', finishedOn: '2026-04-09'});
    const old = JSON.stringify({app: 'verso', version: 1, books: [{title: 'Old finished', status: 'finished'}, {title: 'Old plain'}]});
    const [a, c] = parseBackup(old).books;
    expect(a).toMatchObject({title: 'Old finished', status: 'finished'});
    expect(a).not.toHaveProperty('finishedOn');
    expect(c).not.toHaveProperty('finishedOn');
  });

  it('ignores a bad date and a date on a book that is not finished', () => {
    expect(sanitizeBook({title: 'X', status: 'finished', finishedOn: 'yesterday'})).not.toHaveProperty('finishedOn');
    expect(sanitizeBook({title: 'Y', status: 'reading', finishedOn: '2026-04-09'})).not.toHaveProperty('finishedOn');
    expect(sanitizeBook({title: 'Z', finishedOn: '2026-04-09'})).not.toHaveProperty('finishedOn');
  });
});

describe('changing a cover', () => {
  it('drops the old tone when the new cover has none yet, and keeps a fresh one', () => {
    const b = makeBook({title: 'Swap', cover: '/api/cover?id=1', tone: {h: 10, s: 20, l: 30}});
    updateBook(b, {title: 'Swap', cover: '/api/cover?id=2'});
    expect(b.cover).toBe('/api/cover?id=2');
    expect(b.tone).toBeUndefined();
    updateBook(b, {title: 'Swap', cover: '/api/cover?id=3', tone: {h: 200, s: 50, l: 40}});
    expect(b.tone).toEqual({h: 200, s: 50, l: 40});
  });
  it('removing the cover returns to the generated one', () => {
    const b = makeBook({title: 'Plain', cover: '/api/cover?id=1', tone: {h: 1, s: 2, l: 3}});
    updateBook(b, {title: 'Plain'});
    expect(b).not.toHaveProperty('cover');
    expect(b).not.toHaveProperty('tone');
  });
});

describe('appearance', () => {
  it('defaults to the Study look but keeps whatever was saved', () => {
    expect(DEFAULT_SETTINGS).toMatchObject({wood: 'honey', light: 'lamplit', background: {kind: 'preset', id: 'study'}});
    const saved = sanitizeSettings({wood: 'ebony', light: 'bright', background: {kind: 'preset', id: 'forest'}});
    expect(saved).toMatchObject({wood: 'ebony', light: 'bright', background: {kind: 'preset', id: 'forest'}});
  });
  it('falls back to the Study look for unknown values', () => {
    expect(sanitizeSettings({wood: 'plastic', light: 'strobe', background: {kind: 'preset', id: 'nope'}})).toMatchObject({wood: 'honey', light: 'lamplit', background: {id: 'study'}});
  });
});

describe('cover path pattern', () => {
  it('accepts only the id (and optional size) of our own cover route', () => {
    for (const c of ['/api/cover?id=1', '/api/cover?id=12&size=L']) expect(sanitizeBook({title: 'X', cover: c})?.cover).toBe(c);
    for (const c of ['/api/cover?', '/api/cover?id=abc', '/api/cover?id=1&x=../../y', '/api/cover?id=1#frag', '/api/cover?id=1\n'])
      expect(sanitizeBook({title: 'X', cover: c})?.cover).toBeUndefined();
  });
});

describe('duplicate ids', () => {
  it('gives later books with a repeated id a fresh one, in a backup', () => {
    const text = JSON.stringify({app: 'verso', version: 1, books: [{id: 'same', title: 'A'}, {id: 'same', title: 'B'}]});
    const {books} = parseBackup(text);
    expect(books.map((b) => b.title)).toEqual(['A', 'B']);
    expect(books[0]?.id).toBe('same');
    expect(new Set(books.map((b) => b.id)).size).toBe(2);
  });
});

describe('sanitizeBook text fields', () => {
  it('trims author and genre like makeBook does, so a blank genre becomes Unsorted', () => {
    const b = sanitizeBook({title: 'X', author: '  Ann  ', genre: '   '});
    expect(b?.author).toBe('Ann');
    expect(b?.genre).toBe('Unsorted');
    expect(sanitizeBook({title: 'X', genre: ' Fantasy '})?.genre).toBe('Fantasy');
  });

  it('keeps only a plausible whole-number year', () => {
    expect(sanitizeBook({title: 'X', year: 1951.4})?.year).toBe(1951);
    for (const year of [1e12, -1e9, '1999', NaN]) expect(sanitizeBook({title: 'X', year})?.year).toBeUndefined();
  });

  it('survives hostile values of every field without throwing', () => {
    const b = sanitizeBook({title: 'X', author: 5, genre: {}, summary: [], notes: null, rating: 'high', tone: {h: 'a'}, status: 7, finishedOn: 3, id: {}});
    expect(b).toMatchObject({title: 'X', author: '', genre: 'Unsorted', summary: '', notes: '', rating: 0});
    expect(b?.tone).toBeUndefined();
    expect(b?.id).toMatch(/^b/);
  });
});

describe('parseBackup refusals and edges', () => {
  it('says so for broken JSON, other JSON, and a backup from a newer version', () => {
    expect(() => parseBackup('{oops')).toThrow(/not valid JSON/);
    for (const text of ['[]', 'null', '"x"', '{"app":"other","books":[]}', '{"app":"verso"}']) expect(() => parseBackup(text)).toThrow(/not a Verso backup/);
    expect(() => parseBackup('{"app":"verso","version":2,"books":[]}')).toThrow(/newer version/);
  });

  it('accepts a backup with no version and no settings, and leaves the current settings alone', () => {
    const p = parseBackup('{"app":"verso","books":[{"title":"A"}]}');
    expect(p.books).toHaveLength(1);
    expect(p.settings).toBeNull();
    expect(p.skipped).toBe(0);
  });
});

describe('mergeBooks edges', () => {
  it('keeps the current order, appends new books, and changes nothing for an empty import', () => {
    const a = book('A');
    const b = book('B');
    const out = mergeBooks([a, b], [book('C')]);
    expect(out.books.map((x) => x.title)).toEqual(['A', 'B', 'C']);
    const same = mergeBooks([a, b], []);
    expect(same).toMatchObject({added: 0, updated: 0});
    expect(same.books).toEqual([a, b]);
  });
});

describe('backup size limit', () => {
  it('refuses a file with an absurd number of books before sanitising them', () => {
    const books = Array.from({length: 10_001}, () => ({title: 'x'}));
    expect(() => parseBackup(JSON.stringify({app: 'verso', version: 1, books}))).toThrow(/more than 10000 books/);
    expect(parseBackup(JSON.stringify({app: 'verso', version: 1, books: books.slice(0, 10_000)})).books).toHaveLength(10_000);
  });
});

describe('applyImport', () => {
  it('replaces the untouched demo shelf instead of mixing the import into it', () => {
    const demo = [book('Demo 1'), book('Demo 2')];
    const out = applyImport(demo, true, [book('Mine')]);
    expect(out.books.map((b) => b.title)).toEqual(['Mine']);
  });

  it('merges into a real shelf, keeping what is there', () => {
    const mine = [book('A')];
    const out = applyImport(mine, false, [book('B')]);
    expect(out.books.map((b) => b.title)).toEqual(['A', 'B']);
    expect(out.added).toBe(1);
  });
});
