-- The mobile client already follows the durable refresh ticket. Compute the
-- historical reference and recurring entries in the worker's long transaction.
ALTER TABLE lts_product_refresh_private_v415.queue
  ADD COLUMN projection_inputs_requested boolean NOT NULL DEFAULT false;

CREATE FUNCTION lts_product_refresh_private_v415.request_projection_inputs(p_owner uuid)
RETURNS jsonb LANGUAGE plpgsql SET search_path TO '' AS $fn$
DECLARE ticket jsonb;
BEGIN
  IF NOT lts_product_refresh_private_v415.allowed_owner(p_owner) THEN
    RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='Not authorized';
  END IF;
  IF EXISTS (SELECT 1 FROM lts_product_refresh_private_v415.queue
             WHERE user_id=p_owner AND projection_inputs_requested AND state IN ('pending','running')) THEN
    ticket := lts_product_refresh_private_v415.status(p_owner);
  ELSE
    ticket := lts_product_refresh_private_v415.enqueue(p_owner,'manual',true);
    UPDATE lts_product_refresh_private_v415.queue SET projection_inputs_requested=true WHERE user_id=p_owner;
  END IF;
  RETURN jsonb_build_object('version','projection-refresh-request-v504','refreshed',false,'refresh',ticket);
END $fn$;
REVOKE ALL ON FUNCTION lts_product_refresh_private_v415.request_projection_inputs(uuid) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION lts_projection_private_v412.refresh()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' SET timezone TO 'America/Sao_Paulo' AS $fn$
BEGIN
  RETURN lts_product_refresh_private_v415.request_projection_inputs(public.lts_browser_assert_user_v1());
END $fn$;

DO $install$
DECLARE
  signature regprocedure := 'lts_product_refresh_private_v415.run_claimed()'::regprocedure;
  old_sql text := pg_get_functiondef(signature);
  anchor text := '  expected_card_revision:=lts_product_refresh_private_v415.card_source_key(u);';
  stage text := $stage$
  IF q.projection_inputs_requested THEN
    PERFORM pg_advisory_xact_lock(hashtextextended(u::text,166));
    PERFORM lts_projection_private_v412.refresh_reference(u,current_date);
    PERFORM public.lts_recurring_materialize_v366(u,current_date);
    PERFORM lts_projection_private_v412.invalidate_reads(u);
    -- These routines can change the source epoch. Let the next claim publish
    -- from the new inputs with all original version and freshness guards.
    UPDATE lts_product_refresh_private_v415.queue SET projection_inputs_requested=false,
      state='pending', attempts=0, next_attempt_at=clock_timestamp(), last_error_code=NULL,
      claim_token=NULL,claimed_version=NULL,claimed_epoch=NULL,lease_expires_at=NULL
    WHERE user_id=u AND claim_token=token;
    IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P0415',MESSAGE='Refresh superseded'; END IF;
    PERFORM set_config('lts.product_refresh_claim','',false);
    RETURN jsonb_build_object('ok',true,'projection_inputs_prepared',true);
  END IF;
$stage$;
BEGIN
  IF (length(old_sql)-length(replace(old_sql,anchor,''))) <> length(anchor) THEN
    RAISE EXCEPTION 'Unexpected product refresh definition';
  END IF;
  EXECUTE replace(old_sql,anchor,stage||anchor);
END $install$;
