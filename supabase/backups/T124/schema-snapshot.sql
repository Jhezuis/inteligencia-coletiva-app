-- VYTRIA public schema snapshot generated 2026-12-03.
-- Restore order: enums, tables, constraints, indexes, RLS policies, functions, views, triggers.
-- Review and test in an isolated Supabase project before any restore.
-- Not a pg_dump: excludes user data, Supabase-managed schemas, secrets and role grants.


CREATE TABLE IF NOT EXISTS public.ic_ai_conversation_messages (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  account_id uuid NOT NULL,
  conversation_id uuid NOT NULL,
  role text NOT NULL,
  content text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  session_id uuid
);
ALTER TABLE public.ic_ai_conversation_messages ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.ic_ai_institutional_knowledge (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  knowledge_key text NOT NULL,
  title text NOT NULL,
  content text NOT NULL,
  category text DEFAULT 'platform'::text NOT NULL,
  status text DEFAULT 'active'::text NOT NULL,
  source text DEFAULT 'platform_maintainer'::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE public.ic_ai_institutional_knowledge ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.ic_ai_memory_decisions (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  session_id uuid NOT NULL,
  candidate_title text,
  candidate_summary text,
  proposed_category text,
  decision text NOT NULL,
  reason_code text NOT NULL,
  confidence numeric DEFAULT 0.5 NOT NULL,
  importance smallint DEFAULT 3 NOT NULL,
  sensitivity text DEFAULT 'ordinary'::text NOT NULL,
  consent_checked boolean DEFAULT false NOT NULL,
  policy_rule_key text,
  related_memory_id uuid,
  metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  account_id uuid
);
ALTER TABLE public.ic_ai_memory_decisions ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.ic_ai_memory_events (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  session_id uuid NOT NULL,
  memory_item_id uuid,
  event_type text NOT NULL,
  event_details jsonb DEFAULT '{}'::jsonb NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  account_id uuid
);
ALTER TABLE public.ic_ai_memory_events ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.ic_ai_memory_items (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  session_id uuid NOT NULL,
  memory_category text NOT NULL,
  title text NOT NULL,
  content text NOT NULL,
  summary text,
  confidence numeric DEFAULT 0.500 NOT NULL,
  importance smallint DEFAULT 3 NOT NULL,
  sensitivity text DEFAULT 'ordinary'::text NOT NULL,
  status text DEFAULT 'active'::text NOT NULL,
  source_type text DEFAULT 'conversation'::text NOT NULL,
  confirmation_status text DEFAULT 'pending'::text NOT NULL,
  expires_at timestamp with time zone,
  last_used_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  account_id uuid
);
ALTER TABLE public.ic_ai_memory_items ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.ic_ai_memory_policy_rules (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  rule_key text NOT NULL,
  memory_category text NOT NULL,
  rule_description text NOT NULL,
  capture_guidance text NOT NULL,
  confirmation_required boolean DEFAULT true NOT NULL,
  sensitivity_guard text DEFAULT 'exclude_sensitive'::text NOT NULL,
  default_importance smallint DEFAULT 3 NOT NULL,
  default_confidence numeric DEFAULT 0.5 NOT NULL,
  suggested_ttl interval,
  enabled boolean DEFAULT true NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE public.ic_ai_memory_policy_rules ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.ic_ai_memory_preferences (
  session_id uuid NOT NULL,
  memory_enabled boolean DEFAULT false NOT NULL,
  auto_capture_enabled boolean DEFAULT false NOT NULL,
  collective_sharing_enabled boolean DEFAULT false NOT NULL,
  consent_version text,
  consented_at timestamp with time zone,
  revoked_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  account_id uuid
);
ALTER TABLE public.ic_ai_memory_preferences ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.ic_ai_sessions (
  session_id uuid DEFAULT gen_random_uuid() NOT NULL,
  token_hash text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  last_seen_at timestamp with time zone DEFAULT now() NOT NULL,
  expires_at timestamp with time zone NOT NULL,
  revoked_at timestamp with time zone,
  account_id uuid
);
ALTER TABLE public.ic_ai_sessions ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.ic_community_accounts (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  failed_attempts integer DEFAULT 0 NOT NULL,
  locked_until timestamp with time zone,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  username text DEFAULT 'lab-user'::text NOT NULL,
  username_normalized text DEFAULT 'lab-user'::text NOT NULL,
  pin_salt text DEFAULT 'lab-salt'::text NOT NULL,
  pin_hash text DEFAULT 'lab-hash'::text NOT NULL,
  auth_token_hash text,
  token_expires_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  avatar_path text,
  cover_path text,
  bio text DEFAULT ''::text NOT NULL,
  cover_preset text DEFAULT 'ic'::text NOT NULL,
  avatar_preset text DEFAULT 'ic0'::text NOT NULL,
  avatar_gender text DEFAULT 'unspecified'::text NOT NULL,
  cpf_hash text,
  password_upgrade_required boolean DEFAULT true NOT NULL,
  display_name text,
  phone text,
  monthly_income numeric,
  profile_avatar_data text
);
ALTER TABLE public.ic_community_accounts ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.ic_community_follows (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  post_id uuid NOT NULL,
  session_id text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE public.ic_community_follows ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.ic_community_posts (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  session_id text NOT NULL,
  author_name text DEFAULT 'Visitante'::text NOT NULL,
  post_type text DEFAULT 'idea'::text NOT NULL,
  title text NOT NULL,
  body text NOT NULL,
  status text DEFAULT 'published'::text NOT NULL,
  report_count integer DEFAULT 0 NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE public.ic_community_posts ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.ic_community_reports (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  post_id uuid NOT NULL,
  reporter_session_id text NOT NULL,
  reason text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE public.ic_community_reports ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.ic_fin_income (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  account_id uuid NOT NULL,
  portfolio_id uuid NOT NULL,
  instrument_id uuid,
  symbol text NOT NULL,
  income_type text NOT NULL,
  event_date date,
  payment_date date NOT NULL,
  gross_amount numeric(18,2) NOT NULL,
  tax_amount numeric(18,2) DEFAULT 0 NOT NULL,
  net_amount numeric(18,2) NOT NULL,
  currency text DEFAULT 'BRL'::text NOT NULL,
  source_type text DEFAULT 'manual'::text NOT NULL,
  notes text,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE public.ic_fin_income ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.ic_fin_instruments (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  symbol text NOT NULL,
  market text DEFAULT 'BR'::text NOT NULL,
  asset_type text NOT NULL,
  currency text DEFAULT 'BRL'::text NOT NULL,
  name text,
  provider_symbol text,
  metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE public.ic_fin_instruments ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.ic_fin_market_quotes (
  market text DEFAULT 'BR'::text NOT NULL,
  symbol text NOT NULL,
  asset_type text,
  currency text DEFAULT 'BRL'::text NOT NULL,
  last_price numeric(20,8),
  change_value numeric(20,8),
  change_percent numeric(12,6),
  previous_close numeric(20,8),
  market_time timestamp with time zone,
  fetched_at timestamp with time zone DEFAULT now() NOT NULL,
  source text DEFAULT 'brapi'::text NOT NULL,
  provider_symbol text,
  quote_status text DEFAULT 'ok'::text NOT NULL,
  raw_data jsonb DEFAULT '{}'::jsonb NOT NULL
);
ALTER TABLE public.ic_fin_market_quotes ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.ic_fin_portfolios (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  account_id uuid NOT NULL,
  name text DEFAULT 'Minha carteira'::text NOT NULL,
  base_currency text DEFAULT 'BRL'::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE public.ic_fin_portfolios ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.ic_fin_transactions (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  account_id uuid NOT NULL,
  portfolio_id uuid NOT NULL,
  instrument_id uuid,
  symbol text NOT NULL,
  market text DEFAULT 'BR'::text NOT NULL,
  side text NOT NULL,
  trade_date date NOT NULL,
  quantity numeric(24,8) NOT NULL,
  unit_price numeric(24,8) NOT NULL,
  fees numeric(18,2) DEFAULT 0 NOT NULL,
  taxes numeric(18,2) DEFAULT 0 NOT NULL,
  currency text DEFAULT 'BRL'::text NOT NULL,
  source_type text DEFAULT 'manual'::text NOT NULL,
  notes text,
  dedupe_hash text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE public.ic_fin_transactions ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.ic_long_term_memory (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  memory_type text NOT NULL,
  title text NOT NULL,
  content text NOT NULL,
  summary text,
  source_cycle_id uuid,
  confidence numeric DEFAULT 0.500 NOT NULL,
  importance smallint DEFAULT 3 NOT NULL,
  status text DEFAULT 'active'::text NOT NULL,
  tags text[] DEFAULT '{}'::text[] NOT NULL,
  metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
  last_used_at timestamp with time zone,
  expires_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  verification_status text DEFAULT 'unverified'::text NOT NULL,
  evidence_count integer DEFAULT 1 NOT NULL,
  reviewed_at timestamp with time zone,
  session_id text,
  memory_scope text DEFAULT 'private'::text NOT NULL,
  account_id uuid
);
ALTER TABLE public.ic_long_term_memory ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.ic_market_quotes (
  symbol text NOT NULL,
  name text,
  price numeric(20,8) NOT NULL,
  change_pct numeric(12,6),
  currency text DEFAULT 'BRL'::text NOT NULL,
  source text NOT NULL,
  source_quoted_at timestamp with time zone,
  received_at timestamp with time zone DEFAULT now() NOT NULL,
  metadata jsonb DEFAULT '{}'::jsonb NOT NULL
);
ALTER TABLE public.ic_market_quotes ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.ic_security_rate_limits (
  bucket text NOT NULL,
  window_started_at timestamp with time zone NOT NULL,
  hits integer DEFAULT 0 NOT NULL,
  updated_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);
ALTER TABLE public.ic_security_rate_limits ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.ic_thought_contributions (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  cycle_id uuid NOT NULL,
  agent_name text NOT NULL,
  role text DEFAULT 'contributor'::text NOT NULL,
  participated boolean DEFAULT true NOT NULL,
  verdict text,
  response text,
  failure_reason text,
  metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE public.ic_thought_contributions ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.ic_thought_cycles (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  session_id uuid,
  user_input text NOT NULL,
  intent text DEFAULT 'complex'::text NOT NULL,
  status text DEFAULT 'started'::text NOT NULL,
  consensus_status text DEFAULT 'pending'::text NOT NULL,
  final_conclusion text,
  confidence numeric,
  limitations jsonb DEFAULT '[]'::jsonb NOT NULL,
  metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  account_id uuid
);
ALTER TABLE public.ic_thought_cycles ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.ic_thought_revisions (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  cycle_id uuid NOT NULL,
  revision_no integer NOT NULL,
  stage text NOT NULL,
  author text NOT NULL,
  content text NOT NULL,
  rationale text,
  confidence numeric,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE public.ic_thought_revisions ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.ic_user_profiles (
  session_id text NOT NULL,
  display_name text,
  preferences jsonb DEFAULT '{}'::jsonb NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  account_id uuid
);
ALTER TABLE public.ic_user_profiles ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.sessions (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now()
);
ALTER TABLE public.sessions ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.theses (
  title text NOT NULL,
  description text,
  status text DEFAULT 'draft'::text NOT NULL,
  created_by uuid,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  response text
);
ALTER TABLE public.theses ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.ic_ai_conversation_messages ADD CONSTRAINT ic_ai_conversation_messages_account_id_fkey FOREIGN KEY (account_id) REFERENCES ic_community_accounts(id) ON DELETE CASCADE;
ALTER TABLE public.ic_ai_conversation_messages ADD CONSTRAINT ic_ai_conversation_messages_content_check CHECK (((char_length(content) >= 1) AND (char_length(content) <= 20000)));
ALTER TABLE public.ic_ai_conversation_messages ADD CONSTRAINT ic_ai_conversation_messages_pkey PRIMARY KEY (id);
ALTER TABLE public.ic_ai_conversation_messages ADD CONSTRAINT ic_ai_conversation_messages_role_check CHECK ((role = ANY (ARRAY['user'::text, 'assistant'::text])));
ALTER TABLE public.ic_ai_conversation_messages ADD CONSTRAINT ic_ai_conversation_messages_session_id_fkey FOREIGN KEY (session_id) REFERENCES ic_ai_sessions(session_id) ON DELETE SET NULL;
ALTER TABLE public.ic_ai_institutional_knowledge ADD CONSTRAINT ic_ai_institutional_knowledge_knowledge_key_key UNIQUE (knowledge_key);
ALTER TABLE public.ic_ai_institutional_knowledge ADD CONSTRAINT ic_ai_institutional_knowledge_pkey PRIMARY KEY (id);
ALTER TABLE public.ic_ai_institutional_knowledge ADD CONSTRAINT ic_ai_institutional_knowledge_status_check CHECK ((status = ANY (ARRAY['active'::text, 'archived'::text])));
ALTER TABLE public.ic_ai_memory_decisions ADD CONSTRAINT ic_ai_memory_decisions_account_id_fkey FOREIGN KEY (account_id) REFERENCES ic_community_accounts(id) ON DELETE CASCADE;
ALTER TABLE public.ic_ai_memory_decisions ADD CONSTRAINT ic_ai_memory_decisions_confidence_check CHECK (((confidence >= (0)::numeric) AND (confidence <= (1)::numeric)));
ALTER TABLE public.ic_ai_memory_decisions ADD CONSTRAINT ic_ai_memory_decisions_importance_check CHECK (((importance >= 1) AND (importance <= 5)));
ALTER TABLE public.ic_ai_memory_decisions ADD CONSTRAINT ic_ai_memory_decisions_pkey PRIMARY KEY (id);
ALTER TABLE public.ic_ai_memory_decisions ADD CONSTRAINT ic_ai_memory_decisions_related_memory_id_fkey FOREIGN KEY (related_memory_id) REFERENCES ic_ai_memory_items(id) ON DELETE SET NULL;
ALTER TABLE public.ic_ai_memory_decisions ADD CONSTRAINT ic_ai_memory_decisions_session_id_fkey FOREIGN KEY (session_id) REFERENCES ic_ai_sessions(session_id) ON DELETE CASCADE;
ALTER TABLE public.ic_ai_memory_events ADD CONSTRAINT ic_ai_memory_events_account_id_fkey FOREIGN KEY (account_id) REFERENCES ic_community_accounts(id) ON DELETE CASCADE;
ALTER TABLE public.ic_ai_memory_events ADD CONSTRAINT ic_ai_memory_events_memory_item_id_fkey FOREIGN KEY (memory_item_id) REFERENCES ic_ai_memory_items(id) ON DELETE SET NULL;
ALTER TABLE public.ic_ai_memory_events ADD CONSTRAINT ic_ai_memory_events_pkey PRIMARY KEY (id);
ALTER TABLE public.ic_ai_memory_events ADD CONSTRAINT ic_ai_memory_events_session_id_fkey FOREIGN KEY (session_id) REFERENCES ic_ai_sessions(session_id) ON DELETE CASCADE;
ALTER TABLE public.ic_ai_memory_items ADD CONSTRAINT ic_ai_memory_items_account_id_fkey FOREIGN KEY (account_id) REFERENCES ic_community_accounts(id) ON DELETE CASCADE;
ALTER TABLE public.ic_ai_memory_items ADD CONSTRAINT ic_ai_memory_items_confidence_check CHECK (((confidence >= (0)::numeric) AND (confidence <= (1)::numeric)));
ALTER TABLE public.ic_ai_memory_items ADD CONSTRAINT ic_ai_memory_items_confirmation_status_check CHECK ((confirmation_status = ANY (ARRAY['pending'::text, 'confirmed'::text, 'rejected'::text])));
ALTER TABLE public.ic_ai_memory_items ADD CONSTRAINT ic_ai_memory_items_importance_check CHECK (((importance >= 1) AND (importance <= 5)));
ALTER TABLE public.ic_ai_memory_items ADD CONSTRAINT ic_ai_memory_items_pkey PRIMARY KEY (id);
ALTER TABLE public.ic_ai_memory_items ADD CONSTRAINT ic_ai_memory_items_sensitivity_check CHECK ((sensitivity = ANY (ARRAY['ordinary'::text, 'sensitive'::text, 'restricted'::text])));
ALTER TABLE public.ic_ai_memory_items ADD CONSTRAINT ic_ai_memory_items_session_id_fkey FOREIGN KEY (session_id) REFERENCES ic_ai_sessions(session_id) ON DELETE CASCADE;
ALTER TABLE public.ic_ai_memory_items ADD CONSTRAINT ic_ai_memory_items_source_type_check CHECK ((source_type = ANY (ARRAY['conversation'::text, 'user_input'::text, 'user_confirmation'::text, 'system'::text])));
ALTER TABLE public.ic_ai_memory_items ADD CONSTRAINT ic_ai_memory_items_status_check CHECK ((status = ANY (ARRAY['active'::text, 'archived'::text, 'deleted'::text, 'superseded'::text])));
ALTER TABLE public.ic_ai_memory_policy_rules ADD CONSTRAINT ic_ai_memory_policy_rules_default_confidence_check CHECK (((default_confidence >= (0)::numeric) AND (default_confidence <= (1)::numeric)));
ALTER TABLE public.ic_ai_memory_policy_rules ADD CONSTRAINT ic_ai_memory_policy_rules_default_importance_check CHECK (((default_importance >= 1) AND (default_importance <= 5)));
ALTER TABLE public.ic_ai_memory_policy_rules ADD CONSTRAINT ic_ai_memory_policy_rules_pkey PRIMARY KEY (id);
ALTER TABLE public.ic_ai_memory_policy_rules ADD CONSTRAINT ic_ai_memory_policy_rules_rule_key_key UNIQUE (rule_key);
ALTER TABLE public.ic_ai_memory_preferences ADD CONSTRAINT ic_ai_memory_preferences_account_id_fkey FOREIGN KEY (account_id) REFERENCES ic_community_accounts(id) ON DELETE CASCADE;
ALTER TABLE public.ic_ai_memory_preferences ADD CONSTRAINT ic_ai_memory_preferences_consent_check CHECK ((memory_enabled OR ((NOT auto_capture_enabled) AND (NOT collective_sharing_enabled))));
ALTER TABLE public.ic_ai_memory_preferences ADD CONSTRAINT ic_ai_memory_preferences_pkey PRIMARY KEY (session_id);
ALTER TABLE public.ic_ai_memory_preferences ADD CONSTRAINT ic_ai_memory_preferences_session_id_fkey FOREIGN KEY (session_id) REFERENCES ic_ai_sessions(session_id) ON DELETE CASCADE;
ALTER TABLE public.ic_ai_sessions ADD CONSTRAINT ic_ai_sessions_account_id_fkey FOREIGN KEY (account_id) REFERENCES ic_community_accounts(id) ON DELETE CASCADE;
ALTER TABLE public.ic_ai_sessions ADD CONSTRAINT ic_ai_sessions_pkey PRIMARY KEY (session_id);
ALTER TABLE public.ic_ai_sessions ADD CONSTRAINT ic_ai_sessions_token_hash_key UNIQUE (token_hash);
ALTER TABLE public.ic_community_accounts ADD CONSTRAINT ic_community_accounts_failed_attempts_check CHECK ((failed_attempts >= 0));
ALTER TABLE public.ic_community_accounts ADD CONSTRAINT ic_community_accounts_pkey PRIMARY KEY (id);
ALTER TABLE public.ic_community_follows ADD CONSTRAINT ic_community_follows_pkey PRIMARY KEY (id);
ALTER TABLE public.ic_community_follows ADD CONSTRAINT ic_community_follows_post_id_fkey FOREIGN KEY (post_id) REFERENCES ic_community_posts(id) ON DELETE CASCADE;
ALTER TABLE public.ic_community_follows ADD CONSTRAINT ic_community_follows_session_id_check CHECK (((char_length(session_id) >= 16) AND (char_length(session_id) <= 128)));
ALTER TABLE public.ic_community_posts ADD CONSTRAINT ic_community_posts_pkey PRIMARY KEY (id);
ALTER TABLE public.ic_community_posts ADD CONSTRAINT ic_community_posts_report_count_check CHECK ((report_count >= 0));
ALTER TABLE public.ic_community_posts ADD CONSTRAINT ic_community_posts_session_id_check CHECK (((char_length(session_id) >= 16) AND (char_length(session_id) <= 128)));
ALTER TABLE public.ic_community_reports ADD CONSTRAINT ic_community_reports_pkey PRIMARY KEY (id);
ALTER TABLE public.ic_community_reports ADD CONSTRAINT ic_community_reports_post_id_fkey FOREIGN KEY (post_id) REFERENCES ic_community_posts(id) ON DELETE CASCADE;
ALTER TABLE public.ic_community_reports ADD CONSTRAINT ic_community_reports_reason_check CHECK (((char_length(reason) >= 3) AND (char_length(reason) <= 300)));
ALTER TABLE public.ic_community_reports ADD CONSTRAINT ic_community_reports_reporter_session_id_check CHECK (((char_length(reporter_session_id) >= 16) AND (char_length(reporter_session_id) <= 128)));
ALTER TABLE public.ic_fin_income ADD CONSTRAINT ic_fin_income_account_id_fkey FOREIGN KEY (account_id) REFERENCES ic_community_accounts(id) ON DELETE CASCADE;
ALTER TABLE public.ic_fin_income ADD CONSTRAINT ic_fin_income_currency_check CHECK ((currency ~ '^[A-Z]{3}$'::text));
ALTER TABLE public.ic_fin_income ADD CONSTRAINT ic_fin_income_gross_amount_check CHECK ((gross_amount >= (0)::numeric));
ALTER TABLE public.ic_fin_income ADD CONSTRAINT ic_fin_income_income_type_check CHECK ((income_type = ANY (ARRAY['dividend'::text, 'jcp'::text, 'reit_income'::text, 'interest'::text, 'other'::text])));
ALTER TABLE public.ic_fin_income ADD CONSTRAINT ic_fin_income_instrument_id_fkey FOREIGN KEY (instrument_id) REFERENCES ic_fin_instruments(id) ON DELETE SET NULL;
ALTER TABLE public.ic_fin_income ADD CONSTRAINT ic_fin_income_net_amount_check CHECK ((net_amount >= (0)::numeric));
ALTER TABLE public.ic_fin_income ADD CONSTRAINT ic_fin_income_pkey PRIMARY KEY (id);
ALTER TABLE public.ic_fin_income ADD CONSTRAINT ic_fin_income_portfolio_id_account_id_fkey FOREIGN KEY (portfolio_id, account_id) REFERENCES ic_fin_portfolios(id, account_id) ON DELETE CASCADE;
ALTER TABLE public.ic_fin_income ADD CONSTRAINT ic_fin_income_source_type_check CHECK ((source_type = 'manual'::text));
ALTER TABLE public.ic_fin_income ADD CONSTRAINT ic_fin_income_tax_amount_check CHECK ((tax_amount >= (0)::numeric));
ALTER TABLE public.ic_fin_instruments ADD CONSTRAINT ic_fin_instruments_asset_type_check CHECK ((asset_type = ANY (ARRAY['stock'::text, 'reit'::text, 'etf'::text, 'bdr'::text, 'fixed_income'::text, 'crypto'::text, 'other'::text])));
ALTER TABLE public.ic_fin_instruments ADD CONSTRAINT ic_fin_instruments_currency_check CHECK ((currency ~ '^[A-Z]{3}$'::text));
ALTER TABLE public.ic_fin_instruments ADD CONSTRAINT ic_fin_instruments_market_check CHECK ((market = ANY (ARRAY['BR'::text, 'US'::text, 'GLOBAL'::text, 'OTHER'::text])));
ALTER TABLE public.ic_fin_instruments ADD CONSTRAINT ic_fin_instruments_pkey PRIMARY KEY (id);
ALTER TABLE public.ic_fin_instruments ADD CONSTRAINT ic_fin_instruments_symbol_market_key UNIQUE (symbol, market);
ALTER TABLE public.ic_fin_market_quotes ADD CONSTRAINT ic_fin_market_quotes_last_price_check CHECK (((last_price IS NULL) OR (last_price >= (0)::numeric)));
ALTER TABLE public.ic_fin_market_quotes ADD CONSTRAINT ic_fin_market_quotes_pkey PRIMARY KEY (market, symbol);
ALTER TABLE public.ic_fin_market_quotes ADD CONSTRAINT ic_fin_market_quotes_quote_status_check CHECK ((quote_status = ANY (ARRAY['ok'::text, 'unavailable'::text, 'error'::text])));
ALTER TABLE public.ic_fin_market_quotes ADD CONSTRAINT ic_fin_market_quotes_symbol_check CHECK ((symbol = upper(symbol)));
ALTER TABLE public.ic_fin_portfolios ADD CONSTRAINT ic_fin_portfolios_account_id_fkey FOREIGN KEY (account_id) REFERENCES ic_community_accounts(id) ON DELETE CASCADE;
ALTER TABLE public.ic_fin_portfolios ADD CONSTRAINT ic_fin_portfolios_base_currency_check CHECK ((base_currency ~ '^[A-Z]{3}$'::text));
ALTER TABLE public.ic_fin_portfolios ADD CONSTRAINT ic_fin_portfolios_id_account_id_key UNIQUE (id, account_id);
ALTER TABLE public.ic_fin_portfolios ADD CONSTRAINT ic_fin_portfolios_pkey PRIMARY KEY (id);
ALTER TABLE public.ic_fin_transactions ADD CONSTRAINT ic_fin_transactions_account_id_fkey FOREIGN KEY (account_id) REFERENCES ic_community_accounts(id) ON DELETE CASCADE;
ALTER TABLE public.ic_fin_transactions ADD CONSTRAINT ic_fin_transactions_currency_check CHECK ((currency ~ '^[A-Z]{3}$'::text));
ALTER TABLE public.ic_fin_transactions ADD CONSTRAINT ic_fin_transactions_fees_check CHECK ((fees >= (0)::numeric));
ALTER TABLE public.ic_fin_transactions ADD CONSTRAINT ic_fin_transactions_instrument_id_fkey FOREIGN KEY (instrument_id) REFERENCES ic_fin_instruments(id) ON DELETE SET NULL;
ALTER TABLE public.ic_fin_transactions ADD CONSTRAINT ic_fin_transactions_market_check CHECK ((market = ANY (ARRAY['BR'::text, 'US'::text, 'GLOBAL'::text, 'OTHER'::text])));
ALTER TABLE public.ic_fin_transactions ADD CONSTRAINT ic_fin_transactions_pkey PRIMARY KEY (id);
ALTER TABLE public.ic_fin_transactions ADD CONSTRAINT ic_fin_transactions_portfolio_id_account_id_fkey FOREIGN KEY (portfolio_id, account_id) REFERENCES ic_fin_portfolios(id, account_id) ON DELETE CASCADE;
ALTER TABLE public.ic_fin_transactions ADD CONSTRAINT ic_fin_transactions_quantity_check CHECK ((quantity > (0)::numeric));
ALTER TABLE public.ic_fin_transactions ADD CONSTRAINT ic_fin_transactions_side_check CHECK ((side = ANY (ARRAY['buy'::text, 'sell'::text, 'split'::text, 'bonus'::text, 'transfer_in'::text, 'transfer_out'::text])));
ALTER TABLE public.ic_fin_transactions ADD CONSTRAINT ic_fin_transactions_source_type_check CHECK ((source_type = 'manual'::text));
ALTER TABLE public.ic_fin_transactions ADD CONSTRAINT ic_fin_transactions_taxes_check CHECK ((taxes >= (0)::numeric));
ALTER TABLE public.ic_fin_transactions ADD CONSTRAINT ic_fin_transactions_unit_price_check CHECK ((unit_price >= (0)::numeric));
ALTER TABLE public.ic_long_term_memory ADD CONSTRAINT ic_long_term_memory_account_id_fkey FOREIGN KEY (account_id) REFERENCES ic_community_accounts(id) ON DELETE CASCADE;
ALTER TABLE public.ic_long_term_memory ADD CONSTRAINT ic_long_term_memory_pkey PRIMARY KEY (id);
ALTER TABLE public.ic_market_quotes ADD CONSTRAINT ic_market_quotes_currency_check CHECK ((currency = 'BRL'::text));
ALTER TABLE public.ic_market_quotes ADD CONSTRAINT ic_market_quotes_pkey PRIMARY KEY (symbol);
ALTER TABLE public.ic_market_quotes ADD CONSTRAINT ic_market_quotes_price_check CHECK ((price > (0)::numeric));
ALTER TABLE public.ic_market_quotes ADD CONSTRAINT ic_market_quotes_source_check CHECK ((source = ANY (ARRAY['google_finance'::text, 'b3'::text, 'manual'::text, 'other'::text])));
ALTER TABLE public.ic_market_quotes ADD CONSTRAINT ic_market_quotes_symbol_check CHECK ((symbol ~ '^[A-Z0-9.]{3,12}$'::text));
ALTER TABLE public.ic_security_rate_limits ADD CONSTRAINT ic_security_rate_limits_hits_check CHECK ((hits >= 0));
ALTER TABLE public.ic_security_rate_limits ADD CONSTRAINT ic_security_rate_limits_pkey PRIMARY KEY (bucket);
ALTER TABLE public.ic_thought_contributions ADD CONSTRAINT ic_thought_contributions_cycle_id_fkey FOREIGN KEY (cycle_id) REFERENCES ic_thought_cycles(id) ON DELETE CASCADE;
ALTER TABLE public.ic_thought_contributions ADD CONSTRAINT ic_thought_contributions_pkey PRIMARY KEY (id);
ALTER TABLE public.ic_thought_cycles ADD CONSTRAINT ic_thought_cycles_account_id_fkey FOREIGN KEY (account_id) REFERENCES ic_community_accounts(id) ON DELETE CASCADE;
ALTER TABLE public.ic_thought_cycles ADD CONSTRAINT ic_thought_cycles_confidence_check CHECK (((confidence IS NULL) OR ((confidence >= (0)::numeric) AND (confidence <= (1)::numeric))));
ALTER TABLE public.ic_thought_cycles ADD CONSTRAINT ic_thought_cycles_pkey PRIMARY KEY (id);
ALTER TABLE public.ic_thought_cycles ADD CONSTRAINT ic_thought_cycles_session_id_fkey FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE SET NULL;
ALTER TABLE public.ic_thought_revisions ADD CONSTRAINT ic_thought_revisions_cycle_id_fkey FOREIGN KEY (cycle_id) REFERENCES ic_thought_cycles(id) ON DELETE CASCADE;
ALTER TABLE public.ic_thought_revisions ADD CONSTRAINT ic_thought_revisions_pkey PRIMARY KEY (id);
ALTER TABLE public.ic_user_profiles ADD CONSTRAINT ic_user_profiles_account_id_fkey FOREIGN KEY (account_id) REFERENCES ic_community_accounts(id) ON DELETE CASCADE;
ALTER TABLE public.ic_user_profiles ADD CONSTRAINT ic_user_profiles_pkey PRIMARY KEY (session_id);
ALTER TABLE public.sessions ADD CONSTRAINT sessions_pkey PRIMARY KEY (id);
CREATE INDEX ic_fin_income_owner_payment_idx ON public.ic_fin_income USING btree (account_id, payment_date DESC);
CREATE INDEX ic_fin_income_portfolio_symbol_idx ON public.ic_fin_income USING btree (portfolio_id, symbol);
CREATE INDEX ic_fin_instruments_name_search_idx ON public.ic_fin_instruments USING btree (lower(name));
CREATE INDEX ic_fin_instruments_symbol_prefix_idx ON public.ic_fin_instruments USING btree (market, symbol text_pattern_ops);
CREATE INDEX ic_fin_market_quotes_fetched_at_idx ON public.ic_fin_market_quotes USING btree (fetched_at DESC);
CREATE INDEX ic_fin_transactions_owner_date_idx ON public.ic_fin_transactions USING btree (account_id, trade_date DESC);
CREATE INDEX ic_fin_transactions_portfolio_symbol_idx ON public.ic_fin_transactions USING btree (portfolio_id, symbol);
CREATE INDEX ic_market_quotes_received_at_idx ON public.ic_market_quotes USING btree (received_at DESC);
CREATE INDEX idx_ic_ai_memory_items_account ON public.ic_ai_memory_items USING btree (account_id, status);
CREATE INDEX idx_ic_ai_messages_account_conversation ON public.ic_ai_conversation_messages USING btree (account_id, conversation_id, created_at);
CREATE INDEX idx_ic_ai_sessions_account ON public.ic_ai_sessions USING btree (account_id);
CREATE INDEX idx_ic_long_term_memory_account ON public.ic_long_term_memory USING btree (account_id, memory_scope, status);
CREATE INDEX idx_ic_thought_cycles_account ON public.ic_thought_cycles USING btree (account_id, created_at DESC);
CREATE UNIQUE INDEX ic_community_follows_post_session_uidx ON public.ic_community_follows USING btree (post_id, session_id);
CREATE UNIQUE INDEX ic_community_reports_post_reporter_uidx ON public.ic_community_reports USING btree (post_id, reporter_session_id);
CREATE POLICY deny_direct_client_access ON public.ic_fin_market_quotes AS restrictive FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY inserir_teses_autenticados ON public.theses AS permissive FOR INSERT TO authenticated WITH CHECK ((created_by = ( SELECT auth.uid() AS uid)));
CREATE OR REPLACE FUNCTION public.vytria_consume_rate_limit(p_bucket text, p_limit integer, p_window_seconds integer)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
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
          when current_bucket.window_started_at + make_interval(secs => p_window_seconds) <= v_now then v_now
          else current_bucket.window_started_at
        end,
        hits = case
          when current_bucket.window_started_at + make_interval(secs => p_window_seconds) <= v_now then 1
          else current_bucket.hits + 1
        end,
        updated_at = v_now
  returning hits into v_hits;
  return v_hits <= p_limit;
end;
$function$

CREATE OR REPLACE FUNCTION public.vytria_increment_community_failed_attempts(p_account_id uuid)
 RETURNS TABLE(failed_attempts integer, locked_until timestamp with time zone)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
  update public.ic_community_accounts as a
  set failed_attempts = a.failed_attempts + 1,
      locked_until = case
        when a.failed_attempts + 1 >= 5 then clock_timestamp() + interval '15 minutes'
        else null
      end,
      updated_at = clock_timestamp()
  where a.id = p_account_id
  returning a.failed_attempts, a.locked_until;
$function$


