---
name: wowsims-spells
description: 'The map of the WoWSims TBC spell skills, and the guide to the class spell tables. Use it when work touches spell data and the owning skill is not yet clear: a spell, talent, aura, dot or proc, a consumable or item effect, a regeneration, a rotation, a test, or deciding whether a sim number or the game files are wrong. Use it for the class tables themselves: registering or downranking a spell, reading cost, cast time, GCD, cooldown, range, missile speed or damage from sim/<class>/spell_data_auto_gen.go, reading a talent''s per-rank values, regenerating the tables, and the spell flags a hand-built SpellConfig sets (bleed, No Active Defense, moves to target, channel pushback, the suppress-proc bits, binary) and leech heals. Use it even when the task only says "fix this potion", "this talent is off" or "regenerate the tables", then load the skill it names.'
argument-hint: 'Describe the spell, talent, proc, consumable, item effect or table task.'
---

# WoWSims TBC spell data

Text written here follows `wowsims-conventions`. This skill is two things: the map of the spell skills (find the task
under "Which skill" and load that skill), and the guide to the class spell tables, which every TBC class reads. The
detail of the tables is in `docs/spell_data.md`. The spell store, a separate table the class code does not read, is in
`docs/spell_store.md`.

## Which skill

| Task                                                                                                | Skill                         |
| --------------------------------------------------------------------------------------------------- | ----------------------------- |
| a rank, a talent ladder or a cost read from `sim/<class>/spell_data_auto_gen.go`, a spell flag      | this skill                    |
| reading a row off the spell store, `go run ./tools/spelldata`, the store's resolvers                | `wowsims-spell-store`         |
| building an ability, aura, dot, talent effect, raid buff or debuff                                  | `wowsims-abilities-auras`     |
| a proc trigger, proc chance or procs per minute, an ICD, an item or enchant proc, a measured rate   | `wowsims-procs`               |
| a consumable, imbue, item, set or enchant effect, a `db.json` entry, an item the request must carry | `wowsims-consumables-items`   |
| regenerating the database or the tables, overrides, `make db`                                       | `wowsims-db-pipeline`         |
| what core does around a cast: order, costs, hit tables, scaling, targets, protos                    | `wowsims-core-mechanics`      |
| a rotation, an APL value or action, a preset rotation                                               | `wowsims-apl`                 |
| naming a spell, aura or item in a `.siml` file, `sim/siml/names.json`, `make siml-names`            | `wowsims-siml`                |
| the gates, `.results` files, where a test goes                                                      | `wowsims-testing`             |
| judging a diff before a commit or a pull request                                                    | `wowsims-review`              |
| building a whole class or spec, its presets and its tests                                           | `wowsims-spec-implementation` |

## Where things live

| Path                                             | What it is                                                                            |
| ------------------------------------------------ | ------------------------------------------------------------------------------------- |
| `sim/<class>/spell_data_auto_gen.go`             | generated, one `spellData` global per class with a field per spell family             |
| `sim/common/shared/spell_data.go`                | `SpellData`, the value shapes, `BySpellID`, `Ranks`, `RegisterAll`, the AP coef wraps |
| `sim/common/shared/spell_data_talents.go`        | the talent readers (`ValueAt`, `FractionAt`, `MultiplierAt`, `ProcChanceAt`)          |
| `sim/common/shared/spell_data_enums_auto_gen.go` | the `A_` and `E_` names the tables use, mirrored from `tools/database/dbc/enums.go`   |
| `tools/database/gen_spell_data.go`               | ladder discovery, role assignment, rendering                                          |
| `tools/database/gen_spelldata/`                  | the standalone generator binary                                                       |
| `sim/core/flags.go`                              | the `SpellFlag` bits a `core.SpellConfig` sets                                        |

## Using a rank

```go
var exorcismRank = spellData.Exorcism.BySpellID(27138)

ManaCost:         core.ManaCostOptions{FlatCost: exorcismRank.Cost},
BonusCoefficient: exorcismRank.Direct.BonusCoefficient(),
MaxRange:         exorcismRank.MaxRange,
MissileSpeed:     exorcismRank.MissileSpeed,
Cast: core.CastConfig{
    DefaultCast: core.Cast{GCD: exorcismRank.GCD, CastTime: exorcismRank.CastTime},
    CD:          core.Cooldown{Timer: paladin.getExorcismTimer(), Duration: exorcismRank.Cooldown},
},
ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
    spell.CalcAndDealDamage(sim, target, exorcismRank.Direct.Damage(sim), spell.OutcomeMagicHitAndCrit)
},
```

