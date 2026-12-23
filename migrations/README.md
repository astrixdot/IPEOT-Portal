# IPEOT database migrations

The database is first loaded from `ipeot.sql`, which already holds everything up to `021`.
Bring it up to date with `./scripts/apply-pragati.sh` (all of `022`–`050`, skipping the archived numbers) or `./scripts/apply-pragati.sh 046 048`.
Older and withdrawn scripts are in `archive/` for reference only; see `archive/README.md`.

## Phase 0 (second institute, before row-level security)

`022` creates `pragati_app` (no password in SQL). `023` scopes the form catalogue by institute. `024` seeds the IPEOT transitions that the services already perform and adds `wf.workflow_definition.routing_mode` (`CODE` or `TRANSITION`). `025` adds composite keys and writes `audit.phase0_constraint_report`. `026` makes sign-in functions security definer. `027` adds institute columns on the project children, the nullable sync-run column, and the security-definer functions. `028` enables row-level security without forcing it.

Apply `022`–`026` together. Apply `027` before recreating the app containers as `pragati_app`, and apply `028` only after that smoke test passes.

```bash
./scripts/apply-phase0.sh
docker exec -i ipeot-postgres psql -U digi_user -d ipeot -v ON_ERROR_STOP=1 -f - < migrations/027_tenant_columns_and_definers.sql
# Recreate ipeot-authservice and ipeot-crudservice, then smoke-test.
docker exec -i ipeot-postgres psql -U digi_user -d ipeot -v ON_ERROR_STOP=1 -f - < migrations/028_row_level_security.sql
```

Down scripts are in `migrations/down/`. Reverse `028`, then `027`, then `026` back to `022`. The app password stays only in `env/ipeot.env`.

Rollback for the container switch is either of these, and they are independent:

1. Point the services back at the owner role. In `env/ipeot.env`, set `PRAGATI_APP_USER` to `digi_user` and `PRAGATI_APP_PASSWORD` to that role's password, then recreate `ipeot-authservice` and `ipeot-crudservice`.
2. Disable row-level security by applying `migrations/down/028_row_level_security.sql`. The services can stay on `pragati_app`. `028` uses `ENABLE ROW LEVEL SECURITY` and does not use `FORCE`, so `digi_user` keeps owner access for migrations while policies are on.

The database these migrations are applied to is the local development database `ipeot` on `ipeot-postgres` (host port 5490). It holds the demo users. It is not a production database. Both rows in `audit.phase0_constraint_report` are marked resolved.

In UAT and production the owner role must not be a superuser, and nothing in the app may run as the owner. `digi_user` is a superuser on this development cluster, so it bypasses row-level security. Every row-level security and isolation test must run as `pragati_app`.

Database **`ipeot`** lives on the existing **`ipeot-postgres`** container (not a separate Postgres service in IPEOT compose).

## D&T Phase 1 (Design v9, sections 13.6 and 13.7)

`029` adds the initiative tables, the portfolio view, the confidentiality rule, and the checks on the existing workflow and committee columns. IPEOT workflows stay `routing_mode = CODE`. D&T workflows are not seeded here. `proj.project_milestone` stays; it is the work-centre screen for a finished study, and `pragati.plan_milestone` is the D&T baseline.

```bash
docker exec -i ipeot-postgres psql -U digi_user -d ipeot -v ON_ERROR_STOP=1 -f - < migrations/029_dnt_phase1.sql
```

Reverse it with `migrations/down/029_dnt_phase1.sql` before reversing `028`.

`rpt.v_dgc_portfolio` has `SELECT` only. PostgreSQL default privileges do not distinguish a view from a table, so a schema-wide change would also remove write access from future `rpt` tables. After creating a view in `rpt`, revoke `INSERT`, `UPDATE` and `DELETE` from `pragati_app` in that same migration.

## D&T Phase 2 (seed)

`030` seeds the D&T institute, its roles, form, workflows and notification templates. It does not load people. Demo users are in `scripts/dnt-demo-users.sql`, which is for this development database only.

```bash
docker exec -i ipeot-postgres psql -U digi_user -d ipeot -v ON_ERROR_STOP=1 -f - < migrations/030_dnt_seed.sql
```

Reverse it with `migrations/down/030_dnt_seed.sql` before reversing `029`.

## D&T Phase 2 review and Phase 3

`031` adds the priority and department checks, counts a shared role in `core.user_has_role`, refuses a new shared-role assignment when the institute has its own role, and adds the system transitions, detailed reviews and hold stages. Phase 3 routes live under `/api/crud/v1/dnt`.

```bash
docker exec -i ipeot-postgres psql -U digi_user -d ipeot -v ON_ERROR_STOP=1 -f - < migrations/031_dnt_seed_fixes.sql
```

Reverse it with `migrations/down/031_dnt_seed_fixes.sql` before reversing `030`.

`032` gives baseline agreement to the D&T work-centre coordinator, adds `DNT_EXECUTION_CONTROL` and `DNT_JOB_RUN`, and versions an indicative plan instead of editing it during a DGC clarification. `wf.action_receipt` keeps one row per institute and idempotency key for 90 days.

