-- HeardRight schema. Run once in the Supabase SQL editor (or with `supabase db push`).
-- Audio is never stored. Text lives for 30 days after the last activity.

-- ------------------------------------------------------------------ tables

create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  consent_research boolean not null default false,
  ip_hash text not null,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index sessions_last_seen_idx on public.sessions (last_seen_at);

create table public.questions (
  id text primary key,
  text text not null,
  category text not null,
  key_terms text[] not null default '{}',
  active boolean not null default true
);

create table public.attempts (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions (id) on delete cascade,
  question_id text not null references public.questions (id),
  parent_attempt_id uuid references public.attempts (id) on delete set null,
  status text not null check (status in ('transcribed', 'corrected', 'grading', 'graded')),
  audio_seconds numeric(6, 2) not null check (audio_seconds between 0 and 120),
  flags text[] not null default '{}',
  user_terms jsonb not null default '[]',
  grader_model text,
  idempotency_key text,
  transcribe_ms integer,
  grading_started_at timestamptz,
  created_at timestamptz not null default now(),
  unique (session_id, idempotency_key)
);
create index attempts_session_idx on public.attempts (session_id);
create index attempts_parent_idx on public.attempts (parent_attempt_id);

create table public.transcripts (
  attempt_id uuid not null references public.attempts (id) on delete cascade,
  source text not null check (source in ('engine_a', 'engine_b', 'web_speech', 'corrected')),
  text text not null,
  words jsonb not null default '[]',
  latency_ms integer,
  primary key (attempt_id, source)
);

create table public.alignments (
  attempt_id uuid not null references public.attempts (id) on delete cascade,
  source text not null check (source in ('engine_a', 'engine_b', 'web_speech')),
  wer double precision not null,
  s integer not null,
  d integer not null,
  i integer not null,
  n integer not null,
  ops jsonb not null,
  missed_terms jsonb not null default '[]',
  rule_version text not null,
  primary key (attempt_id, source)
);

create table public.grades (
  attempt_id uuid not null references public.attempts (id) on delete cascade,
  version text not null check (version in ('true', 'heard')),
  run smallint not null,
  seed integer not null,
  model text not null,
  scores jsonb not null,
  total smallint not null check (total between 0 and 10),
  prompt_version text not null,
  primary key (attempt_id, version, run)
);

create table public.results (
  attempt_id uuid primary key references public.attempts (id) on delete cascade,
  median_true double precision not null,
  median_heard double precision not null,
  gap double precision not null,
  verdict text not null check (verdict in ('meaningful', 'not_meaningful', 'reversed')),
  tips jsonb not null,
  rule_versions jsonb not null,
  report jsonb not null,
  grade_ms integer,
  created_at timestamptz not null default now()
);

create table public.usage_daily (
  day date not null,
  provider text not null,
  metric text not null,
  used double precision not null default 0,
  primary key (day, provider, metric)
);

create table public.rate_limits (
  key text not null,
  window_start timestamptz not null,
  count integer not null default 0,
  primary key (key, window_start)
);
create index rate_limits_window_idx on public.rate_limits (window_start);

create table public.grader_cache (
  key text primary key,
  scores jsonb not null,
  created_at timestamptz not null default now()
);
create index grader_cache_created_idx on public.grader_cache (created_at);

-- ------------------------------------------------------------------ access
-- RLS on with no policies: only the server's service role key can read or write.
-- The browser never talks to the database.

alter table public.sessions enable row level security;
alter table public.questions enable row level security;
alter table public.attempts enable row level security;
alter table public.transcripts enable row level security;
alter table public.alignments enable row level security;
alter table public.grades enable row level security;
alter table public.results enable row level security;
alter table public.usage_daily enable row level security;
alter table public.rate_limits enable row level security;
alter table public.grader_cache enable row level security;

revoke all on
  public.sessions, public.questions, public.attempts, public.transcripts, public.alignments,
  public.grades, public.results, public.usage_daily, public.rate_limits, public.grader_cache
from anon, authenticated;

-- ------------------------------------------------------------------ functions

-- Atomic counter for rate limits; returns the count after this hit.
create or replace function public.hr_hit_rate_limit(p_key text, p_window_start timestamptz)
returns integer
language sql
set search_path = ''
as $$
  insert into public.rate_limits as r (key, window_start, count)
  values (p_key, p_window_start, 1)
  on conflict (key, window_start) do update set count = r.count + 1
  returning r.count;
