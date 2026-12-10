"""Run the weekend exception against the actual calibrated identity reader."""
from pathlib import Path
import unittest
import test_native as previous

ROOT = Path(__file__).resolve().parent
PATCH = ROOT.parents[1] / 'patches' / '20261210002500_documented_weekend_card_cycle.sql'

class WeekendCycle(previous.DocumentedCycle):
    test_corroboration_guards_and_lifecycle = None

    def test_weekend_with_linked_posted_payment(self):
        self.sql((ROOT / 'install.sql').read_text())
        # First weekend of the fixture month is always before the next cycle.
        first_saturday = "(date_trunc('month',current_date)::date+((6-extract(isodow FROM date_trunc('month',current_date))::int+7)%7))"
        monday = '(' + first_saturday + '+2)'
        self.sql(f"""
          UPDATE public.lts_open_finance_staging SET posting_date={first_saturday} WHERE resource_type='invoice';
          UPDATE public.card_invoices SET due_date={monday} WHERE status='closed';
          UPDATE public.source_documents SET metadata=jsonb_set(metadata,'{{due_date}}',to_jsonb({monday}));
          INSERT INTO public.lts_open_finance_staging
            (id,user_id,institution_code,resource_type,provider_account_ref,normalized_payload,raw_payload,currency,signed_amount,posting_date,description_raw)
            VALUES ('{previous.uid(20)}','{previous.U}','336','card_transaction','fixture-card','{{"status":"POSTED"}}',
            '{{"operationType":"PAGAMENTO_FATURA","creditCardMetadata":{{"billId":"fixture-bill"}}}}','BRL',100,{monday},'fixture payment');
        """)
        self.assertEqual(self.rows()[0]['cycle_basis'], 'unresolved')
        self.sql(PATCH.read_text())
        self.sql(PATCH.read_text())
        self.assertEqual(self.rows()[0]['cycle_basis'], 'verified_account_forecast_offset_and_due_calendar')
        payment = f" WHERE id='{previous.uid(20)}';"
        for change in [
            "SET posting_date=posting_date-1", "SET signed_amount=99",
            "SET normalized_payload='{\"status\":\"PENDING\"}'",
            "SET raw_payload=jsonb_set(raw_payload,'{creditCardMetadata,billId}','\"another-bill\"')",
            "SET provider_account_ref='another-account'"
        ]:
            value = self.sql('BEGIN;UPDATE public.lts_open_finance_staging '+change+payment+
                f"SELECT cycle_basis FROM public.lts_c6_cycle_identity_v269('{previous.U}') WHERE source_id='{previous.uid(5)}';ROLLBACK;")
            self.assertEqual(value, 'unresolved', change)
        self.assertEqual(self.sql("SELECT signed_amount FROM public.lts_open_finance_staging WHERE resource_type='invoice'"),'100')

if __name__ == '__main__':
    unittest.main(verbosity=2)
