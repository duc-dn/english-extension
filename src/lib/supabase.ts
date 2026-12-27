import type {
  DailyWord,
  EnglishExtensionDB,
  GrammarNote,
  ReviewHistory,
  TodoItem,
  Word,
} from './db';
import { getSettings } from './settings';

export const SUPABASE_TABLES = [
  'words',
  'grammar_notes',
  'review_history',
  'todos',
  'daily_words',
] as const;

export type SupabaseTable = (typeof SUPABASE_TABLES)[number];

export interface SupabaseConfig {
  url: string;
  key: string;
}

export interface SupabaseConnectionResult {
  ok: boolean;
  missingTables: string[];
  error?: string;
}

export interface SupabaseSyncSummary {
  words: number;
  grammar_notes: number;
  review_history: number;
  todos: number;
  daily_words: number;
}

export function normalizeSupabaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

export async function getActiveSupabaseConfig(): Promise<SupabaseConfig | null> {
  const settings = await getSettings();
  if (settings.storage_mode !== 'supabase') {
    return null;
  }
  const url = normalizeSupabaseUrl(settings.supabase_url || '');
  const key = (settings.supabase_key || '').trim();
  if (!url || !key) {
    return null;
  }
  return { url, key };
}

function buildHeaders(key: string, extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = {
    apikey: key,
    'Content-Type': 'application/json',
    ...extra,
  };
  if (!key.startsWith('sb_publishable_')) {
    headers.Authorization = `Bearer ${key}`;
  }
  return headers;
}

async function parseErrorMessage(res: Response): Promise<string> {
  try {
    const data = await res.json();
    return data?.message || data?.error || data?.hint || `HTTP ${res.status}`;
  } catch {
    return `HTTP ${res.status} ${res.statusText}`;
  }
}

function toIsoString(value?: Date | string | null): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function toDate(value?: Date | string | null, fallback = new Date()): Date {
  if (!value) return fallback;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? fallback : date;
}

// --- Row Mappers (Dexie <-> PostgreSQL snake_case) ---

export function toSupabaseWord(w: Word): Record<string, unknown> {
  return {
    id: w.id,
    word: w.word,
    phonetic: w.phonetic ?? '',
    meaning: w.meaning,
    example: w.example ?? '',
    tags: w.tags ?? [],
    created_at: toIsoString(w.created_at) ?? new Date().toISOString(),
    review_level: w.review_level ?? 0,
    next_review: toIsoString(w.next_review) ?? new Date().toISOString(),
    wrong_count: w.wrong_count ?? 0,
    status: w.status ?? 'new',
    description: w.description ?? '',
    context_sentence: w.contextSentence ?? '',
    source_url: w.sourceUrl ?? '',
    source_title: w.sourceTitle ?? '',
  };
}

export function fromSupabaseWord(row: Record<string, any>): Word {
  return {
    id: String(row.id),
    word: String(row.word ?? ''),
    phonetic: row.phonetic ?? '',
    meaning: String(row.meaning ?? ''),
    example: String(row.example ?? ''),
    tags: Array.isArray(row.tags) ? row.tags : [],
    created_at: toDate(row.created_at),
    review_level: Number(row.review_level ?? 0),
    next_review: toDate(row.next_review),
    wrong_count: Number(row.wrong_count ?? 0),
    status: row.status || 'new',
    description: row.description ?? '',
    contextSentence: row.context_sentence ?? row.contextSentence ?? '',
    sourceUrl: row.source_url ?? row.sourceUrl ?? '',
    sourceTitle: row.source_title ?? row.sourceTitle ?? '',
  };
}

export function toSupabaseGrammarNote(n: GrammarNote): Record<string, unknown> {
  return {
    id: n.id,
    title: n.title,
    content: n.content ?? '',
    example: n.example ?? '',
    tags: n.tags ?? [],
    review_level: n.review_level ?? 0,
    next_review: toIsoString(n.next_review) ?? new Date().toISOString(),
    created_at: toIsoString(n.created_at) ?? new Date().toISOString(),
    formula: n.formula ?? null,
    explanation: n.explanation ?? null,
    notes: n.notes ?? null,
    examples_list: n.examplesList ?? null,
    exercises: n.exercises ?? null,
    quiz_mistake_ids: n.quiz_mistake_ids ?? null,
    quiz_attempts: n.quiz_attempts ?? null,
    quiz_correct: n.quiz_correct ?? null,
    last_practiced_at: toIsoString(n.last_practiced_at),
  };
}

