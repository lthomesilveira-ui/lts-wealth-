-- Exact, owner-confirmed answers for purchases not yet imported.
-- No financial sources are inserted, deleted, or rewritten by this migration.
CREATE TABLE lts_classification_private_v552.owner_answer_v555 (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES auth.users(id),
 merchant text NOT NULL,
 merchant_key text NOT NULL,
 purchase_date date NOT NULL,
 amount numeric(18,2) NOT NULL CHECK(amount>0 AND amount<1000000000000000),
 currency text NOT NULL DEFAULT 'BRL' CHECK(currency='BRL'),
 card_kind text NOT NULL CHECK(card_kind IN('product_last4','issuer')),
 card_key text NOT NULL,
 last4 text NOT NULL DEFAULT '',
 category text NOT NULL,
 confirmation_source text NOT NULL,
 evidence jsonb NOT NULL CHECK(jsonb_typeof(evidence)='object'),
 status text NOT NULL DEFAULT 'awaiting_source' CHECK(status IN
  ('awaiting_source','applied','already_classified','ambiguous','conflict','error','revoked')),
 active boolean NOT NULL DEFAULT true,
 applied_source_id uuid,
 last_error text,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 applied_at timestamptz,
 revoked_at timestamptz,
 UNIQUE(user_id,merchant_key,purchase_date,amount,currency,card_kind,card_key,last4),
 CHECK((card_kind='product_last4' AND last4 ~ '^[0-9]{4}$') OR (card_kind='issuer' AND last4='')),
 CHECK(length(merchant)>0 AND length(merchant_key)>0 AND length(card_key)>0
  AND card_key ~ '^[a-z0-9]+$' AND length(confirmation_source)>0 AND length(category)>0)
);
CREATE TABLE lts_classification_private_v552.owner_answer_event_v555 (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 answer_id uuid NOT NULL REFERENCES lts_classification_private_v552.owner_answer_v555(id),
 event text NOT NULL,
 source_id uuid,
 source_raw_hash text,
 before_decision jsonb,
 after_decision jsonb,
 details jsonb NOT NULL DEFAULT '{}',
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 undone_at timestamptz
);
CREATE INDEX owner_answer_event_lookup_v555 ON lts_classification_private_v552.owner_answer_event_v555(answer_id,created_at DESC);
CREATE UNIQUE INDEX owner_answer_issue_once_v555 ON lts_classification_private_v552.owner_answer_event_v555(answer_id,event,source_id)
 WHERE event IN('additional_matching_source_not_classified','ambiguous_sources','existing_classification_conflict','application_error');
ALTER TABLE lts_classification_private_v552.owner_answer_v555 ENABLE ROW LEVEL SECURITY;
ALTER TABLE lts_classification_private_v552.owner_answer_event_v555 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON lts_classification_private_v552.owner_answer_v555,
 lts_classification_private_v552.owner_answer_event_v555 FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION lts_classification_private_v552.answer_text_key_v555(t text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT regexp_replace(lower(translate(coalesce(t,''),
 'áàâãäéèêëíìîïóòôõöúùûüçÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ',
 'aaaaaeeeeiiiiooooouuuucAAAAAEEEEIIIIOOOOOUUUUC')),'[^a-z0-9]+','','g')
$$;
CREATE FUNCTION lts_classification_private_v552.answer_purchase_day_v555(s public.lts_open_finance_staging)
RETURNS date LANGUAGE plpgsql STABLE SET search_path='' AS $$
DECLARE t text:=nullif(s.raw_payload#>>'{creditCardMetadata,purchaseDate}','');
BEGIN
 IF t IS NULL THEN RETURN s.posting_date; END IF;
 IF t ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND pg_input_is_valid(t,'date') THEN RETURN t::date; END IF;
 IF t ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]+)?(Z|[+-][0-9]{2}:[0-9]{2})$'
 AND pg_input_is_valid(t,'timestamp with time zone') THEN RETURN (t::timestamptz AT TIME ZONE 'America/Sao_Paulo')::date; END IF;
 RETURN NULL; -- An invalid explicit purchase date never falls back to a different day.
