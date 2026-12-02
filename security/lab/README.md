# VYTRIA Security Lab (free-tier project)

This lab uses the existing Supabase project `supabase-cobalt-forest` (project ref: `vvwsumbndjzteeneqngc`). It is deliberately separate from the production project.

## Safety boundaries
- Synthetic test data only; never copy production rows, user data, tokens, or secrets.
- Never deploy production Edge Functions from this lab.
- Never merge lab migrations into production automatically.
- The main site is SAVE1. T55 is a version of the preview Worker, not the main site. SAVE1 and its production services remain untouched.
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

## Edge Function deployment
- The branch version of `supabase/functions/smart-api/index.ts` is deployed in this lab as `smart-api-lab` (version 1, ACTIVE, `verify_jwt=false` because the function performs its own account-token validation).
- The function is isolated to this lab project; SAVE1 and the production `smart-api` remain untouched.
- Preview Worker version **V58** (`9c2e7ca8-4146-44d9-820b-bda2af9072d5`) is deployed at 100% traffic on `inteligencia-coletiva-projeto-preview`.
- All Supabase project URLs embedded in the preview Worker were redirected to this test project. Account registration/login uses `smart-api-lab`; other integrations whose lab functions have not been deployed (including the assistant and Pluggy backend functions) fail closed rather than calling production.
- The preview Worker adds CSP (`frame-ancestors 'none'`, `object-src 'none'`), `X-Frame-Options: DENY`, `Permissions-Policy`, and HSTS. T55 (`24bac287-9ed8-4476-80fa-d12d23346416`) remains the known rollback version.
- Assistant AI and Pluggy backend runtime remain unavailable in the lab until their isolated Edge Functions and dependencies are deployed; they are not routed to production.
- Deployment status confirms that Supabase accepted the function bundle. A successful HTTP registration/login/profile flow has not yet been executed, so runtime behavior remains unverified.

## Remaining validation
These results do not certify the frontend, full authentication lifecycle, browser security, or production readiness. Next, invoke `smart-api-lab` from a browser or HTTP client with synthetic credentials only and verify registration, login, invalid/expired token rejection, profile ownership, community rate limits, and account lockout. Then move the assistant API to a separate lab function before treating the whole test site as isolated.
