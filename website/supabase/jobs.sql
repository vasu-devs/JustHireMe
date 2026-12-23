-- Apply once to a Supabase project with email OTP enabled.
-- No table is exposed via the Data API. Only the scoped functions below are callable.
begin;
create schema hiring;
revoke all on schema hiring from public, anon, authenticated;

create table hiring.jobs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users on delete cascade,
  company text not null check (char_length(trim(company)) between 1 and 100),
  title text not null check (char_length(trim(title)) between 1 and 120),
  location text not null check (char_length(trim(location)) between 1 and 120),
  workplace text not null check (workplace in ('Remote','Hybrid','On-site')),
  commitment text not null check (commitment in ('Full-time','Part-time','Contract','Internship','Temporary','Other')),
  pay text not null check (char_length(pay) <= 100),
  description text not null check (char_length(trim(description)) between 20 and 8000),
  posted timestamptz not null default now(),
  is_open boolean not null default true
);
create index on hiring.jobs (owner_id, posted desc);
create index on hiring.jobs (posted desc) where is_open;

create table hiring.saved (
  candidate uuid references auth.users on delete cascade,
  job uuid references hiring.jobs on delete cascade,
  primary key (candidate, job)
);
create table hiring.applications (
  id uuid primary key default gen_random_uuid(),
  job uuid not null references hiring.jobs on delete cascade,
  candidate uuid not null references auth.users on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 100),
  email text not null check (email <> ''),
  note text not null check (char_length(trim(note)) between 10 and 4000),
  stage text not null default 'Applied' check (stage in ('Applied','Reviewing','Interview','Offer','Declined')),
  submitted timestamptz not null default now(),
  unique (candidate, job)
);
create index on hiring.applications (job, submitted desc);

-- Save only filter values, never job or application data. Re-run against
-- current listings when opened, so relative dates stay relative.
create table hiring.searches (
  candidate uuid references auth.users on delete cascade,
  criteria jsonb not null,
  created timestamptz default now() not null,
  primary key (candidate, criteria)
);

create function public.notebook_searches()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(criteria order by created desc), '[]'::jsonb)
  from hiring.searches where candidate = auth.uid();
$$;

revoke all on function public.notebook_searches from public, anon;
grant execute on function public.notebook_searches to authenticated;

