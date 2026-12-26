---
name: wowsims-db-pipeline
description: "Use when WoWSims TBC work runs or repairs the generators behind committed game files data: make db, make ptrdb, make spellstore, make spelldata-check, make go-to-ts, db2tool, gen_db and its -gen modes, gen_spelldata, base_stats_parser.py; the local tools/database/wowsims.db and which extraction wrote it; regenerating db.json, db.bin, leftover_db.json, the generated item and enchant effect files or the class spell tables; an item, gem or enchant that is missing from the gear picker or lands in leftover_db (ItemAllowList, EnchantAllowList, EnchantDenyList, the simmable filters); an item's bonus against creature types (the versus mob type fold, mob_types), its effect stats or bind type; an item's or an enchant's sources (drops, quests, reputation, crafting, vendors, trainers, arena and honor gear, world drops, tier tokens: AtlasLoot, QuestieDB, AllTheThings, source_versions.json); the numbered .sql overrides; or the Update Items workflow. Use it too when gen_db dies on a Field_ column, db.bin stays behind db.json, or a regeneration moves rows nobody asked for. Reading a spell row is wowsims-spell-store; class spell tables are wowsims-spells; item and consumable effects are wowsims-consumables-items; tests and .results are wowsims-testing."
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
| `assets/db_inputs/atlasloot_db.json`           | the drops, zones and NPCs, and the reputation and crafting sources AtlasLoot lists              |
| `assets/db_inputs/questie_db.json`             | the quest and vendor sources, written by `gen_db -gen=sources`                                  |
| `assets/db_inputs/allthethings_db.json`        | the sources of the items nothing else reaches, written by `gen_db -gen=sources`                 |
| `assets/db_inputs/source_versions.json`        | the QuestieDB release and the AllTheThings commit the two files come from                       |
| `tools/database/questie.go`                    | reads a QuestieDB release and adds its sources to the items                                     |
| `tools/database/allthethings.go`               | reads an AllTheThings commit's TBC files, with the Lua reader in `allthethings_lua.go`          |
| `tools/database/enchant_sources.go`            | an enchant's sources and level                                                                  |
| `tools/database/overrides/tier_tokens.go`      | the tier tokens and the sets whose pieces they buy, by hand; `tools/database/tier_tokens.go`    |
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
2. `go run ./tools/database/gen_spelldata -classFiles=false`, the store alone, because `gen_db` routes the consumables
   through the store built into it
3. `go run tools/database/gen_db/*.go -outDir=./assets -gen=db`
4. the store again, because it roots at the items `db.json` ships

`make ptrdb` is the same with the PTR settings. Neither writes the class tables. Run them yourself:

```
go run ./tools/database/gen_spelldata                        # every sim/<class>/spell_data_auto_gen.go and the store
go run tools/database/gen_db/*.go -outDir=./assets -gen=db   # db.json, db.bin, leftover_db, effect files, talents
go run ./tools/database/gen_db -outDir=assets -gen=sources   # questie_db.json and allthethings_db.json, from the versions source_versions.json pins
go run ./tools/database/gen_spelldata -check                 # make spelldata-check: names drifted store files
go run ./tools/database/gen_db -gen=go-to-ts                 # the TS copies in AUTO_GEN_FILES_TS
python3 tools/base_stats_parser.py && gofmt -w sim/core/base_stats_auto_gen.go   # from basestats/
```

- **`gen_db` takes `-gen=db`, `-gen=atlasloot`, `-gen=sources` or `-gen=go-to-ts`** and panics on any other value. `-dbPath` picks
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

## Item sources

`gen_db` sets every item source and the UI infers none. The gear picker, the item tooltip and the batch's Drops mode
(`wowsims-bulk-sim` §Drops) read `UIItem.sources`, so a missing or wrong source is fixed here. `-gen=db` adds them in
this order:

1. The game files' crafting (`LoadCraftedItems`) and reputation sources (`LoadRepItems`, the factions of
   `proto.RepFaction`), then AtlasLoot's, without a reputation the game files gave.
2. After `InferPhase`, so that they move no phase: the tier tokens' drops, QuestieDB's quests and vendors, and last
   AllTheThings' sources for the items that still have none.

- **A tier piece drops where its token does.** The game files link no token to its pieces, so `overrides.Tiers` lists each
  tier's tokens by slot and its sets. `LoadTierTokenPieces` gives a token the piece of each set in its slot that its
  class mask covers, and `AddTierTokenDrops` copies the token's AtlasLoot drops onto it. The run stops on a token that is
  missing, drops nowhere, buys no piece or two of one set, and on a piece with no token or two.
