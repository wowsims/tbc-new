# Keeping wowsims-db-pipeline true

Re-derive a claim before repeating it:

- the make targets: `grep -n -A8 '^db:\|^ptrdb:\|^spellstore:\|^spelldata-check:\|^simdb:' makefile`
- the go-to-ts outputs: `grep -n '^AUTO_GEN_FILES_TS' makefile`
- `gen_db`'s modes and order:
  `grep -n 'genAsset\|RunOverrides\|Apply[A-Za-z]*Filters\|WriteBinaryAndJson' tools/database/gen_db/main.go`
- the filters: `grep -n -A12 '^func simmable' tools/database/gen_db/main.go`
- the allow and deny lists: `grep -n '^var [A-Za-z]*\(Allow\|Deny\)' tools/database/overrides.go`
- the versus fold: `grep -n -A20 '^func addEquipSpellMobTypeStats' tools/database/dbc/item_effect.go`
- the sources' order: `grep -n 'Sources\|InferPhase\|TierToken' tools/database/gen_db/main.go`
- the QuestieDB pin and vendors: `cat assets/db_inputs/source_versions.json; grep -n -A5 '^var questieVendors' tools/database/questie.go`
- what AllTheThings gives: `grep -n '^var att\|^const\|^func ' tools/database/allthethings.go`, and the items left with
  no source: `python3 -c "import json; print(sum(not i.get('sources') for i in json.load(open('assets/database/db.json'))['items']))"`
- the effect stats and the binding: `grep -n -A12 '^func ItemEffectStats\|^func bindTypeOf' tools/database/dbc/*.go`
- the placeholder columns: `grep -rn 'Field_1_' tools/database --include=*.go`
- `db2tool`'s flags: `grep -n 'case "--' tools/db2tool/main.go`
- the PTR settings: `diff tools/database/generator-settings.json tools/database/ptr-generator-settings.json`
- who embeds `db.bin`: `grep -rln 'tbc/assets/database"' --include=*.go .`, then `head -1` of each file for its
  `//go:build`
- the write that skips: `grep -n -A12 'func (db \*WowDatabase) WriteBinaryAndJson' tools/database/database.go`
- the dead workflow: `grep -n 'run:' .github/workflows/update_items.yml`

| You changed…                                                            | Update                                                                |
| ----------------------------------------------------------------------- | --------------------------------------------------------------------- |
| a make target, or the order inside `make db`                            | "Regenerating"                                                        |
| a `gen_db` mode, flag or output file                                    | "Where things live", "Regenerating"                                   |
| a filter, an allow or deny list, or the leftover split                  | "What reaches db.json"                                                |
| `addEquipSpellMobTypeStats`, `ItemMobTypes` or `spelldata.VersusAura`   | "What reaches db.json", `wowsims-spell-store` "Traps"                 |
| an item source, `overrides.Tiers`, `questieVendors` or a pinned version | "Item sources", `wowsims-bulk-sim` §Drops for a new kind of key       |
| `ItemEffectStats` or `bindTypeOf`                                       | "What reaches db.json"                                                |
| `generator-settings.json`, its PTR copy, or `db2tool`'s flags           | "Where things live", `references/traps.md`, `tools/db2tool/README.md` |
| an item query's columns in `tables.go` or `gen_db/main.go`              | `references/traps.md` §The database                                   |
| `WriteBinaryAndJson`, `assets/database/loader.go`                       | `references/traps.md` §The written files                              |
| `update_items.yml`                                                      | `references/traps.md` §The workflows                                  |

Then run the shared path check:

```
sh .github/skills/check_paths.sh .github/skills/wowsims-db-pipeline
```

After any edit to this skill, run `npm run skills:install`. Commit the refreshed `skills-lock.json` with the change.
The agents read the installed copy, and the lockfile records the skill's hash.
