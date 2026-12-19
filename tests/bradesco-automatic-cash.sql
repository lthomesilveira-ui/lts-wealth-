-- Pure position cases. No financial records, session variables or private data.
DO $test$
DECLARE
 p jsonb := '{"basis":"combined_automatic_balance","account_ref":"test-account","from_utc":"2026-01-01T00:00:00Z"}';
 r jsonb := '{"id":"test-account","currencyCode":"BRL","subtype":"CHECKING_ACCOUNT","updatedAt":"2026-01-02T12:00:00Z","balance":0.12,"bankData":{"closingBalance":0.12,"automaticallyInvestedBalance":767.66,"overdraftUsedLimit":0,"unarrangedOverdraftAmount":0,"overdraftContractedLimit":9999,"reservedBalances":null}}';
 n jsonb := '{"provider_account_id":"test-account","currency":"BRL","account_type":"CHECKING_ACCOUNT","as_of":"2026-01-02T12:00:00Z","balance_semantics":"available_bank_balance","available_balance":0.12,"automatically_invested_balance":767.66}';
 item record; v numeric;
BEGIN
 FOR item IN SELECT * FROM (VALUES
  ('combined',p,'237',r,n,0.12,767.66),
  ('already included',p,'237',jsonb_set(jsonb_set(r,'{balance}','767.66'),'{bankData,closingBalance}','767.66'),n||'{"available_balance":767.66}',767.66,767.66),
  ('cash greater',p,'237',jsonb_set(r,'{bankData,automaticallyInvestedBalance}','0'),n||'{"automatically_invested_balance":0}',0.12,0.12),
  ('without consent',NULL,'237',r,n,0.12,0.12),
  ('different bank',p,'341',r,n,0.12,0.12),
  ('other account',p||'{"account_ref":"other"}','237',r,n,0.12,0.12),
  ('prior position',p||'{"from_utc":"2026-02-01T00:00:00Z"}','237',r,n,0.12,0.12),
  ('different timestamp',p,'237',r,n||'{"as_of":"2026-01-02T12:00:01Z"}',0.12,0.12),
  ('missing',p,'237',r#-'{bankData,automaticallyInvestedBalance}',n,0.12,0.12),
  ('inconsistent',p,'237',r,n||'{"automatically_invested_balance":990}',0.12,0.12),
  ('bad type',p,'237',r,n||'{"automatically_invested_balance":"invalid"}',0.12,0.12),
  ('overdraft',p,'237',jsonb_set(r,'{bankData,overdraftUsedLimit}','10'),n,0.12,0.12),
  ('reserved',p,'237',jsonb_set(r,'{bankData,hasReservedBalance}','true'),n,0.12,0.12),
  ('negative',p,'237',jsonb_set(jsonb_set(r,'{balance}','-2'),'{bankData,closingBalance}','-2'),n||'{"available_balance":-2}',-2,-2),
  ('foreign',p,'237',r||'{"currencyCode":"USD"}',n,0.12,0.12)
 ) AS x(label,policy,bank,raw_doc,norm,amount,expected)
 LOOP
  v:=lts_cash_private_v505.sweep_cash(item.policy,item.bank,item.raw_doc,item.norm,item.amount);
  IF v IS DISTINCT FROM item.expected THEN RAISE EXCEPTION 'Case % expected % got %',item.label,item.expected,v; END IF;
 END LOOP;
END $test$;