END $$;
ALTER TABLE lts_classification_private_v552.owner_answer_v555 ADD CONSTRAINT owner_answer_key_consistent_v555
 CHECK(merchant_key=lts_classification_private_v552.answer_text_key_v555(merchant));
CREATE FUNCTION lts_classification_private_v552.answer_matches_v555(
 a lts_classification_private_v552.owner_answer_v555,s public.lts_open_finance_staging)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT coalesce(a.user_id=s.user_id AND s.resource_type='card_transaction'
 AND s.provider_deleted_at IS NULL AND s.currency=a.currency AND s.signed_amount=-a.amount
 AND s.normalized_payload->>'status' IN('PENDING','POSTED')
 AND lts_classification_private_v552.answer_purchase_day_v555(s)=a.purchase_date
 AND lts_classification_private_v552.answer_text_key_v555(s.description_raw)=a.merchant_key
 AND CASE a.card_kind
 WHEN 'product_last4' THEN
  lower(coalesce(s.normalized_payload->>'card_name','')) ~ ('(^|[^a-z])'||a.card_key||'([^a-z]|$)')
  AND s.normalized_payload->>'last4'=a.last4
  AND (s.raw_payload#>>'{creditCardMetadata,cardNumber}' IS NULL
   OR right(s.raw_payload#>>'{creditCardMetadata,cardNumber}',4)=a.last4)
 WHEN 'issuer' THEN
  lts_classification_private_v552.answer_text_key_v555(s.institution_name)=a.card_key
 ELSE false END,false)
$$;

CREATE FUNCTION lts_classification_private_v552.apply_answer_to_source_v555(p_source uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET lock_timeout='250ms' AS $$
DECLARE s public.lts_open_finance_staging%ROWTYPE;
 a lts_classification_private_v552.owner_answer_v555%ROWTYPE;
 old_row public.lts_v178_review_decision%ROWTYPE; old_json jsonb; new_json jsonb;
 count_sources integer; matched_ids uuid[]; outcome jsonb; error_state text; error_message text;
BEGIN
 SELECT * INTO s FROM public.lts_open_finance_staging WHERE id=p_source;
 IF NOT FOUND THEN RETURN jsonb_build_object('status','source_absent'); END IF;
 SELECT * INTO a FROM lts_classification_private_v552.owner_answer_v555 x
 WHERE x.active AND lts_classification_private_v552.answer_matches_v555(x,s)
 ORDER BY x.created_at,x.id LIMIT 1 FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('status','no_exact_answer'); END IF;
 IF a.applied_source_id IS NOT NULL THEN
  IF a.applied_source_id=s.id THEN RETURN jsonb_build_object('status',a.status,'replay',true,'answer_id',a.id); END IF;
  INSERT INTO lts_classification_private_v552.owner_answer_event_v555(answer_id,event,source_id,source_raw_hash,details)
  VALUES(a.id,'additional_matching_source_not_classified',s.id,s.raw_hash,jsonb_build_object('already_applied_source',a.applied_source_id)) ON CONFLICT DO NOTHING;
  RETURN jsonb_build_object('status','additional_source_not_classified','answer_id',a.id);
 END IF;
 -- Only one real imported purchase may claim this answer. A value/name match is insufficient.
 SELECT count(*),array_agg(x.id ORDER BY x.id) INTO count_sources,matched_ids
 FROM public.lts_open_finance_staging x WHERE x.user_id=a.user_id
 AND x.resource_type='card_transaction' AND x.signed_amount=-a.amount
 AND lts_classification_private_v552.answer_matches_v555(a,x);
 IF count_sources<>1 THEN
  UPDATE lts_classification_private_v552.owner_answer_v555 SET status='ambiguous',last_error='More than one exact source; no classification applied.' WHERE id=a.id;
  INSERT INTO lts_classification_private_v552.owner_answer_event_v555(answer_id,event,source_id,source_raw_hash,details)
  VALUES(a.id,'ambiguous_sources',s.id,s.raw_hash,jsonb_build_object('source_ids',matched_ids)) ON CONFLICT DO NOTHING;
  RETURN jsonb_build_object('status','ambiguous','answer_id',a.id,'source_count',count_sources);
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.lts_category_catalog c WHERE c.user_id=a.user_id AND c.active AND c.category=a.category) THEN
  UPDATE lts_classification_private_v552.owner_answer_v555 SET status='conflict',last_error='Confirmed category is absent or inactive; no category created.' WHERE id=a.id;
  RETURN jsonb_build_object('status','category_unavailable','answer_id',a.id);
 END IF;
 SELECT * INTO old_row FROM public.lts_v178_review_decision
 WHERE user_id=a.user_id AND source_table='lts_open_finance_staging' AND source_ref=s.id::text FOR UPDATE;
 IF FOUND THEN old_json:=to_jsonb(old_row); END IF;
 IF old_row.category_label IS NOT NULL AND old_row.category_label<>a.category THEN
  UPDATE lts_classification_private_v552.owner_answer_v555 SET status='conflict',last_error='Source already has another classification; existing decision preserved.' WHERE id=a.id;
  INSERT INTO lts_classification_private_v552.owner_answer_event_v555(answer_id,event,source_id,source_raw_hash,before_decision,details)
  VALUES(a.id,'existing_classification_conflict',s.id,s.raw_hash,old_json,jsonb_build_object('requested_category',a.category)) ON CONFLICT DO NOTHING;
  RETURN jsonb_build_object('status','conflict','answer_id',a.id);
 END IF;
 IF old_row.category_label=a.category THEN
  UPDATE lts_classification_private_v552.owner_answer_v555 SET status='already_classified',applied_source_id=s.id,applied_at=clock_timestamp(),last_error=NULL WHERE id=a.id;
  INSERT INTO lts_classification_private_v552.owner_answer_event_v555(answer_id,event,source_id,source_raw_hash,before_decision,after_decision)
  VALUES(a.id,'already_classified',s.id,s.raw_hash,old_json,old_json);
  RETURN jsonb_build_object('status','already_classified','answer_id',a.id,'source_id',s.id);
 END IF;
 INSERT INTO public.lts_v178_review_decision(user_id,source_table,source_ref,beneficiary,property_code,category_label,decision_basis,decided_at)
 VALUES(a.user_id,'lts_open_finance_staging',s.id::text,old_row.beneficiary,old_row.property_code,a.category,
 'explicit_owner_answer_v555:'||a.id::text,clock_timestamp())
 ON CONFLICT(user_id,source_table,source_ref) DO UPDATE SET category_label=excluded.category_label,
 decision_basis=excluded.decision_basis,decided_at=excluded.decided_at
 WHERE public.lts_v178_review_decision.category_label IS NULL
 RETURNING to_jsonb(lts_v178_review_decision.*) INTO new_json;
 IF new_json IS NULL THEN RAISE EXCEPTION 'Concurrent classification changed the source; no overwrite.'; END IF;
 INSERT INTO lts_classification_private_v552.owner_answer_event_v555(answer_id,event,source_id,source_raw_hash,before_decision,after_decision)
 VALUES(a.id,'applied',s.id,s.raw_hash,old_json,new_json);
 UPDATE lts_classification_private_v552.owner_answer_v555 SET status='applied',applied_source_id=s.id,applied_at=clock_timestamp(),last_error=NULL WHERE id=a.id;
 RETURN jsonb_build_object('status','applied','answer_id',a.id,'source_id',s.id,'category',a.category,'financial_effect','none');
EXCEPTION WHEN OTHERS THEN
 GET STACKED DIAGNOSTICS error_state=RETURNED_SQLSTATE,error_message=MESSAGE_TEXT;
 IF a.id IS NOT NULL THEN
  UPDATE lts_classification_private_v552.owner_answer_v555 SET status='error',last_error=error_state||':'||left(error_message,400) WHERE id=a.id;
  INSERT INTO lts_classification_private_v552.owner_answer_event_v555(answer_id,event,source_id,source_raw_hash,details)
  VALUES(a.id,'application_error',p_source,s.raw_hash,jsonb_build_object('sqlstate',error_state,'message',left(error_message,400))) ON CONFLICT DO NOTHING;
 END IF;
 RETURN jsonb_build_object('status','error','answer_id',a.id,'sqlstate',error_state);
END $$;

CREATE FUNCTION lts_classification_private_v552.imported_answer_trigger_v555()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 PERFORM lts_classification_private_v552.apply_answer_to_source_v555(NEW.id);
 RETURN NEW;
END $$;
CREATE TRIGGER owner_answer_import_v555 AFTER INSERT OR UPDATE OF user_id,resource_type,institution_name,description_raw,posting_date,
 signed_amount,currency,normalized_payload,raw_payload,provider_deleted_at
 ON public.lts_open_finance_staging FOR EACH ROW
 WHEN(NEW.resource_type='card_transaction' AND NEW.signed_amount<0 AND NEW.provider_deleted_at IS NULL)
 EXECUTE FUNCTION lts_classification_private_v552.imported_answer_trigger_v555();

CREATE FUNCTION lts_classification_private_v552.revoke_answer_v555(p_answer uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET lock_timeout='250ms' AS $$
DECLARE a lts_classification_private_v552.owner_answer_v555%ROWTYPE;
 e lts_classification_private_v552.owner_answer_event_v555%ROWTYPE; current_decision jsonb; restored jsonb;
BEGIN
 SELECT * INTO STRICT a FROM lts_classification_private_v552.owner_answer_v555 WHERE id=p_answer FOR UPDATE;
 IF NOT a.active THEN RETURN jsonb_build_object('status','revoked','replay',true); END IF;
 SELECT * INTO e FROM lts_classification_private_v552.owner_answer_event_v555
 WHERE answer_id=a.id AND event='applied' AND undone_at IS NULL ORDER BY created_at DESC LIMIT 1;
 IF FOUND THEN
  SELECT to_jsonb(d) INTO current_decision FROM public.lts_v178_review_decision d
  WHERE user_id=a.user_id AND source_table='lts_open_finance_staging' AND source_ref=e.source_id::text FOR UPDATE;
  IF current_decision IS DISTINCT FROM e.after_decision THEN RAISE EXCEPTION 'A later classification exists; automatic undo refused.'; END IF;
  UPDATE public.lts_v178_review_decision SET
   beneficiary=e.before_decision->>'beneficiary',property_code=e.before_decision->>'property_code',
   category_label=e.before_decision->>'category_label',
   decision_basis=coalesce(e.before_decision->>'decision_basis','owner_answer_revoked_v555:'||a.id::text),
   decided_at=coalesce((e.before_decision->>'decided_at')::timestamptz,clock_timestamp())
  WHERE user_id=a.user_id AND source_table='lts_open_finance_staging' AND source_ref=e.source_id::text
  RETURNING to_jsonb(lts_v178_review_decision.*) INTO restored;
  UPDATE lts_classification_private_v552.owner_answer_event_v555 SET undone_at=clock_timestamp() WHERE id=e.id;
 END IF;
 UPDATE lts_classification_private_v552.owner_answer_v555 SET active=false,status='revoked',revoked_at=clock_timestamp() WHERE id=a.id;
 INSERT INTO lts_classification_private_v552.owner_answer_event_v555(answer_id,event,source_id,before_decision,after_decision)
 VALUES(a.id,'revoked',a.applied_source_id,current_decision,restored);
 RETURN jsonb_build_object('status','revoked','answer_id',a.id,'restored_prior_classification',e.id IS NOT NULL,'financial_effect','none');
END $$;
REVOKE ALL ON FUNCTION lts_classification_private_v552.answer_text_key_v555(text),
 lts_classification_private_v552.answer_purchase_day_v555(public.lts_open_finance_staging),
 lts_classification_private_v552.answer_matches_v555(lts_classification_private_v552.owner_answer_v555,public.lts_open_finance_staging),
 lts_classification_private_v552.apply_answer_to_source_v555(uuid),
 lts_classification_private_v552.imported_answer_trigger_v555(),
 lts_classification_private_v552.revoke_answer_v555(uuid)
 FROM PUBLIC,anon,authenticated,service_role;
