#!/usr/bin/env bash
# Apply Pravah Phase 1 schema + seed to the ipeot database on digi_postgres_db.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DB_CONTAINER="${DB_CONTAINER:-digi_postgres_db}"
DB_USER="${DB_USER:-digi_user}"
DB_NAME="${DB_NAME:-ipeot}"

echo "Ensuring database ${DB_NAME} exists…"
docker exec -i "$DB_CONTAINER" psql -U "$DB_USER" -d postgres -v ON_ERROR_STOP=1 -c \
  "SELECT 1 FROM pg_database WHERE datname = '${DB_NAME}'" | grep -q 1 || \
  docker exec -i "$DB_CONTAINER" psql -U "$DB_USER" -d postgres -c "CREATE DATABASE ${DB_NAME} OWNER ${DB_USER};"

echo "Applying 010_pravah_phase1.sql…"
docker exec -i "$DB_CONTAINER" psql -U "$DB_USER" -d "$DB_NAME" -v ON_ERROR_STOP=1 -f - < "$ROOT/migrations/010_pravah_phase1.sql"

echo "Applying 011_pravah_seed.sql…"
docker exec -i "$DB_CONTAINER" psql -U "$DB_USER" -d "$DB_NAME" -v ON_ERROR_STOP=1 -f - < "$ROOT/migrations/011_pravah_seed.sql"

echo "Done. Sign in as CPF 100010 / Ipeot@123 (WC Coordinator)."
