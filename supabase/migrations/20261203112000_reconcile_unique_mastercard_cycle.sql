-- A closed cycle can move a few days, as long as both the forecast and the
-- issuer's cycle are unique. Keep the existing documentary settlement proof.
DO $install$
DECLARE
 signature regprocedure := 'public.lts_legacy_mastercard_settled_v291(uuid,jsonb)'::regprocedure;
 original text := pg_get_functiondef(signature);
 exact_date text := 'AND l.expected_due_date=(p_event->>''event_date'')::date';
 guard text := $code$AND (l.expected_due_date=(p_event->>'event_date')::date OR (
  abs(l.expected_due_date-(p_event->>'event_date')::date)<=7
  AND date_trunc('month',l.expected_due_date)=date_trunc('month',(p_event->>'event_date')::date)
  AND NOT EXISTS (
    SELECT 1 FROM public.evento_base other
    WHERE other.usuario_id=p_user_id AND other.idx<>s.idx
    AND left(other.dados->>'dia',7)=left(p_event->>'event_date',7)
    AND public.lts_v178_norm(other.dados->>'desc')='mastercard'
    AND public.lts_v178_norm(other.dados->>'conta')='itau'
  )
  AND NOT EXISTS (
    SELECT 1 FROM public.lts_open_finance_staging other
    WHERE other.user_id=p_user_id AND other.institution_code='341'
    AND other.resource_type='invoice' AND other.provider_deleted_at IS NULL
    AND other.id<>inv.id
    AND left(other.normalized_payload->>'due_date',7)=to_char(l.expected_due_date,'YYYY-MM')
    AND public.lts_card_family_v226(other.normalized_payload->>'card_name',other.institution_name)='itau_mastercard'
  )
 ))$code$;
BEGIN
 IF (length(original)-length(replace(original,exact_date,'')))<>length(exact_date) THEN
   RAISE EXCEPTION 'Unexpected Mastercard settlement predicate';
 END IF;
 EXECUTE replace(original,exact_date,guard);
END $install$;