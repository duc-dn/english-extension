import { describe, expect, it } from 'vitest';
import { computeWordDiff, containsVietnamese } from './wordDiff';

describe('wordDiff', () => {
  it('computes word-level deletions and insertions accurately', () => {
    const tokens = computeWordDiff('I am go to school', 'I am going to school');
    expect(tokens).toEqual([
      { type: 'equal', text: 'I am ' },
      { type: 'delete', text: 'go' },
      { type: 'insert', text: 'going' },
      { type: 'equal', text: ' to school' },
    ]);
  });

  it('returns a single equal token for identical strings', () => {
    expect(computeWordDiff('Hello world.', 'Hello world.')).toEqual([
      { type: 'equal', text: 'Hello world.' },
    ]);
  });

  it('handles empty or whitespace-only inputs safely without throwing', () => {
    expect(computeWordDiff('', '')).toEqual([]);
    expect(computeWordDiff('   ', '')).toEqual([]);
    expect(computeWordDiff('', 'Hello')).toEqual([{ type: 'insert', text: 'Hello' }]);
    expect(computeWordDiff('Hello', '')).toEqual([{ type: 'delete', text: 'Hello' }]);
  });

  it('detects Vietnamese diacritics accurately', () => {
    expect(containsVietnamese('Tôi muốn gửi báo cáo hôm nay')).toBe(true);
    expect(containsVietnamese('Cảm ơn bạn đã hỗ trợ')).toBe(true);
    expect(containsVietnamese('Please send the report today')).toBe(false);
    expect(containsVietnamese('   ')).toBe(false);
  });
});
