-- Both foreground and prepared reports reconstruct recent daily balances
-- from the same bank anchors. Feed verified debits into that calculation,
-- before it derives each bank, the consolidated totals and subsequent days.
DO $install$
DECLARE
  target record;
  original text;
  anchor text := ' -- Preserve older history and projected events; replace only the recent context.';
BEGIN
  FOR target IN SELECT * FROM (VALUES
    ('public.lts_browser_flow_pre_v238(date,date)'::regprocedure,'3560e132fb2f561c0baa7a42e84efac8'),
    ('public.lts_flow_cache_pre_v240(uuid,date,date)'::regprocedure,'88393dfb6f3c0454b29b3ea00f12f39e')
  ) AS readers(signature,expected_hash) LOOP
    original := pg_get_functiondef(target.signature);
    IF (SELECT md5(prosrc) FROM pg_proc WHERE oid = target.signature) <> target.expected_hash
       OR strpos(original,anchor) = 0 THEN RAISE EXCEPTION 'Unexpected historical flow reader'; END IF;
    EXECUTE replace(original,anchor,$events$
 FOR e IN
   SELECT debit FROM jsonb_array_elements(lts_month_private_v393.invoice_debits(u,lo+1,current_date-1,recent)) debit
   JOIN jsonb_array_elements(anchors) bank_anchor ON bank_anchor->>'bank' = debit->>'account'
   WHERE debit->>'status' = 'pending' AND (debit->>'realization_confirmed')::boolean
     AND debit->>'event_date' > bank_anchor->>'date'
 LOOP
   recent := recent || jsonb_build_array(e);
   added := added || jsonb_build_array(e);
 END LOOP;
$events$ || anchor);
  END LOOP;
  -- Advance the existing data revision so old flow and monthly memo entries
  -- cannot mask the correction. No financial source or bank position changes.
  UPDATE public.lts_read_cache_epoch_v242 SET epoch = epoch + 1 WHERE singleton;
END $install$;
