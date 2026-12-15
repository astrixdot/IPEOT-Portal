#!/bin/bash
# Phase 2 checks as pragati_app on a copy of the development database.
# The copy is dropped at the end. The development database is not changed.
set -euo pipefail
cd "$(dirname "$0")/.."

cleanup() {
  docker exec digi_postgres_db psql -U digi_user -d postgres -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = 'ipeot_p2_test' AND pid <> pg_backend_pid();" >/dev/null 2>&1 || true
  docker exec digi_postgres_db psql -U digi_user -d postgres -c "DROP DATABASE IF EXISTS ipeot_p2_test;" >/dev/null 2>&1 || true
  rm -f /tmp/ipeot-phase2-before.json /tmp/ipeot-phase2-dnt.json
}
trap cleanup EXIT

docker exec digi_postgres_db psql -U digi_user -d postgres -v ON_ERROR_STOP=1 -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = 'ipeot_p2_test' AND pid <> pg_backend_pid();" >/dev/null
docker exec digi_postgres_db psql -U digi_user -d postgres -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS ipeot_p2_test;"
docker exec digi_postgres_db psql -U digi_user -d postgres -v ON_ERROR_STOP=1 -c "CREATE DATABASE ipeot_p2_test OWNER digi_user;"
docker exec digi_postgres_db pg_dump -U digi_user -d ipeot --no-owner | docker exec -i digi_postgres_db psql -U digi_user -d ipeot_p2_test -v ON_ERROR_STOP=1 -q

P1_DB=ipeot_p2_test node scripts/phase2-test.mjs snapshot /tmp/ipeot-phase2-before.json
docker exec -i digi_postgres_db psql -U digi_user -d ipeot_p2_test -v ON_ERROR_STOP=1 -f - < migrations/030_dnt_seed.sql >/tmp/ipeot-phase2-apply.log
P1_DB=ipeot_p2_test node scripts/phase2-test.mjs check /tmp/ipeot-phase2-before.json /tmp/ipeot-phase2-dnt.json
docker exec -i digi_postgres_db psql -U digi_user -d ipeot_p2_test -v ON_ERROR_STOP=1 -f - < migrations/030_dnt_seed.sql >/tmp/ipeot-phase2-rerun.log
P1_DB=ipeot_p2_test node scripts/phase2-test.mjs rerun /tmp/ipeot-phase2-dnt.json
