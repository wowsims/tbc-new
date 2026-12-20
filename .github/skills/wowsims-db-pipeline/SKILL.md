---
name: wowsims-db-pipeline
description: "Use when WoWSims TBC work runs or repairs the generators behind committed game files data: make db, make ptrdb, make spellstore, make spelldata-check, make go-to-ts, db2tool, gen_db, gen_spelldata, base_stats_parser.py; the local tools/database/wowsims.db and which extraction wrote it; regenerating db.json, db.bin, leftover_db.json, the generated item and enchant effect files or the class spell tables; an item, gem or enchant that is missing from the gear picker or lands in leftover_db (ItemAllowList, EnchantAllowList, EnchantDenyList, the simmable filters); an item's bonus against creature types (the versus mob type fold, mob_types); the numbered .sql overrides; or the Update Items workflow. Use it too when gen_db dies on a Field_ column, db.bin stays behind db.json, or a regeneration moves rows nobody asked for. Reading a spell row is wowsims-spell-store; class spell tables are wowsims-spells; item and consumable effects are wowsims-consumables-items; tests and .results are wowsims-testing."
---

# wowsims-db-pipeline

Every committed file derived from the game files has a generator, and the generator writes it: the item, gem, enchant
and consumable database with its effect registrations (`gen_db`), the class spell tables and the spell store
(`gen_spelldata`), the base stats (`tools/base_stats_parser.py`) and the TS copies of Go tables
(`gen_db -gen=go-to-ts`). The rule this skill exists for: never write generated output by hand, and know which
extraction your `tools/database/wowsims.db` came from before you regenerate anything. Prove a regeneration by running it
on the parent tree first: it must leave `git status` clean. Text here follows `wowsims-conventions`.

## Where things live

| Path                                           | What it is                                                                                      |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `tools/database/wowsims.db`                    | the game files database, gitignored, written by `tools/db2tool/` from `generator-settings.json` |
| `tools/database/generator-settings.json`       | the install, the product (`wow_anniversary`), the tables and game tables `db2tool` extracts     |
| `tools/database/ptr-generator-settings.json`   | the same with the product `wow_anniversary_ptr`                                                 |
| `tools/db2tool/`                               | the extractor: CASC, the `.dbd` definitions, hotfixes from `DBCache.bin`, the SQLite writer     |
| `tools/database/gen_db/main.go`                | `gen_db`: the numbered `.sql`, the item database, the effect files, the talent protos           |
| `tools/database/gen_spelldata/`                | the class tables and the spell store, a separate binary from `gen_db`                           |
| `tools/database/overrides.go`                  | item, gem, enchant and consumable overrides, the allow and deny lists                           |
| `tools/database/overrides/`                    | the numbered `.sql` `gen_db` runs on the database, and the store's `spelldata.go`               |
| `tools/database/dbc/item_effect.go`            | how an item's effect rows become stats, mob type stats or an item effect                        |
| `tools/database/dbc/item_effect_types.go`      | `ItemMobTypes`: the creature types an item names, for the gear picker's filter                  |
| `assets/db_inputs/`                            | the inputs `gen_db` reads; `dbc/` beside them is its gitignored scratch dump                    |
| `assets/database/db.json`, `db.bin`            | one `proto.UIDatabase` written twice by `gen_db`; the sim embeds the binary, the UI the JSON    |
| `assets/database/leftover_db.json`, `.bin`     | the items, gems and enchants the simmable filters leave out, for import and the SIML catalog    |
| `sim/common/tbc/enchants_auto_gen.go`          | generated enchant procs; `stat_bonus_cds_auto_gen.go` and `stat_bonus_procs_auto_gen.go` items  |
| `ui/sim/constants/missing_effects_auto_gen.ts` | the item effects `gen_db` could not generate                                                    |
| `sim/core/base_stats_auto_gen.go`              | base stats and rating constants, written by `tools/base_stats_parser.py` from `basestats/`      |

| You are…                                                           | Open                                                       |
| ------------------------------------------------------------------ | ---------------------------------------------------------- |
| extracting a table, or a `db2tool` flag                            | `tools/db2tool/README.md`                                  |
| regenerating the class spell tables                                | `docs/spell_data.md` §Regenerating                         |
| regenerating the spell store                                       | `docs/spell_store.md` §Regenerating, `wowsims-spell-store` |
| reading what the generators refuse and the traps of a regeneration | `references/traps.md`                                      |

## Regenerating

`make db` runs the whole chain in this order:

1. `go run ./tools/db2tool -s tools/database/generator-settings.json --output tools/database/wowsims.db`
2. `go run tools/database/gen_db/*.go -outDir=./assets -gen=db`
3. `go run ./tools/database/gen_spelldata -classFiles=false`, the store alone, last, because it roots at the items
   `db.json` ships

`make ptrdb` is the same with the PTR settings. Neither writes the class tables. Run them yourself:

