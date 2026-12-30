---
name: wowsims-spell-store
description: "Use when work touches the WoWSims TBC spell store, sim/core/spelldata: reading a row (Find, MustFind, ByName, EffectN, Effect(aura, misc), DamageEffect, BaseValue, Min, Max, Average, Tenths, Trigger, Triggered, Refs), building a Ranked ladder, the resolvers (SpellConfig, AuraConfig, DotConfig, ProcTrigger, ParseEffects) and what they leave off, running go run ./tools/spelldata (an id, -expr, -config, -hover, -lsp) or the editor hover, make spellstore or make spelldata-check, the store's overrides (ExtraSpells, HandTriggers, RatesOwed), or the versus aura table gen_db reads. Use it too when a store value is one effect or one die side off, a spell the sim registers is missing from the store, or a SIML spell name comes out wrong. TBC's class code reads its own generated ladders, not the store: those are wowsims-spells. Regenerating the database is wowsims-db-pipeline."
---

# wowsims-spell-store

The store holds every spell row the sim can reach, each field the game files' column in the game files' units, and
the accessors convert on the way out. It is generated from TBC Anniversary's game files and is a port of WoWSims
Forever's store. The rule this skill exists for: TBC's class code does not read the store. A class reads its own
ladders in `sim/<class>/spell_data_auto_gen.go` (`wowsims-spells`). The store backs the `tools/spelldata` reader and
its editor hover, the spell names SIML gives the sim's spells, and `gen_db`'s versus aura table. The consumables
(`sim/common/shared/consumable_*.go`) and the Shattered Sun Pendants (`sim/common/tbc/items_sun_pendants.go`) are built
from it, so a store regeneration can move their `.results`. Text here follows `wowsims-conventions`.

## Where things live

| Path                                       | What it is                                                                                |
| ------------------------------------------ | ----------------------------------------------------------------------------------------- |
| `sim/core/spelldata/spells_auto_gen.go`    | the generated rows; `sim/core` must not import `spelldata`, since the store imports core  |
| `sim/core/spelldata/store.go`              | `Find`, `MustFind`, `All`, `ByName`                                                       |
| `sim/core/spelldata/spell.go`              | a row: `EffectN`, `Effect`, `FindEffect`, `DamageEffect`, `IsBinary`, `Triggered`, `Refs` |
| `sim/core/spelldata/effect.go`             | an effect's readers: `BaseValue`, `Percent`, `Tenths`, `Min`, `Max`, `Average`, `Trigger` |
| `sim/core/spelldata/ladder.go`             | `Ranked(ids...)` and the per-rank readers                                                 |
| `sim/core/spelldata/attributes.go`         | the attribute bits the resolvers read                                                     |
| `sim/core/spelldata/resolve_spell.go`      | `SpellConfig` and `rowFlags`: a `core.SpellConfig` from a row                             |
| `sim/core/spelldata/mob_types.go`          | `VersusAura` and `MobTypes`: the aura types that act against a creature type mask         |
| `sim/core/dbcenums/`                       | the game files' enum names                                                                |
| `tools/database/gen_spelldata/main.go`     | the generator; `-classFiles=false` writes the store alone, `-check` writes nothing        |
| `tools/database/overrides/spelldata.go`    | `ExtraSpells`, `HandTriggers` and `RatesOwed`, each entry with a reason                   |
| `assets/db_inputs/spell_store_inputs.json` | the rows the store was built from; gzipped despite the name (`zcat`)                      |
| `tools/spelldata/`                         | the command-line reader and the language server behind the editor hover                   |

| You are…                                                                 | Open                                        |
| ------------------------------------------------------------------------ | ------------------------------------------- |
| looking up an accessor, the amount rule or what the resolvers leave out  | `docs/spell_store.md`                       |
| running the tool, reading its JSON, or setting up the hover in an editor | `tools/spelldata/README.md`                 |
| reading a class ladder (`spellData.X.BySpellID`) or regenerating it      | `docs/spell_data.md`, then `wowsims-spells` |
| chasing a value in a row that looks off                                  | `references/row-traps.md`                   |

## Reading a row

```go
row := spelldata.MustFind(27216)          // Corruption rank 8; Find answers spelldata.Nil for an id the store lacks
tick := row.EffectN(1)                    // effects count from 1 by position
tick.BaseValue()                          // base points plus the roll's mean
spelldata.MustFind(25306).DamageEffect()  // Fireball rank 12: Min() and Max() at level 70
ladder := spelldata.Ranked(172, 6222)     // a ladder: Rank(n), Highest(), ByID(id), Len(), Contains(spell)
```

- **An amount is base points plus a roll of 1 to `DieSides`.** TBC's files keep `EffectDieSides`. One side is a fixed
  amount: base points 149 and one side read as 150. Read the amount with `BaseValue()`, `Percent()`, `Tenths()` or
  `Average()`, never the `BasePoints` column.
- **`Min()` and `Max()` follow `DeriveRankAmount`**, the rule the class tables are generated with: the base points and
  the level gain over `BaseLevel` up to `MaxLevel`. `TestSpellStoreRangesMatchTheClassTables` holds every class ladder
  rank's effects to that rule.
- **A spell with no `SpellLevels` row carries level 70** and no maximum.
- **`Ranked(ids...)` panics on an id the store lacks**, and `ByID` panics on an id the ladder lacks. TBC states a spell
  per talent rank, so there are no talent curves and no class book ranks. No TBC class file builds a ladder today.
