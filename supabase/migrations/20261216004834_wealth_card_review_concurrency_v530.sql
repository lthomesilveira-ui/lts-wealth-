-- Supabase migration body. Execute atomically in a single transaction.
-- A refresh can hold the original singleton until its expensive recomputation commits.
-- Keep the 19 existing statement-level triggers, but let category edits advance a
-- separate transactional counter. Their sum is the monotonic revision for every reader.
-- No edits to source, card-series, decision, authentication, worker or monetary logic.
DO $patch$
DECLARE
  changed regprocedure := 'lts_product_refresh_private_v415.review_input_changed_v465()'::regprocedure;
  contract regprocedure := 'lts_product_refresh_private_v415.review_input_contract_ok_v465(jsonb)'::regprocedure;
  guard regprocedure := 'lts_product_refresh_private_v415.review_guard_v450(uuid)'::regprocedure;
  month_key regprocedure := 'lts_product_refresh_private_v415.month_key_v508(uuid,text)'::regprocedure;
  inbox regprocedure := 'lts_inbox_v529.tick()'::regprocedure;
  base constant text := 'lts_product_refresh_private_v415.review_input_epoch_v465';
  combined constant text := 'lts_product_refresh_private_v415.review_combined_epoch_v530';
  old_trigger constant text := '887587427da6715909959eab38bcd412';
  old_contract constant text := '3dc2fac111a28c643aa3d38511bda88c';
  changed_hash text; contract_hash text; definition text; initial_revision bigint;
  f regprocedure; expected integer; profile_before text;
BEGIN
  IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=changed) <> old_trigger
     OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=contract) <> old_contract
     OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=guard) <> 'e5fca877e6704f2c01737398d8d4e4c8'
     OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=month_key) <> '2e0af176ea7548cbf5ac74549133403d'
     OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=inbox) <> '4c569da21b621c4eb38ecd1f46effebc' THEN
    RAISE EXCEPTION 'Unexpected review reader version. Recheck dependencies.';
  END IF;
  IF EXISTS (SELECT FROM pg_proc WHERE prosrc ILIKE '%'||base||'%'
      AND oid NOT IN (changed,contract,guard,month_key,inbox)) THEN
    RAISE EXCEPTION 'Additional review revision reader found.';
  END IF;
  SELECT split_part(prosrc,'BEGIN',1) INTO profile_before FROM pg_proc WHERE oid=guard;
  SELECT revision INTO STRICT initial_revision FROM lts_product_refresh_private_v415.review_input_epoch_v465 WHERE singleton;

  CREATE TABLE lts_product_refresh_private_v415.review_category_epoch_v530(
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    revision bigint NOT NULL DEFAULT 0 CHECK (revision>=0)
  );
  ALTER TABLE lts_product_refresh_private_v415.review_category_epoch_v530 ENABLE ROW LEVEL SECURITY;
  REVOKE ALL ON lts_product_refresh_private_v415.review_category_epoch_v530 FROM PUBLIC, anon, authenticated, service_role;
  INSERT INTO lts_product_refresh_private_v415.review_category_epoch_v530 DEFAULT VALUES;
  CREATE VIEW lts_product_refresh_private_v415.review_combined_epoch_v530 WITH (security_invoker=true) AS
    SELECT b.singleton, b.revision + c.revision AS revision
    FROM lts_product_refresh_private_v415.review_input_epoch_v465 b
    JOIN lts_product_refresh_private_v415.review_category_epoch_v530 c USING (singleton);
  REVOKE ALL ON lts_product_refresh_private_v415.review_combined_epoch_v530 FROM PUBLIC, anon, authenticated, service_role;

  -- Only the two verified catalog relations use this counter. Missing counters
  -- abort the operation, just as in the original code. No sequences or skipped writes.
  definition:=pg_get_functiondef(changed);
  EXECUTE replace(definition,
    ' UPDATE lts_product_refresh_private_v415.review_input_epoch_v465 SET revision=revision+1 WHERE singleton;',
    $new$ IF TG_TABLE_SCHEMA='public' AND TG_TABLE_NAME IN ('lts_category_catalog','lts_category_binding_v290') THEN
  UPDATE lts_product_refresh_private_v415.review_category_epoch_v530 SET revision=revision+1 WHERE singleton;
 ELSE
  UPDATE lts_product_refresh_private_v415.review_input_epoch_v465 SET revision=revision+1 WHERE singleton;
 END IF;$new$);
  SELECT md5(prosrc) INTO changed_hash FROM pg_proc WHERE oid=changed;
  IF changed_hash IS NOT DISTINCT FROM old_trigger THEN RAISE EXCEPTION 'Trigger patch failed';END IF;

  -- Pin the new trigger in the existing verifier. Keep its 19 relation, trigger,
  -- shape, privilege and origin checks, as well as the existing producer profile.
  EXECUTE replace(replace(pg_get_functiondef(contract),old_trigger,changed_hash),base,combined);
  SELECT md5(prosrc) INTO contract_hash FROM pg_proc WHERE oid=contract;
  IF contract_hash IS NOT DISTINCT FROM old_contract OR
    NOT EXISTS(SELECT FROM pg_proc WHERE oid=contract AND strpos(prosrc,changed_hash)>0 AND strpos(prosrc,combined)>0) THEN
    RAISE EXCEPTION 'Verifier patch failed';
  END IF;
  FOREACH f IN ARRAY ARRAY[guard,month_key,inbox] LOOP
    definition:=pg_get_functiondef(f);
    expected:=CASE WHEN f=guard THEN 3 ELSE 1 END;
    IF (length(lower(definition))-length(replace(lower(definition),base,'')))/length(base) <> expected THEN
      RAISE EXCEPTION 'Unexpected reader references %',f;
    END IF;
    IF f=guard THEN
      definition:=replace(definition,old_contract,contract_hash);
    END IF;
    EXECUTE regexp_replace(definition,replace(base,'.','[.]'),combined,'gi');
    IF EXISTS(SELECT FROM pg_proc WHERE oid=f AND (strpos(lower(prosrc),base)>0 OR strpos(prosrc,combined)=0)) THEN
      RAISE EXCEPTION 'Reader patch failed %',f;
    END IF;
  END LOOP;
  IF NOT EXISTS (SELECT FROM pg_proc WHERE oid=guard AND strpos(prosrc,contract_hash)>0
              AND split_part(prosrc,'BEGIN',1)=profile_before)
     OR NOT EXISTS(SELECT FROM lts_product_refresh_private_v415.review_combined_epoch_v530
                   WHERE singleton AND revision >= initial_revision)
     OR (SELECT count(*) FROM pg_trigger WHERE tgfoid=changed AND tgenabled='A' AND NOT tgisinternal)<>19 THEN
    RAISE EXCEPTION 'Review contract did not survive migration';
  END IF;
END $patch$;
