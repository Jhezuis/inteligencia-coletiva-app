-- Structural alignment for the community Edge Function tests.
-- This is schema-only; never copy production rows or secrets into the lab.
alter table public.ic_community_accounts
  add column username text not null default 'lab-user',
  add column username_normalized text not null default 'lab-user',
  add column pin_salt text not null default 'lab-salt',
  add column pin_hash text not null default 'lab-hash',
  add column auth_token_hash text,
  add column token_expires_at timestamptz,
  add column created_at timestamptz not null default now(),
  add column avatar_path text,
  add column cover_path text,
  add column bio text not null default '',
  add column cover_preset text not null default 'ic',
  add column avatar_preset text not null default 'ic0',
  add column avatar_gender text not null default 'unspecified',
  add column cpf_hash text,
  add column password_upgrade_required boolean not null default true,
  add column display_name text,
  add column phone text,
  add column monthly_income numeric,
  add column profile_avatar_data text;

alter table public.ic_community_posts
  alter column title set not null,
  alter column body set not null;
