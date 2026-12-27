-- Supabase PostgreSQL Schema for English Extension
-- Run this script in Supabase Dashboard -> SQL Editor -> New Query

-- 1. Vocabulary Words
create table if not exists public.words (
  id text primary key,
  word text not null,
  phonetic text default '',
  meaning text not null,
  example text default '',
  tags text[] not null default '{}',
  created_at timestamptz not null default now(),
  review_level integer not null default 0,
  next_review timestamptz not null default now(),
  wrong_count integer not null default 0,
  status text not null default 'new',
  description text default '',
  context_sentence text default '',
  source_url text default '',
  source_title text default ''
);

create index if not exists idx_words_next_review on public.words (next_review);
create index if not exists idx_words_status on public.words (status);

-- 2. Grammar Notes
create table if not exists public.grammar_notes (
  id text primary key,
  title text not null,
  content text not null default '',
  example text not null default '',
  tags text[] not null default '{}',
  review_level integer not null default 0,
  next_review timestamptz not null default now(),
  created_at timestamptz not null default now(),
  formula text,
  explanation text,
  notes text,
  examples_list jsonb,
  exercises jsonb,
  quiz_mistake_ids text[],
  quiz_attempts integer,
  quiz_correct integer,
  last_practiced_at timestamptz
);

create index if not exists idx_grammar_notes_created_at on public.grammar_notes (created_at);

-- 3. Review History
create table if not exists public.review_history (
  id text primary key,
  word_id text not null,
  score text not null,
  reviewed_at timestamptz not null default now()
);

create index if not exists idx_review_history_word_id on public.review_history (word_id);
create index if not exists idx_review_history_reviewed_at on public.review_history (reviewed_at);

-- 4. Todos
create table if not exists public.todos (
  id text primary key,
  title text not null,
  description text,
  status text not null default 'pending',
  priority text not null default 'medium',
  due_date text,
  reminder_at text,
  reminder_notified boolean not null default false,
  tags text[] not null default '{}',
  created_at text not null,
  completed_at text
);

create index if not exists idx_todos_status on public.todos (status);
create index if not exists idx_todos_created_at on public.todos (created_at);

-- 5. Daily Words
create table if not exists public.daily_words (
  date text primary key,
  word text not null,
  phonetic text not null default '',
  part_of_speech text not null default '',
  vietnamese text not null default '',
  definition text not null default '',
  example text not null default '',
  level text not null default '',
  created_at text not null
);

-- Disable RLS for personal extension usage with Publishable Key (no auth flow required).
-- If you later add Supabase Auth, enable RLS and add per-user policies.
alter table public.words disable row level security;
alter table public.grammar_notes disable row level security;
alter table public.review_history disable row level security;
alter table public.todos disable row level security;
alter table public.daily_words disable row level security;

-- Grant table privileges to anon & authenticated roles (required for Publishable Key access)
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table
  public.words,
  public.grammar_notes,
  public.review_history,
  public.todos,
  public.daily_words
to anon, authenticated;
