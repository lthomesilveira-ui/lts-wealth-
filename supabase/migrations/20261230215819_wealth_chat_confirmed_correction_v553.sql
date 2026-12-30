-- An explicit conversational correction only updates the owner's existing
-- classification. The previous receipt and bank observation must still agree.
-- No source values, dates, movements, forecasts or merchant rules are written.
CREATE INDEX lts_chat_correction_request_v553 ON public.lts_access_audit(user_id,(meta->>'request_id'))
  WHERE action='chat_classification_correction_v553';
CREATE FUNCTION public.lts_chat_classification_v553(
  p_action text,
  p_source_table text,
  p_source_ref text,
  p_expected_raw_hash text DEFAULT NULL,
  p_expected jsonb DEFAULT NULL,
  p_category text DEFAULT NULL,
  p_beneficiary text DEFAULT NULL,
  p_property_code text DEFAULT NULL,
  p_request_id uuid DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO '' SET timezone TO 'America/Sao_Paulo' SET statement_timeout TO '8s'
AS $function$
DECLARE
  u uuid:=public.lts_browser_assert_user_v1();
  d public.lts_v178_review_decision%rowtype;
  old_receipt jsonb; receipt jsonb; prior_request jsonb;
  cat text; person text; property text; observation_hash text;
BEGIN
  IF p_action NOT IN ('preview','correct') OR p_action IS NULL
    OR p_source_table IS NULL OR p_source_ref IS NULL OR length(p_source_ref)>180
  THEN RAISE EXCEPTION 'Escolha a classificação a corrigir.' USING ERRCODE='22023'; END IF;

  IF p_action='correct' THEN
    IF p_request_id IS NULL OR p_expected IS NULL OR jsonb_typeof(p_expected)<>'object' THEN
      RAISE EXCEPTION 'Confira a classificação anterior antes de corrigir.' USING ERRCODE='22023';
    END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended('card-review:'||u::text,526));
    SELECT * INTO d FROM public.lts_v178_review_decision
      WHERE user_id=u AND source_table=p_source_table AND source_ref=p_source_ref FOR UPDATE;
  ELSE
    SELECT * INTO d FROM public.lts_v178_review_decision
      WHERE user_id=u AND source_table=p_source_table AND source_ref=p_source_ref;
  END IF;
  IF NOT FOUND OR d.category_label IS NULL THEN
    RAISE EXCEPTION 'A classificação anterior não está disponível. Confira o item.' USING ERRCODE='PT409';
  END IF;
  IF d.decision_basis NOT IN ('authenticated_user_v226','authenticated_user_v229',
    'authenticated_flow_v290','authenticated_series_default_v526','authenticated_chat_correction_v553') THEN
    RAISE EXCEPTION 'Confira esta classificação em Ações antes de alterar.' USING ERRCODE='PT409';
  END IF;

  IF p_source_table='lts_open_finance_staging' THEN
    IF p_source_ref !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
      OR p_expected_raw_hash IS NULL OR p_expected_raw_hash !~ '^[0-9a-f]{64}$' THEN
      RAISE EXCEPTION 'Atualize a compra antes de corrigir.' USING ERRCODE='PT409';
    END IF;
    IF p_action='correct' THEN
      SELECT raw_hash INTO observation_hash FROM public.lts_open_finance_staging
        WHERE user_id=u AND id=p_source_ref::uuid AND provider_deleted_at IS NULL FOR SHARE;
    ELSE
      SELECT raw_hash INTO observation_hash FROM public.lts_open_finance_staging
        WHERE user_id=u AND id=p_source_ref::uuid AND provider_deleted_at IS NULL;
    END IF;
    IF NOT FOUND OR observation_hash IS DISTINCT FROM p_expected_raw_hash THEN
      RAISE EXCEPTION 'A compra foi atualizada. Confira a classificação novamente.' USING ERRCODE='PT409';
    END IF;
  END IF;
  receipt:=jsonb_build_object('category',d.category_label,'beneficiary',d.beneficiary,
    'property_code',d.property_code,'decided_at',d.decided_at,'basis',d.decision_basis);
  IF p_action='preview' THEN
    RETURN jsonb_build_object('ok',true,'source_table',p_source_table,'source_ref',p_source_ref,'receipt',receipt);
  END IF;
  cat:=public.lts_category_name_v290(u,coalesce(nullif(trim(p_category),''),d.category_label));
  person:=coalesce(nullif(trim(p_beneficiary),''),d.beneficiary);
  property:=coalesce(nullif(trim(p_property_code),''),d.property_code);
  IF cat IS NULL OR NOT EXISTS(SELECT FROM public.lts_category_catalog WHERE user_id=u AND active AND category=cat)
    OR cat IN ('A classificar','Sem categoria','Não identificado','—')
    OR person IS NOT NULL AND person NOT IN ('Lucas','Larissa','Benjamin','Rafiki')
    OR property IS NOT NULL AND property NOT IN ('cipo396','other_property','not_property') THEN
    RAISE EXCEPTION 'Escolha uma classificação existente.' USING ERRCODE='22023';
  END IF;
  IF cat IN ('Saúde','Educação','Vestuário') AND person IS NULL THEN
    RAISE EXCEPTION 'Confirme de quem é esta despesa.' USING ERRCODE='22023';
  END IF;
  SELECT meta INTO prior_request FROM public.lts_access_audit WHERE user_id=u
    AND action='chat_classification_correction_v553' AND meta->>'request_id'=p_request_id::text
    ORDER BY created_at DESC LIMIT 1;
  IF FOUND THEN
    IF prior_request->>'source_table'=p_source_table AND prior_request->>'source_ref'=p_source_ref
      AND prior_request->'before'=p_expected AND prior_request->'after'=receipt
      AND receipt->>'category'=cat AND receipt->>'beneficiary' IS NOT DISTINCT FROM person
      AND receipt->>'property_code' IS NOT DISTINCT FROM property THEN
      RETURN jsonb_build_object('ok',true,'idempotent',true,'source_table',p_source_table,
        'source_ref',p_source_ref,'receipt',receipt,'financial_effect','none');
    END IF;
    RAISE EXCEPTION 'Esta correção mudou. Confira a classificação atual.' USING ERRCODE='PT409';
  END IF;
  IF receipt IS DISTINCT FROM p_expected THEN
    RAISE EXCEPTION 'A classificação mudou fora desta conversa. Confira antes de corrigir.' USING ERRCODE='PT409';
  END IF;
  old_receipt:=receipt;
  UPDATE public.lts_v178_review_decision SET category_label=cat,beneficiary=person,
    property_code=property,decided_at=clock_timestamp(),
    -- Keep the existing installment learning contract. It still uses exact
    -- purchase identities and respects separately confirmed exceptions.
    decision_basis=d.decision_basis
    WHERE user_id=u AND source_table=p_source_table AND source_ref=p_source_ref
    RETURNING * INTO STRICT d;
  receipt:=jsonb_build_object('category',d.category_label,'beneficiary',d.beneficiary,
    'property_code',d.property_code,'decided_at',d.decided_at,'basis',d.decision_basis);
  INSERT INTO public.lts_access_audit(user_id,email,action,meta) VALUES
    (u,lower(coalesce(auth.jwt()->>'email','')),'chat_classification_correction_v553',
      jsonb_build_object('source_table',p_source_table,'source_ref',p_source_ref,
        'request_id',p_request_id,'before',old_receipt,'after',receipt,
        'bank_raw_hash',observation_hash,'financial_effect','none'));
  RETURN jsonb_build_object('ok',true,'source_table',p_source_table,'source_ref',p_source_ref,
    'receipt',receipt,'financial_effect','none');
END $function$;
REVOKE ALL ON FUNCTION public.lts_chat_classification_v553(text,text,text,text,jsonb,text,text,text,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.lts_chat_classification_v553(text,text,text,text,jsonb,text,text,text,uuid) TO authenticated;
COMMENT ON FUNCTION public.lts_chat_classification_v553(text,text,text,text,jsonb,text,text,text,uuid)
  IS 'Explicit owner correction of an existing classification; checks prior receipt and unchanged source; no financial movement or merchant rule.';
