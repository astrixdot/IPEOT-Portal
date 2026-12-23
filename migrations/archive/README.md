# Archived migrations

These scripts are kept for reference only. Do not apply them.

- `000`–`021`: already inside `ipeot.sql`, which the database is first loaded from. They include the earlier `pravah`
  versions of 010 and 011, the schema drop and rename (012, 014), the id renumbering (019) and the demo studies (021),
  which `035` removes again.
- `045_wireframe_designations.sql`: replaced seven designations with those drawn on the master data wireframe. The data
  follows the organogram in the Unified IPEOT Portal folder, so it was withdrawn; `046` restores the organogram values.
- `051_assignment_privileges.sql`: folded into `050`. Sign-in now leaves out a privilege taken away from one assignment.
- `052_cycle_year_in_proposal_numbers.sql`: folded into `048`. A scheduled number takes the cycle financial year.
- `053_lab_tests_from_merged_list.sql`: folded into `046`. The laboratory tests come from the merged workbook.

To bring a database loaded from `ipeot.sql` up to date, run `./scripts/apply-pragati.sh`.

`scripts/apply-pravah.sh` applied the archived pravah scripts; it is kept for reference only. Use `scripts/apply-pragati.sh`.
