/** Where the person left off: the bookcase last in view. Own key; the book data under `verso.v1` is not touched. */
export const LAST_CASE_KEY = 'verso.lastCase';

/** A stored bookcase index, or 0 for anything that is not a small non-negative whole number. The shelf clamps it to the wall it has. */
export function parseCaseIndex(raw: string | null): number {
  if (raw === null || !/^\d{1,5}$/.test(raw)) return 0;
  return Number(raw);
}

export function readLastCase(store: Pick<Storage, 'getItem'>): number {
  try {
    return parseCaseIndex(store.getItem(LAST_CASE_KEY));
  } catch {
    return 0;
  }
}

export function saveLastCase(store: Pick<Storage, 'setItem'>, index: number): void {
  try {
    store.setItem(LAST_CASE_KEY, String(Math.max(0, Math.floor(index))));
  } catch {
    // Private mode: the shelf simply opens on the first bookcase next time.
  }
}
