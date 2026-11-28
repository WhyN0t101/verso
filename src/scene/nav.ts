import type {Wall} from './wall';

export type NavKey = 'left' | 'right' | 'up' | 'down' | 'caseNext' | 'casePrev';

interface Spot {
  id: string;
  caseIndex: number;
  /** Row index inside its case, top first. */
  row: number;
  /** Horizontal centre inside the case interior. */
  cx: number;
}

/** Every book of the wall in reading order: bookcase, then row from the top, then left to right. */
function spots(wall: Wall): Spot[] {
  const out: Spot[] = [];
  for (const c of wall.cases) c.rows.forEach((row, r) => row.forEach((p) => out.push({id: p.b.id, caseIndex: c.index, row: r, cx: p.x + p.b.w / 2})));
  return out;
}

/**
 * The book a keyboard move leads to, or null when there is nowhere to go. Left and right follow reading order,
 * up and down move to the nearest book on the row above or below (crossing into the next bookcase at the ends),
 * and the case keys jump to the first book of the next or previous bookcase. With no book open, any key opens
 * the first book of `nearCase`, the bookcase the camera is on.
 */
export function neighbour(wall: Wall, id: string | null, key: NavKey, nearCase: number): string | null {
  const all = spots(wall);
  const at = id ? all.findIndex((s) => s.id === id) : -1;
  const here = all[at];
  if (!here) return all.find((s) => s.caseIndex === nearCase)?.id ?? all[0]?.id ?? null;
  if (key === 'left') return all[at - 1]?.id ?? null;
  if (key === 'right') return all[at + 1]?.id ?? null;
  if (key === 'caseNext' || key === 'casePrev') {
    const target = here.caseIndex + (key === 'caseNext' ? 1 : -1);
    return all.find((s) => s.caseIndex === target)?.id ?? null;
  }
  // Rows in reading order that hold at least one book; the neighbour row is the next one in that sequence.
  const rowKey = (s: Spot): number => s.caseIndex * 1000 + s.row;
  const rows = [...new Set(all.map(rowKey))];
  const next = rows[rows.indexOf(rowKey(here)) + (key === 'down' ? 1 : -1)];
  if (next === undefined) return null;
  let best: Spot | undefined;
  for (const s of all) if (rowKey(s) === next && (!best || Math.abs(s.cx - here.cx) < Math.abs(best.cx - here.cx))) best = s;
  return best?.id ?? null;
}

/** "Bookcase 2 of 5, shelf 3, book 4 of 11 on this shelf": what a screen reader says for a keyboard move. */
export function describePlace(wall: Wall, id: string): string {
  for (const c of wall.cases) {
    for (let r = 0; r < c.rows.length; r++) {
      const row = c.rows[r];
      const i = row?.findIndex((p) => p.b.id === id) ?? -1;
      if (row && i >= 0) return `Bookcase ${c.index + 1} of ${wall.cases.length}, shelf ${r + 1}, book ${i + 1} of ${row.length}`;
    }
  }
  return '';
}
