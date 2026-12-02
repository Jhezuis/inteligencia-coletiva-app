-- VYTRIA security hardening (prepared only; do not apply to production without review).
-- Adds database-level uniqueness for account-scoped community actions and
-- binds authenticated thesis inserts to the caller's Supabase Auth identity.

begin;

-- A client must never be able to create a thesis anonymously.
revoke insert on table public.theses from anon;

drop policy if exists inserir_teses_autenticados on public.theses;
create policy inserir_teses_autenticados
  on public.theses
  for insert
  to authenticated
  with check (created_by = (select auth.uid()));

-- Prevent duplicate follows/reports even when two requests race concurrently.
-- A read-only audit on 2026-12-02 found no duplicate key groups in either table.
create unique index if not exists ic_community_follows_post_session_uidx
  on public.ic_community_follows (post_id, session_id);

create unique index if not exists ic_community_reports_post_reporter_uidx
  on public.ic_community_reports (post_id, reporter_session_id);


-- Serialize failed-password counters in the database so concurrent requests
-- cannot overwrite one another's increments.
create or replace function public.vytria_increment_community_failed_attempts(p_account_id uuid)
returns table (failed_attempts integer, locked_until timestamptz)
language sql
security definer
set search_path = pg_catalog, public
as $function$
  update public.ic_community_accounts as a
  set failed_attempts = a.failed_attempts + 1,
      locked_until = case
        when a.failed_attempts + 1 >= 5 then clock_timestamp() + interval '15 minutes'
        else null
      end,
      updated_at = clock_timestamp()
  where a.id = p_account_id
  returning a.failed_attempts, a.locked_until;
$function$;

revoke all on function public.vytria_increment_community_failed_attempts(uuid) from public;
revoke all on function public.vytria_increment_community_failed_attempts(uuid) from anon, authenticated;
grant execute on function public.vytria_increment_community_failed_attempts(uuid) to service_role;


-- Private, atomic rate-limit buckets. No browser role receives table access.
create table if not exists public.ic_security_rate_limits (
  bucket text primary key,
  window_started_at timestamptz not null,
  hits integer not null default 0 check (hits >= 0),
  updated_at timestamptz not null default clock_timestamp()
);

alter table public.ic_security_rate_limits enable row level security;
revoke all on table public.ic_security_rate_limits from public, anon, authenticated;
grant select, insert, update, delete on table public.ic_security_rate_limits to service_role;

create or replace function public.vytria_consume_rate_limit(
  p_bucket text,
  p_limit integer,
  p_window_seconds integer
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
  v_hits integer;
  v_now timestamptz := clock_timestamp();
begin
  if p_bucket is null or length(p_bucket) < 3 or length(p_bucket) > 200
     or p_limit is null or p_limit < 1 or p_limit > 10000
     or p_window_seconds is null or p_window_seconds < 1 or p_window_seconds > 2592000 then
    raise exception 'Invalid rate-limit parameters';
  end if;

  insert into public.ic_security_rate_limits as current_bucket
    (bucket, window_started_at, hits, updated_at)
  values (p_bucket, v_now, 1, v_now)
  on conflict (bucket) do update
    set window_started_at = case
          when current_bucket.window_started_at + make_interval(secs => p_window_seconds) <= v_now
            then v_now
          else current_bucket.window_started_at
        end,
        hits = case
          when current_bucket.window_started_at + make_interval(secs => p_window_seconds) <= v_now
            then 1
          else current_bucket.hits + 1
        end,
        updated_at = v_now
  returning hits into v_hits;

  return v_hits <= p_limit;
end;
$function$;

revoke all on function public.vytria_consume_rate_limit(text, integer, integer) from public;
revoke all on function public.vytria_consume_rate_limit(text, integer, integer) from anon, authenticated;
grant execute on function public.vytria_consume_rate_limit(text, integer, integer) to service_role;

commit;
