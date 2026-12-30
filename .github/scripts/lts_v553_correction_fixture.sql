\set ON_ERROR_STOP on
-- Disposable CI database only. No production credentials or real owner data.
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE SCHEMA auth;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$
 SELECT coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb
$$;
CREATE FUNCTION public.lts_browser_assert_user_v1() RETURNS uuid LANGUAGE plpgsql AS $$
BEGIN
 IF auth.jwt()->>'role'<>'authenticated' OR auth.jwt()->>'sub' IS NULL THEN
   RAISE EXCEPTION 'authentication required' USING ERRCODE='28000';
 END IF;
 RETURN (auth.jwt()->>'sub')::uuid;
END $$;
CREATE TABLE public.lts_v178_review_decision(
 user_id uuid,source_table text,source_ref text,beneficiary text,property_code text,
 category_label text,decision_basis text,decided_at timestamptz default now(),
 PRIMARY KEY(user_id,source_table,source_ref));
CREATE TABLE public.lts_open_finance_staging(
 id uuid PRIMARY KEY,user_id uuid,raw_hash text,provider_deleted_at timestamptz,
 posting_date date,signed_amount numeric,description_raw text);
CREATE TABLE public.lts_category_catalog(user_id uuid,category text,active boolean);
CREATE TABLE public.lts_access_audit(id bigserial PRIMARY KEY,user_id uuid,email text,action text,meta jsonb,created_at timestamptz default now());
CREATE FUNCTION public.lts_category_name_v290(u uuid,c text) RETURNS text LANGUAGE sql STABLE AS $$
 SELECT category FROM public.lts_category_catalog WHERE user_id=u AND category=c AND active LIMIT 1
$$;
INSERT INTO public.lts_open_finance_staging VALUES
 ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000010',repeat('a',64),null,'2026-12-28',-17.25,'Loja fictícia'),
 ('00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000010',repeat('b',64),null,'2026-12-27',-19.32,'Outra loja fictícia');
INSERT INTO public.lts_v178_review_decision(user_id,source_table,source_ref,category_label,decision_basis) VALUES
 ('00000000-0000-4000-8000-000000000010','lts_open_finance_staging','00000000-0000-4000-8000-000000000001','Presentes','authenticated_user_v226'),
 ('00000000-0000-4000-8000-000000000010','lts_open_finance_staging','00000000-0000-4000-8000-000000000002','Presentes','authenticated_user_v226');
INSERT INTO public.lts_category_catalog SELECT '00000000-0000-4000-8000-000000000010'::uuid,x,true
 FROM unnest(ARRAY['Presentes','Restaurantes','Saúde','Vestuário','Educação']) x;
