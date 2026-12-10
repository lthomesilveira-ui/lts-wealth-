-- Retain a continuous installment series when the issuer changes only the purchase clock.
CREATE OR REPLACE FUNCTION public.lts_c6_contract_clock_rows_v349(p_rows jsonb)
 RETURNS jsonb
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
WITH tagged AS MATERIALIZED(
 SELECT r, r->>'contract_key' old_key,
 jsonb_set((r->>'contract_key')::jsonb,'{3}',to_jsonb(r->>'purchase_date'))::text civil_key,
 (((r->>'contract_key')::jsonb)->>3)::timestamptz purchase_instant
 FROM jsonb_array_elements(coalesce(p_rows,'[]'::jsonb))r
), blocks AS(
 SELECT civil_key,old_key,count(*) n,min((r->>'installment_number')::int) first_n,
        max((r->>'installment_number')::int) last_n FROM tagged GROUP BY civil_key,old_key
), proved AS(
 SELECT civil_key FROM tagged GROUP BY civil_key
 HAVING (bool_or(r->>'provider_status'='DOCUMENTED') OR (
   bool_and(r->>'provider_status'='POSTED' AND nullif(r->>'bill_id','') IS NOT NULL)
   AND count(*)=count(DISTINCT r->>'bill_id')
   AND min((r->>'installment_number')::int)=1
   AND max((r->>'installment_number')::int)=count(*)
   AND (SELECT max(b.first_n)>min(b.last_n) FROM blocks b WHERE b.civil_key=tagged.civil_key)
 ))
 AND count(DISTINCT old_key)=2
 AND max(purchase_instant)-min(purchase_instant)=interval '3 hours'
 AND bool_and(r->>'purchase_date'=((purchase_instant AT TIME ZONE 'America/Sao_Paulo')::date)::text)
 AND count(*)=count(DISTINCT r->>'installment_number')
 AND count(DISTINCT r->>'cycle_offset')=1
 AND max((r->>'amount')::numeric)-min((r->>'amount')::numeric)<=0.15
 AND (SELECT min(n) FROM blocks b WHERE b.civil_key=tagged.civil_key)>=2
)
SELECT coalesce(jsonb_agg(CASE WHEN p.civil_key IS NULL THEN t.r
 ELSE jsonb_set(t.r,'{contract_key}',to_jsonb(t.civil_key))END ORDER BY t.r->>'source_id'),'[]'::jsonb)
FROM tagged t LEFT JOIN proved p USING(civil_key)
$function$;
