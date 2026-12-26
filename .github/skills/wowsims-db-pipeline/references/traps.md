# Traps of the extraction and a regeneration

## The database

- **`tools/database/wowsims.db` belongs to the last `db2tool` run.** It is gitignored, so nothing records which
  product or build wrote it. Every generator reads it as it stands. Check it before a regeneration, and never point a
  checkout at a database another checkout regenerates from (`RunOverrides` writes to it).
- **`gen_db` reads two columns by their `.dbd` placeholder names**: `Field_1_15_3_55112_014` in `LoadAndWriteRawItems`
  (`tools/database/tables.go`) and `Field_1_15_7_59706_054` in the item filter of `tools/database/gen_db/main.go`. An
  extraction of another product, a Classic client for one, names those columns otherwise, and `gen_db` stops on the
  query. Extract again with `generator-settings.json`, whose product is `wow_anniversary`.
- **`db2tool` reads every `DBCache.bin` under the install**, and `tools/db2tool/caches/`, and applies only the records
  for the extracted build. The committed store's extraction (2.5.6.71321) found no cache for its build, so it applied no
  hotfix (`git log --grep=71321`). Pin a cache with `--dbcache <file>`, or leave every cache out with
  `--no-hotfixes`.
- **The `.dbd` definitions are cached in `tools/db2tool/DBDCache/` for 24 hours.** A new build that WoWDBDefs has not
  added yet stops the run with `build N not found in the .dbd definition`. Wait for upstream, or delete the folder once
  it has the build.
- **A new client table needs a line in `Tables`.** `SpellCastTimes` was once missing, and cast times read zero until it
  was added and `make db` ran again. The schema comes from WoWDBDefs, so the extractor needs no code.

## The written files

- **`WriteBinaryAndJson` skips both files when the new `db.json` equals the one on disk and `db.bin` exists**
  (`tools/database/database.go`). The binary is not byte-stable, so this keeps `db.bin` from churning. It also means a
  `db.bin` that drifted from an unchanged `db.json` stays drifted. Delete `assets/database/db.bin` to force the write.
- **Nothing derives `db.bin` from `db.json`.** A hand edit to one leaves the other behind. Regenerate instead. To see
  what moved in the binary, diff `protoc -I proto --decode=proto.UIDatabase proto/ui.proto < assets/database/db.bin`
  against the parent's.
- **`assets/database/loader.go` embeds `db.bin` and `leftover_db.bin` with no build tag.** The `with_db` builds load it
  (`sim/core/database_load.go`), the SIML name generator and the reforge optimizer's tests too.
- **`gen_db -gen=atlasloot` reads only the MoP fork's AtlasLoot files** (`ReadAtlasLootData` in
  `tools/database/atlasloot.go`), while `assets/db_inputs/atlasloot_db.json` carries TBC's sources. Do not run it over
  the committed file without reading the diff.
- **`tools/base_stats_parser.py` writes Go that `gofmt` must format**, and it writes `SpellHasteRatingPerHastePercent`
  as 15.769233 where the committed file holds 15.76923. So a run moves that constant, and with it every haste reading.
  Keep the committed value unless the change means to move it.
- **The class tables are checked against the database in part only.** `TestGeneratedRankTablesMatchTheDatabase` covers
  the families listed in `tools/database/spelldata_regen_test.go`, and skips without `wowsims.db`. A regeneration with
  an empty diff is the only check of every row.

## The workflows

- **`.github/workflows/update_items.yml` cannot run.** It calls `gen_db -gen=wowhead-items`, which `gen_db` refuses
  (`Invalid gen value`), and `make items`, which the makefile lacks. Regenerate by hand, as "Regenerating" says.
