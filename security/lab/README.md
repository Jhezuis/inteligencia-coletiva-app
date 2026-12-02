# VYTRIA Security Lab (free-tier project)

This lab uses the existing empty Supabase project `supabase-cobalt-forest` (project ref: `vvwsumbndjzteeneqngc`). It is deliberately separate from the production project.

## Safety boundaries
- Synthetic test data only; never copy production rows, user data, tokens, or secrets.
- Never deploy production Edge Functions from this lab.
- Never merge lab migrations into production automatically.
- Production T55 and the primary Supabase project remain untouched.
- This is a focused security-test schema, not a full clone of the VYTRIA production database.

## Applied lab migrations
1. `vytria_security_lab_baseline` — minimal tables needed to exercise the current security hardening.
2. `vytria_security_hardening_test` — database hardening functions, rate-limit storage, indexes, and thesis ownership policy.

## Reproduce
Apply `001-baseline.sql`, then the existing `supabase/migrations/20261202120000_security_hardening.sql` to a disposable Supabase project. Run `003-smoke-tests.sql` inside a transaction; it rolls back test records.

## Current validation
- Database migrations applied successfully to the lab.
- Metadata checks: 2 unique indexes, 1 thesis ownership policy, 2 security RPCs, and RLS enabled on the rate-limit table.
- Functional SQL smoke test passed: lockout at five failures, rate limit allows first two and blocks third, duplicate follows/reports rejected, anonymous role denied rate-limit table/function access, service_role allowed RPC execution.
- Smoke test transaction rolled back; no test rows retained.

These are database-level tests only. They do not certify the Edge Functions, frontend, authentication flows, browser security, or production readiness.
