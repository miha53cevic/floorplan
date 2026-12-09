import { describe, expect, test } from 'bun:test';
import { delta, median, order, percentile, regressed } from '../scripts/bench.ts';

describe('bench', () => {
  test('median and percentile', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(median([])).toBeNaN();
    const values = Array.from({ length: 10 }, (_, i) => i + 1);
    expect(percentile(values, 90)).toBe(9);
    expect(percentile(values, 100)).toBe(10);
    expect(percentile([5], 90)).toBe(5);
  });

  test('rounds alternate A B, B A', () => {
    expect([0, 1, 2, 3].flatMap((round) => order(round, 'A', 'B')).join('')).toBe('ABBAABBA');
  });

  test('a regression is ≥10% and ≥5 ms slower', () => {
    expect(regressed(100, 110)).toBe(true);
    expect(regressed(100, 109)).toBe(false);
    expect(regressed(20, 24)).toBe(false); // 20% but 4 ms
    expect(regressed(20, 25)).toBe(true);
    expect(regressed(100, 90)).toBe(false);
  });

  test('delta', () => {
    expect(delta(100, 102.5)).toBe('+2.5%');
    expect(delta(100, 99)).toBe('-1.0%');
    expect(delta(100, 100.01)).toBe('0.0%');
  });
});
