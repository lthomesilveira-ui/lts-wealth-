-- Use an explicit scalar column name distinct from the existing record variable.
DO $install$
DECLARE target record; original text;
 old_lookup text := 'jsonb_array_elements(sweeps) s WHERE s->>''source_ref'' IN';
 new_lookup text := 'jsonb_array_elements(sweeps) AS identified_sweeps(sweep_entry) WHERE identified_sweeps.sweep_entry->>''source_ref'' IN';
BEGIN
 FOR target IN SELECT * FROM (VALUES
  ('public.lts_browser_flow_pre_v238(date,date)'::regprocedure,'48b3afa3639948999078d56cd0f89f48'),
 ('public.lts_flow_cache_pre_v240(uuid,date,date)'::regprocedure,'125c0af56d438a2c6fb65f73916e6620')
 ) a(signature,expected_hash) LOOP
  original:=pg_get_functiondef(target.signature);
  IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=target.signature)<>target.expected_hash OR strpos(original,old_lookup)=0 THEN RAISE EXCEPTION 'Unexpected sweep reader'; END IF;
  EXECUTE replace(original,old_lookup,new_lookup);
 END LOOP;
END $install$;
