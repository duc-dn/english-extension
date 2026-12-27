import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db, type DailyWord, type GrammarNote, type TodoItem, type Word } from './db';
import { saveSettings } from './settings';
import {
  fromSupabaseDailyWord,
  fromSupabaseGrammarNote,
  fromSupabaseTodo,
  fromSupabaseWord,
  getActiveSupabaseConfig,
  syncSupabaseOnStartup,
  syncUpsertIfEnabled,
  testSupabaseConnection,
  toSupabaseDailyWord,
  toSupabaseGrammarNote,
  toSupabaseTodo,
  toSupabaseWord,
} from './supabase';

describe('Supabase integration', () => {
  beforeEach(async () => {
    await db.words.clear();
    await db.grammar_notes.clear();
    await db.review_history.clear();
    await db.todos.clear();
    await db.daily_words.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('round-trips Word, GrammarNote, TodoItem, and DailyWord mappers', () => {
    const now = new Date('2026-12-16T10:00:00.000Z');
    const word: Word = {
      id: 'w1',
      word: 'ephemeral',
      phonetic: '/ɪˈfɛmərəl/',
      meaning: 'ngắn ngủi',
      example: 'Fame is ephemeral.',
      tags: ['ielts', 'adj'],
      created_at: now,
      review_level: 2,
      next_review: now,
      wrong_count: 1,
      status: 'learning',
      description: 'short-lived',
      contextSentence: 'Fame is ephemeral in the digital age.',
      sourceUrl: 'https://example.com',
      sourceTitle: 'Example',
    };
    const mappedWord = fromSupabaseWord(toSupabaseWord(word));
    expect(mappedWord).toEqual(word);

    const note: GrammarNote = {
      id: 'g1',
      title: 'Present Perfect',
      content: 'S + have/has + V3',
      example: 'I have lived here for 5 years.',
      tags: ['tense'],
      review_level: 1,
      next_review: now,
      created_at: now,
      examplesList: [{ english: 'She has arrived.', vietnamese: 'Cô ấy đã đến.' }],
      last_practiced_at: now,
    };
    const mappedNote = fromSupabaseGrammarNote(toSupabaseGrammarNote(note));
    expect(mappedNote.id).toBe(note.id);
    expect(mappedNote.examplesList).toEqual(note.examplesList);
    expect(mappedNote.last_practiced_at).toEqual(now);

    const todo: TodoItem = {
      id: 't1',
      title: 'Review 20 words',
      status: 'pending',
      priority: 'high',
      dueDate: '2026-12-17',
      reminderAt: '2026-12-17T09:00',
      reminderNotified: false,
      tags: ['study'],
      createdAt: '2026-12-16T08:00:00.000Z',
    };
    expect(fromSupabaseTodo(toSupabaseTodo(todo))).toEqual(todo);

    const daily: DailyWord = {
      date: '2026-12-16',
      word: 'resilient',
      phonetic: '/rɪˈzɪliənt/',
      partOfSpeech: 'adjective',
      vietnamese: 'kiên cường',
      definition: 'able to recover quickly',
      example: 'She is resilient.',
      level: 'B2',
      createdAt: '2026-12-16T00:00:00.000Z',
    };
    expect(fromSupabaseDailyWord(toSupabaseDailyWord(daily))).toEqual(daily);
  });

  it('skips network calls when storage_mode is local', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    await saveSettings({
      storage_mode: 'local',
      supabase_url: 'https://example.supabase.co',
      supabase_key: 'sb_publishable_test',
    });

    expect(await getActiveSupabaseConfig()).toBeNull();
    await syncUpsertIfEnabled('words', [{ id: 'w1', word: 'test', meaning: 'thử' }]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends upsert request when storage_mode is supabase', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);

    await saveSettings({
      storage_mode: 'supabase',
      supabase_url: 'https://example.supabase.co/',
      supabase_key: 'sb_publishable_test',
    });

    await syncUpsertIfEnabled('words', [{ id: 'w1', word: 'test', meaning: 'thử' }]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://example.supabase.co/rest/v1/words?on_conflict=id');
    expect(init.method).toBe('POST');
    expect(init.headers.apikey).toBe('sb_publishable_test');
  });

  it('detects missing tables in testSupabaseConnection', async () => {
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url.includes('/rest/v1/todos')) {
        return Promise.resolve(new Response(JSON.stringify({ message: 'Not found' }), { status: 404 }));
      }
      return Promise.resolve(new Response('[]', { status: 200 }));
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await testSupabaseConnection('https://example.supabase.co', 'sb_publishable_test');
    expect(res.ok).toBe(false);
    expect(res.missingTables).toEqual(['todos']);
  });

  it('pushes local data on startup when remote is empty', async () => {
    await saveSettings({
      storage_mode: 'supabase',
      supabase_url: 'https://example.supabase.co',
      supabase_key: 'sb_publishable_test',
    });

    await db.words.add({
      id: 'w-local',
      word: 'lucid',
      meaning: 'rõ ràng',
      example: 'A lucid explanation.',
      tags: [],
      created_at: new Date(),
      review_level: 0,
      next_review: new Date(),
    });

    const fetchMock = vi.fn().mockImplementation((_url: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        return Promise.resolve(new Response(null, { status: 201 }));
      }
      return Promise.resolve(new Response('[]', { status: 200 }));
    });
    vi.stubGlobal('fetch', fetchMock);

    await syncSupabaseOnStartup(db);

    const postCalls = fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST');
    expect(postCalls.length).toBe(1);
    expect(postCalls[0][0]).toContain('/rest/v1/words?on_conflict=id');
  });
});
