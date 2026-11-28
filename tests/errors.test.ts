import {describe, expect, it} from 'vitest';
import {failureMessage} from '../src/errors';
import {WorkerDownError} from '../src/api';

describe('failureMessage', () => {
  it('uses the online wording when connected', () => {
    expect(failureMessage(new Error('x'), true, 'Search failed.', 'Retry later.')).toBe('Search failed.');
  });

  it('says the person is offline first, then what to do', () => {
    expect(failureMessage(new Error('x'), false, 'Search failed.', 'Retry later.')).toBe('You are offline. Retry later.');
  });

  it('keeps the dev message when the Worker is down, online or not', () => {
    const err = new WorkerDownError();
    expect(failureMessage(err, true, 'a', 'b')).toBe(err.message);
    expect(failureMessage(err, false, 'a', 'b')).toBe(err.message);
  });
});
