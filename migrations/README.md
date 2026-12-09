# IPEOT database migrations

## Phase 0 (second institute, before row-level security)

`022` creates `pragati_app` (no password in SQL). `023` scopes the form catalogue by institute. `024` seeds the IPEOT transitions that the services already perform and adds `wf.workflow_definition.routing_mode` (`CODE` or `TRANSITION`). `025` adds composite keys and writes `audit.phase0_constraint_report`. `026` makes sign-in functions security definer. `027` adds institute columns on the project children, the nullable sync-run column, and the security-definer functions. `028` enables row-level security without forcing it.

Apply `022`–`026` together. Apply `027` before recreating the app containers as `pragati_app`, and apply `028` only after that smoke test passes.

```bash
./scripts/apply-phase0.sh
docker exec -i digi_postgres_db psql -U digi_user -d ipeot -v ON_ERROR_STOP=1 -f - < migrations/027_tenant_columns_and_definers.sql
# Recreate ipeot-authservice and ipeot-crudservice, then smoke-test.
docker exec -i digi_postgres_db psql -U digi_user -d ipeot -v ON_ERROR_STOP=1 -f - < migrations/028_row_level_security.sql
```

Down scripts are in `migrations/down/`. Reverse `028`, then `027`, then `026` back to `022`. The app password stays only in `env/ipeot.env`.

Rollback for the container switch is either of these, and they are independent:

1. Point the services back at the owner role. In `env/ipeot.env`, set `PRAGATI_APP_USER` to `digi_user` and `PRAGATI_APP_PASSWORD` to that role's password, then recreate `ipeot-authservice` and `ipeot-crudservice`.
2. Disable row-level security by applying `migrations/down/028_row_level_security.sql`. The services can stay on `pragati_app`. `028` uses `ENABLE ROW LEVEL SECURITY` and does not use `FORCE`, so `digi_user` keeps owner access for migrations while policies are on.

The database these migrations are applied to is the local development database `ipeot` on `digi_postgres_db` (host port 5490). It holds the demo users. It is not a production database. `scripts/renumber-awp-2027-28.sql` has been run here: proposals 100194, 100195 and 100197 are numbered `27-28` serials 0005, 0006 and 0007, because smoke tests already held 0001 through 0004, and draft 100196 has no number. Both rows in `audit.phase0_constraint_report` are marked resolved.

In UAT and production the owner role must not be a superuser, and nothing in the app may run as the owner. `digi_user` is a superuser on this development cluster, so it bypasses row-level security. Every row-level security and isolation test must run as `pragati_app`.

Database **`ipeot`** lives on the existing **`digi_postgres_db`** container (not a separate Postgres service in IPEOT compose).

## D&T Phase 1 (Design v9, sections 13.6 and 13.7)

`029` adds the initiative tables, the portfolio view, the confidentiality rule, and the checks on the existing workflow and committee columns. IPEOT workflows stay `routing_mode = CODE`. D&T workflows are not seeded here. `proj.project_milestone` stays; it is the work-centre screen for a finished study, and `pragati.plan_milestone` is the D&T baseline.

```bash
docker exec -i digi_postgres_db psql -U digi_user -d ipeot -v ON_ERROR_STOP=1 -f - < migrations/029_dnt_phase1.sql
```

Reverse it with `migrations/down/029_dnt_phase1.sql` before reversing `028`.

`rpt.v_dgc_portfolio` has `SELECT` only. PostgreSQL default privileges do not distinguish a view from a table, so a schema-wide change would also remove write access from future `rpt` tables. After creating a view in `rpt`, revoke `INSERT`, `UPDATE` and `DELETE` from `pragati_app` in that same migration.

## D&T Phase 2 (seed)

`030` seeds the D&T institute, its roles, form, workflows and notification templates. It does not load people. Demo users are in `scripts/dnt-demo-users.sql`, which is for this development database only.

```bash
docker exec -i digi_postgres_db psql -U digi_user -d ipeot -v ON_ERROR_STOP=1 -f - < migrations/030_dnt_seed.sql
```

Reverse it with `migrations/down/030_dnt_seed.sql` before reversing `029`.

## D&T Phase 2 review and Phase 3

`031` adds the priority and department checks, counts a shared role in `core.user_has_role`, refuses a new shared-role assignment when the institute has its own role, and adds the system transitions, detailed reviews and hold stages. Phase 3 routes live under `/api/crud/v1/dnt`.

```bash
docker exec -i digi_postgres_db psql -U digi_user -d ipeot -v ON_ERROR_STOP=1 -f - < migrations/031_dnt_seed_fixes.sql
```

Reverse it with `migrations/down/031_dnt_seed_fixes.sql` before reversing `030`.

`032` gives baseline agreement to the D&T work-centre coordinator, adds `DNT_EXECUTION_CONTROL` and `DNT_JOB_RUN`, and versions an indicative plan instead of editing it during a DGC clarification. `wf.action_receipt` keeps one row per institute and idempotency key for 90 days.

```bash
docker exec -i digi_postgres_db psql -U digi_user -d ipeot -v ON_ERROR_STOP=1 -f - < migrations/032_dnt_phase3_review.sql
```

Reverse it with `migrations/down/032_dnt_phase3_review.sql` before reversing `031`.

Eight IPEOT version rows have no `proposal_section` rows: proposals 100360, 100366, 100372, 100378, 100384, 100390, 100396 and 100402. They come from `migrations/021_wc_demo_data.sql`, which wrote the version columns directly before the form catalogue stored section contents. They are demo studies and are left as they are. The 28 versions that do have section contents match their version columns.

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
