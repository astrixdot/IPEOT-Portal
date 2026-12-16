#!/usr/bin/env bash
# Apply Phase 0 as digi_user, then set the pragati_app password from env/ipeot.env.
# Does not enable row-level security.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DB_CONTAINER="${DB_CONTAINER:-digi_postgres_db}"
DB_USER="${DB_USER:-digi_user}"
DB_NAME="${DB_NAME:-ipeot}"

for file in \
  022_pragati_app_role.sql \
  023_form_institute_scope.sql \
  024_ipeot_transitions.sql \
  025_composite_keys.sql \
  026_session_principal.sql
do
  echo "Applying ${file}…"
  docker exec -i "$DB_CONTAINER" psql -U "$DB_USER" -d "$DB_NAME" -v ON_ERROR_STOP=1 -f - < "$ROOT/migrations/$file"
done

python3 - "$ROOT" "$DB_CONTAINER" "$DB_USER" "$DB_NAME" << 'PY'
import pathlib, secrets, subprocess, sys
root, container, user, db = sys.argv[1:]
path = pathlib.Path(root) / "env" / "ipeot.env"
text = path.read_text() if path.exists() else ""
lines = text.splitlines()
vals = {}
for line in lines:
    if line.startswith("#") or "=" not in line:
        continue
    key, value = line.split("=", 1)
    vals[key] = value
password = vals.get("PRAGATI_APP_PASSWORD", "")
if not password or password == "change-me":
    password = secrets.token_urlsafe(24)
    replaced = False
    out = []
    for line in lines:
        if line.startswith("PRAGATI_APP_PASSWORD="):
            out.append("PRAGATI_APP_PASSWORD=" + password)
            replaced = True
        else:
            out.append(line)
    if not replaced:
        if out and out[-1] != "":
            out.append("")
        out.append("PRAGATI_APP_USER=pragati_app")
        out.append("PRAGATI_APP_PASSWORD=" + password)
    path.write_text("\n".join(out) + "\n")
    print("Wrote PRAGATI_APP_PASSWORD into env/ipeot.env")
else:
    print("Using the existing PRAGATI_APP_PASSWORD")
literal = "'" + password.replace("'", "''") + "'"
sql = f"ALTER ROLE pragati_app PASSWORD {literal};\n"
subprocess.run(
    ["docker", "exec", "-i", container, "psql", "-U", user, "-d", db, "-v", "ON_ERROR_STOP=1", "-f", "-"],
    input=sql,
    text=True,
    check=True,
)
print("pragati_app password set")
PY

echo "Phase 0 applied. Row-level security is still off."
