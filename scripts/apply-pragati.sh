#!/usr/bin/env bash
# Brings a database loaded from ipeot.sql up to date: applies migrations/022 … 050 in order.
# Archived numbers (045, 051, 052, 053) are skipped because those files are no longer in migrations/.
# ipeot.sql already contains everything up to 021; those scripts are kept in migrations/archive for reference.
#
#   ./scripts/apply-pragati.sh                     # container ipeot-postgres, database ipeot
#   ./scripts/apply-pragati.sh 046 048             # only the numbers given
#
# 029 and 035 run once only: on a database that already has them they would stop with an error,
# so they are skipped when their changes are already present. Every other script is safe to run again.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DB_CONTAINER="${DB_CONTAINER:-ipeot-postgres}"
DB_USER="${DB_USER:-digi_user}"
DB_NAME="${DB_NAME:-ipeot}"

psql_in() { docker exec -i "$DB_CONTAINER" psql -U "$DB_USER" -d "$DB_NAME" -v ON_ERROR_STOP=1 "$@"; }
has() { [ "$(psql_in -tAc "$1")" = "t" ]; }

if [ "$#" -gt 0 ]; then
  files=()
  for n in "$@"; do
    for f in "$ROOT"/migrations/"$n"_*.sql; do
      [ -f "$f" ] || continue
      files+=("$f")
    done
  done
else
  files=()
  for f in "$ROOT"/migrations/0[2-4][0-9]_*.sql "$ROOT"/migrations/05[0-9]_*.sql; do
    [ -f "$f" ] || continue
    files+=("$f")
  done
fi

for f in "${files[@]}"; do
  name="$(basename "$f")"
  case "$name" in
    029_*) if has "SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'wf' AND table_name = 'workflow_instance' AND column_name = 'parent_instance_id')"; then
             echo "Skipping ${name} (already applied)"; continue; fi ;;
    035_*) if has "SELECT EXISTS (SELECT 1 FROM pragati.awp_cycle WHERE cycle_code IN ('AWP-2024-25', 'AWP-2025-26'))"; then
             echo "Skipping ${name} (already applied)"; continue; fi ;;
  esac
  echo "Applying ${name} ..."
  psql_in -q -f - < "$f"
done

echo "Done."
