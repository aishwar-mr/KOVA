-- KOVA AI backend: roles, submitted data, knowledge base (RAG), company benchmarks, run log.
create extension if not exists vector with schema extensions;

create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  role text not null check (role in ('admin', 'manufacturer', 'operator'))
);

create table public.submissions (
  id bigint generated always as identity primary key,
  kind text not null,                       -- reading, job, approval ...
  payload jsonb not null,
  created_by uuid references auth.users,
  created_at timestamptz not null default now()
);

create table public.knowledge_chunks (
  id text primary key,
  topic text not null,
  kind text not null,                       -- benchmark, method, caveat, recommendation, regulation, faq
  source_title text not null,
  publisher text not null,
  year text,
  url text not null,
  locator text,
  quote text not null,
  summary text not null,
  verified text,
  embedding extensions.vector(768),
  fts tsvector generated always as (to_tsvector('english', topic || ' ' || summary || ' ' || quote)) stored
);
create index on public.knowledge_chunks using gin (fts);
create index on public.knowledge_chunks using hnsw (embedding extensions.vector_cosine_ops);

-- Empty on purpose: the plant's own targets override sample benchmarks once filled in.
create table public.company_benchmarks (
  id bigint generated always as identity primary key,
  process text not null,
  metric text not null,
  value numeric not null,
  unit text not null,
  source text not null,
  created_at timestamptz not null default now()
);

create table public.ai_runs (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users,
  mode text not null check (mode in ('summary', 'ask')),
  facts_hash text,
  question text,
  answer text,
  chunk_ids text[],
  trail jsonb,                              -- every model attempt: provider, ok, ms, error
  rounds int,
  scores jsonb,                             -- reflection scores per round
  flagged boolean not null default false,
  created_at timestamptz not null default now()
);
create index on public.ai_runs (user_id, created_at);
create index on public.ai_runs (mode, facts_hash, created_at);

-- Row level security: the edge function uses the secret key; browsers get only what is listed here.
alter table public.profiles enable row level security;
alter table public.submissions enable row level security;
alter table public.knowledge_chunks enable row level security;
alter table public.company_benchmarks enable row level security;
alter table public.ai_runs enable row level security;

create policy "own profile" on public.profiles for select to authenticated using (id = auth.uid());
create policy "read knowledge" on public.knowledge_chunks for select to authenticated using (true);
create policy "read benchmarks" on public.company_benchmarks for select to authenticated using (true);
create policy "own submissions" on public.submissions for select to authenticated using (created_by = auth.uid());
create policy "own runs" on public.ai_runs for select to authenticated using (user_id = auth.uid());
-- no insert/update/delete policies: all writes go through the edge function.

create or replace function public.match_chunks(query_embedding extensions.vector(768), match_count int default 6)
returns table (id text, similarity float)
language sql stable set search_path = public, extensions as $$
  select id, 1 - (embedding <=> query_embedding) as similarity
  from knowledge_chunks where embedding is not null
  order by embedding <=> query_embedding limit match_count
$$;

create or replace function public.search_chunks_text(q text, match_count int default 6)
returns table (id text, rank real)
language sql stable set search_path = public as $$
  select id, ts_rank(fts, websearch_to_tsquery('english', q)) as rank
  from knowledge_chunks where fts @@ websearch_to_tsquery('english', q)
  order by rank desc limit match_count
$$;

revoke execute on function public.match_chunks from public, anon, authenticated;
revoke execute on function public.search_chunks_text from public, anon, authenticated;

-- Roles for the three demo accounts (accounts are created in the dashboard).
insert into public.profiles (id, role)
select id, case split_part(email, '@', 1) when 'priya' then 'admin' when 'meera' then 'manufacturer' else 'operator' end
from auth.users where email like '%@sampleplant.example'
on conflict (id) do nothing;
