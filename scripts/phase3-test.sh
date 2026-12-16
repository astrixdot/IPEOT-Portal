#!/bin/bash
# Phase 3 checks as pragati_app on a copy of the development database.
set -euo pipefail
cd "$(dirname "$0")/.."
docker exec digi_postgres_db psql -U digi_user -d postgres -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = 'ipeot_p3_test' AND pid <> pg_backend_pid();" >/dev/null
docker exec digi_postgres_db psql -U digi_user -d postgres -c "DROP DATABASE IF EXISTS ipeot_p3_test;"
docker exec digi_postgres_db psql -U digi_user -d postgres -c "CREATE DATABASE ipeot_p3_test OWNER digi_user;"
docker exec digi_postgres_db pg_dump -U digi_user -d ipeot --no-owner | docker exec -i digi_postgres_db psql -U digi_user -d ipeot_p3_test -v ON_ERROR_STOP=1 -q
docker exec -i digi_postgres_db psql -U digi_user -d ipeot_p3_test -v ON_ERROR_STOP=1 -f - < migrations/031_dnt_seed_fixes.sql >/tmp/ipeot-031-apply.log
docker exec -i digi_postgres_db psql -U digi_user -d ipeot_p3_test -v ON_ERROR_STOP=1 -f - < migrations/032_dnt_phase3_review.sql >/tmp/ipeot-032-apply.log
P3_DB=ipeot_p3_test node scripts/phase3-test.mjs
docker exec digi_postgres_db psql -U digi_user -d postgres -c "DROP DATABASE ipeot_p3_test;"
docker exec digi_postgres_db psql -U digi_user -d postgres -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = 'ipeot_p3_down' AND pid <> pg_backend_pid();" >/dev/null
docker exec digi_postgres_db psql -U digi_user -d postgres -c "DROP DATABASE IF EXISTS ipeot_p3_down;"
docker exec digi_postgres_db psql -U digi_user -d postgres -c "CREATE DATABASE ipeot_p3_down OWNER digi_user;"
docker exec digi_postgres_db pg_dump -U digi_user -d ipeot --no-owner | docker exec -i digi_postgres_db psql -U digi_user -d ipeot_p3_down -v ON_ERROR_STOP=1 -q
docker exec -i digi_postgres_db psql -U digi_user -d ipeot_p3_down -v ON_ERROR_STOP=1 -f - < migrations/down/031_dnt_seed_fixes.sql
docker exec -i digi_postgres_db psql -U digi_user -d ipeot_p3_down -v ON_ERROR_STOP=1 -f - < migrations/031_dnt_seed_fixes.sql
docker exec digi_postgres_db psql -U digi_user -d ipeot_p3_down -c "SELECT count(*) FROM wf.action_receipt;"
docker exec digi_postgres_db psql -U digi_user -d postgres -c "DROP DATABASE ipeot_p3_down;"
