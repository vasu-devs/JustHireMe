-- JustHireMe's database. Paste this whole file into the Supabase SQL editor and
-- run it once. Running it again is safe and deletes nothing.
--
-- Only the website's server uses it, with the project's secret key, and only
-- through the functions below. The tables sit in a schema the public API does
-- not expose, and visitors' browsers never talk to Supabase.
begin;

create schema if not exists jhm;
revoke all on schema jhm from public, anon, authenticated;

-- The collection being shown. The list itself is two files in the `jobs` bucket.
create table if not exists jhm.catalog (
  single boolean primary key default true check (single),
  revision uuid not null,
  meta jsonb not null
);
-- One row per public job page, so a page never has to load the whole list.
create table if not exists jhm.pages (
  revision uuid not null,
  id text not null,
  listing text not null,
  primary key (revision, id)
);
-- `leased` is set while a run is working. One attempt per slot, for good.
create table if not exists jhm.runs (
  id bigint generated always as identity primary key,
  slot text not null unique,
  token uuid not null,
  leased timestamptz,
  report jsonb not null
);
create table if not exists jhm.limits (
  key text primary key,
  hits integer not null,
  until timestamptz not null
);
create table if not exists jhm.counters (
  name text primary key,
  total bigint not null
);
-- Salted hashes, never an address or a name.
create table if not exists jhm.visitors (
  key text primary key,
  until timestamptz not null
);
create table if not exists jhm.inbox (
  id uuid primary key,
  box text not null check (box in ('job', 'sponsor', 'test-job', 'test-sponsor')),
  digest text not null,
  fields jsonb not null,
  received timestamptz not null default now(),
  unique (box, digest)
);
create table if not exists public.waitlist_signups (
  id bigint generated always as identity primary key,
  email text not null check (email = lower(email) and char_length(email) between 3 and 200),
  list text not null default 'ios' check (list in ('ios', 'cloud')),
  source text check (char_length(source) <= 64),
  created_at timestamptz not null default now(),
  -- Set when the launch email goes out, so a resend only reaches people not yet emailed.
  notified_at timestamptz,
  unique (email, list)
);
alter table public.waitlist_signups enable row level security;
revoke all on table public.waitlist_signups from anon, authenticated;

insert into storage.buckets (id, name, public) values ('jobs', 'jobs', false) on conflict (id) do nothing;

-- Submissions are kept for 30 days, as the form promises. Test ones for ten minutes.
create or replace function jhm.kept(box text) returns interval language sql immutable set search_path = '' as $$
  select case when box like 'test-%' then interval '10 minutes' else interval '30 days' end;
$$;

-- The nightly collection -----------------------------------------------------

create or replace function public.jhm_catalog() returns jsonb
language sql stable security definer set search_path = '' as $$
  select meta from jhm.catalog;
$$;

create or replace function public.jhm_page(p_revision uuid, p_id text) returns text
language sql stable security definer set search_path = '' as $$
  select listing from jhm.pages where revision = p_revision and id = p_id;
$$;

create or replace function public.jhm_status() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'catalog', (select meta from jhm.catalog),
    'runs', coalesce((select jsonb_agg(report order by id desc)
      from (select id, report from jhm.runs order by id desc limit 30) latest), '[]'::jsonb));
$$;

-- Reserve a run. A second delivery of the same schedule gets a reason, not a run.
create or replace function public.jhm_claim(p_token uuid, p_slot text, p_known uuid, p_report jsonb, p_seconds integer) returns text
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(7240101);
  if exists (select 1 from jhm.runs where leased > now()) then return 'running'; end if;
  if exists (select 1 from jhm.runs where slot = p_slot) then return 'attempted'; end if;
  if (select revision from jhm.catalog) is distinct from p_known then return 'changed'; end if;
  insert into jhm.runs (slot, token, leased, report)
    values (p_slot, p_token, now() + make_interval(secs => p_seconds), p_report);
  -- Once a day is often enough to clear what has expired.
  delete from jhm.runs where id not in (select id from jhm.runs order by id desc limit 30);
  delete from jhm.limits where until < now();
  delete from jhm.visitors where until < now();
  delete from jhm.inbox where received < now() - jhm.kept(box);
  return 'claimed';
end $$;

create or replace function public.jhm_add_pages(p_token uuid, p_revision uuid, p_rows jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from jhm.runs where token = p_token and leased > now()) then return false; end if;
  insert into jhm.pages (revision, id, listing)
    select p_revision, entry->>0, entry->>1 from jsonb_array_elements(p_rows) entry
    on conflict do nothing;
  return true;
end $$;

