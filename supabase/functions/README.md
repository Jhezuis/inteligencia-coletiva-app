# Supabase Edge Functions — snapshot T55

Snapshot date: 2026-12-02  
Project ref: `mnbwfmqgaejhfkghqsop`  
Branch: `security/t55-hardening-2026-12-02`

This folder contains source snapshots of the 12 active, non-backup Edge Functions inspected in the T55 security audit. Each entrypoint was fetched from the active Supabase project. A static scan found no hard-coded API-key patterns in these 12 entrypoints; secrets remain environment-variable references and were not copied.

| Function | Deployed version | verify_jwt |
|---|---:|---|
| `ic-ai-api-preview` | 12 | false |
| `vytria-finance-api` | 5 | false |
| `pluggy-data-preview` | 12 | false |
| `pluggy-register-item` | 5 | false |
| `ic-media-api` | 20 | false |
| `pluggy-connect-token` | 5 | false |
| `smart-api` | 69 | false |
| `ic-chat-api` | 20 | false |
| `ic-ai-api` | 29 | false |
| `pluggy-connect` | 3 | true |
| `pluggy-sync` | 6 | false |
| `pluggy-data` | 4 | false |

This is a source snapshot, not an approval to deploy. It is not a complete security review of each function. Backup functions remain active in Supabase and are documented in `security/T55-security-audit-initial.md`. Do not deploy to production without review, isolated testing, and explicit authorization.
