-- Serve an already verified current-month report during mobile startup.
-- A miss leaves the canonical monthly reader in charge of computation.
CREATE OR REPLACE FUNCTION public.lts_browser_prepared_month_v509() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' SET timezone = 'America/Sao_Paulo'
AS $function$
DECLARE
  owner_id uuid := public.lts_browser_assert_user_v1();
  month_start date := date_trunc('month',current_date)::date;
  month_end date := (month_start + interval '1 month - 1 day')::date;
  cards jsonb := lts_product_refresh_private_v415.card_state_cached(owner_id);
  revision text := cards->>'source_revision';
  fingerprint text;
  report jsonb;
BEGIN
  IF cards->>'complete' IS DISTINCT FROM 'true' OR revision IS NULL THEN RETURN NULL; END IF;
  fingerprint := lts_product_refresh_private_v415.month_key_v508(owner_id,revision);
  SELECT c.payload INTO report FROM public.lts_v229_read_cache c
  WHERE c.user_id=owner_id AND c.as_of=current_date AND c.kind='month_v508'
    AND c.from_date=month_start AND c.to_date=month_end AND c.source_fingerprint=fingerprint
    AND c.refreshed_at > clock_timestamp()-interval '10 minutes';
  IF report->>'complete' IS DISTINCT FROM 'true' OR report->>'cash_complete' IS DISTINCT FROM 'true'
     OR fingerprint IS DISTINCT FROM lts_product_refresh_private_v415.month_key_v508(owner_id,revision) THEN RETURN NULL; END IF;
  RETURN public.lts_card_read_finish_v269(owner_id,revision,report);
END $function$;
REVOKE ALL ON FUNCTION public.lts_browser_prepared_month_v509() FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.lts_browser_prepared_month_v509() TO authenticated;
