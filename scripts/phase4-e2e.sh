#!/bin/bash
# End-to-end D&T checks on a throwaway copy of the development database.
set -euo pipefail
cd "$(dirname "$0")/.."
root="$PWD"
db="ipeot_p4_e2e"
while IFS= read -r line; do
  trimmed="${line#"${line%%[![:space:]]*}"}"
  [[ -z "$trimmed" || "$trimmed" == \#* || "$trimmed" != *"="* ]] && continue
  key="${trimmed%%=*}"
  value="${trimmed#*=}"
  export "$key=$value"
done < env/ipeot.env
export DEV_DB_HOST="127.0.0.1"
export DEV_DB_NAME="$db"
export LDAP_URL=""
export NODE_ENV="development"

docker exec digi_postgres_db psql -U digi_user -d postgres -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '$db' AND pid <> pg_backend_pid();" >/dev/null
docker exec digi_postgres_db psql -U digi_user -d postgres -c "DROP DATABASE IF EXISTS $db;"
docker exec digi_postgres_db psql -U digi_user -d postgres -c "CREATE DATABASE $db OWNER digi_user;"
docker exec digi_postgres_db pg_dump -U digi_user -d ipeot --no-owner | docker exec -i digi_postgres_db psql -U digi_user -d "$db" -v ON_ERROR_STOP=1 -q

cleanup() {
  kill "$auth_pid" "$crud_pid" "$web_pid" >/dev/null 2>&1 || true
  docker exec digi_postgres_db psql -U digi_user -d postgres -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '$db' AND pid <> pg_backend_pid();" >/dev/null || true
  docker exec digi_postgres_db psql -U digi_user -d postgres -c "DROP DATABASE IF EXISTS $db;" >/dev/null || true
}
trap cleanup EXIT

(cd ipeot-authservice && PORT=9993 node server.js) >/tmp/ipeot-p4-auth.log 2>&1 &
auth_pid=$!
(cd ipeot-crudservice && PORT=3036 node server.js) >/tmp/ipeot-p4-crud.log 2>&1 &
crud_pid=$!
(cd ipeot-web && IPEOT_AUTH_PROXY=http://127.0.0.1:9993 IPEOT_CRUD_PROXY=http://127.0.0.1:3036 npx vite --host 127.0.0.1 --port 5174) >/tmp/ipeot-p4-web.log 2>&1 &
web_pid=$!

for _ in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20; do
  if curl -sf http://127.0.0.1:9993/ping >/dev/null && curl -sf http://127.0.0.1:3036/ping >/dev/null && curl -sf http://127.0.0.1:5174/ >/dev/null; then
    break
  fi
  sleep 1
done
curl -sf http://127.0.0.1:9993/ping >/dev/null
curl -sf http://127.0.0.1:3036/ping >/dev/null
curl -sf http://127.0.0.1:5174/ >/dev/null

cd ipeot-web
npx playwright install chromium >/tmp/ipeot-p4-browser.log
E2E_DB="$db" E2E_BASE_URL="http://127.0.0.1:5174" npx playwright test
cd "$root"
