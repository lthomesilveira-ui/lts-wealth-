\set ON_ERROR_STOP on
BEGIN;
SET LOCAL request.jwt.claims='{"sub":"00000000-0000-4000-8000-000000000010","email":"owner@example.invalid","role":"authenticated"}';
DO $test$
DECLARE
 src text:='00000000-0000-4000-8000-000000000001'; tbl text:='lts_open_finance_staging';
 request uuid:='00000000-0000-4000-8000-000000000020';
 expected jsonb; after_receipt jsonb; result jsonb; original jsonb; final_rows jsonb; count_before int; checks int:=0;
BEGIN
 SELECT jsonb_agg(to_jsonb(s) ORDER BY id) INTO original FROM public.lts_open_finance_staging s;
 result:=public.lts_chat_classification_v553('preview',tbl,src,repeat('a',64));expected:=result->'receipt';
 IF result->>'ok'<>'true' OR expected->>'category'<>'Presentes' THEN RAISE EXCEPTION 'preview';END IF;checks:=checks+1;
 IF EXISTS(SELECT FROM public.lts_access_audit) THEN RAISE EXCEPTION 'read wrote an audit';END IF;checks:=checks+1;
 result:=public.lts_chat_classification_v553('correct',tbl,src,repeat('a',64),expected,'Saúde','Larissa',null,request);
 after_receipt:=result->'receipt';
 IF result->>'ok'<>'true' OR after_receipt->>'category'<>'Saúde' OR after_receipt->>'beneficiary'<>'Larissa'
  OR after_receipt->>'basis'<>'authenticated_user_v226' THEN RAISE EXCEPTION 'correction / learning contract';END IF;checks:=checks+1;
 IF (SELECT count(*) FROM public.lts_access_audit)<>1 THEN RAISE EXCEPTION 'one audit';END IF;checks:=checks+1;
 result:=public.lts_chat_classification_v553('correct',tbl,src,repeat('a',64),expected,'Saúde','Larissa',null,request);
 IF result->>'idempotent'<>'true' OR result->'receipt'<>after_receipt OR (SELECT count(*) FROM public.lts_access_audit)<>1 THEN RAISE EXCEPTION 'idempotent correction';END IF;checks:=checks+1;
 BEGIN
  PERFORM public.lts_chat_classification_v553('correct',tbl,src,repeat('a',64),expected,'Restaurantes',null,null,'00000000-0000-4000-8000-000000000021');
  RAISE EXCEPTION 'stale previous receipt accepted';
 EXCEPTION WHEN SQLSTATE 'PT409' THEN checks:=checks+1; END;
 BEGIN
  PERFORM public.lts_chat_classification_v553('correct',tbl,src,repeat('a',64),after_receipt,'Invented category',null,null,'00000000-0000-4000-8000-000000000022');
  RAISE EXCEPTION 'invented category accepted';
 EXCEPTION WHEN SQLSTATE '22023' THEN checks:=checks+1; END;
 BEGIN
  PERFORM public.lts_chat_classification_v553('correct',tbl,src,repeat('a',64),after_receipt,'Saúde','Invented person',null,'00000000-0000-4000-8000-000000000023');
  RAISE EXCEPTION 'invented person accepted';
 EXCEPTION WHEN SQLSTATE '22023' THEN checks:=checks+1; END;
 BEGIN
  PERFORM public.lts_chat_classification_v553('correct',tbl,src,repeat('a',64),after_receipt,'Presentes',null,'invented-property','00000000-0000-4000-8000-000000000024');
  RAISE EXCEPTION 'invented property accepted';
 EXCEPTION WHEN SQLSTATE '22023' THEN checks:=checks+1; END;
 BEGIN
  PERFORM public.lts_chat_classification_v553('preview',tbl,src,repeat('f',64));
  RAISE EXCEPTION 'changed bank observation accepted';
 EXCEPTION WHEN SQLSTATE 'PT409' THEN checks:=checks+1; END;
 BEGIN
  PERFORM public.lts_chat_classification_v553('correct',tbl,src,repeat('a',64),after_receipt,'Presentes',null,null,null);
  RAISE EXCEPTION 'missing request identity accepted';
 EXCEPTION WHEN SQLSTATE '22023' THEN checks:=checks+1; END;
 PERFORM set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000099","role":"authenticated"}',true);
 BEGIN
  PERFORM public.lts_chat_classification_v553('preview',tbl,src,repeat('a',64));
  RAISE EXCEPTION 'other owner saw receipt';
 EXCEPTION WHEN SQLSTATE 'PT409' THEN checks:=checks+1; END;
 BEGIN
  PERFORM public.lts_chat_classification_v553('correct',tbl,src,repeat('a',64),after_receipt,'Presentes',null,null,'00000000-0000-4000-8000-000000000025');
  RAISE EXCEPTION 'other owner changed classification';
 EXCEPTION WHEN SQLSTATE 'PT409' THEN checks:=checks+1; END;
 PERFORM set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000010","role":"authenticated"}',true);
 BEGIN
  PERFORM public.lts_chat_classification_v553('correct',tbl,'00000000-0000-4000-8000-000000000002',repeat('b',64),
   public.lts_chat_classification_v553('preview',tbl,'00000000-0000-4000-8000-000000000002',repeat('b',64))->'receipt','Saúde',null,null,'00000000-0000-4000-8000-000000000026');
  RAISE EXCEPTION 'health without person accepted';
 EXCEPTION WHEN SQLSTATE '22023' THEN checks:=checks+1; END;
 IF has_function_privilege('anon','public.lts_chat_classification_v553(text,text,text,text,jsonb,text,text,text,uuid)','EXECUTE') THEN RAISE EXCEPTION 'anonymous execution';END IF;checks:=checks+1;
 IF NOT has_function_privilege('authenticated','public.lts_chat_classification_v553(text,text,text,text,jsonb,text,text,text,uuid)','EXECUTE') THEN RAISE EXCEPTION 'authenticated execution missing';END IF;checks:=checks+1;
 SELECT jsonb_agg(to_jsonb(s) ORDER BY id) INTO final_rows FROM public.lts_open_finance_staging s;
 IF final_rows<>original THEN RAISE EXCEPTION 'financial source changed';END IF;checks:=checks+1;
 IF (SELECT count(*) FROM public.lts_v178_review_decision)<>2 OR (SELECT count(*) FROM public.lts_category_catalog)<>5 THEN RAISE EXCEPTION 'new decision or category created';END IF;checks:=checks+1;
 IF (SELECT count(*) FROM public.lts_access_audit)<>1 THEN RAISE EXCEPTION 'failed attempts wrote audits';END IF;checks:=checks+1;
 RAISE NOTICE 'V553 correction acceptance: % checks passed; synthetic data only',checks;
END $test$;
ROLLBACK;