create function public.notebook_post(company text, title text, location text, workplace text,
                                     commitment text, pay text, description text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  new_job uuid;
begin
  if not exists (select from auth.users where id = auth.uid() and email_confirmed_at is not null)
    then raise exception 'Verify your email first'; end if;
  insert into hiring.jobs (owner_id, company, title, location, workplace, commitment, pay, description)
  values (auth.uid(), trim(company), trim(title), trim(location), workplace, commitment, trim(pay), trim(description))
  returning id into new_job;
  return new_job;
end;
$$;

create function public.notebook_open(job_id uuid, accepting boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update hiring.jobs set is_open = accepting where id = job_id and owner_id = auth.uid();
  if not found then raise exception 'Role unavailable'; end if;
end;
$$;

create function public.notebook_save(job_id uuid, keep boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if keep then
    perform 1 from hiring.jobs where id = job_id and is_open and owner_id <> auth.uid() for share;
    if not found then raise exception 'Role unavailable'; end if;
    insert into hiring.saved values (auth.uid(), job_id) on conflict do nothing;
  else
    delete from hiring.saved where job = job_id and candidate = auth.uid();
  end if;
end;
$$;

create function public.notebook_withdraw(job_id uuid)
returns void language sql security definer set search_path = '' as $$
  delete from hiring.applications where job = job_id and candidate = auth.uid();
$$;

create function public.notebook_stage(application_id uuid, new_stage text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update hiring.applications a set stage = new_stage from hiring.jobs j
    where a.id = application_id and j.id = a.job and j.owner_id = auth.uid();
  if not found then raise exception 'Application unavailable'; end if;
end;
$$;

-- Begin service upgrade
-- This block also runs on an existing notebook with saved searches.
create table hiring.profiles (
  candidate uuid primary key references auth.users on delete cascade,
  full_name text not null check (char_length(trim(full_name)) between 1 and 100),
  goal text not null check (char_length(goal) <= 120),
  region text not null check (char_length(region) <= 120),
  workplace text not null check (workplace in ('','Remote','Hybrid','On-site')),
  skills text not null check (char_length(skills) <= 500 and cardinality(string_to_array(skills, ',')) <= 20),
  introduction text not null check (char_length(introduction) <= 1800),
  portfolio text not null check (char_length(portfolio) <= 500 and (portfolio = '' or portfolio ~ '^https://[^[:space:]]+$'))
);
alter table hiring.jobs add column revision integer not null default 1;
create table hiring.drafts (
  candidate uuid references auth.users on delete cascade,
  job uuid references hiring.jobs on delete cascade,
  full_name text not null check (char_length(full_name) <= 100),
  message text not null check (char_length(message) <= 4000),
  revision integer not null,
  updated timestamptz not null default now(),
  primary key (candidate, job)
);
create index on hiring.drafts (job);

create function public.notebook_profile()
returns jsonb language sql stable security definer set search_path = '' as $$
  select to_jsonb(p) - 'candidate' from hiring.profiles p where candidate = auth.uid();
$$;

create function public.notebook_setprofile(full_name text, goal text, region text, workplace text,
  skills text, introduction text, portfolio text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into hiring.profiles values (auth.uid(),trim(full_name),trim(goal),trim(region),workplace,
    trim(skills),trim(introduction),trim(portfolio))
  on conflict (candidate) do update set full_name = excluded.full_name, goal = excluded.goal,
    region = excluded.region, workplace = excluded.workplace, skills = excluded.skills,
    introduction = excluded.introduction, portfolio = excluded.portfolio;
end;
$$;

create function public.notebook_clearprofile()
returns void language sql security definer set search_path = '' as $$
  delete from hiring.profiles where candidate = auth.uid();
$$;

-- Match explicit preferences only. Do not infer qualifications from the letter.
create function hiring.matches(p hiring.profiles, j hiring.jobs)
returns text[] language sql immutable strict set search_path = '' as $$
  select array_remove(array[
    case when p.goal <> '' and strpos(lower(j.title),lower(p.goal)) > 0 then p.goal end,
    case when p.region <> '' and strpos(lower(j.location),lower(p.region)) > 0 then p.region end,
    case when p.workplace = j.workplace then p.workplace end
  ],null) || array(
    select min(trim(skill)) from unnest(string_to_array(p.skills,',')) as t(skill)
    where trim(skill) <> '' and strpos(lower(j.title || ' ' || j.description),lower(trim(skill))) > 0
    group by lower(trim(skill)) order by lower(trim(skill))
  );
$$;

create function public.notebook_draft(job_id uuid, full_name text, message text, expected_revision integer)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from hiring.jobs where id = job_id and is_open and owner_id <> auth.uid()
    and revision = expected_revision for update;
  if not found or exists(select from hiring.applications where candidate = auth.uid() and job = job_id)
    then raise exception 'Role unavailable'; end if;
  insert into hiring.drafts(candidate,job,full_name,message,revision)
    values(auth.uid(),job_id,full_name,message,expected_revision)
  on conflict (candidate,job) do update set full_name = excluded.full_name,
    message = excluded.message, revision = excluded.revision, updated = now();
end;
$$;

create function public.notebook_discard(job_id uuid)
returns void language sql security definer set search_path = '' as $$
  delete from hiring.drafts where candidate = auth.uid() and job = job_id;
$$;

-- A published update must never change the position someone has applied to.
create function public.notebook_edit(job_id uuid, expected_revision integer, company text, title text,
  location text, workplace text, commitment text, pay text, description text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from hiring.jobs where id = job_id and owner_id = auth.uid() and revision = expected_revision for update;
  if not found or exists(select from hiring.applications where job = job_id)
    then raise exception 'Role unavailable'; end if;
  update hiring.jobs set company = trim(notebook_edit.company), title = trim(notebook_edit.title),
    location = trim(notebook_edit.location), workplace = notebook_edit.workplace,
    commitment = notebook_edit.commitment, pay = trim(notebook_edit.pay),
    description = trim(notebook_edit.description), revision = revision + 1
  where id = job_id;
end;
$$;

drop function if exists public.notebook_jobs(text,text,text,integer,text,text,boolean,integer,boolean);
drop function if exists public.notebook_pin(boolean,text,text,text,text,integer,boolean,boolean);
drop function if exists public.notebook_apply(uuid,text,text);
drop function if exists public.notebook_applicants(uuid,integer);

-- Closed jobs stay in the candidate's history. Never include another user's
-- bookmarks, application or contact details in the public job response.
create or replace function public.notebook_jobs(view_name text, search_text text, work_filter text, page_start integer,
  region text default '', job_type text default '', with_pay boolean default false,
  posted_days integer default 0, oldest_first boolean default false,
  best_match boolean default false, stage_filter text default '')
returns setof jsonb language sql stable security definer set search_path = '' as $$
  select (to_jsonb(j) - 'owner_id') || jsonb_build_object(
    'total', count(*) over (),
    'mine', coalesce(j.owner_id = auth.uid(), false),
    'saved', s.job is not null, 'stage', a.stage, 'submitted', a.submitted,
    'my_note', a.note, 'draft', to_jsonb(d) - 'candidate' - 'job',
    'matches', case when best_match then hiring.matches(p,j) end,
    'applicants', case when j.owner_id = auth.uid() then
      (select count(*) from hiring.applications x where x.job = j.id) end
  )
  from hiring.jobs j
  left join hiring.saved s on s.job = j.id and s.candidate = auth.uid()
  left join hiring.applications a on a.job = j.id and a.candidate = auth.uid()
  left join hiring.drafts d on d.job = j.id and d.candidate = auth.uid()
  left join hiring.profiles p on best_match and p.candidate = auth.uid()
  where case view_name
    when 'find' then j.is_open
    when 'saved' then s.job is not null
    when 'applications' then case when stage_filter = 'Draft' then d.job is not null
        else a.job is not null and (stage_filter = '' or stage_filter = a.stage) end
    when 'hiring' then j.owner_id = auth.uid()
    else false end
    and (work_filter = '' or work_filter = j.workplace)
    and (job_type = '' or job_type = j.commitment)
    and (not with_pay or trim(j.pay) <> '')
    and (posted_days = 0 or j.posted >= now() - make_interval(days => least(posted_days, 365)))
    and strpos(lower(j.location), lower(trim(notebook_jobs.region))) > 0
    -- Require every term, in any order. Punctuation in C++, C# and % is literal.
    and char_length(search_text) <= 120
    and (search_text = '' or not exists (
      select from regexp_split_to_table(lower(left(search_text, 120)), '[[:space:]]+') as terms(term)
      where strpos(lower(concat_ws(' ', j.title, j.company, j.location,
        j.workplace, j.commitment, j.description)), term) = 0
    ))
  order by
    case when best_match then cardinality(hiring.matches(p,j)) end desc,
    case when oldest_first then (case when view_name = 'applications' then coalesce(a.submitted,d.updated) else j.posted end) end asc,
    case when view_name = 'applications' then coalesce(a.submitted,d.updated) else j.posted end desc, j.id
  limit 21 offset greatest(0, page_start);
$$;

create function public.notebook_pin(keep boolean, search_text text, region text, work_filter text,
  job_type text, posted_days integer, with_pay boolean, oldest_first boolean, best_match boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare
  filters jsonb := jsonb_build_object(
    'search_text', trim(search_text), 'region', trim(region), 'work_filter', work_filter,
    'job_type', job_type, 'posted_days', posted_days, 'with_pay', with_pay, 'oldest_first', oldest_first
  );
begin
  if auth.uid() is null or keep is null or jsonb_strip_nulls(filters) <> filters
    or char_length(search_text) > 120 or char_length(region) > 120
    or work_filter not in ('','Remote','Hybrid','On-site')
    or job_type not in ('','Full-time','Part-time','Contract','Internship','Temporary','Other')
    or posted_days not in (0,1,7,30)
    then raise exception 'Invalid search'; end if;
  if best_match then filters := filters || '{"best_match":true}'::jsonb; end if;
  if keep then
    insert into hiring.searches(candidate,criteria) values(auth.uid(),filters) on conflict do nothing;
  else
    delete from hiring.searches where candidate = auth.uid() and criteria = filters;
  end if;
end;
$$;

create function public.notebook_apply(job_id uuid, full_name text, message text, expected_revision integer default 1)
returns void language plpgsql security definer set search_path = '' as $$
begin
  -- Serialize against closing the job, even when the page was open earlier.
  perform 1 from hiring.jobs where id = job_id and is_open and owner_id <> auth.uid() and revision = expected_revision for update;
  if not found then raise exception 'Role unavailable'; end if;
  insert into hiring.applications (job, candidate, name, email, note)
    select job_id, id, trim(full_name), email, trim(message) from auth.users
    where id = auth.uid() and email_confirmed_at is not null;
  if not found then raise exception 'Verify your email first'; end if;
  delete from hiring.drafts where candidate = auth.uid() and job = job_id;
end;
$$;

create function public.notebook_applicants(job_id uuid, page_start integer, stage_filter text default '')
returns setof jsonb language sql stable security definer set search_path = '' as $$
  select to_jsonb(a) - 'candidate' - 'job'
  from hiring.applications a join hiring.jobs j on a.job = j.id
  where j.id = job_id and j.owner_id = auth.uid() and (stage_filter = '' or a.stage = stage_filter)
  order by a.submitted desc, a.id limit 21 offset greatest(0, page_start);
$$;

revoke all on function public.notebook_jobs, public.notebook_post, public.notebook_open, public.notebook_save,
  public.notebook_apply, public.notebook_withdraw, public.notebook_applicants, public.notebook_stage,
  public.notebook_pin, public.notebook_profile, public.notebook_setprofile, public.notebook_clearprofile,
  public.notebook_draft, public.notebook_discard, public.notebook_edit
  from public, anon, authenticated;
grant execute on function public.notebook_jobs to anon;
grant execute on function public.notebook_jobs, public.notebook_post, public.notebook_open, public.notebook_save,
  public.notebook_apply, public.notebook_withdraw, public.notebook_applicants, public.notebook_stage,
  public.notebook_pin, public.notebook_profile, public.notebook_setprofile, public.notebook_clearprofile,
  public.notebook_draft, public.notebook_discard, public.notebook_edit
  to authenticated;
-- End service upgrade
commit;
