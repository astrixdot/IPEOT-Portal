#!/usr/bin/env bash
# Apply PRAGATI Phase 1 schema + seed to the ipeot database on digi_postgres_db.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DB_CONTAINER="${DB_CONTAINER:-digi_postgres_db}"
DB_USER="${DB_USER:-digi_user}"
DB_NAME="${DB_NAME:-ipeot}"

echo "Ensuring database ${DB_NAME} exists…"
docker exec -i "$DB_CONTAINER" psql -U "$DB_USER" -d postgres -v ON_ERROR_STOP=1 -c \
  "SELECT 1 FROM pg_database WHERE datname = '${DB_NAME}'" | grep -q 1 || \
  docker exec -i "$DB_CONTAINER" psql -U "$DB_USER" -d postgres -c "CREATE DATABASE ${DB_NAME} OWNER ${DB_USER};"

echo "Applying 010_pragati_phase1.sql…"
docker exec -i "$DB_CONTAINER" psql -U "$DB_USER" -d "$DB_NAME" -v ON_ERROR_STOP=1 -f - < "$ROOT/migrations/010_pragati_phase1.sql"

echo "Applying 011_pragati_seed.sql…"
docker exec -i "$DB_CONTAINER" psql -U "$DB_USER" -d "$DB_NAME" -v ON_ERROR_STOP=1 -f - < "$ROOT/migrations/011_pragati_seed.sql"

echo "Applying 013_sessions.sql…"
docker exec -i "$DB_CONTAINER" psql -U "$DB_USER" -d "$DB_NAME" -v ON_ERROR_STOP=1 -f - < "$ROOT/migrations/013_sessions.sql"

echo "Applying 014_rename (noop if already pragati)…"
docker exec -i "$DB_CONTAINER" psql -U "$DB_USER" -d "$DB_NAME" -v ON_ERROR_STOP=1 -f - < "$ROOT/migrations/014_rename_pravah_to_pragati.sql"

echo "Applying 015_pcc_permissions.sql…"
docker exec -i "$DB_CONTAINER" psql -U "$DB_USER" -d "$DB_NAME" -v ON_ERROR_STOP=1 -f - < "$ROOT/migrations/015_pcc_permissions.sql"

echo "Applying 016_proposal_sections.sql…"
docker exec -i "$DB_CONTAINER" psql -U "$DB_USER" -d "$DB_NAME" -v ON_ERROR_STOP=1 -f - < "$ROOT/migrations/016_proposal_sections.sql"

echo "Applying 017_sequencer.sql…"
docker exec -i "$DB_CONTAINER" psql -U "$DB_USER" -d "$DB_NAME" -v ON_ERROR_STOP=1 -f - < "$ROOT/migrations/017_sequencer.sql"

echo "Applying 018_shared_id_seq.sql…"
docker exec -i "$DB_CONTAINER" psql -U "$DB_USER" -d "$DB_NAME" -v ON_ERROR_STOP=1 -f - < "$ROOT/migrations/018_shared_id_seq.sql"

echo "Applying 019_renumber_existing_ids.sql…"
docker exec -i "$DB_CONTAINER" psql -U "$DB_USER" -d "$DB_NAME" -v ON_ERROR_STOP=1 -f - < "$ROOT/migrations/019_renumber_existing_ids.sql"

echo "Applying 020_wc_persona.sql…"
docker exec -i "$DB_CONTAINER" psql -U "$DB_USER" -d "$DB_NAME" -v ON_ERROR_STOP=1 -f - < "$ROOT/migrations/020_wc_persona.sql"

echo "Applying 021_wc_demo_data.sql…"
docker exec -i "$DB_CONTAINER" psql -U "$DB_USER" -d "$DB_NAME" -v ON_ERROR_STOP=1 -f - < "$ROOT/migrations/021_wc_demo_data.sql"

echo "Applying 036_organogram_staff.sql…"
docker exec -i "$DB_CONTAINER" psql -U "$DB_USER" -d "$DB_NAME" -v ON_ERROR_STOP=1 -f - < "$ROOT/migrations/036_organogram_staff.sql"

echo "Applying 037_work_centre_coordinators.sql…"
docker exec -i "$DB_CONTAINER" psql -U "$DB_USER" -d "$DB_NAME" -v ON_ERROR_STOP=1 -f - < "$ROOT/migrations/037_work_centre_coordinators.sql"

echo "Applying 038_pcc_group.sql…"
docker exec -i "$DB_CONTAINER" psql -U "$DB_USER" -d "$DB_NAME" -v ON_ERROR_STOP=1 -f - < "$ROOT/migrations/038_pcc_group.sql"

echo "Applying 039_proposal_migrations.sql…"
docker exec -i "$DB_CONTAINER" psql -U "$DB_USER" -d "$DB_NAME" -v ON_ERROR_STOP=1 -f - < "$ROOT/migrations/039_proposal_migrations.sql"

echo "Applying 040_awp_registers.sql…"
docker exec -i "$DB_CONTAINER" psql -U "$DB_USER" -d "$DB_NAME" -v ON_ERROR_STOP=1 -f - < "$ROOT/migrations/040_awp_registers.sql"

echo "Applying 041_proposal_form_fields.sql…"
docker exec -i "$DB_CONTAINER" psql -U "$DB_USER" -d "$DB_NAME" -v ON_ERROR_STOP=1 -f - < "$ROOT/migrations/041_proposal_form_fields.sql"

echo "Applying 042_tac_meetings.sql…"
docker exec -i "$DB_CONTAINER" psql -U "$DB_USER" -d "$DB_NAME" -v ON_ERROR_STOP=1 -f - < "$ROOT/migrations/042_tac_meetings.sql"

echo "Done. PCC CPF 100002 / WC CPF 100010 · password Ipeot@123"
