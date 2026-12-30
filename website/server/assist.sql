-- Optional sponsored writing only. Run after store.sql. Safe to reapply.
begin;
create table if not exists jhm.assist_usage (
  day date not null,
  caller text not null,
  hits integer not null check (hits > 0),
  primary key (day, caller)
);

-- Reserve the network and site slots together, across all server instances.
-- A refusal consumes neither. Only the server chooses the limits and caller.
create or replace function jhm.admit_assist(p_caller text, p_individual integer, p_total integer)
returns boolean language plpgsql set search_path = '' as $$
declare
  today date := (now() at time zone 'UTC')::date;
begin
  if p_caller is null or p_caller !~ '^[A-Za-z0-9_-]{43}$'
    or p_individual is null or p_individual not between 1 and 50
    or p_total is null or p_total not between 1 and 1000 then return false; end if;

  perform pg_advisory_xact_lock(7240103);
  delete from jhm.assist_usage where day < today;
  if exists (select 1 from jhm.assist_usage where day = today and
     ((caller = 'total' and hits >= p_total) or (caller = p_caller and hits >= p_individual)))
    then return false; end if;

  insert into jhm.assist_usage as used (day, caller, hits)
    values (today, 'total', 1), (today, p_caller, 1)
    on conflict (day, caller) do update set hits = used.hits + 1;
  return true;
end $$;
commit;
