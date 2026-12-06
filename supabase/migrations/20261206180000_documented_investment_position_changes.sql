-- Recognize documented changes in a combined checking/investment position.
-- These are dated balance observations, never fabricated bank transactions.
CREATE TABLE lts_month_private_v393.position_change_evidence (
  user_id uuid NOT NULL,
  account_ref text NOT NULL,
  closing_day date NOT NULL,
  opening_observation uuid NOT NULL REFERENCES public.lts_open_finance_observation(id),
  closing_observation uuid NOT NULL REFERENCES public.lts_open_finance_observation(id),
  investment_source uuid NOT NULL REFERENCES public.lts_open_finance_staging(id),
  bank_sources uuid[] NOT NULL,
  change_brl numeric(18,2) NOT NULL CHECK (change_brl <> 0),
  PRIMARY KEY(user_id,account_ref,closing_day),
  CHECK (opening_observation <> closing_observation)
);
REVOKE ALL ON lts_month_private_v393.position_change_evidence FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION lts_month_private_v393.position_events(owner_id uuid, bank_anchors jsonb, ledger jsonb)
RETURNS jsonb LANGUAGE sql STABLE SET search_path='' SET timezone='America/Sao_Paulo'
AS $body$
WITH registered AS MATERIALIZED (
 SELECT a.*,s.connection_id,s.posting_date AS product_day,s.normalized_payload->>'item_id' AS item
 FROM lts_month_private_v393.position_change_evidence a
 JOIN public.lts_open_finance_staging s ON s.id=a.investment_source AND s.user_id=a.user_id
   AND s.provider_account_ref=a.account_ref AND s.institution_code='237' AND s.provider_deleted_at IS NULL
 WHERE a.user_id=owner_id AND a.closing_day<current_date AND a.closing_day>
   (SELECT (b->>'date')::date FROM jsonb_array_elements(bank_anchors) b WHERE b->>'bank'='Bradesco')
), products AS MATERIALIZED (
 SELECT p.investment_source FROM (SELECT DISTINCT investment_source,product_day FROM registered) p
 WHERE EXISTS (SELECT FROM jsonb_array_elements(lts_month_private_v393.included_sweeps(owner_id,p.product_day,p.product_day)) sweep
  WHERE sweep->>'open_finance_id'=p.investment_source::text)
), endpoints AS MATERIALIZED (
 SELECT DISTINCT o.id,o.connection_id,o.provider_record_id,
   (o.normalized_payload->>'as_of')::timestamptz AS stamp,(o.normalized_payload->>'amount')::numeric AS amount
 FROM registered a JOIN public.lts_open_finance_observation o ON o.id IN(a.opening_observation,a.closing_observation)
 WHERE o.user_id=a.user_id AND o.connection_id=a.connection_id AND o.resource_type='balance'
   AND o.provider_record_id=a.item||':'||a.account_ref AND o.normalized_payload->>'account_type'='CHECKING_ACCOUNT'
   AND o.raw_payload->>'currencyCode'='BRL' AND jsonb_typeof(o.raw_payload->'balance')='number'
   AND (o.raw_payload->'balance')=(o.raw_payload#>'{bankData,closingBalance}')
   AND (o.raw_payload->'balance')=(o.raw_payload#>'{bankData,automaticallyInvestedBalance}')
   AND (o.raw_payload->>'balance')::numeric=(o.normalized_payload->>'amount')::numeric
), valid_endpoints AS MATERIALIZED (
 SELECT e.* FROM endpoints e WHERE NOT EXISTS(
   SELECT FROM public.lts_open_finance_observation n
   WHERE n.user_id=owner_id AND n.connection_id=e.connection_id AND n.provider_record_id=e.provider_record_id
    AND n.resource_type='balance' AND n.normalized_payload->>'account_type'='CHECKING_ACCOUNT'
    AND n.observed_at>=e.stamp::date::timestamptz
    AND (n.normalized_payload->>'as_of')::timestamptz>=e.stamp
    AND (n.normalized_payload->>'as_of')::timestamptz<(e.stamp::date+1)::timestamptz
    AND ((n.normalized_payload->>'as_of')::timestamptz>e.stamp
     OR n.normalized_payload->>'amount' IS NULL OR (n.normalized_payload->>'amount')::numeric IS DISTINCT FROM e.amount
     OR n.raw_payload#>'{bankData,automaticallyInvestedBalance}' IS DISTINCT FROM to_jsonb(e.amount)
     OR n.raw_payload#>'{bankData,closingBalance}' IS DISTINCT FROM to_jsonb(e.amount)))
), docs AS MATERIALIZED (
 SELECT a.*,p.stamp AS opening_at,q.stamp AS closing_at,p.amount AS opening_amount,q.amount AS closing_amount
 FROM registered a JOIN products USING(investment_source)
 JOIN valid_endpoints p ON p.id=a.opening_observation JOIN valid_endpoints q ON q.id=a.closing_observation
 WHERE p.stamp::date=a.closing_day-1 AND q.stamp::date=a.closing_day
   AND p.stamp::date >= (SELECT (b->>'date')::date FROM jsonb_array_elements(bank_anchors) b WHERE b->>'bank'='Bradesco')
), checked AS (
 SELECT d.* FROM docs d
 CROSS JOIN LATERAL (
  SELECT coalesce(array_agg(t.id ORDER BY t.id),'{}'::uuid[]) AS ids,
   coalesce(sum(t.signed_amount) FILTER(WHERE t.id<>d.investment_source),0) AS cash_net,
   coalesce(bool_and(CASE WHEN t.id=d.investment_source THEN NOT EXISTS(
     SELECT FROM jsonb_array_elements(ledger) e WHERE e->>'open_finance_id'=t.id::text OR e->>'source_ref'=t.id::text)
   ELSE (SELECT count(*)=1 AND bool_and((e->>'signed_amount')::numeric=t.signed_amount
        AND e->>'account'='Bradesco' AND e->>'event_date'=t.posting_date::text
        AND (coalesce((e->>'bank_confirmed')::boolean,false) OR coalesce((e->>'realization_confirmed')::boolean,false)))
      FROM jsonb_array_elements(ledger) e WHERE e->>'open_finance_id'=t.id::text OR e->>'source_ref'=t.id::text) END),true) AS ledger_matches
  FROM public.lts_open_finance_staging t WHERE t.user_id=d.user_id AND t.connection_id=d.connection_id
   AND t.provider_account_ref=d.account_ref AND t.resource_type='transaction' AND t.currency='BRL'
   AND t.provider_deleted_at IS NULL AND t.signed_amount<>0
   AND (t.occurred_at>d.opening_at AND t.occurred_at<=d.closing_at
        OR (t.occurred_at IS NULL AND t.posting_date BETWEEN d.opening_at::date AND d.closing_day))
 ) m
 WHERE m.ids=ARRAY(SELECT id FROM unnest(d.bank_sources) id ORDER BY id)
 AND m.ledger_matches AND d.closing_amount-d.opening_amount-m.cash_net=d.change_brl
 AND NOT EXISTS(SELECT FROM jsonb_array_elements(ledger) e WHERE e->>'source'='bank_position_change'
    AND e->>'source_ref'=d.closing_observation::text)
)
SELECT coalesce(jsonb_agg(jsonb_build_object(
 'source','bank_position_change','source_ref',closing_observation,'event_date',closing_day,
 'account','Bradesco','account_assignment','assigned','signed_amount',change_brl,
 'description','Variação de posição do Invest Fácil','category','Variação de posição',
 'direction',CASE WHEN change_brl>0 THEN 'entrada' ELSE 'saida' END,
 'non_cash_marker',true,'excluded_from_spend',true,'confidence','documented_position',
 'position_evidence',jsonb_build_object('opening_source',opening_observation,'closing_source',closing_observation,
    'opening_at',opening_at,'closing_at',closing_at,'opening_balance',opening_amount,
    'closing_balance',closing_amount,'bank_sources',bank_sources)
) ORDER BY closing_day),'[]'::jsonb) FROM checked;
$body$;
REVOKE ALL ON FUNCTION lts_month_private_v393.position_events(uuid,jsonb,jsonb) FROM PUBLIC,anon,authenticated,service_role;

DO $install$
DECLARE target record; original text;
 marker text:=' -- Preserve older history and projected events; replace only the recent context.';
BEGIN
 FOR target IN SELECT * FROM (VALUES
  ('public.lts_browser_flow_pre_v238(date,date)'::regprocedure,'f749edda21bf3f4f869e559acd78680a'),
  ('public.lts_flow_cache_pre_v240(uuid,date,date)'::regprocedure,'4b91be5f63c982126a7f1ac6028cc340')
 ) x(signature,expected_hash) LOOP
  original:=pg_get_functiondef(target.signature);
  IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=target.signature)<>target.expected_hash
     OR strpos(original,marker)=0 THEN RAISE EXCEPTION 'Unexpected flow position builder'; END IF;
  EXECUTE replace(original,marker,$add$
 DECLARE measured_positions jsonb:=lts_month_private_v393.position_events(u,anchors,recent);
 BEGIN
  recent:=recent||measured_positions;
  added:=added||measured_positions;
 END;
$add$||marker);
 END LOOP;
END $install$;