$$;

-- Adds to today's usage for one provider metric (requests, audio_seconds, neurons, tokens).
create or replace function public.hr_add_usage(p_day date, p_provider text, p_metric text, p_amount double precision)
returns void
language sql
set search_path = ''
as $$
  insert into public.usage_daily as u (day, provider, metric, used)
  values (p_day, p_provider, p_metric, p_amount)
  on conflict (day, provider, metric) do update set used = u.used + excluded.used;
$$;

-- Daily retention job (called by the Vercel cron route).
create or replace function public.hr_cleanup()
returns void
language sql
set search_path = ''
as $$
  delete from public.sessions where last_seen_at < now() - interval '30 days';
  delete from public.usage_daily where day < current_date - 90;
  delete from public.rate_limits where window_start < now() - interval '2 days';
  delete from public.grader_cache where created_at < now() - interval '7 days';
$$;

revoke execute on function
  public.hr_hit_rate_limit(text, timestamptz),
  public.hr_add_usage(date, text, text, double precision),
  public.hr_cleanup()
from public, anon, authenticated;
grant execute on function
  public.hr_hit_rate_limit(text, timestamptz),
  public.hr_add_usage(date, text, text, double precision),
  public.hr_cleanup()
to service_role;

-- ------------------------------------------------------------------ research export
-- Aggregate test metrics: consenting sessions only, no transcript text.
-- Filter on counts_in_metrics to leave out attempts whose rewrite the user confirmed.
-- Export as CSV from the SQL editor: select * from public.research_metrics;

create view public.research_metrics with (security_invoker = true) as
select
  a.id as attempt_id,
  a.parent_attempt_id,
  a.question_id,
  a.created_at,
  a.audio_seconds,
  a.flags,
  a.grader_model,
  not ('rewrite_confirmed' = any (a.flags)) as counts_in_metrics,
  ('rewrite_suspected' = any (a.flags)) as rewrite_suspected,
  wa.wer as wer_engine_a,
  wb.wer as wer_engine_b,
  ws.wer as wer_web_speech,
  r.median_true,
  r.median_heard,
  r.gap,
  r.verdict,
  a.transcribe_ms,
  r.grade_ms,
  a.transcribe_ms + r.grade_ms as machine_ms
from public.attempts a
join public.sessions s on s.id = a.session_id and s.consent_research
left join public.alignments wa on wa.attempt_id = a.id and wa.source = 'engine_a'
left join public.alignments wb on wb.attempt_id = a.id and wb.source = 'engine_b'
left join public.alignments ws on ws.attempt_id = a.id and ws.source = 'web_speech'
left join public.results r on r.attempt_id = a.id;

revoke all on public.research_metrics from anon, authenticated;

-- ------------------------------------------------------------------ seed: question bank
-- Must match src/lib/questions.ts (tests/schema.test.ts checks this).

insert into public.questions (id, text, category, key_terms) values
  ('q1', 'Tell me about yourself and what you are looking for in your next role.', 'introduction', array['experience', 'background', 'skills', 'goal']),
  ('q2', 'Describe a challenging project you worked on. What was your role, and what was the result?', 'behavioral', array['project', 'challenge', 'role', 'result', 'deadline']),
  ('q3', 'Tell me about a time you disagreed with a teammate. How did you handle it?', 'teamwork', array['teammate', 'disagreement', 'feedback', 'compromise', 'outcome']),
  ('q4', 'Describe a mistake you made at work or in school, and what you learned from it.', 'growth', array['mistake', 'responsibility', 'lesson', 'improve']),
  ('q5', 'What is your greatest strength, and how has it helped you deliver results?', 'strengths', array['strength', 'example', 'impact', 'result']),
  ('q6', 'Give an example of a time you took the lead on something without being asked.', 'leadership', array['initiative', 'lead', 'stakeholders', 'result']),
  ('q7', 'How do you prioritize your work when you have several deadlines at the same time?', 'time management', array['prioritize', 'deadline', 'schedule', 'communicate']),
  ('q8', 'Why do you want to work at this company, and where do you see yourself in three years?', 'motivation', array['company', 'mission', 'growth', 'career'])
on conflict (id) do update
  set text = excluded.text, category = excluded.category, key_terms = excluded.key_terms, active = true;
