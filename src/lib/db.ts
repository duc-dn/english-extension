import Dexie from 'dexie';
import type { Table } from 'dexie';
import { getSettings } from './settings';
import {
  syncDeleteIfEnabled,
  syncUpsertIfEnabled,
  toSupabaseGrammarNote,
  toSupabaseReviewHistory,
  toSupabaseWord,
} from './supabase';

export interface Word {
  id: string;
  word: string;
  phonetic?: string;
  partOfSpeech?: string;
  meaning: string;
  example: string;
  tags: string[];
  created_at: Date;
  review_level: number;
  next_review: Date;
  wrong_count?: number;
  status?: 'new' | 'learning' | 'reviewing' | 'mastered';
  description?: string;
  contextSentence?: string;
  sourceUrl?: string;
  sourceTitle?: string;
}

export interface GrammarExerciseMultipleChoice {
  id: string;
  question: string;
  options: string[];
  correctAnswer: number;
  explanation: string;
}

export interface GrammarExerciseTranslation {
  id: string;
  vietnamese: string;
  hint?: string;
  suggestedEnglish: string;
  targetGrammarPoint?: string;
}

export interface GrammarExerciseSet {
  multipleChoice?: GrammarExerciseMultipleChoice[];
  translation?: GrammarExerciseTranslation[];
}

export interface GrammarNote {
  id: string;
  title: string;
  content: string;
  example: string;
  tags: string[];
  review_level: number;
  next_review: Date;
  created_at: Date;
  formula?: string;
  explanation?: string;
  notes?: string;
  examplesList?: { english: string; vietnamese: string }[];
  exercises?: GrammarExerciseSet;
  quiz_mistake_ids?: string[];
  quiz_attempts?: number;
  quiz_correct?: number;
  last_practiced_at?: Date;
}

export interface ReviewHistory {
  id: string;
  word_id: string;
  score: "again" | "hard" | "good" | "easy";
  reviewed_at: Date;
}

export interface TodoItem {
  id: string;
  title: string;
  description?: string;
  status: 'pending' | 'completed';
  priority: 'low' | 'medium' | 'high';
  dueDate?: string;
  reminderAt?: string;
  reminderNotified?: boolean;
  tags: string[];
  createdAt: string;
  completedAt?: string;
}

export interface DailyWord {
  date: string; // YYYY-MM-DD
  word: string;
  phonetic: string;
  partOfSpeech: string;
  vietnamese: string;
  definition: string;
  example: string;
  level: string;
  createdAt: string;
}

export type WritingMistakeCategory =
  | 'grammar'
  | 'vocabulary'
  | 'collocation'
  | 'preposition'
  | 'tone'
  | 'spelling';

export interface WritingMistake {
  id: string;
  original: string;
  replacement: string;
  reason: string;
  category: WritingMistakeCategory;
  source: 'copilot' | 'sentence_studio';
  exampleSentence?: string;
  count: number;
  resolved: boolean;
  createdAt: string;
  lastSeenAt: string;
}

export class EnglishExtensionDB extends Dexie {
  words!: Table<Word, string>;
  grammar_notes!: Table<GrammarNote, string>;
  review_history!: Table<ReviewHistory, string>;
  todos!: Table<TodoItem, string>;
  daily_words!: Table<DailyWord, string>;
  writing_mistakes!: Table<WritingMistake, string>;

