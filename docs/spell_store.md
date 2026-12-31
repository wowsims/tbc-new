# The spell store

`sim/core/spelldata` holds every spell row the sim can reach, each field the game files' column in the game
files' units, generated from TBC Anniversary's game files. It is a port of WoWSims Forever's store (`8d9d574f44`).
TBC's class code does not read it: the class files keep their own ladders, `sim/<class>/spell_data_auto_gen.go`,
which [spell_data.md](spell_data.md) describes. The store backs the `tools/spelldata` reader and its editor hover,
and the spell names SIML gives the sim's spells.

| Path                                       | What it is                                                                     |
| ------------------------------------------ | ------------------------------------------------------------------------------ |
| `sim/core/spelldata/spells_auto_gen.go`    | the generated rows; `sim/core` must not import `spelldata`                     |
| `sim/core/spelldata/store.go`              | `Find`, `MustFind`, `All`, `ByName`                                            |
| `sim/core/spelldata/spell.go`, `effect.go` | a row and an effect: `EffectN`, `Effect(aura, misc)`, `BaseValue`, `Min`/`Max` |
| `sim/core/spelldata/ladder.go`             | `Ranked(ids...)` and the per-rank readers                                      |
| `sim/core/spelldata/resolve_*.go`          | `SpellConfig`, `AuraConfig`, `DotConfig`, `ProcTrigger` from a row             |
| `sim/core/spelldata/parse_effects*.go`     | `ParseEffects`, `ParseStatic`, `DryRun`: a row's aura effects onto a unit      |
| `sim/core/dbcenums`                        | the game files' enum names                                                     |
| `tools/database/spelldata_*.go`            | the generator, run by `gen_spelldata`                                          |
| `assets/db_inputs/spell_store_inputs.json` | the rows the store was built from (gzipped despite the name)                   |
| `tools/spelldata`                          | the command-line reader and language server (see its README)                   |

## Reading a row

```go
row := spelldata.MustFind(27216)         // Corruption rank 8; Find answers spelldata.Nil for an id the store lacks
tick := row.EffectN(1)                   // effects count from 1 by position, not by the game files' EffectIndex
tick.BaseValue()                         // 150: base points 149 plus one die side
spelldata.MustFind(25306).DamageEffect() // Fireball rank 12: Min() 611, Max() 776 at level 70
```

- **An amount is base points plus a roll of 1 to `DieSides`.** TBC's files keep `EffectDieSides`, where
  Forever's lost it and roll over `EffectVariance`. One side is a fixed amount: base points 149 and one side
  read as 150. Read the amount with `BaseValue()`, `Percent()`, `Tenths()` or `Average()`, never `BasePoints`,
  which is the column as stated.
- `Min()` and `Max()` follow `DeriveRankAmount`, the rule the class tables are generated with: the base points
  and the level gain over `BaseLevel` (capped at `MaxLevel`), floored, plus 1, to the same sum rounded up plus
  every die side. A fixed amount whose level gain is fractional spreads over the two whole numbers either side
  (Flame Shock 10447 reads 163 to 164). `Average()` and `Mean()` are the middle of the range, and `Roll()` rolls
  evenly across it. `TestSpellStoreRangesMatchTheClassTables` holds every class ladder rank's effects to that
  rule.
- A spell with no `SpellLevels` row carries level 70 and no maximum.
- `Ranked(ids...)` builds a ladder. TBC's talents state a spell per rank, so there are no talent curves, and no
  class book ranks.

## What the resolvers and the parser leave out

They are Forever's, cut to what TBC's core can do. Nothing is stubbed in core for them:

- `core.SpellConfig`, `ProcTrigger` and `SpellModConfig` carry no game files class flags here (TBC names spells
  by its own `ClassSpellMask`), so the parse skips, with a reason in `Parsed.Skipped`, every modifier that names
  its spells by class flags.
- Core has no equip gate, minimum missile flight time, AP-scaled threat, bonus variance, crit chance by caster or
  category timer on a unit. It has none of Forever's cast pushback, tenth-resistance, ticks-are-casts or
  keeps-swing-timer spell flags. A row bound to a weapon is skipped, and `ProcTrigger` leaves the decoded
  counted-swing gate off.
- Core has `CastRequirement` and `SpellFlagNoActiveDefense`, but `SpellConfig` fills neither from the row, each
  with its reason at the code. It does fill the bleed, binary, channel pushback and Suppress Weapon, Caster and
  Target Procs flags, and `ProcTrigger` carries the damage-component gate.
- Core has kill and target-dies callbacks, but the proc decoder still names those bits unsupported and sets no
  callback for them.
- The parse table has no row for health regen, weapon or Feral Combat skill, armor ignore,
  mechanic duration or the rage and energy maximum. Dodge and parry percent and expertise become the ratings that
  buy them, and resistance piercing is `ArmorPenetration` or `SpellPenetration`.

## Regenerating

```
go run ./tools/db2tool -s tools/database/generator-settings.json --output "$(pwd)/tools/database/wowsims.db"
go run ./tools/database/gen_spelldata -classFiles=false   # or make spellstore
go run ./tools/database/gen_spelldata -check              # or make spelldata-check: exits 1 on drift
```

`make db` and `make ptrdb` run `gen_spelldata -classFiles=false` before and after `gen_db`. `gen_db` reads what a
consumable does from the store built into it, and the store roots at the items `db.json` ships. The generator writes
nothing unless the store and `dbcenums` build with the new files. The roots are the class ladders, the class, pet and
racial skill lines, the items, gems, enchants and set bonuses `assets/database/db.json` ships, and the consumables of the
game files' catalogue ([Consumables](consumables.md)); the store is everything they trigger or name in a tooltip.
`TestSpellStoreRegeneratesFromItsInputs` renders the store from the captured inputs alone.

A spell the sim registers by hand that nothing reaches (a server-side trigger, a hand-coded aura) is not in the
store. `overrides.ExtraSpells` and `overrides.HandTriggers` in `tools/database/overrides/spelldata.go` add one,
each with a reason; both start empty. `overrides.RatesOwed` in the same file lists the procs whose column reads as
no roll but that roll a chance on each hit in TBC's logs; the generator stores them as owing a procs-per-minute
rate.

## Editors

`tools/vscode-spelldata` (built into `.vscode/extensions/wowsims-spelldata` by `make vscode-spelldata`) and
`tools/zed-spelldata` start `go run ./tools/spelldata/launch -lsp`, which hovers a spell id in Go, JSON,
TypeScript and Markdown as its row. Their READMEs and `tools/spelldata/README.md` have the details and the setup
for Neovim and Helix.
