-- Use only the existing, current, complete prepared projection snapshot.
-- No original financial row or value is modified.
CREATE OR REPLACE FUNCTION lts_product_refresh_private_v415.pending_projection_snapshot_v554(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path TO ''
SET "TimeZone" TO 'America/Sao_Paulo'
AS $function$
DECLARE
 q lts_product_refresh_private_v415.queue%ROWTYPE;
 claim jsonb;
 state jsonb;
 result jsonb;
BEGIN
 IF p_user_id IS NULL THEN
  RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='Expense review is waiting for the existing product refresh';
 END IF;
 SELECT * INTO q FROM lts_product_refresh_private_v415.queue WHERE user_id=p_user_id;
 BEGIN claim:=nullif(current_setting('lts.product_refresh_claim',true),'')::jsonb;
 EXCEPTION WHEN invalid_text_representation THEN claim:=NULL;
 END;
 -- The existing worker must calculate and publish the canonical snapshot itself.
 IF q.state='running' AND q.claim_token IS NOT NULL
  AND claim->>'user_id'=p_user_id::text AND claim->>'token'=q.claim_token::text
  AND claim->>'version'=q.claimed_version::text AND claim->>'epoch'=q.claimed_epoch::text THEN
  RETURN public.lts_pending_projections_v233(p_user_id);
 END IF;
 state:=lts_product_refresh_private_v415.status(p_user_id);
 IF state->>'state'='ready' AND state->>'required'='false'
  AND lts_product_refresh_private_v415.projection_current_v452(p_user_id) IS TRUE
  AND lts_product_refresh_private_v415.card_state_cached(p_user_id)->>'complete'='true' THEN
  SELECT payload#>'{flow,observed_bank_movements,pending_projections}' INTO result
   FROM public.lts_product_read_cache WHERE user_id=p_user_id;
  IF jsonb_typeof(result)='array' THEN RETURN result;END IF;
 END IF;
 -- A missing or stale snapshot is never treated as an empty or complete queue.
 RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='Expense review is waiting for the existing product refresh';
END
$function$;
REVOKE ALL ON FUNCTION lts_product_refresh_private_v415.pending_projection_snapshot_v554(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION lts_product_refresh_private_v415.pending_projection_snapshot_v554(uuid) TO service_role;

DO $patch$
DECLARE definition text; original text:='public.lts_pending_projections_v233(v_uid)';
 replacement text:='lts_product_refresh_private_v415.pending_projection_snapshot_v554(v_uid)';
BEGIN
 SELECT pg_get_functiondef('public.lts_browser_expense_review_queue_v229(date,date,integer,integer,text)'::regprocedure) INTO definition;
 IF strpos(definition,replacement)>0 THEN RETURN;END IF;
 IF (length(definition)-length(replace(definition,original,'')))/length(original)<>1 THEN
  RAISE EXCEPTION 'Unexpected expense review implementation: expected one pending-projection reader';
 END IF;
 EXECUTE replace(definition,original,replacement);
END
$patch$;