  constructor() {
    super('EnglishExtensionDB');
    this.version(1).stores({
      words: 'id, word, *tags, next_review, created_at',
      grammar_notes: 'id, title, *tags, next_review, created_at',
      review_history: 'id, item_id, result, reviewed_at'
    });
    this.version(2).stores({
      words: 'id, word, *tags, created_at, next_review, wrong_count',
      review_history: 'id, word_id, reviewed_at, score',
      grammar_notes: 'id, title, created_at'
    });
    this.version(3).stores({
      words: 'id, word, *tags, created_at, next_review, wrong_count, status',
      review_history: 'id, word_id, reviewed_at, score',
      grammar_notes: 'id, title, created_at'
    });
    this.version(4).stores({
      words: 'id, word, *tags, created_at, next_review, wrong_count, status',
      review_history: 'id, word_id, reviewed_at, score',
      grammar_notes: 'id, title, created_at',
      todos: 'id, title, status, priority, dueDate, reminderAt, createdAt, *tags'
    });
    this.version(5).stores({
      words: 'id, word, *tags, created_at, next_review, wrong_count, status',
      review_history: 'id, word_id, reviewed_at, score',
      grammar_notes: 'id, title, created_at',
      todos: 'id, title, status, priority, dueDate, reminderAt, createdAt, *tags',
      daily_words: 'date, word, level, createdAt'
    });
    this.version(6).stores({
      words: 'id, word, *tags, created_at, next_review, wrong_count, status',
      review_history: 'id, word_id, reviewed_at, score',
      grammar_notes: 'id, title, created_at',
      todos: 'id, title, status, priority, dueDate, reminderAt, createdAt, *tags',
      daily_words: 'date, word, level, createdAt',
      writing_mistakes: 'id, category, source, resolved, count, lastSeenAt'
    });
  }
}

export const db = new EnglishExtensionDB();

// --- Helper Functions for Words ---

export type WordInput = Pick<Word, 'word' | 'meaning' | 'example' | 'tags'> &
  Partial<Pick<Word, 'phonetic' | 'partOfSpeech' | 'description' | 'contextSentence' | 'sourceUrl' | 'sourceTitle'>>;

const normalizeWord = (value: string) => value.trim().replace(/\s+/g, ' ').toLocaleLowerCase();

export class DuplicateWordError extends Error {
  constructor() {
    super('This word is already in your vocabulary.');
    this.name = 'DuplicateWordError';
  }
}

function createWord(input: WordInput): Word {
  return {
    ...input,
    word: input.word.trim().replace(/\s+/g, ' '),
    meaning: input.meaning.trim(),
    phonetic: input.phonetic?.trim() || '',
    partOfSpeech: input.partOfSpeech?.trim() || undefined,
    description: input.description?.trim() || '',
    example: input.example?.trim() || '',
    contextSentence: input.contextSentence?.trim() || input.example?.trim() || '',
    sourceUrl: input.sourceUrl?.trim() || '',
    sourceTitle: input.sourceTitle?.trim() || '',
    tags: [...new Set(input.tags.map(tag => tag.trim()).filter(Boolean))],
    id: crypto.randomUUID(),
    review_level: 0,
    next_review: new Date(),
    created_at: new Date(),
    wrong_count: 0,
    status: 'new'
  };
}

export async function addWord(input: WordInput) {
  const newWord = createWord(input);
  if (!newWord.word || !newWord.meaning) throw new Error('Word and meaning are required.');
  await db.transaction('rw', db.words, async () => {
    const existing = await db.words.filter(word => normalizeWord(word.word) === normalizeWord(newWord.word)).first();
    if (existing) throw new DuplicateWordError();
    await db.words.add(newWord);
  });
  triggerAutoSync();
  void syncUpsertIfEnabled('words', [toSupabaseWord(newWord)]);
  return newWord;
}

export async function getWordsToReview(tag?: string) {
  const words = await db.words.where('next_review').belowOrEqual(new Date()).toArray();
  if (tag && tag !== 'all') {
    return words.filter(w => (w.tags || []).includes(tag));
  }
  return words;
}

export async function getAllTags(): Promise<string[]> {
  const words = await db.words.toArray();
  const tags = new Set<string>();
  words.forEach(w => (w.tags || []).forEach(t => tags.add(t)));
  return Array.from(tags).sort();
}

export async function getWordsByTag(tag: string) {
  return await db.words
    .where('tags')
    .equals(tag)
    .toArray();
}

