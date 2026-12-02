-- Minimal synthetic schema for VYTRIA security hardening tests.
-- Do not apply to production.

create table public.theses (
  title text not null,
  description text,
  status text not null default 'draft',
  created_by uuid,
  updated_at timestamptz not null default now(),
  response text
);
alter table public.theses enable row level security;

create table public.ic_community_accounts (
  id uuid primary key default gen_random_uuid(),
  failed_attempts integer not null default 0 check (failed_attempts >= 0),
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.ic_community_accounts enable row level security;

create table public.ic_community_posts (
  id uuid primary key default gen_random_uuid(),
  session_id text not null check (char_length(session_id) between 16 and 128),
  author_name text not null default 'Visitante',
  post_type text not null default 'idea',
  title text,
  body text,
  status text not null default 'published',
  report_count integer not null default 0 check (report_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.ic_community_posts enable row level security;

create table public.ic_community_follows (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.ic_community_posts(id) on delete cascade,
  session_id text not null check (char_length(session_id) between 16 and 128),
  created_at timestamptz not null default now()
);
alter table public.ic_community_follows enable row level security;

create table public.ic_community_reports (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.ic_community_posts(id) on delete cascade,
  reporter_session_id text not null check (char_length(reporter_session_id) between 16 and 128),
  reason text not null check (char_length(reason) between 3 and 300),
  created_at timestamptz not null default now()
);
alter table public.ic_community_reports enable row level security;
