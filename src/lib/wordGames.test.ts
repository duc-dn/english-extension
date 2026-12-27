import { describe, expect, it } from 'vitest';
import type { Word } from './db';
import {
  buildMatchingPairs,
  buildScrambleTiles,
  calculateGameXP,
  filterWordsForGame,
  getHintPrefix,
  getMinWordsRequired,
} from './wordGames';

const makeWord = (overrides: Partial<Word> = {}): Word => ({
  id: overrides.id ?? crypto.randomUUID(),
  word: overrides.word ?? 'resilient',
  meaning: overrides.meaning ?? 'kiên cường',
  example: overrides.example ?? 'She is resilient.',
  tags: overrides.tags ?? ['ielts'],
  created_at: overrides.created_at ?? new Date('2026-12-01T00:00:00Z'),
  review_level: overrides.review_level ?? 0,
  next_review: overrides.next_review ?? new Date('2026-12-01T00:00:00Z'),
  wrong_count: overrides.wrong_count ?? 0,
  status: overrides.status ?? 'learning',
});

describe('wordGames helpers', () => {
  it('filters words by tag and pool mode', () => {
    const now = new Date('2026-12-16T12:00:00Z');
    const words: Word[] = [
      makeWord({ id: '1', tags: ['ielts'], next_review: new Date('2026-12-15T00:00:00Z'), wrong_count: 2 }),
      makeWord({ id: '2', tags: ['work'], next_review: new Date('2026-12-20T00:00:00Z'), wrong_count: 0 }),
      makeWord({ id: '3', tags: ['ielts'], status: 'mastered', next_review: new Date('2026-12-10T00:00:00Z') }),
    ];

    expect(filterWordsForGame(words, 'ielts', 'all', now).map((w) => w.id)).toEqual(['1', '3']);
    expect(filterWordsForGame(words, 'all', 'due', now).map((w) => w.id)).toEqual(['1']);
    expect(filterWordsForGame(words, 'all', 'missed', now).map((w) => w.id)).toEqual(['1']);
  });

  it('builds matching pairs with matching left and right IDs', () => {
    const words = [
      makeWord({ id: 'a', word: 'apple', meaning: 'táo' }),
      makeWord({ id: 'b', word: 'book', meaning: 'sách' }),
      makeWord({ id: 'c', word: 'cat', meaning: 'mèo' }),
      makeWord({ id: 'd', word: 'dog', meaning: 'chó' }),
    ];
    const { left, right } = buildMatchingPairs(words, 3);
    expect(left).toHaveLength(3);
    expect(right).toHaveLength(3);
    expect(new Set(left.map((x) => x.id))).toEqual(new Set(right.map((x) => x.id)));
  });

  it('builds scramble tiles preserving all characters', () => {
    const tiles = buildScrambleTiles('fluent');
    expect(tiles).toHaveLength(6);
    expect(tiles.map((t) => t.char).sort().join('')).toBe('eflntu');
  });

  it('computes hint prefixes and XP rewards', () => {
    expect(getHintPrefix('vocabulary', 3)).toBe('voc');
    expect(getHintPrefix('cat', 10)).toBe('cat');
    expect(getMinWordsRequired('matching')).toBe(3);
    expect(getMinWordsRequired('multiple_choice')).toBe(4);
    expect(calculateGameXP(10, 10, 5)).toBe(10 * 15 + 5 * 5 + 25);
  });
});
