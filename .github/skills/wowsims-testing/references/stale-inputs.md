# Stale ignored inputs

The Go tests read files git ignores, so a red test after a merge, a pull or on a fresh checkout is first a question
about those files. Rebuild them before calling master red.

## A fresh checkout

`sim/` builds and its suites run once `sim/core/proto/*.pb.go` and `binary_dist/dist.go` exist
(`make sim/core/proto/api.pb.go binary_dist/dist.go`) and `npm ci` has run. `assets/database/db.bin` is committed.

The generators need inputs git ignores:

- `tools/database/wowsims.db`, which `make db` extracts from a local WoW install
- `assets/db_inputs/dbc/`, which `tools/database/gen_db` writes (`make db`)
- `tools/db2tool/listfile.csv`, which the `all_items.go` make rule downloads when it is missing

Some `tools/` tests read them:

- The spell store tests in `tools/database` skip without `wowsims.db`, with a message naming `make db`.
- The consumable tests in `tools/database` skip without `assets/db_inputs/dbc/`, with a message naming `gen_db`.

The UI's generated files are in `.github/skills/wowsims-ui/references/verification.md`.

## After a merge or a pull

- **Protos first.** A merge that touched `proto/` leaves the compiled `*.pb.go` behind. Rerun
  `make sim/core/proto/api.pb.go binary_dist/dist.go`.
- **The DBC inputs.** A stale `assets/db_inputs/dbc/` fails the tests that read it. Regenerate it as
  `wowsims-db-pipeline` says.
- **The test cache.** After any of the above, rerun the tests with `-count=1`. Then a cached pass from before the
  merge cannot stand in for a run.