- **QuestieDB gives the quest rewards and three vendors** (`questieVendors`: two for Badges of Justice, one for Sunmotes).
  Its other vendors take honor, arena points or tokens, or are test NPCs, and are left out. A new vendor also needs a key
  in `ui/features/bulk/model/drops/sources.ts` before Drops lists its items. Quests that never went live are left out by
  name (`questieUnusedQuest`).
- **AllTheThings fills only an item with no source** (`FillAllTheThingsSources`). `parseAllTheThings` reads the compiled
  TBC files under `db/TBC`, where an item's source is the entries around it: a header, an instance, a difficulty, an
  NPC, an object or a quest. It leaves out what is marked never implemented, removed or sold for real money
  (`attUnobtainable`), but keeps what TBC
  Anniversary sold in an earlier phase (`attLastPatchBefore`). The files name no NPC and no quest, so names, zones and sides come from QuestieDB. A vendor or
  mob with no zone there takes its map's (`attMapZones`), and one with none at all is left out. An item with more than
  five dropping mobs is a `Multiple NPCs` drop of their one zone, or else a `World Drop`.
- **An item under AllTheThings' PvP takes no source from its other categories.** Its `PvpSource` has the season of the
  arena header above it. The header does not tell arena from honor gear, since a season lists both, but the vendors do:
  the arena vendors sell the pieces named "Gladiator" and the honor vendors the rest, so the name sets `honor_gear`. Level
  60 rank gear has neither season nor `honor_gear`, and no vendor. `TestCommittedPvpSources` holds each season to its
  names. An item QuestieDB lists no vendor for (the rank armor patch 1.11 replaced) gets no PvP source.
- **A drop with no difficulty is out in the world.** An instance's drops have one. The holiday bosses' have none though
  they stand in a dungeon (`attHolidayBosses`), or their level 70 epics would lift the whole dungeon over the Drops level
  cutoff.
- **To move to another version**, set `questie` (a release) or `allTheThings` (a commit) in `source_versions.json`, run
  `-gen=sources` (it downloads both from GitHub), read the diff of the two files, then run `-gen=db`. The run refuses a
  version that gives sources to under 90% of the items the file holds. `make db` does not run `-gen=sources`.
- **A source's side** comes from the race mask of a quest or a reputation (`factionOfRaceMask`) and from QuestieDB's
  `friendlyToFaction` for a vendor. A mask that names both sides or none is `Unknown`, which opens to both.
- **An enchant's sources are its own item's and its formulas', then its trainers** (`AddEnchantSources` in
  `tools/database/enchant_sources.go`). `LoadAndWriteRawEnchants` collects the formulas, the items whose effect on the
  enchant's spell has `TriggerType` 6, and the spells that put it on. An item takes its sources in the order an item in
  the database does.
- **The game files hold no trainers.** `parseAllTheThings` reads them from the recipes AllTheThings lists under a
  trainer, and the formulas' sources from the recipes that name an item. It reads Enchanting's recipes alone. A
  trainer's name, zone and side come from QuestieDB.
- **An enchant's `lvl` is the highest item level of its item and its formulas.** The game files also hold an "Enchant"
  scroll of item level 70 for nearly every enchant, which gives no level. An enchant only trainers teach has none.
- **`leftover_db` gets QuestieDB's and AllTheThings' sources too**, and the zones and NPCs of both files go in `db.json`, where the UI looks
  them up.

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
- **`effect_stats` on an item is what the gear picker's stat filter counts beside its own stats** (`ItemEffectStats` in
  `tools/database/dbc/item_effect_types.go`). It walks the same chain as `mob_types`: procs, on-use effects and links in
  `overrides.HandTriggers`, a conditional one too. It adds none for a debuff, a set bonus, or an equip spell already folded
  into the item's stats.
- **`bind_type` is the item's `Bonding`** (`bindTypeOf` in `tools/database/dbc/item.go`). A number past the quest binding
  reads as none. Drops marks a bind-on-equip item by it.

## Traps

`references/traps.md` has the traps of the extraction and of a regeneration: the `Field_` columns, a write that skips
`db.bin`, the AtlasLoot generator, the dead Update Items workflow and the class table checks.

## Keeping this skill true

Where this skill and the code disagree, the code is right. Fix the skill in the same change. The commands that
re-derive each claim, the "You changed → Update" table and the path check are in `references/maintenance.md`.

When this skill teaches you a ruling, trap or workflow fact, write it down in the same change. `AGENTS.md` says where.
If one file owns the rule, write a comment at the code. Otherwise write it in this skill. A memory file is a pointer to
this skill, not a second copy.