export function fromSupabaseGrammarNote(row: Record<string, any>): GrammarNote {
  return {
    id: String(row.id),
    title: String(row.title ?? ''),
    content: String(row.content ?? ''),
    example: String(row.example ?? ''),
    tags: Array.isArray(row.tags) ? row.tags : [],
    review_level: Number(row.review_level ?? 0),
    next_review: toDate(row.next_review),
    created_at: toDate(row.created_at),
    formula: row.formula ?? undefined,
    explanation: row.explanation ?? undefined,
    notes: row.notes ?? undefined,
    examplesList: row.examples_list ?? row.examplesList ?? undefined,
    exercises: row.exercises ?? undefined,
    quiz_mistake_ids: row.quiz_mistake_ids ?? undefined,
    quiz_attempts: row.quiz_attempts ?? undefined,
    quiz_correct: row.quiz_correct ?? undefined,
    last_practiced_at: row.last_practiced_at ? toDate(row.last_practiced_at) : undefined,
  };
}

export function toSupabaseReviewHistory(r: ReviewHistory): Record<string, unknown> {
  return {
    id: r.id,
    word_id: r.word_id,
    score: r.score,
    reviewed_at: toIsoString(r.reviewed_at) ?? new Date().toISOString(),
  };
}

export function fromSupabaseReviewHistory(row: Record<string, any>): ReviewHistory {
  return {
    id: String(row.id),
    word_id: String(row.word_id),
    score: row.score,
    reviewed_at: toDate(row.reviewed_at),
  };
}

export function toSupabaseTodo(t: TodoItem): Record<string, unknown> {
  return {
    id: t.id,
    title: t.title,
    description: t.description ?? null,
    status: t.status,
    priority: t.priority,
    due_date: t.dueDate ?? null,
    reminder_at: t.reminderAt ?? null,
    reminder_notified: Boolean(t.reminderNotified),
    tags: t.tags ?? [],
    created_at: t.createdAt,
    completed_at: t.completedAt ?? null,
  };
}

export function fromSupabaseTodo(row: Record<string, any>): TodoItem {
  return {
    id: String(row.id),
    title: String(row.title ?? ''),
    description: row.description ?? undefined,
    status: row.status === 'completed' ? 'completed' : 'pending',
    priority: row.priority || 'medium',
    dueDate: row.due_date ?? row.dueDate ?? undefined,
    reminderAt: row.reminder_at ?? row.reminderAt ?? undefined,
    reminderNotified: Boolean(row.reminder_notified ?? row.reminderNotified),
    tags: Array.isArray(row.tags) ? row.tags : [],
    createdAt: String(row.created_at ?? row.createdAt ?? new Date().toISOString()),
    completedAt: row.completed_at ?? row.completedAt ?? undefined,
  };
}

export function toSupabaseDailyWord(d: DailyWord): Record<string, unknown> {
  return {
    date: d.date,
    word: d.word,
    phonetic: d.phonetic ?? '',
    part_of_speech: d.partOfSpeech ?? '',
    vietnamese: d.vietnamese ?? '',
    definition: d.definition ?? '',
    example: d.example ?? '',
    level: d.level ?? '',
    created_at: d.createdAt,
  };
}

export function fromSupabaseDailyWord(row: Record<string, any>): DailyWord {
  return {
    date: String(row.date),
    word: String(row.word ?? ''),
    phonetic: String(row.phonetic ?? ''),
    partOfSpeech: String(row.part_of_speech ?? row.partOfSpeech ?? ''),
    vietnamese: String(row.vietnamese ?? ''),
    definition: String(row.definition ?? ''),
    example: String(row.example ?? ''),
    level: String(row.level ?? ''),
    createdAt: String(row.created_at ?? row.createdAt ?? new Date().toISOString()),
  };
}

// --- Low-Level REST Operations ---