export async function deleteWord(id: string) {
  await db.transaction('rw', db.words, db.review_history, async () => {
    await db.words.delete(id);
    await db.review_history.where('word_id').equals(id).delete();
  });
  triggerAutoSync();
  void syncDeleteIfEnabled('words', 'id', id);
  void syncDeleteIfEnabled('review_history', 'word_id', id);
}

export async function updateWord(id: string, updates: Partial<Omit<Word, 'id' | 'created_at'>>) {
  await db.transaction('rw', db.words, async () => {
    if (updates.word !== undefined) {
      updates.word = updates.word.trim().replace(/\s+/g, ' ');
      if (!updates.word) throw new Error('Word is required.');
      const existing = await db.words.filter(word => word.id !== id && normalizeWord(word.word) === normalizeWord(updates.word!)).first();
      if (existing) throw new DuplicateWordError();
    }
    await db.words.update(id, updates);
  });
  triggerAutoSync();
  const updated = await db.words.get(id);
  if (updated) void syncUpsertIfEnabled('words', [toSupabaseWord(updated)]);
}

export async function getLearningWords(): Promise<Word[]> {
  const words = await db.words.toArray();
  return words.filter(w => w.status !== 'mastered');
}

export async function markWordMastered(id: string): Promise<void> {
  await updateWord(id, { status: 'mastered', review_level: 5 });
}

export async function importWords(inputs: WordInput[]): Promise<{ added: number; duplicates: number }> {
  let added = 0;
  let duplicates = 0;
  let addedWords: Word[] = [];
  await db.transaction('rw', db.words, async () => {
    const existing = new Set((await db.words.toArray()).map(word => normalizeWord(word.word)));
    const pending: Word[] = [];
    for (const input of inputs) {
      const word = createWord(input);
      const key = normalizeWord(word.word);
      if (!key || !word.meaning) continue;
      if (existing.has(key)) {
        duplicates++;
        continue;
      }
      pending.push(word);
      existing.add(key);
      added++;
    }
    if (pending.length) await db.words.bulkAdd(pending);
    addedWords = pending;
  });
  if (added) {
    triggerAutoSync();
    void syncUpsertIfEnabled('words', addedWords.map(toSupabaseWord));
  }
  return { added, duplicates };
}

// --- Spaced Repetition System (SRS) ---

export type ReviewScore = 'again' | 'hard' | 'good' | 'easy';

const intervalDays = [0, 1, 3, 7, 14, 30, 90];

export function getReviewIntervalMinutes(level: number, score: ReviewScore): number {
  if (score === 'again') return 10;
  if (score === 'hard') return level === 0 ? 60 : Math.max(60, (intervalDays[Math.min(level, 6)] * 24 * 60) / 2);
  const nextLevel = level + (score === 'easy' ? 2 : 1);
  return intervalDays[Math.min(nextLevel, 6)] * 24 * 60;
}

export async function updateWordReview(id: string, score: ReviewScore) {
  const word = await db.words.get(id);
  if (!word) return { oldStatus: 'new' as const, newStatus: 'new' as const };

  const oldStatus = word.status || 'new';
  let newLevel = word.review_level;
  
  if (score === 'again') {
    newLevel = 0;
  } else if (score === 'hard') {
    newLevel = Math.max(0, newLevel);
  } else if (score === 'good') {
    newLevel += 1;
  } else if (score === 'easy') {
    newLevel += 2;
  }

  const nextReview = new Date(Date.now() + getReviewIntervalMinutes(word.review_level, score) * 60_000);

  let newStatus: 'new' | 'learning' | 'reviewing' | 'mastered';
  if (newLevel <= 2) {
    newStatus = 'learning';
  } else if (newLevel <= 4) {
    newStatus = 'reviewing';
  } else {
    newStatus = 'mastered';
  }

  const reviewRecord: ReviewHistory = {
    id: crypto.randomUUID(),
    word_id: id,
    reviewed_at: new Date(),
    score
  };

  await db.transaction('rw', db.words, db.review_history, async () => {
    await db.words.update(id, {
      review_level: newLevel,
      next_review: nextReview,
      status: newStatus
    });
    await db.review_history.add(reviewRecord);
  });

  triggerAutoSync();
  const updated = await db.words.get(id);
  if (updated) void syncUpsertIfEnabled('words', [toSupabaseWord(updated)]);
  void syncUpsertIfEnabled('review_history', [toSupabaseReviewHistory(reviewRecord)]);
  return { oldStatus, newStatus };
}

