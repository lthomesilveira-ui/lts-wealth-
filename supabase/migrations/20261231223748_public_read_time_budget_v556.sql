-- Public entry budgets include the owner-scoped helper and its complete response.
ALTER FUNCTION public.lts_browser_open_v556() SET statement_timeout='12s';
ALTER FUNCTION public.lts_browser_review_snapshot_v556() SET statement_timeout='20s';
ALTER FUNCTION public.lts_browser_card_receipt_v556(uuid,text) SET statement_timeout='4s';
NOTIFY pgrst,'reload schema';
