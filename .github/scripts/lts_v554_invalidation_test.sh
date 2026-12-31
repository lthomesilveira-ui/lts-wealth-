#!/usr/bin/env bash
set -euo pipefail
createdb lts_v554_invalidation
export PGDATABASE=lts_v554_invalidation
psql -X -v ON_ERROR_STOP=1 -f .github/scripts/lts_v554_invalidation_fixture.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261231072709_classification_cache_fingerprints_v554.sql
psql -X -v ON_ERROR_STOP=1 -f .github/scripts/lts_v554_invalidation_seed.sql
PGAPPNAME=v554_cache_lock psql -X -v ON_ERROR_STOP=1 -c "BEGIN;SELECT kind FROM public.lts_v229_read_cache WHERE kind IN('history','operational') FOR UPDATE;SELECT pg_sleep(8);ROLLBACK;" >/tmp/v554-cache-lock.log 2>&1 &
locker=$!
ready=0
for attempt in $(seq 1 50); do
 if [ "$(psql -XtAc "SELECT count(*) FROM pg_stat_activity WHERE application_name='v554_cache_lock' AND wait_event='PgSleep'")" = "1" ]; then ready=1;break;fi
 sleep 0.1
done
test "$ready" = "1"
psql -X -v ON_ERROR_STOP=1 -f .github/scripts/lts_v554_invalidation_assert.sql
wait "$locker"
