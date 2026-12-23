-- Run on a fresh, disposable PostgreSQL database, never a Supabase project.
-- The auth shim supplies the same per-request uid for policy tests.
\set ON_ERROR_STOP on
create role anon;
create role authenticated;
create schema auth;
create table auth.users(id uuid primary key, email text, email_confirmed_at timestamptz default now());
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('test.uid',true),'')::uuid
$$;
insert into auth.users(id, email)
select ('00000000-0000-0000-0000-00000000000'||i)::uuid, 'user'||i||'@example.org'
from generate_series(1,4) i;
\ir ../supabase/jobs.sql

begin;
set local role anon;
do $$
begin
  assert not has_function_privilege(current_user,'public.notebook_apply(uuid,text,text,integer)','execute');
  assert not has_function_privilege(current_user,'public.notebook_searches()','execute');
  assert not has_function_privilege(current_user,'public.notebook_pin(boolean,text,text,text,text,integer,boolean,boolean,boolean)','execute');
  assert not has_schema_privilege(current_user,'hiring','usage');
  assert (select count(*) from public.notebook_jobs('find','','',0)) = 0;
end $$;
set local role authenticated;
do $$
declare
  owner_uid text := '00000000-0000-0000-0000-000000000001';
  candidate_uid text := '00000000-0000-0000-0000-000000000002';
  stranger_uid text := '00000000-0000-0000-0000-000000000003';
  job uuid;
  app uuid;
  entry jsonb;
begin
  assert not has_schema_privilege(current_user,'hiring','usage');
  perform set_config('test.uid',owner_uid,true);
  job := public.notebook_post('Northstar','Nurse','London','On-site','Full-time','','Provide care for our youngest patients.');
  begin
    perform public.notebook_apply(job,'Owner','I own this listing.');
    raise exception 'Allowed self application' using errcode = 'XX000';
  exception when raise_exception then null; end;
  perform set_config('test.uid',candidate_uid,true);
  perform public.notebook_pin(true,'nurse','London','On-site','Full-time',7,false,true);
  perform public.notebook_pin(true,' nurse ','London','On-site','Full-time',7,false,true);
  assert jsonb_array_length(public.notebook_searches()) = 1;
  assert public.notebook_searches()->0->>'search_text' = 'nurse';
  begin
    perform public.notebook_pin(true,'nurse','London','','',null,false,true);
    raise exception 'Accepted a malformed filter' using errcode = 'XX000';
  exception when raise_exception then null; end;
  perform public.notebook_save(job,true);
  perform public.notebook_save(job,true);
  assert (select count(*) from public.notebook_jobs('saved','LONDON','On-site',0)) = 1;
  assert (select count(*) from public.notebook_jobs('find','','Remote',0)) = 0;
  perform public.notebook_apply(job,'Sam','I work in paediatric nursing.');
  begin
    perform public.notebook_apply(job,'Sam','Duplicate application.');
    raise exception 'Allowed duplicate';
  exception when unique_violation then null; end;

  perform set_config('test.uid',owner_uid,true);
  select * into strict entry from public.notebook_applicants(job,0);
  app := (entry->>'id')::uuid;
  assert entry->>'email' = 'user2@example.org';
  assert not entry ? 'candidate';

  perform set_config('test.uid',stranger_uid,true);
  assert public.notebook_searches() = '[]'::jsonb;
  perform public.notebook_pin(false,'nurse','London','On-site','Full-time',7,false,true);
  assert not exists(select from public.notebook_applicants(job,0));
  assert not exists(select from public.notebook_jobs('saved','','',0));
  assert not exists(select from public.notebook_jobs('hiring','','',0));
  assert not exists(select from public.notebook_jobs('applications','','',0));
  select * into strict entry from public.notebook_jobs('find','','',0);
  assert entry->>'my_note' is null and not entry ? 'owner_id' and entry->>'applicants' is null and entry->>'stage' is null;
  begin
    perform public.notebook_open(job,false);
    raise exception 'Stranger closed job' using errcode = 'XX000';
  exception when raise_exception then null; end;
  begin
    perform public.notebook_stage(app,'Offer');
    raise exception 'Stranger changed status' using errcode = 'XX000';
  exception when raise_exception then null; end;
  perform set_config('test.uid',owner_uid,true);
  perform public.notebook_withdraw(job); -- owner cannot withdraw another account's application
  perform public.notebook_stage(app,'Interview');
  perform public.notebook_open(job,false);
  perform set_config('test.uid',stranger_uid,true);
  assert not exists(select from public.notebook_jobs('find','','',0));
  begin
    perform public.notebook_apply(job,'Late','The listing is closed.');
    raise exception 'Allowed closed application' using errcode = 'XX000';
  exception when raise_exception then null; end;

  perform set_config('test.uid',candidate_uid,true);
  assert jsonb_array_length(public.notebook_searches()) = 1;
  perform public.notebook_pin(false,'nurse','London','On-site','Full-time',7,false,true);
  assert public.notebook_searches() = '[]'::jsonb;
  select * into strict entry from public.notebook_jobs('applications','','',0);
  assert entry->>'stage' = 'Interview' and not (entry->>'is_open')::boolean;
  assert entry->>'my_note' = 'I work in paediatric nursing.';
  perform public.notebook_withdraw(job);
  assert not exists(select from public.notebook_jobs('applications','','',0));
  perform public.notebook_save(job,false);
  assert not exists(select from public.notebook_jobs('saved','','',0));
  perform set_config('test.uid',owner_uid,true);
  assert not exists(select from public.notebook_applicants(job,0));
  perform public.notebook_open(job,true);
  assert exists(select from public.notebook_jobs('find','nurse','',0));
