import type { Word } from './db';

export type QuizMode =
  | 'matching'
  | 'scramble'
  | 'listening_spell'
  | 'multiple_choice'
  | 'fill_in_blank'
  | 'ai_writing';

export type WordPoolFilter = 'all' | 'due' | 'missed';

export interface ScrambleTile {
  id: string;
  char: string;
}

export interface MatchingLeftItem {
  id: string;
  word: string;
  phonetic?: string;
}

export interface MatchingRightItem {
  id: string;
  meaning: string;
}

export function shuffleItems<T>(items: T[]): T[] {
  const shuffled = [...items];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

export function filterWordsForGame(
  words: Word[],
  tag: string,
  pool: WordPoolFilter,
  now: Date = new Date()
): Word[] {
  let filtered = words;
  if (tag && tag !== 'all') {
    filtered = filtered.filter((w) => (w.tags || []).includes(tag));
  }
  if (pool === 'due') {
    filtered = filtered.filter(
      (w) => w.status !== 'mastered' && (!w.next_review || new Date(w.next_review) <= now)
    );
  } else if (pool === 'missed') {
    filtered = filtered.filter((w) => (w.wrong_count || 0) > 0);
  }
  return filtered;
}

export function getMinWordsRequired(mode: QuizMode): number {
  if (mode === 'multiple_choice') return 4;
  if (mode === 'matching') return 3;
  return 1;
}

export function buildMatchingPairs(
  words: Word[],
  count: number = 6
): { left: MatchingLeftItem[]; right: MatchingRightItem[] } {
  const picked = shuffleItems(words).slice(0, Math.min(count, words.length));
  const left = shuffleItems(
    picked.map((w) => ({
      id: w.id,
      word: w.word,
      phonetic: w.phonetic,
    }))
  );
  const right = shuffleItems(
    picked.map((w) => ({
      id: w.id,
      meaning: w.meaning,
    }))
  );
  return { left, right };
}

export function buildScrambleTiles(word: string): ScrambleTile[] {
  const chars = word.trim().split('');
  const tiles = chars.map((char, index) => ({
    id: `${index}-${char}`,
    char,
  }));

  if (tiles.length <= 1) return tiles;

  let shuffled = shuffleItems(tiles);
  const original = chars.join('');
  // Try up to 5 times to avoid identical order when letters vary
  const hasDistinctChars = new Set(chars.map((c) => c.toLowerCase())).size > 1;
  if (hasDistinctChars) {
    for (let attempt = 0; attempt < 5; attempt++) {
      if (shuffled.map((t) => t.char).join('') !== original) break;
      shuffled = shuffleItems(tiles);
    }
  }
  return shuffled;
}

export function getHintPrefix(word: string, revealCount: number): string {
  const clean = word.trim();
  const count = Math.max(0, Math.min(revealCount, clean.length));
  return clean.slice(0, count);
}

export function calculateGameXP(
  correctCount: number,
  totalCount: number,
  maxCombo: number
): number {
  if (totalCount <= 0) return 0;
  const baseXP = correctCount * 15;
  const comboBonus = maxCombo >= 3 ? maxCombo * 5 : 0;
  const perfectBonus = correctCount === totalCount ? 25 : 0;
  return baseXP + comboBonus + perfectBonus;
}
