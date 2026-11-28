import {describe, expect, it} from 'vitest';
import {BACKUP_EVERY_DAYS, MIN_BOOKS, REMINDER_KEY, REMIND_EVERY_DAYS, createReminder, parseReminder, reminderDue} from '../src/data/backupReminder';
import {STORAGE_KEY} from '../src/data/storage';

const DAY = 86_400_000;
const NOW = 1_800_000_000_000;

function memory(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {data, getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v)};
}

describe('reminderDue', () => {
  const started = {since: NOW - (BACKUP_EVERY_DAYS + 1) * DAY};

  it('waits for a month without a backup', () => {
    expect(reminderDue({since: NOW - (BACKUP_EVERY_DAYS - 1) * DAY}, NOW, 50)).toBe(false);
    expect(reminderDue(started, NOW, 50)).toBe(true);
  });

  it('counts from the last backup when there is one', () => {
    expect(reminderDue({...started, backedUp: NOW - DAY}, NOW, 50)).toBe(false);
    expect(reminderDue({...started, backedUp: NOW - (BACKUP_EVERY_DAYS + 1) * DAY}, NOW, 50)).toBe(true);
  });

  it('does not nag again within a week of a reminder', () => {
    expect(reminderDue({...started, reminded: NOW - (REMIND_EVERY_DAYS - 1) * DAY}, NOW, 50)).toBe(false);
    expect(reminderDue({...started, reminded: NOW - (REMIND_EVERY_DAYS + 1) * DAY}, NOW, 50)).toBe(true);
  });

  it('stays quiet for a small shelf', () => {
    expect(reminderDue(started, NOW, MIN_BOOKS - 1)).toBe(false);
    expect(reminderDue(started, NOW, MIN_BOOKS)).toBe(true);
  });
});

describe('parseReminder', () => {
  it('starts the clock now for missing, broken or non-object data', () => {
    for (const raw of [null, '', '{oops', '"x"', '[]', 'null']) expect(parseReminder(raw, NOW)).toEqual({since: NOW});
  });

  it('drops timestamps that are not real past times', () => {
    const raw = JSON.stringify({since: 'x', backedUp: NOW + DAY, reminded: -5});
    expect(parseReminder(raw, NOW)).toEqual({since: NOW});
    expect(parseReminder(JSON.stringify({since: NOW - DAY, backedUp: NOW - 2 * DAY}), NOW)).toEqual({since: NOW - DAY, backedUp: NOW - 2 * DAY});
  });
});

describe('createReminder', () => {
  it('stores when the clock started on the first check, and is due a month later', () => {
    const store = memory();
    let now = NOW;
    const r = createReminder(store, () => now);
    expect(r.due(50)).toBe(false);
    expect(JSON.parse(store.data.get(REMINDER_KEY) ?? '{}').since).toBe(NOW);
    now += (BACKUP_EVERY_DAYS + 1) * DAY;
    expect(r.due(50)).toBe(true);
    r.markReminded();
    expect(r.due(50)).toBe(false);
  });

  it('a backup restarts the month', () => {
    const store = memory();
    let now = NOW;
    const r = createReminder(store, () => now);
    r.due(50);
    now += (BACKUP_EVERY_DAYS + 1) * DAY;
    r.markBackedUp();
    expect(r.due(50)).toBe(false);
  });

  it('never writes the book data key', () => {
    const store = memory({[STORAGE_KEY]: '{"v":1}'});
    const r = createReminder(store, () => NOW);
    r.due(50);
    r.markBackedUp();
    r.markReminded();
    expect(store.data.get(STORAGE_KEY)).toBe('{"v":1}');
  });

  it('survives storage that throws', () => {
    const blocked = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
    };
    const r = createReminder(blocked, () => NOW);
    expect(r.due(50)).toBe(false);
    expect(() => r.markBackedUp()).not.toThrow();
  });
});
