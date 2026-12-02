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

commit;
