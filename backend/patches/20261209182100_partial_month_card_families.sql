-- Validate every usable card family with the original split contract. The
-- partial family remains in card detail and observed spending, without a guessed bill.
DO $migration$
DECLARE
 target regprocedure := 'public.lts_browser_month_overview_v393(date,date)'::regprocedure;
 definition text := pg_get_functiondef(target);
 anchor text := ' cycles:=lts_month_private_v393.projection_contract_v442(cycles,p_from,p_to);';
 cache_anchor text := ' cache_key:=lts_product_refresh_private_v415.month_key_v508(u,revision);';
 store_anchor text := 'cache_key=lts_product_refresh_private_v415.month_key_v508(u,revision)';
 finish_anchor text := ' j:=lts_month_private_v393.build(f,e,p_from,p_to,current_date);';
 partial_cards text := $guard$ IF cycles->>'complete'='false' THEN
   IF jsonb_typeof(cycles->'incomplete_families') IS DISTINCT FROM 'array' OR jsonb_array_length(cycles->'incomplete_families')=0 THEN
    RAISE EXCEPTION 'Missing incomplete card families';
   END IF;
   cycles:=jsonb_set(cycles,'{cards}',(SELECT coalesce(jsonb_agg(card ORDER BY ordinal),'[]'::jsonb)
    FROM jsonb_array_elements(cycles->'cards') WITH ORDINALITY x(card,ordinal)
    WHERE NOT ((cycles->'incomplete_families') ? (card->>'family'))));
 END IF;
$guard$;
BEGIN
 IF strpos(definition,partial_cards)=0 THEN
   IF strpos(definition,anchor)=0 OR strpos(definition,finish_anchor)=0 OR strpos(definition,cache_anchor)=0 OR strpos(definition,store_anchor)=0 THEN RAISE EXCEPTION 'Monthly reader changed'; END IF;
   definition:=replace(definition,cache_anchor,replace(cache_anchor,'cache_key:=','cache_key:=''partial-families-v1:''||'));
   definition:=replace(definition,store_anchor,replace(store_anchor,'cache_key=','cache_key=''partial-families-v1:''||'));
   definition:=replace(definition,anchor,partial_cards||anchor);
   EXECUTE replace(definition,finish_anchor,finish_anchor||$guard$
 IF cycles->>'complete'='false' THEN
  j:=j||jsonb_build_object('complete',false,'cash_complete',false,'incomplete_families',cycles->'incomplete_families');
 END IF;$guard$);
 END IF;
END $migration$;
