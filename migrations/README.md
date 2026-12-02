# IPEOT database migrations

Database **`ipeot`** lives on the existing **`digi_postgres_db`** container (not a separate Postgres service in IPEOT compose).

## PRAGATI Phase 1 (authoritative — Design v7 / Rev 3)

Business schema is **`pragati`** (renamed from `pravah`). Apply:

```bash
./scripts/apply-pragati.sh
# or individually:
# 010_pragati_phase1.sql → 011_pragati_seed.sql → 013_sessions.sql → 014_rename… → 015_pcc_permissions.sql
```

Schemas: `core`, `master`, `pragati`, `wf`, `doc`, `notif`, `audit`, `integ`, `rpt`, plus Phase-2-ready `proj`.

Development sign-in (when `LDAP_URL` is empty), password `Ipeot@123`:

| CPF | Role |
|-----|------|
| `100002` | PCC AWP Cell coordinator (IPEOT wireframe W-01…W-13) |
| `100010` | WC Coordinator (Mehsana Asset) |
| `100001` | SYS_ADMIN |
| `100011` | L3 unscheduled submitter |
| `100012` | WC Viewer |
| `100013` | WC L-1 (handover approver) |

## Drop legacy `ipeot` schema

```bash
docker exec -i digi_postgres_db psql -U digi_user -d ipeot -v ON_ERROR_STOP=1 -f - < migrations/012_drop_ipeot_schema.sql
```

Migrations `001`–`007` are historical only; do not re-apply them on a Pravah database.

```bash
docker exec -i digi_postgres_db psql -U digi_user -d postgres -c "SELECT 1 FROM pg_database WHERE datname = 'ipeot'" | grep -q 1 || \
  docker exec -i digi_postgres_db psql -U digi_user -d postgres -c "CREATE DATABASE ipeot OWNER digi_user;"
```