export async function testSupabaseConnection(
  rawUrl: string,
  rawKey: string
): Promise<SupabaseConnectionResult> {
  const url = normalizeSupabaseUrl(rawUrl);
  const key = rawKey.trim();
  if (!url || !key) {
    return { ok: false, missingTables: [], error: 'Supabase URL or Key is missing.' };
  }

  const missingTables: string[] = [];
  for (const table of SUPABASE_TABLES) {
    try {
      const res = await fetch(`${url}/rest/v1/${table}?select=*&limit=1`, {
        method: 'GET',
        headers: buildHeaders(key),
      });
      if (res.status === 401 || res.status === 403) {
        return {
          ok: false,
          missingTables: [],
          error: await parseErrorMessage(res),
        };
      }
      if (res.status === 404) {
        missingTables.push(table);
        continue;
      }
      if (!res.ok) {
        const msg = await parseErrorMessage(res);
        if (msg.toLowerCase().includes('could not find the table') || msg.includes('does not exist')) {
          missingTables.push(table);
          continue;
        }
        return { ok: false, missingTables, error: msg };
      }
    } catch (err) {
      return {
        ok: false,
        missingTables,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  if (missingTables.length > 0) {
    return {
      ok: false,
      missingTables,
      error: `Missing tables: ${missingTables.join(', ')}`,
    };
  }

  return { ok: true, missingTables: [] };
}

export async function supabaseUpsert(
  config: SupabaseConfig,
  table: SupabaseTable,
  rows: Record<string, unknown>[],
  onConflict = 'id'
): Promise<void> {
  if (rows.length === 0) return;

  const chunkSize = 500;
  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize);
    const res = await fetch(
      `${config.url}/rest/v1/${table}?on_conflict=${encodeURIComponent(onConflict)}`,
      {
        method: 'POST',
        headers: buildHeaders(config.key, {
          Prefer: 'resolution=merge-duplicates,return=minimal',
        }),
        body: JSON.stringify(chunk),
      }
    );
    if (!res.ok) {
      throw new Error(`Supabase upsert (${table}) failed: ${await parseErrorMessage(res)}`);
    }
  }
}

export async function supabaseDelete(
  config: SupabaseConfig,
  table: SupabaseTable,
  column: string,
  value: string
): Promise<void> {
  const res = await fetch(
    `${config.url}/rest/v1/${table}?${encodeURIComponent(column)}=eq.${encodeURIComponent(value)}`,
    {
      method: 'DELETE',
      headers: buildHeaders(config.key, {
        Prefer: 'return=minimal',
      }),
    }
  );
  if (!res.ok) {
    throw new Error(`Supabase delete (${table}) failed: ${await parseErrorMessage(res)}`);
  }
}

export async function supabaseFetchAll(
  config: SupabaseConfig,
  table: SupabaseTable
): Promise<Record<string, any>[]> {
  const pageSize = 1000;
  let offset = 0;
  const allRows: Record<string, any>[] = [];

  while (true) {
    const res = await fetch(
      `${config.url}/rest/v1/${table}?select=*&limit=${pageSize}&offset=${offset}`,
      {
        method: 'GET',
        headers: buildHeaders(config.key),
      }
    );
    if (!res.ok) {
      throw new Error(`Supabase fetch (${table}) failed: ${await parseErrorMessage(res)}`);
    }
    const batch = (await res.json()) as Record<string, any>[];
    if (!Array.isArray(batch) || batch.length === 0) {
      break;
    }
    allRows.push(...batch);
    if (batch.length < pageSize) {
      break;
    }
    offset += pageSize;
  }

  return allRows;
}

// --- Fire-and-Forget Mirror Helpers (No-op when storage_mode !== 'supabase') ---

export async function syncUpsertIfEnabled(
  table: SupabaseTable,
  rows: Record<string, unknown>[],
  onConflict = 'id'
): Promise<void> {
  try {
    const config = await getActiveSupabaseConfig();
    if (!config) return;
    await supabaseUpsert(config, table, rows, onConflict);
  } catch (err) {
    console.warn(`[Supabase] Failed to upsert ${table}:`, err);
  }
}

export async function syncDeleteIfEnabled(
  table: SupabaseTable,
  column: string,
  value: string
): Promise<void> {
  try {
    const config = await getActiveSupabaseConfig();
    if (!config) return;
    await supabaseDelete(config, table, column, value);
  } catch (err) {
    console.warn(`[Supabase] Failed to delete from ${table}:`, err);
  }
}

// --- Full Bidirectional Sync Operations ---

export async function pushAllToSupabase(
  database: EnglishExtensionDB,
  overrideConfig?: SupabaseConfig
): Promise<SupabaseSyncSummary> {
  const config = overrideConfig ?? (await getActiveSupabaseConfig());
  if (!config) {
    throw new Error('Supabase URL or Publishable Key is not configured.');
  }

  const [words, grammarNotes, reviewHistory, todos, dailyWords] = await Promise.all([
    database.words.toArray(),
    database.grammar_notes.toArray(),
    database.review_history.toArray(),
    database.todos.toArray(),
    database.daily_words.toArray(),
  ]);

  await Promise.all([
    supabaseUpsert(config, 'words', words.map(toSupabaseWord), 'id'),
    supabaseUpsert(config, 'grammar_notes', grammarNotes.map(toSupabaseGrammarNote), 'id'),
    supabaseUpsert(config, 'review_history', reviewHistory.map(toSupabaseReviewHistory), 'id'),
    supabaseUpsert(config, 'todos', todos.map(toSupabaseTodo), 'id'),
    supabaseUpsert(config, 'daily_words', dailyWords.map(toSupabaseDailyWord), 'date'),
  ]);

  return {
    words: words.length,
    grammar_notes: grammarNotes.length,
    review_history: reviewHistory.length,
    todos: todos.length,
    daily_words: dailyWords.length,
  };
}

export async function pullAllFromSupabase(
  database: EnglishExtensionDB,
  overrideConfig?: SupabaseConfig
): Promise<SupabaseSyncSummary> {
  const config = overrideConfig ?? (await getActiveSupabaseConfig());
  if (!config) {
    throw new Error('Supabase URL or Publishable Key is not configured.');
  }

  const [rawWords, rawGrammar, rawHistory, rawTodos, rawDaily] = await Promise.all([
    supabaseFetchAll(config, 'words'),
    supabaseFetchAll(config, 'grammar_notes'),
    supabaseFetchAll(config, 'review_history'),
    supabaseFetchAll(config, 'todos'),
    supabaseFetchAll(config, 'daily_words'),
  ]);

  const words = rawWords.map(fromSupabaseWord);
  const grammarNotes = rawGrammar.map(fromSupabaseGrammarNote);
  const reviewHistory = rawHistory.map(fromSupabaseReviewHistory);
  const todos = rawTodos.map(fromSupabaseTodo);
  const dailyWords = rawDaily.map(fromSupabaseDailyWord);

  await database.transaction(
    'rw',
    [database.words, database.grammar_notes, database.review_history, database.todos, database.daily_words],
    async () => {
      await Promise.all([
        database.words.clear(),
        database.grammar_notes.clear(),
        database.review_history.clear(),
        database.todos.clear(),
        database.daily_words.clear(),
      ]);
      if (words.length) await database.words.bulkPut(words);
      if (grammarNotes.length) await database.grammar_notes.bulkPut(grammarNotes);
      if (reviewHistory.length) await database.review_history.bulkPut(reviewHistory);
      if (todos.length) await database.todos.bulkPut(todos);
      if (dailyWords.length) await database.daily_words.bulkPut(dailyWords);
    }
  );

  return {
    words: words.length,
    grammar_notes: grammarNotes.length,
    review_history: reviewHistory.length,
    todos: todos.length,
    daily_words: dailyWords.length,
  };
}

export async function syncSupabaseOnStartup(
  database: EnglishExtensionDB
): Promise<void> {
  const config = await getActiveSupabaseConfig();
  if (!config) return;

  const [rawWords, rawGrammar, rawHistory, rawTodos, rawDaily] = await Promise.all([
    supabaseFetchAll(config, 'words'),
    supabaseFetchAll(config, 'grammar_notes'),
    supabaseFetchAll(config, 'review_history'),
    supabaseFetchAll(config, 'todos'),
    supabaseFetchAll(config, 'daily_words'),
  ]);

  const remoteTotal =
    rawWords.length +
    rawGrammar.length +
    rawHistory.length +
    rawTodos.length +
    rawDaily.length;

  if (remoteTotal === 0) {
    const localCounts = await Promise.all([
      database.words.count(),
      database.grammar_notes.count(),
      database.review_history.count(),
      database.todos.count(),
      database.daily_words.count(),
    ]);
    const localTotal = localCounts.reduce((sum, count) => sum + count, 0);
    if (localTotal > 0) {
      await pushAllToSupabase(database, config);
    }
    return;
  }

  const words = rawWords.map(fromSupabaseWord);
  const grammarNotes = rawGrammar.map(fromSupabaseGrammarNote);
  const reviewHistory = rawHistory.map(fromSupabaseReviewHistory);
  const todos = rawTodos.map(fromSupabaseTodo);
  const dailyWords = rawDaily.map(fromSupabaseDailyWord);

  await database.transaction(
    'rw',
    [database.words, database.grammar_notes, database.review_history, database.todos, database.daily_words],
    async () => {
      await Promise.all([
        database.words.clear(),
        database.grammar_notes.clear(),
        database.review_history.clear(),
        database.todos.clear(),
        database.daily_words.clear(),
      ]);
      if (words.length) await database.words.bulkPut(words);
      if (grammarNotes.length) await database.grammar_notes.bulkPut(grammarNotes);
      if (reviewHistory.length) await database.review_history.bulkPut(reviewHistory);
      if (todos.length) await database.todos.bulkPut(todos);
      if (dailyWords.length) await database.daily_words.bulkPut(dailyWords);
    }
  );
}
