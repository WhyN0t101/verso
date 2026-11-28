import {describe, expect, it} from 'vitest';
import {describePlace, neighbour} from '../src/scene/nav';
import {CASE_ROWS, layoutWall} from '../src/scene/wall';
import {generateBooks} from '../src/dev/seedBooks';

const books = generateBooks(70);
const wall = layoutWall(books, 4.2, false);
const order = wall.cases.flatMap((c) => c.rows.flat().map((p) => p.b.id));

describe('keyboard navigation over the wall', () => {
  it('has more than one bookcase to cross, or the tests prove little', () => {
    expect(wall.cases.length).toBeGreaterThan(1);
  });

  it('moves right and left in reading order, and stops at both ends', () => {
    const a = order[3] as string;
    expect(neighbour(wall, a, 'right', 0)).toBe(order[4]);
    expect(neighbour(wall, a, 'left', 0)).toBe(order[2]);
    expect(neighbour(wall, order[0] as string, 'left', 0)).toBeNull();
    expect(neighbour(wall, order[order.length - 1] as string, 'right', 0)).toBeNull();
  });

  it('opens the first book of the camera\'s bookcase when nothing is open', () => {
    const second = wall.cases[1];
    expect(second).toBeDefined();
    expect(neighbour(wall, null, 'right', 1)).toBe(second?.rows.flat()[0]?.b.id);
    expect(neighbour(wall, 'gone', 'down', 0)).toBe(order[0]);
  });

  it('moves down to the nearest book of the next row and back up again', () => {
    const first = order[0] as string;
    const below = neighbour(wall, first, 'down', 0);
    expect(below).not.toBeNull();
    const row0 = wall.cases[0]?.rows[0] ?? [];
    const row1 = wall.cases[0]?.rows[1] ?? [];
    const centre = (r: typeof row0, id: string | null): number => {
      const p = r.find((x) => x.b.id === id);
      return p ? p.x + p.b.w / 2 : NaN;
    };
    const target = centre(row0, first);
    const chosen = centre(row1, below);
    for (const p of row1) expect(Math.abs(chosen - target)).toBeLessThanOrEqual(Math.abs(p.x + p.b.w / 2 - target) + 1e-9);
    expect(neighbour(wall, below, 'up', 0)).not.toBeNull();
    expect(neighbour(wall, first, 'up', 0)).toBeNull();
  });

  it('crosses into the next bookcase from the bottom row', () => {
    const lastRow = wall.cases[0]?.rows[CASE_ROWS - 1]?.[0];
    expect(lastRow).toBeDefined();
    const next = neighbour(wall, lastRow?.b.id ?? null, 'down', 0);
    expect(next && wall.caseOf.get(next)).toBe(1);
  });

  it('jumps a whole bookcase with the case keys', () => {
    const next = neighbour(wall, order[0] as string, 'caseNext', 0);
    expect(next && wall.caseOf.get(next)).toBe(1);
    expect(neighbour(wall, next, 'casePrev', 1)).toBe(order[0]);
    expect(neighbour(wall, order[0] as string, 'casePrev', 0)).toBeNull();
  });

  it('returns null on an empty wall', () => {
    expect(neighbour(layoutWall([], 4.2, false), null, 'right', 0)).toBeNull();
  });

  it('describes where a book stands for a screen reader', () => {
    const say = describePlace(wall, order[0] as string);
    expect(say).toMatch(/^Bookcase 1 of \d+, shelf 1, book 1 of \d+$/);
    expect(describePlace(wall, 'gone')).toBe('');
  });
});
