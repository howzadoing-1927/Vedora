-- Curiosity Test (/curiosity-test) responses table for the Vedora Supabase project.
-- Run once in Supabase → SQL Editor (or psql via the session pooler). Idempotent.

create extension if not exists pgcrypto;

create table if not exists public.curiosity_test_responses (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  school text check (school is null or char_length(school) <= 160),
  phone text check (phone is null or char_length(phone) <= 20),
  answers jsonb,
  score int check (score between 0 and 6)
);

-- Score is recomputed on the server from the submitted answers, so a client cannot fake it.
create or replace function public.curiosity_test_score()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  key jsonb := '{"q1":"B","q2":"A","q3":"C","q4":"A","q5":"B","q6":"B"}';
  k text;
  s int := 0;
begin
  if new.answers is not null and jsonb_typeof(new.answers) = 'object' then
    for k in select jsonb_object_keys(key) loop
      if new.answers ->> k = key ->> k then s := s + 1; end if;
    end loop;
  end if;
  new.score := s;
  return new;
end;
$$;

drop trigger if exists curiosity_test_score on public.curiosity_test_responses;
create trigger curiosity_test_score
  before insert or update of answers on public.curiosity_test_responses
  for each row execute function public.curiosity_test_score();

alter table public.curiosity_test_responses enable row level security;

-- Anyone with the public anon key may insert a response; nobody anonymous may read, update or delete.
drop policy if exists "anon can insert curiosity responses" on public.curiosity_test_responses;
create policy "anon can insert curiosity responses"
  on public.curiosity_test_responses
  for insert
  to anon
  with check (true);

revoke all on public.curiosity_test_responses from anon;
grant insert on public.curiosity_test_responses to anon;

-- View responses (run as postgres / in the SQL editor):
-- select created_at at time zone 'Asia/Kolkata' as submitted_ist, name, school, phone, score, answers
-- from public.curiosity_test_responses order by created_at desc;
