/** Own key: the book data under `verso.v1` is never touched by this. */
export const REMINDER_KEY = 'verso.backupReminder';
const DAY_MS = 24 * 60 * 60 * 1000;
/** A shelf this small is quick to rebuild by hand; do not nag. */
export const MIN_BOOKS = 5;
/** How long a shelf may go without a backup before the first reminder. */
export const BACKUP_EVERY_DAYS = 30;
/** After a reminder, the next one waits this long, whether or not the person acted on it. */
export const REMIND_EVERY_DAYS = 7;

export interface ReminderState {
  /** When the reminder clock started: the first visit with this feature. */
  since: number;
  backedUp?: number;
  reminded?: number;
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;

const stamp = (v: unknown, now: number): number | undefined =>
  // A date in the future (clock set back, hand-edited value) would silence the reminder for good, so it is dropped.
  typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= now ? v : undefined;

/** Reads the stored state. Anything unreadable starts the clock now. */
export function parseReminder(raw: string | null, now: number): ReminderState {
  let data: unknown;
  try {
    data = raw ? JSON.parse(raw) : null;
  } catch {
    data = null;
  }
  const o: Record<string, unknown> = typeof data === 'object' && data !== null ? Object.fromEntries(Object.entries(data)) : {};
  const state: ReminderState = {since: stamp(o.since, now) ?? now};
  const backedUp = stamp(o.backedUp, now);
  const reminded = stamp(o.reminded, now);
  if (backedUp) state.backedUp = backedUp;
  if (reminded) state.reminded = reminded;
  return state;
}

/** Whether to remind now: enough books, a month since the last backup (or since the clock started), and not reminded this week. */
export function reminderDue(s: ReminderState, now: number, bookCount: number): boolean {
  if (bookCount < MIN_BOOKS) return false;
  if (s.reminded !== undefined && now - s.reminded < REMIND_EVERY_DAYS * DAY_MS) return false;
  return now - Math.max(s.backedUp ?? 0, s.since) >= BACKUP_EVERY_DAYS * DAY_MS;
}

export interface BackupReminder {
  /** True when the reminder should show now. Starts the clock on the first call. */
  due(bookCount: number): boolean;
  markReminded(): void;
  markBackedUp(): void;
}

export function createReminder(store: Store, clock: () => number = Date.now): BackupReminder {
  const read = (): ReminderState => {
    try {
      return parseReminder(store.getItem(REMINDER_KEY), clock());
    } catch {
      // Storage blocked (private mode): no reminder state can be kept, so none is shown.
      return {since: clock()};
    }
  };
  const started = (): boolean => {
    try {
      return store.getItem(REMINDER_KEY) !== null;
    } catch {
      return true;
    }
  };
  const write = (s: ReminderState): void => {
    try {
      store.setItem(REMINDER_KEY, JSON.stringify(s));
    } catch (err) {
      console.warn('could not save the backup reminder state', err);
    }
  };
  return {
    due(bookCount) {
      const s = read();
      // Persist the start so a visitor who never backs up is reminded a month after first use, not never.
      if (!started()) write(s);
      return reminderDue(s, clock(), bookCount);
    },
    markReminded: () => write({...read(), reminded: clock()}),
    markBackedUp: () => write({...read(), backedUp: clock()}),
  };
}
