# Archived migrations

These scripts are kept for reference only. Do not apply them.

- `000`–`021`: already inside `ipeot.sql`, which the database is first loaded from. They include the earlier `pravah`
  versions of 010 and 011, the schema drop and rename (012, 014), the id renumbering (019) and the demo studies (021),
  which `035` removes again.
- `045_wireframe_designations.sql`: replaced seven designations with those drawn on the master data wireframe. The data
  follows the organogram in the Unified IPEOT Portal folder, so it was withdrawn; `046` restores the organogram values.

To bring a database loaded from `ipeot.sql` up to date, run `./scripts/apply-pragati.sh`.

`scripts/apply-pravah.sh` applied the archived pravah scripts; it is kept for reference only. Use `scripts/apply-pragati.sh`.