A rank's value has one of three shapes, `SpellDataFlat`, `SpellDataRange` and `SpellDataPeriodic`, behind a sealed
interface. `Damage(sim)` rolls where the game rolls and returns a fixed amount as it stands. The four role fields
(`Direct`, `Heal`, `Periodic`, `Energize`) can be nil on a rank, so read a role that may be missing through
`shared.SpellDataMin`, `SpellDataMax`, `SpellDataCoef` or `SpellDataAPCoef`, which read nil as 0. Attack power
coefficients are not in the game files: the `WithSpellData*APCoef*` wraps supply them, one per rank or one for the
ladder (`docs/spell_data.md` §Attack power).

## Using a talent

A talent is read by the points spent in it. The readers answer the identity at rank 0, so no `if rank > 0` guard is
needed:

```go
spellData.Moonfury.FractionAt(rank)        // 0.10 at 5/5
spellData.NaturesReach.ValueAt(rank)       // 20 at 2/2
spellData.LivingSpirit.MultiplierAt(rank)  // 1.15 at 5/5
spellData.SealFate.ProcChanceAt(rank)      // 0.20 at 1/5
```

`MultiplierAt` takes its sign from the game files: Improved Righteous Fury states -2/-4/-6, so rank 3 gives 0.94. A
talent with several effects must name one (`Effect(aura, misc)`), and `ValueAt` panics rather than guess. `Effect`
panics too when two effects match, so those index into `Effects`.

## Spell flags

A TBC spell is a hand-built `core.SpellConfig`, so the flags the game files state are set by hand. Each flag's comment
in `sim/core/flags.go` says what core does with it.