```
go run ./tools/database/gen_spelldata                        # every sim/<class>/spell_data_auto_gen.go and the store
go run tools/database/gen_db/*.go -outDir=./assets -gen=db   # db.json, db.bin, leftover_db, effect files, talents
go run ./tools/database/gen_spelldata -check                 # make spelldata-check: names drifted store files
go run ./tools/database/gen_db -gen=go-to-ts                 # the TS copies in AUTO_GEN_FILES_TS
python3 tools/base_stats_parser.py && gofmt -w sim/core/base_stats_auto_gen.go   # from basestats/
```

- **`gen_db` takes `-gen=db`, `-gen=atlasloot` or `-gen=go-to-ts`** and panics on any other value. `-dbPath` picks
  another database and `-outDir` the assets folder.
- **`gen_db` runs every numbered `.sql` in `tools/database/overrides/` against the database it opens**
  (`RunOverrides`), in numeric order, before it reads a row. So it changes the database. A database shared with another
  checkout changes under it.
- **`gen_db` imports the class packages and `gen_spelldata` imports none of them** (`go list -deps`). The class tables
  are a separate binary so that a stale table never stops the generator that fixes it. Never delete a generated file
  before regenerating it: the class package stops compiling and `gen_db` with it. Regenerate over the top, or
  `git checkout HEAD -- <path>`.
- **`gen_db` also rewrites the talent messages in `proto/<class>.proto` and the talent files under `ui/sim/talents/`**
  (`GenerateProtos` in `tools/database/gen_protos.go`). Run `make sim/core/proto/api.pb.go` after it when they move.
- **Edit the Go table, never its TS copy.** `gen_db -gen=go-to-ts` writes `AUTO_GEN_FILES_TS` (`makefile`) from Go
  constants: the class capabilities, the Batch constants and the rounds constants.
- **`make simdb` runs `gen_db`.** It depends on the file target `all_items.go` of an items package `sim/core` no
  longer has, so the target runs every time.

## What reaches db.json

`gen_db` merges the extracted rows, the AtlasLoot sources and the overrides, then splits the result
(`tools/database/gen_db/main.go`):

1. `ApplyGlobalFilters` drops what neither file ships: an item `ItemDenyList` names or above `core.MaxIlvl`, a gem
   `GemDenyList` names, a consumable `ConsumableDenyList` names, and any of them whose name a `DenyListNameRegexes`
   pattern matches. An allow list name keeps an item or consumable.
2. A copy takes `ApplyNonSimmableFilters` and is written as `leftover_db`. It keeps the items, gems and enchants the
   simmable filters refuse. It holds no consumables, since `db.json` ships every one.
3. `ApplySimmableFilters` leaves `db.json`'s items, gems and enchants. The effect files and the icons are generated
   from that set only.

- **An item is simmable** when `ItemAllowList` names it, or it is uncommon to epic at item level 60 or more, or
  legendary.
- **A gem is simmable** when `GemAllowList` names it or it is uncommon or better.
- **An enchant is simmable in this order** (`simmableEnchantFilter`): `EnchantAllowList` names its effect id, then
  `EnchantDenyList` refuses it, then it needs an effect id above 1000 and an item of 0, above 20000 or 18283. Many
  classic enchants fail the last rule. So a low-level enchant the sim models (Crusader 1900, the Beastslayer, Elemental
  Slayer and Demonslaying weapon enchants as versus sources) goes in `EnchantAllowList` by effect id.
- **An item's bonus against creature types folds into the item** (`addEquipSpellMobTypeStats`). TBC's item stats name
  no creature type, so the bonus lives on an equip spell. When every effect of that spell is a versus aura that grants
  stats (`spelldata.VersusAura`: melee and ranged attack power, spell damage, damage done), the spell becomes the item's
  `mob_type_stats`, one entry per mob type at base points plus 1, and leaves the item's effects. A spell that does
  anything else stays an item effect. Mark of the Champion 23206 and 23207 and Seal of the Dawn 13209 are such items.
- **`mob_types` on an item is the gear picker's filter** (`ItemMobTypes`). It reads every effect row and each spell its
  trigger chain reaches, the folded equip spell too, and the creature types a tooltip names after a lead such as
  "against" or "damage to". A spell that only works against a type (a stun) names nothing.

## Traps

`references/traps.md` has the traps of the extraction and of a regeneration: the `Field_` columns, a write that skips
`db.bin`, the AtlasLoot generator, the dead Update Items workflow and the class table checks.

## Keeping this skill true

Where this skill and the code disagree, the code is right. Fix the skill in the same change. The commands that
re-derive each claim, the "You changed → Update" table and the path check are in `references/maintenance.md`.

When this skill teaches you a ruling, trap or workflow fact, write it down in the same change. `AGENTS.md` says where.
If one file owns the rule, write a comment at the code. Otherwise write it in this skill. A memory file is a pointer to
this skill, not a second copy.
