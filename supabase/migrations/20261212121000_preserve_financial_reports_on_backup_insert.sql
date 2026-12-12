-- Appending an archival snapshot must not invalidate the live financial reports.
-- The backup status screen reads the archive directly. Source writes retain
-- their existing invalidation triggers, including the mutations used in restores.
SET LOCAL lock_timeout = '3s';
DROP TRIGGER IF EXISTS lts_v246_read_i ON public.lts_backup_snapshot;

DO $verify$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid = 'public.lts_backup_snapshot'::regclass
      AND tgfoid = 'public.lts_v246_invalidate_finance_cache()'::regprocedure
      AND (tgtype::int & 4) <> 0
  ) THEN
    RAISE EXCEPTION 'Backup inserts still invalidate the financial report cache';
  END IF;
END;
$verify$;
