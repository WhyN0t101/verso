import {describe, expect, it} from 'vitest';
import {countLabel, matchLabel, matches, stepMatch} from '../src/search';
import type {Book} from '../src/types';

const b = {title: 'The Left Hand of Darkness', author: 'Ursula K. Le Guin', genre: 'Science fiction'} as Book;

describe('matches', () => {
  it('needs every word, in any order, across title, author and genre', () => {
    expect(matches(b, 'guin darkness')).toBe(true);
    expect(matches(b, 'science hand ursula')).toBe(true);
    expect(matches(b, 'guin dune')).toBe(false);
  });

  it('ignores case in the book, treats an empty query as everything, and survives repeated spaces', () => {
    expect(matches(b, 'the   left')).toBe(true);
    expect(matches(b, '')).toBe(true);
  });

  it('treats regular expression characters literally', () => {
    expect(matches(b, 'k.')).toBe(true);
    expect(matches(b, '.*')).toBe(false);
    expect(matches(b, '(')).toBe(false);
  });

  it('limits by genre list and combines it with the text', () => {
    expect(matches(b, '', '', ['Science fiction', 'Fantasy'])).toBe(true);
    expect(matches(b, '', '', ['Fantasy'])).toBe(false);
    expect(matches(b, 'guin', '', [])).toBe(false);
  });
});

describe('stepMatch', () => {
  const ids = ['a', 'b', 'c'];

  it('goes forward and back, wrapping at both ends', () => {
    expect(stepMatch(ids, 'a', 1)).toBe('b');
    expect(stepMatch(ids, 'c', 1)).toBe('a');
    expect(stepMatch(ids, 'a', -1)).toBe('c');
  });

  it('starts at the first match going forward and the last going back when the current book is not a match', () => {
    expect(stepMatch(ids, null, 1)).toBe('a');
    expect(stepMatch(ids, 'zzz', 1)).toBe('a');
    expect(stepMatch(ids, null, -1)).toBe('c');
  });

  it('has nothing to step to without matches, and stays on a single match', () => {
    expect(stepMatch([], 'a', 1)).toBeNull();
    expect(stepMatch(['a'], 'a', 1)).toBe('a');
  });
});

describe('countLabel', () => {
  it('shows the total, or how many of it match while filtering', () => {
    expect(countLabel(500, 500, false)).toBe('500 books');
    expect(countLabel(1, 1, false)).toBe('1 book');
    expect(countLabel(3, 500, true)).toBe('3 of 500 books');
    expect(countLabel(0, 12, true)).toBe('0 of 12 books');
  });
});

describe('matchLabel', () => {
  it('is empty without a filter, says when nothing matches, and shows the position of the open match', () => {
    expect(matchLabel(5, -1, false)).toBe('');
    expect(matchLabel(0, -1, true)).toBe('No matches');
    expect(matchLabel(10, -1, true)).toBe('10 matches');
    expect(matchLabel(1, -1, true)).toBe('1 match');
    expect(matchLabel(10, 2, true)).toBe('3 of 10');
  });
});