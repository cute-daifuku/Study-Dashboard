-- Run this once in the Supabase SQL Editor (Project > SQL Editor > New query).
-- Stores each user's dashboard state (subjects, logs, reviewList) as a single JSONB blob,
-- keyed by their auth user id, so any device signed in to the same account sees the same data.

create table if not exists public.study_data (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.study_data enable row level security;

create policy "Users can view their own data"
  on public.study_data for select
  using (auth.uid() = user_id);

create policy "Users can insert their own data"
  on public.study_data for insert
  with check (auth.uid() = user_id);

create policy "Users can update their own data"
  on public.study_data for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