export async function incrementWrongCount(id: string) {
  const word = await db.words.get(id);
  if (word) {
    await db.words.update(id, {
      wrong_count: (word.wrong_count || 0) + 1,
      review_level: 0,
      status: 'learning',
      next_review: new Date(Date.now() + getReviewIntervalMinutes(word.review_level, 'again') * 60_000)
    });
    triggerAutoSync();
    const updated = await db.words.get(id);
    if (updated) void syncUpsertIfEnabled('words', [toSupabaseWord(updated)]);
  }
}

export async function getFrequentlyMissedWords(limit: number = 5) {
  const words = await db.words.toArray();
  return words
    .filter(w => (w.wrong_count || 0) > 0)
    .sort((a, b) => (b.wrong_count || 0) - (a.wrong_count || 0))
    .slice(0, limit);
}

export async function getWordsByStatus(status: 'new' | 'learning' | 'reviewing' | 'mastered') {
  const words = await db.words.toArray();
  return words.filter(w => (w.status || 'new') === status);
}

export async function getMasteryStats() {
  const words = await db.words.toArray();
  const stats = {
    new: 0,
    learning: 0,
    reviewing: 0,
    mastered: 0,
    total: words.length
  };
  words.forEach(w => {
    const status = w.status || 'new';
    if (status === 'new') stats.new++;
    else if (status === 'learning') stats.learning++;
    else if (status === 'reviewing') stats.reviewing++;
    else if (status === 'mastered') stats.mastered++;
  });
  return stats;
}

export async function addGrammarNote(note: Omit<GrammarNote, 'id' | 'created_at' | 'review_level' | 'next_review'>) {
  const newNote: GrammarNote = {
    ...note,
    id: crypto.randomUUID(),
    review_level: 0,
    next_review: new Date(),
    created_at: new Date()
  };
  await db.grammar_notes.add(newNote);
  triggerAutoSync();
  void syncUpsertIfEnabled('grammar_notes', [toSupabaseGrammarNote(newNote)]);
  return newNote;
}

export async function updateGrammarNote(id: string, note: Partial<Omit<GrammarNote, 'id' | 'created_at'>>) {
  await db.grammar_notes.update(id, note);
  triggerAutoSync();
  const updated = await db.grammar_notes.get(id);
  if (updated) void syncUpsertIfEnabled('grammar_notes', [toSupabaseGrammarNote(updated)]);
}

export async function deleteGrammarNote(id: string) {
  await db.grammar_notes.delete(id);
  triggerAutoSync();
  void syncDeleteIfEnabled('grammar_notes', 'id', id);
}

// --- Helper Functions for Personal Writing Mistake Notebook ---

export interface WritingMistakeInput {
  original: string;
  replacement: string;
  reason: string;
  category?: WritingMistakeCategory;
  source?: WritingMistake['source'];
  exampleSentence?: string;
}

const VALID_MISTAKE_CATEGORIES: WritingMistakeCategory[] = [
  'grammar',
  'vocabulary',
  'collocation',
  'preposition',
  'tone',
  'spelling',
];

