#!/bin/bash
# Phase 1 checks against a copy of the development database, as pragati_app.
# The copy is dropped at the end. The development database is not changed.
set -euo pipefail
cd "$(dirname "$0")/.."

cleanup() {
  docker exec digi_postgres_db psql -U digi_user -d postgres -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = 'ipeot_p1_test' AND pid <> pg_backend_pid();" >/dev/null 2>&1 || true
  docker exec digi_postgres_db psql -U digi_user -d postgres -c "DROP DATABASE IF EXISTS ipeot_p1_test;" >/dev/null 2>&1 || true
}
trap cleanup EXIT

docker exec digi_postgres_db psql -U digi_user -d postgres -v ON_ERROR_STOP=1 -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = 'ipeot_p1_test' AND pid <> pg_backend_pid();" >/dev/null
docker exec digi_postgres_db psql -U digi_user -d postgres -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS ipeot_p1_test;"
docker exec digi_postgres_db psql -U digi_user -d postgres -v ON_ERROR_STOP=1 -c "CREATE DATABASE ipeot_p1_test OWNER digi_user;"
docker exec digi_postgres_db pg_dump -U digi_user -d ipeot --no-owner | docker exec -i digi_postgres_db psql -U digi_user -d ipeot_p1_test -v ON_ERROR_STOP=1 -q
docker exec -i digi_postgres_db psql -U digi_user -d ipeot_p1_test -v ON_ERROR_STOP=1 -f - < migrations/029_dnt_phase1.sql
node scripts/phase1-test.mjs
