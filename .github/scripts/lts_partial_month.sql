-- Exercise the deployed monthly reader change against a partial and confirmed invoice.
BEGIN;
CREATE SCHEMA lts_month_private_v393;
CREATE SCHEMA lts_product_refresh_private_v415;
\ir ../../backend/patches/v442/projection_contract.sql
CREATE FUNCTION lts_product_refresh_private_v415.month_key_v508(uuid,text)
 RETURNS text LANGUAGE sql AS $$ SELECT 'fixture'::text $$;
CREATE FUNCTION lts_month_private_v393.build(jsonb,jsonb,date,date,date)
 RETURNS jsonb LANGUAGE sql AS $$ SELECT jsonb_build_object('cash_complete',true,'cards',$1->'cards') $$;
CREATE FUNCTION public.lts_browser_month_overview_v393(p_from date,p_to date)
 RETURNS jsonb LANGUAGE plpgsql AS $reader$
DECLARE cycles jsonb:=current_setting('test.month_cards')::jsonb;u uuid;revision text;f jsonb;e jsonb;j jsonb;cache_key text;
BEGIN
 cache_key:=lts_product_refresh_private_v415.month_key_v508(u,revision);
 cycles:=lts_month_private_v393.projection_contract_v442(cycles,p_from,p_to);
 f:=cycles;
 j:=lts_month_private_v393.build(f,e,p_from,p_to,current_date);
 IF cache_key=lts_product_refresh_private_v415.month_key_v508(u,revision) THEN RETURN j; END IF;
 RAISE EXCEPTION 'Cache fingerprint mismatch';
END $reader$;
\ir ../../backend/patches/20261209182100_partial_month_card_families.sql
DO $test$
DECLARE month date:=date_trunc('month',current_date); item jsonb;cycle jsonb;bank jsonb;card jsonb;source jsonb;result jsonb;
BEGIN
 item:=jsonb_build_object('amount',35,'provider_status','PROJECTED');
 cycle:=jsonb_build_object('month',month,'amount',35,'items',jsonb_build_array(item));
 bank:=jsonb_build_object('family','other','cycles',jsonb_build_array(cycle));
 card:=jsonb_build_object('family','c6','cycles',jsonb_build_array(cycle||jsonb_build_object('amount',null,'complete',false)));
 source:=jsonb_build_object('complete',false,'incomplete_families',jsonb_build_array('c6'),'cards',jsonb_build_array(bank,card));
 PERFORM set_config('test.month_cards',source::text,true);
 result:=public.lts_browser_month_overview_v393(month,month);
 IF result->>'cash_complete' IS DISTINCT FROM 'false' OR jsonb_array_length(result->'cards')<>1
  OR result#>>'{cards,0,family}' IS DISTINCT FROM 'other' OR result#>>'{cards,0,cycles,0,projected_amount}' IS DISTINCT FROM '35'
  THEN RAISE EXCEPTION 'Partial source affected verified card or returned a certified total'; END IF;
 card:=jsonb_build_object('family','c6','cycles',jsonb_build_array(cycle));
 source:=jsonb_build_object('complete',true,'cards',jsonb_build_array(bank,card));
 PERFORM set_config('test.month_cards',source::text,true);
 result:=public.lts_browser_month_overview_v393(month,month);
 IF result->>'cash_complete' IS DISTINCT FROM 'true' OR jsonb_array_length(result->'cards')<>2
  OR result#>>'{cards,1,cycles,0,projected_amount}' IS DISTINCT FROM '35' THEN RAISE EXCEPTION 'Confirmed family lost'; END IF;
END $test$;
ROLLBACK;
