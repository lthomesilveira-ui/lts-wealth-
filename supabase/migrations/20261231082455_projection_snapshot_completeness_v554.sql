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
 expected jsonb;
 verified boolean;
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
  SELECT payload#>'{flow,observed_bank_movements,pending_projections}',
   CASE WHEN jsonb_typeof(payload#>'{updates,items}')='array' THEN
    (SELECT coalesce(jsonb_agg(x),'[]'::jsonb) FROM jsonb_array_elements(payload#>'{updates,items}') x
      WHERE x->>'type'='projection_payment_review') END
   INTO result,expected FROM public.lts_product_read_cache WHERE user_id=p_user_id;
  IF jsonb_typeof(result)='array' AND jsonb_typeof(expected)='array' THEN
   -- Flow presentation can move an outstanding item to another section.
   -- Never certify that filtered subset as the whole review queue.
   WITH actual AS (
    SELECT x j,jsonb_build_array(x->>'source',x->>'source_ref',x->>'account',x->>'event_date',x->'signed_amount') k
    FROM jsonb_array_elements(result) x
   ), wanted AS (
    SELECT x j,jsonb_build_array(x->>'source',x->>'source_ref',x->>'account',x->>'event_date',x->'signed_amount') k
    FROM jsonb_array_elements(expected) x
   ), differences AS (
    (SELECT k FROM actual EXCEPT ALL SELECT k FROM wanted)
    UNION ALL (SELECT k FROM wanted EXCEPT ALL SELECT k FROM actual)
   ), all_items AS (SELECT j FROM actual UNION ALL SELECT j FROM wanted)
   SELECT NOT EXISTS(SELECT FROM differences)
    AND NOT EXISTS(SELECT FROM all_items WHERE nullif(j->>'source','') IS NULL
      OR nullif(j->>'source_ref','') IS NULL OR nullif(j->>'account','') IS NULL
      OR NOT coalesce(pg_input_is_valid(j->>'event_date','date'),false)
      OR jsonb_typeof(j->'signed_amount') IS DISTINCT FROM 'number')
    AND (SELECT count(*)=count(DISTINCT k) FROM actual)
   INTO verified;
   IF verified THEN RETURN result;END IF;
  END IF;
 END IF;
 -- A missing or stale snapshot is never treated as an empty or complete queue.
 RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='Expense review is waiting for the existing product refresh';
END
$function$;
