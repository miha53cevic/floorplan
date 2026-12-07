import { describe, expect, test } from 'bun:test';
import { buildCarries, listing, plural } from '../src/shared/text.ts';

describe('wording', () => {
  test('plurals and lists', () => {
    expect(plural(1, 'comment')).toBe('1 comment');
    expect(plural(0, 'comment')).toBe('0 comments');
    expect(listing(['a'])).toBe('a');
    expect(listing(['a', 'b', 'c'])).toBe('a, b and c');
  });

  test('Build it’s confirm names only what goes with it', () => {
    // a plan whose decisions were all folded in has none: no "0 of 0 decisions"
    expect(buildCarries(0, 0, 0, true)).toBe('With it goes your message.');
    expect(buildCarries(0, 0, 0, false)).toBe('The plan goes as it stands.');
    expect(buildCarries(2, 3, 1, false)).toBe('With it go 2 of 3 decisions and 1 comment.');
    expect(buildCarries(1, 3, 2, true)).toBe('With it go 1 of 3 decisions, 2 comments and your message.');
    expect(buildCarries(0, 0, 3, false)).toBe('With it go 3 comments.');
  });
});