function inferMistakeCategory(reason: string, category?: string): WritingMistakeCategory {
  if (category && VALID_MISTAKE_CATEGORIES.includes(category as WritingMistakeCategory)) {
    return category as WritingMistakeCategory;
  }
  const lower = (reason || '').toLowerCase();
  if (lower.includes('giới từ') || lower.includes('preposition') || lower.includes('in/on/at')) return 'preposition';
  if (lower.includes('collocation') || lower.includes('cụm từ') || lower.includes('đi với')) return 'collocation';
  if (lower.includes('chính tả') || lower.includes('spelling') || lower.includes('typo')) return 'spelling';
  if (lower.includes('trang trọng') || lower.includes('lịch sự') || lower.includes('tone') || lower.includes('tự nhiên')) return 'tone';
  if (lower.includes('từ vựng') || lower.includes('word choice') || lower.includes('dùng từ')) return 'vocabulary';
  return 'grammar';
}

function mistakeDedupKey(original: string, replacement: string): string {
  return `${normalizeWord(original)}=>${normalizeWord(replacement)}`;
}

export async function logWritingMistakes(items: WritingMistakeInput[]): Promise<number> {
  if (!Array.isArray(items) || items.length === 0) return 0;
  const existing = await db.writing_mistakes.toArray();
  const byKey = new Map<string, WritingMistake>();
  for (const m of existing) {
    byKey.set(mistakeDedupKey(m.original, m.replacement), m);
  }

  let savedCount = 0;
  const now = new Date().toISOString();

  for (const item of items) {
    const original = (item.original || '').trim().replace(/\s+/g, ' ');
    const replacement = (item.replacement || '').trim().replace(/\s+/g, ' ');
    const reason = (item.reason || '').trim();
    if (!original || !replacement || normalizeWord(original) === normalizeWord(replacement)) continue;

    const key = mistakeDedupKey(original, replacement);
    const match = byKey.get(key);
    if (match) {
      const updated: WritingMistake = {
        ...match,
        reason: reason || match.reason,
        category: item.category ? inferMistakeCategory(reason, item.category) : match.category,
        exampleSentence: item.exampleSentence?.trim() || match.exampleSentence,
        count: (match.count || 1) + 1,
        resolved: false,
        lastSeenAt: now,
      };
      await db.writing_mistakes.put(updated);
      byKey.set(key, updated);
    } else {
      const created: WritingMistake = {
        id: crypto.randomUUID(),
        original,
        replacement,
        reason: reason || 'Cải thiện diễn đạt tiếng Anh tự nhiên hơn.',
        category: inferMistakeCategory(reason, item.category),
        source: item.source || 'copilot',
        exampleSentence: item.exampleSentence?.trim() || undefined,
        count: 1,
        resolved: false,
        createdAt: now,
        lastSeenAt: now,
      };
      await db.writing_mistakes.add(created);
      byKey.set(key, created);
    }
    savedCount++;
  }

  return savedCount;
}

export async function getWritingMistakes(options?: { includeResolved?: boolean }): Promise<WritingMistake[]> {
  const all = await db.writing_mistakes.toArray();
  const filtered = options?.includeResolved ? all : all.filter(m => !m.resolved);
  return filtered.sort((a, b) => {
    if ((b.count || 1) !== (a.count || 1)) return (b.count || 1) - (a.count || 1);
    return new Date(b.lastSeenAt).getTime() - new Date(a.lastSeenAt).getTime();
  });
}

export async function toggleMistakeResolved(id: string): Promise<WritingMistake | undefined> {
  const existing = await db.writing_mistakes.get(id);
  if (!existing) return undefined;
  const updated: WritingMistake = { ...existing, resolved: !existing.resolved };
  await db.writing_mistakes.put(updated);
  return updated;
}

export async function deleteWritingMistake(id: string): Promise<void> {
  await db.writing_mistakes.delete(id);
}

export async function triggerAutoSync() {
  if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
    try {
      chrome.storage.local.set({ last_vocab_updated_at: Date.now() });
    } catch {
      // ignore
    }
  }
  if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
    const settings = await getSettings();
    if (!settings.github_repo || !settings.github_token) return;
    chrome.runtime.sendMessage({ action: 'SYNC_GITHUB' }, () => {
      if (chrome.runtime.lastError) {
        console.warn('Auto-sync message failed:', chrome.runtime.lastError);
      }
    });
  }
}
