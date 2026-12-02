# VYTRIA Security Lab (free-tier project)

This lab uses the existing Supabase project `supabase-cobalt-forest` (project ref: `vvwsumbndjzteeneqngc`). It is deliberately separate from the production project.

## Safety boundaries
- Synthetic test data only; never copy production rows, user data, tokens, or secrets.
- Never deploy production Edge Functions from this lab.
- Never merge lab migrations into production automatically.
- Production T55 and the primary Supabase project remain untouched.
- This is a focused community-security test schema, not a full clone of the VYTRIA production database.

## Applied lab migrations
1. `vytria_security_lab_baseline` — minimal synthetic tables.
2. `vytria_security_hardening_test` — rate-limit storage/RPCs, lockout RPC, unique indexes, and thesis ownership policy.
3. `vytria_lab_community_schema_alignment` — adds only the community account/profile fields required by the `smart-api` code path. This copied schema definitions only; no production records or secrets were copied.

## Reproduce
Apply `001-baseline.sql`, then `supabase/migrations/20261202120000_security_hardening.sql`, then `002-community-schema-alignment.sql`. Run `003-smoke-tests.sql` inside a transaction; it rolls back test records.

## Current validation
- All three lab migrations applied successfully.
- Schema check: accounts 23 columns; posts 10; follows 4; reports 5.
- Functional SQL smoke test passed: lockout at five failures, rate limit allows first two and blocks third, duplicate follows/reports rejected, anonymous role denied rate-limit table/function access, service_role allowed RPC execution.
- Smoke test transaction rolled back; verification confirmed zero accounts, posts, follows, and reports persisted.

These are database-level tests only. They do not certify the Edge Functions, frontend, authentication flows, browser security, or production readiness.