-- Show the new collection, if this run still holds the lease. The one before it
-- stays, for requests already reading it.
create or replace function public.jhm_publish(p_token uuid, p_meta jsonb, p_report jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  next uuid := (p_meta->>'revision')::uuid;
  prior uuid := (select revision from jhm.catalog);
begin
  update jhm.runs set report = p_report, leased = null where token = p_token and leased > now();
  if not found then return false; end if;
  insert into jhm.catalog (single, revision, meta) values (true, next, p_meta)
    on conflict (single) do update set revision = excluded.revision, meta = excluded.meta;
  delete from jhm.pages where revision <> next and revision is distinct from prior;
  return true;
end $$;

create or replace function public.jhm_fail(p_token uuid, p_report jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update jhm.runs set report = p_report, leased = null where token = p_token and leased is not null;
  return found;
end $$;

-- Forms, the waitlist and counters -------------------------------------------

-- Let someone through only if every limit has room. A refusal uses none of them up.
create or replace function public.jhm_admit(p_keys text[], p_limits integer[], p_seconds integer) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(7240102);
  delete from jhm.limits where key = any(p_keys) and until < now();
  if exists (select 1 from unnest(p_keys, p_limits) as asked(key, most) join jhm.limits used on used.key = asked.key
    where used.hits >= asked.most) then return false; end if;
  insert into jhm.limits as used (key, hits, until)
    select asked, 1, now() + make_interval(secs => p_seconds) from unnest(p_keys) asked
    on conflict (key) do update set hits = used.hits + 1;
  return true;
end $$;

create or replace function public.jhm_submit(p_caller text, p_box text, p_digest text, p_id uuid, p_fields jsonb) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not public.jhm_admit(array['submit:' || p_caller], array[6], 3600) then return 'limited'; end if;
  delete from jhm.inbox where box = p_box and digest = p_digest and received < now() - jhm.kept(box);
  insert into jhm.inbox (id, box, digest, fields) values (p_id, p_box, p_digest, p_fields)
    on conflict (box, digest) do nothing;
  return case when found then 'saved' else 'known' end;
end $$;

create or replace function public.jhm_inbox(p_box text, p_id uuid default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(fields || jsonb_build_object('id', id, 'received', received) order by received desc), '[]'::jsonb)
  from jhm.inbox where box = p_box and (p_id is null or id = p_id) and received > now() - jhm.kept(box);
$$;

create or replace function public.jhm_waiting(p_list text) returns bigint
language sql stable security definer set search_path = '' as $$
  select count(*) from public.waitlist_signups where list = p_list;
$$;

create or replace function public.jhm_join(p_caller text, p_email text, p_list text, p_source text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  added boolean;
begin
  if not public.jhm_admit(array['join:' || p_caller], array[8], 3600) then return jsonb_build_object('limited', true); end if;
  insert into public.waitlist_signups (email, list, source) values (p_email, p_list, p_source)
    on conflict (email, list) do nothing;
  added := found;
  return jsonb_build_object('already', not added, 'count', public.jhm_waiting(p_list));
end $$;

create or replace function public.jhm_totals(p_names text[]) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(name, total), '{}'::jsonb) from jhm.counters where name = any(p_names);
$$;

-- Count each visitor once until `p_seconds` pass, or for ever when it is 0.
create or replace function public.jhm_count(p_name text, p_start bigint, p_visitor text, p_seconds integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  ends timestamptz := case when p_seconds > 0 then now() + make_interval(secs => p_seconds) else 'infinity' end;
  fresh boolean;
begin
  insert into jhm.counters (name, total) values (p_name, p_start) on conflict (name) do nothing;
  insert into jhm.visitors as seen (key, until) values (p_visitor, ends)
    on conflict (key) do update set until = excluded.until where seen.until < now();
  fresh := found;
  if fresh then update jhm.counters set total = total + 1 where name = p_name; end if;
  return jsonb_build_object('counted', fresh, 'total', (select total from jhm.counters where name = p_name));
end $$;

-- Bring over what the old store held, once. Anything counted here since the
-- move is added on top. server/carryover.js explains when this can go.
create or replace function public.jhm_carry(p_counters jsonb, p_waitlist jsonb, p_inbox jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  insert into jhm.counters (name, total) values ('carried-over', 1) on conflict (name) do nothing;
  if not found then return false; end if;
  insert into jhm.counters as held (name, total)
    select entry->>'name', (entry->>'total')::bigint from jsonb_array_elements(p_counters) entry
    on conflict (name) do update set total = excluded.total + held.total
      - (select (entry->>'start')::bigint from jsonb_array_elements(p_counters) entry where entry->>'name' = held.name);
  insert into public.waitlist_signups (email, list, created_at)
    select entry->>'email', entry->>'list', to_timestamp((entry->>'at')::double precision / 1000) from jsonb_array_elements(p_waitlist) entry
    on conflict (email, list) do update set created_at = least(public.waitlist_signups.created_at, excluded.created_at);
  insert into jhm.inbox (id, box, digest, fields, received)
    select (entry->'fields'->>'id')::uuid, entry->>'box', entry->>'digest', entry->'fields', (entry->'fields'->>'received')::timestamptz
    from jsonb_array_elements(p_inbox) entry
    on conflict do nothing;
  return true;
end $$;

-- Supabase lets anyone holding the public key call new functions. Not these.
do $$
declare
  each regprocedure;
begin
  for each in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like 'jhm\_%'
  loop
    execute format('revoke all on function %s from public, anon, authenticated', each);
    execute format('grant execute on function %s to service_role', each);
  end loop;
end $$;

commit;
notify pgrst, 'reload schema';

-- Launch day: everyone on the iPhone list who hasn't been emailed yet.
--   select email from public.waitlist_signups where list = 'ios' and notified_at is null order by created_at;
-- After sending a batch:
--   update public.waitlist_signups set notified_at = now() where list = 'ios' and email = any(:sent_emails);
