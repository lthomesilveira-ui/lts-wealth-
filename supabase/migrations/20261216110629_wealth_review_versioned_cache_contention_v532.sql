-- The current trigger advances the epoch and then blocks on memo writers.
-- Only allowlisted epoch-checked cache rows may survive until the next purge.
-- Pins below are exact checked-in definitions. Reject drift atomically.
DO $migration$
DECLARE
 signatures constant text[]:=ARRAY[
  'public.lts_v246_invalidate_finance_cache()',
  'public.lts_c6_completeness_state_v269(uuid)',
  'lts_product_refresh_private_v415.card_source_key(uuid)',
  'lts_product_refresh_private_v415.review_profile_v450()',
  'lts_product_refresh_private_v415.review_guard_v450(uuid)'
 ];
 expected constant text[]:=ARRAY[
  '99f49c4f11e130d6cab4196173f41ec0',
  '1c875f3a1e0165ac1f87740119f88894',
  '314505cd40f7d4cbaea7c625a2f4f446',
  '61d90d64a01a797b4ecfc90770b7071c',
  '207b6dd5685bfc67cb90772a9d7ddd0c'
 ];
 docs text[]:=ARRAY[]::text[];
 idx integer;
BEGIN
 PERFORM set_config('search_path','',true);
 FOR idx IN 1..5 LOOP
  docs[idx]:=pg_get_functiondef(to_regprocedure(signatures[idx]));
  IF md5(docs[idx]) IS DISTINCT FROM expected[idx] THEN
   RAISE EXCEPTION 'Unexpected definition for %',signatures[idx];
  END IF;
 END LOOP;
 docs[1]:=replace(docs[1],$old$  DELETE FROM public.lts_v229_read_cache WHERE user_id IS NOT NULL;$old$,$new$  IF TG_TABLE_SCHEMA='public' AND TG_TABLE_NAME='lts_v178_review_decision'
     AND TG_OP IN ('INSERT','UPDATE') AND FOUND THEN
   -- Each of these memo readers requires the financial epoch (directly,
   -- in the card revision, or in its guarded report fingerprint).
   -- The epoch change is mandatory. Only physical eviction can be deferred.
   DECLARE versioned CONSTANT text[]:=ARRAY[
    'card_source_v262','card_completeness_v269','card_cycles_snapshot_v307',
    'corrected_cash_v1_v268','historical_cash_v4_v243','flow_source_key_v243',
    'lts_payroll_bank_matches_v231_v243','lts_card_invoice_amounts_v230_v243',
    'operational_key_v242','workbook_first_c6_v253','flow_v241_exact_v254',
    'flow_v242','expenses_v251','month_v508','expense_review_pending_v450',
    'long_flow_raw_v450'
   ];
   BEGIN
    -- Do not defer history, operational results, or any unknown cache.
    DELETE FROM public.lts_v229_read_cache c
     WHERE c.user_id IS NOT NULL AND NOT (c.kind=ANY(versioned));
    WITH disposable AS MATERIALIZED (
     SELECT r.ctid FROM public.lts_v229_read_cache r
      WHERE r.user_id IS NOT NULL AND r.kind=ANY(versioned)
      FOR UPDATE OF r SKIP LOCKED
    )
    DELETE FROM public.lts_v229_read_cache c USING disposable d
     WHERE c.ctid=d.ctid AND c.user_id IS NOT NULL AND c.kind=ANY(versioned);
   END;
  ELSE
   DELETE FROM public.lts_v229_read_cache WHERE user_id IS NOT NULL;
  END IF;$new$);
 -- Preserve the exact contract pins for the trigger, the two consumers,
 -- and the primary review profile. Never repin unrelated definitions.
 docs[2]:=replace(docs[2],'99f49c4f11e130d6cab4196173f41ec0','21a75eeaa3d2c70955011151175d5d46');
 docs[3]:=replace(docs[3],'99f49c4f11e130d6cab4196173f41ec0','21a75eeaa3d2c70955011151175d5d46');
 docs[4]:=replace(docs[4],'99f49c4f11e130d6cab4196173f41ec0','21a75eeaa3d2c70955011151175d5d46');
 docs[4]:=replace(docs[4],'1c875f3a1e0165ac1f87740119f88894','c98cdbf52b9aba09c4fc865c6c8dbd44');
 docs[4]:=replace(docs[4],'314505cd40f7d4cbaea7c625a2f4f446','6c4b3ca6937b870d6a9a7541816a1304');
 docs[5]:=replace(docs[5],'99f49c4f11e130d6cab4196173f41ec0','21a75eeaa3d2c70955011151175d5d46');
 docs[5]:=replace(docs[5],'1c875f3a1e0165ac1f87740119f88894','c98cdbf52b9aba09c4fc865c6c8dbd44');
 docs[5]:=replace(docs[5],'314505cd40f7d4cbaea7c625a2f4f446','6c4b3ca6937b870d6a9a7541816a1304');
 docs[5]:=replace(docs[5],'6342101811be209b709b8399f8d5feac','c8a7d3b7d184971ee8625ad7e2951311');
 FOR idx IN 1..5 LOOP
  IF docs[idx] IS NULL OR md5(docs[idx])=expected[idx] THEN
   RAISE EXCEPTION 'Missing edit for %',signatures[idx];
  END IF;
  EXECUTE docs[idx];
  IF md5(pg_get_functiondef(to_regprocedure(signatures[idx]))) IS DISTINCT FROM md5(docs[idx]) THEN
   RAISE EXCEPTION 'Definition did not round-trip for %',signatures[idx];
  END IF;
 END LOOP;
END
$migration$;