| Flag                                                           | What it does                                                                                                                                                                           |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SpellFlagBleed`                                               | The whole cast misses a bleed-immune target (`Unit.BleedImmune`), and its dot does not land there: Rend, Rip, Rupture, Garrote, Deep Wounds.                                           |
| `SpellFlagBleedDot`                                            | Only the dot is a bleed: the direct hit lands on a bleed-immune target and the dot does not (Rake, Lacerate).                                                                          |
| `SpellFlagNoActiveDefense`                                     | The target cannot dodge, parry or block the hit, which only misses or lands. Set by hand (Garrote, Ambush, Overpower).                                                                 |
| `SpellFlagMovesToTarget`                                       | The cast moves the caster to its target (Charge, Intercept). Only the APL validation reads it.                                                                                         |
| `SpellFlagChannelPushback`                                     | Damage taken cuts the channel short by a third of its hasted duration (EV-0002). Set by hand; every channel the sim registers carries it, and a channel without it is never cut short. |
| `SpellFlagSuppressWeaponProcs`                                 | Weapon procs ignore the spell's hits. The Seal of Blood and Righteousness procs carry the bit, and Shield Slam and Shield Bash set it without the bit (EV-0004).                       |
| `SpellFlagSuppressCasterProcs`, `SpellFlagSuppressTargetProcs` | No `ProcTrigger` on that side hears the spell; the hit still lands, and rage and health still move. No hand-written TBC spell sets them yet.                                           |
| `SpellFlagBinary`                                              | The spell takes no partial resist (EV-0015), and ticks of a binary spell take none either (EV-0017).                                                                                   |
| `SpellFlagIncludeTargetBonusDamage`                            | A periodic tick takes flat damage taken (Deep Wounds, R-0001). Direct damage takes it anyway.                                                                                          |
| `SpellFlagProc`                                                | Not a game files attribute: an aura or item cast the spell and it lacks Not a Proc, so only a listener that can proc from procs hears its hits (`wowsims-procs`).                      |
| `SpellFlagNoOnCastComplete`                                    | Turns off both `OnCastComplete` and `OnApplyEffects` for the spell, so no cast trigger can hear it. Hit callbacks still fire.                                                          |
| `SpellFlagNoDamageVersus`                                      | The caster's damage against a creature type (Beast Slaying) adds nothing to the spell. Set on no TBC spell yet.                                                                        |
| `SpellFlagCooldownOnEvent`                                     | Cooldown On Event: the cooldown starts when the spell's `RelatedSelfBuff` ends, and the spell cannot be cast before (Cold Blood, Presence of Mind, Stealth).                           |

A physical periodic tick ignores armor whatever its flags (EV-0019, `sim/core/spell_resistances.go`). The bleed flags
decide immunity, not armor.

## Leech heals

A spell that heals its caster for the damage it dealt (Drain Life, Siphon Life, Devouring Plague, Vampiric Embrace)
registers the heal with `unit.RegisterLeechHeal(core.SpellConfig{...})` (`sim/core/health.go`) and calls the returned
function with the damage dealt. The heal sits under the leech's id with its own tag. Only the caster's healing taken
scales it, so Enfeeble's -100 % blocks it (EV-0012). It never crits, reads no healing power and adds no threat. Its proc
mask is empty, so only an on-heal listener that names no proc mask hears it. Never hand-roll a leech with
`GainHealth`.

## Regenerating

```
go run ./tools/database/gen_spelldata     # a second run must leave no diff
go test --tags=with_db ./tools/database/   # the regeneration check
```

Both need `tools/database/wowsims.db`, which is gitignored and built by `make db` from a local game install. The gate
skips when the file is absent. `make spelldata-check` checks the spell store, not the class tables.

## Traps

- **`--tags=with_db` is required** on any sim test run, or it panics with `No DB data for enchant with id: 2613`. That
  panic is the missing tag, not a broken fixture.
- **Prefer `BySpellID` to `HighestRank`.** Fireball 38692 and Frostbolt 38697 are rank 14 rows at level 70 that the
  game never grants, and the generator cannot tell them from the real rank 13s.
- **`HighestRank()` is not the last element.** Flamestrike is declared rank 7, then rank 6. Declaration order is
  registration order. It decides which spell `GetSpell` returns where two share an ActionID, as the Seal of Command
  procs do, so never sort it.
- **Rage is stored in tenths in the game files.** Heroic Strike states 150 against the sim's 15. `NormalizePowerCost`
  divides it, and the tables carry the sim's number.
- **Game files array columns are 0-based.** `EffectMiscValue_0` is the first element.
- **A sub-second GCD is named twice.** `core.Cast.GCDMin` overrides the one-second floor (`core.GCDMin`), so Hammer of
  Wrath and Shadowfury set both `GCD` and `GCDMin`.
- **Missile speed has no test.** Every test runs at distance 0, so a missile speed the sim gets wrong moves no `.results`
  file.
- **Never delete a generated table before regenerating it.** `gen_db` imports the sim, so a class package without its
  table does not compile, and neither does the generator that would recreate it.
- **Never pick a talent's effect by which ladder fits the number.** Survival of the Fittest states +1/2/3 % to all
  stats and -1/-2/-3 % crit taken. What the call site does decides it.
- **A per-point literal is usually right.** 122 of 125 percent talents scale linearly. The others are why the table is
  read: Improved Righteous Fury is 16/33/50, and shaman Elemental Weapons is 7/14/20.
- **An effect's `Value` is its low end.** Seal of the Crusader states 39.2 attack power and buffs for 41. Read `High()`,
  not `ValueMax`, which is 0 where the two ends agree.
- **A proc chance of 100 is not always a 100 % roll.** Flurry and Enrage read 100 because they fire on a crit.
- **core's `SpellSchool` bits are the game files' bits.** `stats.SchoolIndex` is a separate enum for array positions
  and `proto.SpellSchool` a third.
- **A port that moves no `.results` file proves nothing on its own.** The paladin tests carry no seal spell id, so no
  seal change can move them. Dump each constructed row against the literal it replaces, field by field.
- **`make update-tests` deletes every `.results` file before promoting the `.tmp` files.** A test that cannot run
  locally (`TestProtoVersioning` needs npx and network) writes no `.tmp` and loses its file. Check
  `git status -- '*.results'` for a `D` afterwards, or promote one file with `cp`.
- **`rtk`-wrapped `go test` exits 0 with failing tests.** Read the summary line, not the exit code.

## When a sim number disagrees with the game files

The class table is a second opinion on every number the sim already had. Decide rather than assume, and when a
disagreement stays, say so at the call site.

- The sim is likely wrong when its value equals another rank's (Shield Slam 30356 dealt rank 5's 381 to 399) or a
  sibling spell's (Holy Shock rank 3's maximum was the heal's minimum), or breaks the die-sides ladder.
- The sim is likely right when the offset is uniform across unrelated abilities (every hunter cast time is 500 ms
  longer, a ranged weapon part the game files' base leaves out). A coefficient read from another spell is no
  disagreement either: 0.119 belongs to the tick spell 42208, not its parent.
- A measurement in logs beats the game files and the tooltip. It is an `EV-` file under `docs/evidence/`, cited at the
  code (`wowsims-evidence`).

## Verifying a change

```
go test --tags=with_db ./sim/... -count=1
git status --porcelain -- '*.results'      # empty unless a number was meant to move
go run ./tools/database/gen_spelldata     # regenerate; the diff must be empty
```

A port meant to be mechanical that moves a `.results` file is a wrong port, not a new baseline.

## Keeping this skill true

Where this skill and the code disagree, the code is right. Fix the skill in the same change. The commands that
re-derive each claim and the "You changed → Update" table are in `references/maintenance.md`.
