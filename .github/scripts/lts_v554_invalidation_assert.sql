SET statement_timeout='1500ms';
INSERT INTO public.lts_v178_review_decision VALUES('00000000-0000-4000-8000-000000000001','fictional-source','Presentes');
DO $$BEGIN
 IF (SELECT epoch FROM public.lts_read_cache_epoch_v242 WHERE singleton)<>2 THEN RAISE EXCEPTION 'mandatory epoch not advanced';END IF;
 IF (SELECT count(*) FROM public.lts_v229_read_cache WHERE kind IN('history','operational'))<>2 THEN RAISE EXCEPTION 'locked memo was not deferred';END IF;
 IF EXISTS(SELECT 1 FROM public.lts_v229_read_cache WHERE kind='unknown-fixture-cache') THEN RAISE EXCEPTION 'unknown memo lost strict invalidation';END IF;
 IF public.lts_operational_source_key_v238('00000000-0000-4000-8000-000000000001')=(SELECT value FROM public.fixture_keys WHERE name='operational') THEN RAISE EXCEPTION 'operational fingerprint did not change';END IF;
 IF public.lts_flow_read_source_key_v247('00000000-0000-4000-8000-000000000001')=(SELECT value FROM public.fixture_keys WHERE name='history') THEN RAISE EXCEPTION 'history fingerprint did not change';END IF;
 IF public.lts_flow_operational_read_v229('00000000-0000-4000-8000-000000000001',current_date,current_date)#>>'{0,category}'<>'Depois' THEN RAISE EXCEPTION 'stale operational payload returned';END IF;
 IF public.lts_flow_history_read_v229(current_date,current_date)#>>'{historical,events,0,category}'<>'Depois' THEN RAISE EXCEPTION 'stale history payload returned';END IF;
 IF NOT EXISTS(SELECT 1 FROM public.fixture_original WHERE event_date='2026-12-30' AND amount=123.45) OR (SELECT count(*) FROM public.fixture_original)<>1 THEN RAISE EXCEPTION 'original financial source changed';END IF;
END$$;
SELECT 'V554 concurrency passed: classification under 1.5s with locked history/operational, mandatory epoch, fresh reads, unknown-kind invalidation and untouched source.' AS evidence;