```bash
docker exec -i ipeot-postgres psql -U digi_user -d ipeot -v ON_ERROR_STOP=1 -f - < migrations/032_dnt_phase3_review.sql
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

Development sign-in, password `Ipeot@123`. These accounts still work when LDAP is configured:

| CPF | Role |
|-----|------|
| `100002` | PCC AWP Cell coordinator (IPEOT wireframe W-01…W-13) |
| `100010` | WC Coordinator (Mehsana Asset) |
| `100001` | SYS_ADMIN |
| `100011` | L3 unscheduled submitter |
| `100012` | WC Viewer |
| `100013` | WC L-1 (handover approver) |

## Master data and its approvals

`046` adds laboratories, tests, template files and `master.change_request`. A change to a register listed in `master.change_rule` waits for its approver; a register with no row there saves directly. For IPEOT:

| Register | Approver role | Given to |
|---|---|---|
| Departments, study types, laboratories, tests, categories, templates | `DEPT_IC@PCC` | C.H. Sardar, 94428, Department In-charge of PCC |
| Approval route | `DEPT_HOD@TSG` | G.S. Makkar, 70108, Head of Department of TSG |

`046` also restores the organogram designations, fills an empty `institute_id` on the shared IPEOT roles and on sign-in lines, and deletes `PCC_INCHARGE` and `PCC_L2` if an earlier copy of the script created them.

Replace `ipeot-postgres` below if your database container has another name.

Nobody can approve a request they raised. Only an administrator can grant, lend or remove the two approver roles. To let new rows save directly and hold only edits, set `on_create = false` on the rule.

```bash
docker exec -i ipeot-postgres psql -U digi_user -d ipeot -v ON_ERROR_STOP=1 -f - < migrations/046_master_data_approvals.sql
# Development only: sign-ins 100022 (PCC in-charge) and 100023 (L-II), password Ipeot@123
docker exec -i ipeot-postgres psql -U digi_user -d ipeot -v ON_ERROR_STOP=1 -f - < scripts/master-data-demo-users.sql
```

Recreate `ipeot-authservice`, `ipeot-crudservice` and `ipeot-web` after applying it. `scripts/master-data-test.mjs` walks the approvals against a running stack; use a throwaway database. Reverse it with `migrations/down/046_master_data_approvals.sql`.

## Drop legacy `ipeot` schema

```bash
docker exec -i ipeot-postgres psql -U digi_user -d ipeot -v ON_ERROR_STOP=1 -f - < migrations/012_drop_ipeot_schema.sql
```

Migrations `001`–`007` are historical only; do not re-apply them on a Pravah database.

```bash
docker exec -i ipeot-postgres psql -U digi_user -d postgres -c "SELECT 1 FROM pg_database WHERE datname = 'ipeot'" | grep -q 1 || \
  docker exec -i ipeot-postgres psql -U digi_user -d postgres -c "CREATE DATABASE ipeot OWNER digi_user;"
```

## PCC coordinator, TAC (047)

Adds the date of the Director's approval to TAC meetings. Apply it after 046, then recreate `ipeot-crudservice` and `ipeot-web`.

```bash
docker exec -i ipeot-postgres psql -U digi_user -d ipeot -v ON_ERROR_STOP=1 -f - < migrations/047_pcc_lifecycle.sql
```

`scripts/pcc-lifecycle-test.mjs` walks a TAC meeting and the AWP tracking against a running stack; use a throwaway database. Reverse the migration with `migrations/down/047_pcc_lifecycle.sql`.

## 048 – AWP cycles from the PCC's own files

- AWP 2026-27: window 12 Nov – 15 Dec 2025 (letter ONGC/IPEOT/AWP 2026-27/01 of 12.11.2025), closed. TAC met 18.04.2026.
- AWP 2027-28: opened 23 Nov 2026, proposals due 22 Dec 2026 (letter of 23.11.2026). Every work centre with a coordinator is invited.
- AWP 2024-25 and 2025-26: no letter with the window dates was found; add them under AWP Cycles → Past cycles.
- Adds the short-term approval route: Submitted → PCC routing → I/C review → HOD authorisation.

## Routing by the approval matrix (no migration)

Proposals follow Master data → Approval route. Every route enters at PCC routing (it cannot be switched off). When the PCC forwards a proposal it goes to the next active stage with someone to act, that stage's role is notified, and the task is due after the stage's time allowed. A request marked short-term moves to the short-term route. A change to the route applies to the next move a proposal makes. Test: `scripts/approval-route-test.mjs` (throwaway database).

## AWP registers (040)

`040` loads the annual work programmes. Its closing section marks the 18 April 2026 workbook's accepted 2026-27 lines as approved: the numbered filing is kept, it takes the revised title and the workbook decision, and the unnumbered copy is removed. A second run leaves an already approved filing alone.

## Later corrections, folded in

`046` also loads the laboratory tests from `IPEOT Labs Tests Merged.xlsx`. `048` also rewrites a scheduled proposal number so its year matches the cycle financial year. `050` also leaves out a privilege an administrator has taken away from one assignment. The earlier separate scripts `051`, `052` and `053` are in `archive/`.

`049` copies a PCC return notice to the current coordinator and the person who submitted, when the coordinator id stored on the proposal is an earlier officer.

## User access and handover (050)

`050` makes sign-in read the grant that was saved, lets an L-2 officer submit unscheduled work, and applies a coordinator handover only after the named approvals. Reverse it with `migrations/down/050_user_access_and_handover.sql`.
