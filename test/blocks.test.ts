import { describe, expect, test } from 'bun:test';
import { changedBlocks, type Block } from '../src/shared/blocks.ts';

const block = (key: string, text: string, parent = -1): Block => ({ key, text, parent });

describe('changedBlocks', () => {
  test('marks nothing on the first revision', () => {
    expect(changedBlocks([block('a', 'x')], null)).toEqual([]);
  });

  test('marks a new block and a block whose text changed', () => {
    const before = [block('a', 'one'), block('b', 'two')];
    const now = [block('a', 'one'), block('b', 'two!'), block('c', 'three')];
    expect(changedBlocks(now, before)).toEqual([1, 2]);
  });

  test('marks the innermost changed block, not its section', () => {
    const before = [block('/s', 'Head para'), block('/s/P:para', 'para', 0), block('/t', 'other')];
    const now = [block('/s', 'Head para two'), block('/s/P:para two', 'para two', 0), block('/t', 'other')];
    expect(changedBlocks(now, before)).toEqual([1]);
  });

  test('an unchanged plan marks nothing', () => {
    const blocks = [block('a', 'one'), block('b', 'two', 0)];
    expect(changedBlocks(blocks, blocks)).toEqual([]);
  });
});