- **SQL array columns in `wowsims.db` are 0-based and `EffectN` is 1-based**, so `EffectMiscValue_0` is `EffectN(1)`'s
  misc value.
- **Rage is stated on a 0-1000 bar.** `Tenths()` reads it: a cost modifier of -30 is 3 rage.

## What the resolvers fill

`SpellConfig`, `AuraConfig`, `DotConfig`, `ProcTrigger`, `ParseEffects` and `ParseStatic` are Forever's, cut to what
TBC's core can do. No TBC class registers a spell through them. The consumables and the Shattered Sun Pendants do.
`tools/spelldata -config` and the package's tests run them. `docs/spell_store.md` §What the resolvers and the parser
leave out lists the cuts. Two fills are off on purpose, each with its reason at the code:

- **No `CastRequirement` from the row.** `SpellConfig` leaves `s.CastRequirement()` off until a class writes
  `Unit.ShapeshiftForm` and registers the caster auras the row names. Until then a spell with a form or aura would
  never cast (`resolve_spell.go`). `TestCastRequirementFromTheRow` checks that `CastRequirement()` reads the row and
  that `SpellConfig` leaves it empty.
- **No `SpellFlagNoActiveDefense` from the row.** `rowFlags` leaves it off until each flagged spell is checked. The
  rows also flag Pounce, Ravage, Shiv, Cheap Shot and Sap, which would lose dodge, parry and block. `NoActiveDefense()`
  still reads the bit (EV-0018). Core's flag is set by hand (Ambush, Overpower).

`rowFlags` does set the binary flag (EV-0015), the Suppress Caster and Target Procs flags, the cooldown that starts
when the buff ends (`CooldownOnEvent`) and the channel pushback flag (EV-0002). Every bleed tick ignores armor (EV-0019),
so it sets no armor flag on periodic physical damage.

## The spelldata tool

`tools/spelldata/README.md` has every mode, the JSON shape and the editor hover.

- The tool has no `-h`. It answers `unknown argument "-h"`. Run it with no arguments for the usage line.
- `go run ./tools/spelldata` needs the generated protobuf Go code, so a fresh checkout runs
  `make sim/core/proto/api.pb.go` first. The editor launcher (`tools/spelldata/launch`) does this itself.
- The tool compiles the store in, so rebuild it after a regeneration.
- `-family` and a `spellData.<Family>` chain read ladders a class file states with `spelldata.Ranked`. No TBC class file
  does, so they answer no family. A chain that opens on `spelldata.MustFind(id)` reads any row.

## Regenerating

```
go run ./tools/database/gen_spelldata -classFiles=false   # make spellstore: the store, dbcenums forms, the inputs
go run ./tools/database/gen_spelldata -check              # make spelldata-check: exits 1 and names the drifted files
go test ./tools/database/ -run TestSpellStoreRegeneratesFromItsInputs -count=1
```

- **Both read `tools/database/wowsims.db`**, which is gitignored and belongs to the last `db2tool` run
  (`wowsims-db-pipeline`). A database from another product or build gives another store.
- **The committed store came from TBC Anniversary 2.5.6.71321** (product `wow_anniversary`), with no hotfix cache for
  that build. No tracked file records the build. The commit "[SpellData] Generate the spell store from TBC
  Anniversary's game files" does, with the reproduce commands (`git log --grep=71321`).
- **`make db` runs the store before and after `gen_db`.** Before, because `gen_db` reads what a consumable does from the
  store built into it. After, because the store roots at the items `assets/database/db.json` ships. The roots are the
  class ladders, the class, pet and racial skill lines, the items, gems, enchants and set bonuses `db.json` ships, and the
  consumables of the game files' catalogue (`docs/consumables.md`). The store is everything they trigger or name in a
  tooltip.
- **The generator writes nothing unless the store and `dbcenums` build with the new files.**
- **`TestSpellStoreRegeneratesFromItsInputs` renders the store from `spell_store_inputs.json` alone**, so it runs with
  no database.
- **A spell the sim registers by hand that nothing reaches is not in the store.** Add it to `ExtraSpells`, or add the
  edge to `HandTriggers`, with a reason. `HandTriggers` holds the faction spells that the Shattered Sun Pendants' dummy
  auras cast. `RatesOwed` lists the procs whose column reads as no roll but
  that roll a chance on each hit in TBC's logs (EV-0021). The generator stores them as owing a procs-per-minute rate.

## Traps

- **`Highest()` is the ladder's last entry**, which is the highest rank only when the ids were given in rank order.
- **`IsBinary()` reads the row's shape, plus a short list by id** (`binaryByID`: Ignite's ticks and Avenger's Shield).
  A class sets `core.SpellFlagBinary` by hand. The store's answer does not reach the sim.
- **A versus aura reads its stats off `spelldata.VersusAura`** (`sim/core/spelldata/mob_types.go`). It is the one table
  of the aura types that act against the creature types a misc value masks. `gen_db` reads it to fold an item's equip
  spell into the item's mob type stats (`wowsims-db-pipeline`), so a new versus aura type is one entry there.
  `spelldata.MobTypes(misc)` reads the mask.

The traps in the rows themselves are in `references/row-traps.md`.

## Keeping this skill true

Where this skill and the code disagree, the code is right. Fix the skill in the same change. The commands that re-derive
each claim, the "You changed → Update" table and the path check are in `references/maintenance.md`.

When this skill teaches you a ruling, trap or workflow fact, write it down in the same change. `AGENTS.md` says where.
If one file owns the rule, write a comment at the code. Otherwise write it in this skill. A memory file is a pointer to
this skill, not a second copy.
