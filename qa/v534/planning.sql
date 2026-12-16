-- Synthetic release. Read-only function checks against a fixture, no owner identifiers.
do $test$
declare
 s jsonb:='{"ok":true,"enabled":true,"rows":[{"filing_year":2031,"reserve_brl":180}]}';
 e jsonb:='{"organon-2030-11-21":{"kind":"vesting","issuer":"Organon","release_date":"2030-11-21","snapshot_id":"synthetic","base_brl":1000,"rate":0.15,"filing_year":2031,"estimated_reserve_brl":150,"treatment":"planning_reserve_only","no_cash_movement":true}}';
 r jsonb; proof jsonb:='{"status":"confirmed","document_id":"sample","base_brl":800,"withheld_brl":10,"already_reserved_brl":20}';
begin
 if lts_planning_private_v533.with_releases(s,null)<>s then raise exception 'Changed sales'; end if;
 r:=lts_planning_private_v533.with_releases(s,e);
 if r#>>'{releases,0,kind}' is distinct from 'vesting' or (r#>>'{estimated_by_filing_year,2031}')::numeric is distinct from 330 or r->'rows' is distinct from s->'rows' then raise exception 'Initial release'; end if;
 e:=jsonb_set(e,'{organon-2030-11-21,reconciliation}',proof);
 r:=lts_planning_private_v533.with_releases(s,e);
 if (r#>>'{estimated_by_filing_year,2031}')::numeric is distinct from 270 or r->'rows' is distinct from s->'rows' or r is distinct from lts_planning_private_v533.with_releases(s,e||e) then raise exception 'Duplicate proof'; end if;
 if lts_planning_private_v533.with_releases(s,jsonb_set(e,'{organon-2030-11-21,reconciliation,already_reserved_brl}','181'))->>'ok' is distinct from 'false' then raise exception 'Overlap larger than sales'; end if;
 if lts_planning_private_v533.with_releases(s,jsonb_set(e,'{organon-2030-11-21,kind}','"sale"'))->>'ok' is distinct from 'false' then raise exception 'Sale is not a release'; end if;
 if lts_planning_private_v533.with_releases(s,jsonb_set(e,'{organon-2030-11-21,reconciliation,withheld_brl}','150'))#>>'{releases,0,reserve_brl}' is distinct from '0' then raise exception 'Negative estimate'; end if;
end
$test$;
