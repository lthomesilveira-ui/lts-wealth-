-- Disposable PostgreSQL database used by the publication check.
CREATE SCHEMA lts_cash_private_v505;
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE TABLE public.financial_events(id uuid,user_id uuid,account_id uuid,legacy_id text,metadata jsonb,nature text,status text,is_suppressed boolean,is_internal_transfer boolean,amount numeric);
CREATE TABLE public.accounts(id uuid,user_id uuid,institution text);
CREATE TABLE public.lts_open_finance_staging(id uuid,user_id uuid,institution_name text,institution_code text,resource_type text,currency text,normalized_payload jsonb,provider_deleted_at timestamptz,signed_amount numeric,posting_date date,occurred_at timestamptz,description_raw text);
CREATE TABLE public.test_contract_receipts(financial_event_id uuid,staging_id uuid);
CREATE FUNCTION public.lts_documentary_contract_payments_v310(uuid,date) RETURNS SETOF public.test_contract_receipts LANGUAGE sql AS 'SELECT * FROM public.test_contract_receipts';
