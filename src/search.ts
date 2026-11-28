import type {Book, Status} from './types';

/** `q` must already be trimmed and lower case. Every word must appear in title, author or genre; `status` '' means any; `genres` null means any genre. */
export function matches(b: Book, q: string, status: Status | '' = '', genres: readonly string[] | null = null): boolean {
  if (status && b.status !== status) return false;
  if (genres && !genres.includes(b.genre)) return false;
  if (!q) return true;
  const hay = `${b.title} ${b.author} ${b.genre}`.toLowerCase();
  return q.split(/\s+/).every((t) => hay.includes(t));
}

/**
 * The match after (`dir` 1) or before (`dir` -1) the current one, wrapping around the ends. Null when nothing
 * matches. A current id that is not among the matches (the filter changed) starts from the first match, or the last going backwards.
 */
export function stepMatch(ids: readonly string[], current: string | null, dir: 1 | -1): string | null {
  if (!ids.length) return null;
  const at = current ? ids.indexOf(current) : -1;
  if (at < 0) return (dir === 1 ? ids[0] : ids[ids.length - 1]) ?? null;
  return ids[(at + dir + ids.length) % ids.length] ?? null;
}

/** "3 of 500 books" while a search or filter is on, "500 books" otherwise. */
export function countLabel(shown: number, total: number, filtering: boolean): string {
  const noun = (n: number): string => `${n} ${n === 1 ? 'book' : 'books'}`;
  return filtering ? `${shown} of ${noun(total)}` : noun(total);
}

/** "No matches", "10 matches", or "3 of 10" when one of the matches is the open book. Empty when no filter is on. */
export function matchLabel(total: number, position: number, filtering: boolean): string {
  if (!filtering) return '';
  if (total === 0) return 'No matches';
  return position >= 0 ? `${position + 1} of ${total}` : `${total} ${total === 1 ? 'match' : 'matches'}`;
}