end $$;
-- The only role with disclosed pay is behind the first page. A filter
-- applied only to the current browser page would incorrectly hide it.
reset role;
insert into hiring.jobs(owner_id,company,title,location,workplace,commitment,pay,description,posted)
select '00000000-0000-0000-0000-000000000001','Harbour','Archivist '||i,'Bilbao','Hybrid','Contract',
  case when i = 25 then '€45 per hour' else '' end, 'Catalogue local oral histories.', now() - i * interval '1 day'
from generate_series(1,25) i;
set local role anon;
do $$
declare
  entry jsonb;
begin
  select * into strict entry from public.notebook_jobs('find','archivist','Hybrid',0,'bilbao','Contract',true);
  assert entry->>'title' = 'Archivist 25' and entry->>'total' = '1';
  select * into strict entry from public.notebook_jobs('find','  HISTORIES  hybrid archivist 25 Harbour  ','',0);
  assert entry->>'title' = 'Archivist 25' and entry->>'total' = '1';
  assert not exists(select from public.notebook_jobs('find','archivist remote','',0));
  assert not exists(select from public.notebook_jobs('find','%','',0));
  assert not exists(select from public.notebook_jobs('find','','',0,'Bilbao','Full-time'));
  assert not exists(select from public.notebook_jobs('find','','',0,'Bilbao','',true,7));
  assert (select count(*) from public.notebook_jobs('find','','',20,'Bilbao')) = 5;
  select * into entry from public.notebook_jobs('find','','',0,'Bilbao','',false,0,true) limit 1;
  assert entry->>'title' = 'Archivist 25' and entry->>'total' = '25';
end $$;
do $$
begin
  assert not has_function_privilege(current_user,'public.notebook_profile()','execute');
  assert not has_function_privilege(current_user,'public.notebook_draft(uuid,text,text,integer)','execute');
  assert not has_function_privilege(current_user,'public.notebook_edit(uuid,integer,text,text,text,text,text,text,text)','execute');
end $$;
set local role authenticated;
do $$
declare
  employer text := '00000000-0000-0000-0000-000000000001';
  applicant text := '00000000-0000-0000-0000-000000000002';
  stranger text := '00000000-0000-0000-0000-000000000003';
  job uuid;
  row_data jsonb;
begin
  perform set_config('test.uid',applicant,true);
  perform public.notebook_setprofile('Avery','Archivist 25','Bilbao','Hybrid','archives, oral histories','Private text','https://example.org/work');
  assert public.notebook_profile()->>'full_name' = 'Avery';
  select * into row_data from public.notebook_jobs('find','','',0,best_match => true) limit 1;
  assert row_data->>'title' = 'Archivist 25' and jsonb_array_length(row_data->'matches') = 4;
  job := (row_data->>'id')::uuid;
  perform public.notebook_draft(job,'Avery','My private draft',1);
  perform public.notebook_draft(job,'Avery','Revised draft',1);
  select * into strict row_data from public.notebook_jobs('applications','','',0,stage_filter => 'Draft');
  assert row_data->'draft'->>'message' = 'Revised draft';
  perform set_config('test.uid',stranger,true);
  assert public.notebook_profile() is null;
  assert not exists(select from public.notebook_jobs('applications','','',0,stage_filter => 'Draft'));
  perform public.notebook_discard(job);
  begin
    perform public.notebook_edit(job,1,'Fake','Archivist','Bilbao','Hybrid','Contract','','A stranger cannot edit this.');
    raise exception 'Stranger edited listing' using errcode='XX000';
  exception when raise_exception then null; end;
  perform set_config('test.uid',employer,true);
  select * into strict row_data from public.notebook_jobs('hiring','Archivist 25','',0,best_match => true);
  assert row_data->>'draft' is null and row_data->>'matches' is null;
  assert not exists(select from public.notebook_applicants(job,0));
  perform public.notebook_edit(job,1,'Harbour','Archivist 25','Bilbao','Hybrid','Contract','€55 per hour','Catalogue local oral histories.');
  perform set_config('test.uid',applicant,true);
  begin
    perform public.notebook_apply(job,'Avery','Old terms still visible',1);
    raise exception 'Stale application accepted' using errcode='XX000';
  exception when raise_exception then null; end;
  select * into strict row_data from public.notebook_jobs('applications','','',0,stage_filter => 'Draft');
  assert row_data->>'revision' = '2' and row_data->'draft'->>'revision' = '1';
  perform public.notebook_apply(job,'Avery','Ready for review.',2);
  assert not exists(select from public.notebook_jobs('applications','','',0,stage_filter => 'Draft'));
  assert exists(select from public.notebook_jobs('applications','','',0,stage_filter => 'Applied'));
  perform set_config('test.uid',employer,true);
  assert not exists(select from public.notebook_applicants(job,0,'Interview'));
  select * into strict row_data from public.notebook_applicants(job,0,'Applied');
  assert row_data->>'note' = 'Ready for review.' and not row_data ? 'introduction';
  begin
    perform public.notebook_edit(job,2,'Harbour','Archivist','Bilbao','Hybrid','Contract','','Do not replace this listing.');
    raise exception 'Edited a role with an applicant' using errcode='XX000';
  exception when raise_exception then null; end;
  perform set_config('test.uid',applicant,true);
  perform public.notebook_clearprofile();
  assert public.notebook_profile() is null;
end $$;
rollback;
