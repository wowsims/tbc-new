---
name: wowsims-abilities-auras
description: 'Use when WoWSims TBC Go code builds an ability, aura, dot, talent effect, passive, raid buff or debuff: writing a core.SpellConfig, core.Aura or core.DotConfig from a class spell table rank, attaching a spell mod, stat buff or proc to an aura, picking a ClassSpellMask, gating a cast on a stance or form, registering a per-caster or per-target debuff, a class copy of a raid debuff, or an exclusive effect category. Use it too when a sub-second GCD clamps back to one second, a talent reads the wrong effect, a per-point literal disagrees with the ladder, two casters share one debuff, a debuff category keeps only one debuff, a dot tick reads the stats of the wrong moment, or an aura of the same label loses its callbacks. Reading a rank or a talent ladder is wowsims-spells; a proc or trigger is wowsims-procs; consumables and item effects are wowsims-consumables-items; hit tables, costs and cast order are wowsims-core-mechanics.'
---

# wowsims-abilities-auras

A TBC ability, aura or dot is a hand-built `core.SpellConfig`, `core.Aura` or `core.DotConfig`. Every number the game
files state comes from the class spell table (`sim/<class>/spell_data_auto_gen.go`, `wowsims-spells`), and only what
the game files do not state is typed beside it: `ApplyEffects`, the proc mask, an attack power coefficient, a
condition. The rule this skill exists for: never restate the game files as a literal. A duration, cost or per-rank
number typed beside a table read agrees with the game files until the data moves, and then it is wrong with nothing to
say so. Text here follows `wowsims-conventions`.

The spell store's resolvers (`spelldata.SpellConfig`, `AuraConfig`, `DotConfig`, `docs/spell_store.md`) are not read by
any TBC class. Build from the class table.

## Where things live

| Path                                       | What it is                                                                             |
| ------------------------------------------ | -------------------------------------------------------------------------------------- |
| `sim/core/spell.go`                        | `SpellConfig`, `RegisterSpell`, `ApplyEffects`                                         |
| `sim/core/cast.go`                         | `CastConfig`, `Cast`, the GCD and its floor                                            |
| `sim/core/aura.go`                         | `Aura`, `RegisterAura`, `GetOrRegisterAura`, the aura callbacks                        |
| `sim/core/aura_helpers.go`                 | stat auras, `AttachSpellMod`, `AttachStatsBuff`, `AttachProcTrigger`, `MakePermanent`  |
| `sim/core/dot.go`                          | `DotConfig`, `Dot.Apply`, the tick period                                              |
| `sim/core/spell_result.go`                 | `Dot.Snapshot`, `SnapshotPhysical`, `CalcAndDealPeriodicSnapshotDamage`                |
| `sim/common/shared/spell_data_casts.go`    | casts built from a rank: a magic hit (`DealDamage`, its missile and area forms), a dot |
| `sim/core/spell_mod.go`                    | `SpellModConfig` and the `SpellMod_*` kinds                                            |
| `sim/core/exclusive_effect.go`             | exclusive effect categories and their priority                                         |
| `sim/core/buffs.go`, `sim/core/debuffs.go` | the raid buffs and debuffs the request names, and the constructors a class copy calls  |
| `sim/core/shapeshift.go`                   | `CastRequirement`, which core checks on every cast that sets it                        |
| `sim/paladin/spell_masks.go`               | a class's `ClassSpellMask` bits; other classes keep theirs beside the class type       |
| `ui/sim/talents/trees/`                    | the talent trees, which give a talent's points                                         |

## An ability

The worked examples (direct damage, a dot, a heal, several ranks, a seal) are in `docs/spell_data.md` §Worked
examples.

- **Read the rank by spell id** (`spellData.X.BySpellID(id)`), and take `Cost`, `CastTime`, `GCD`, `Cooldown`,
  `MinRange`, `MaxRange`, `MissileSpeed`, `SpellSchool` and `DefenseType` from it.
- **A sub-second GCD is named twice.** `Cast.GCDTime` floors a GCD at `core.GCDMin`, one second, unless the cast sets
  `GCDMin`. Hammer of Wrath and Shadowfury set both `GCD` and `GCDMin`.
- **A stance or form check lives in the class's own gate.** A warrior spell checks `war.StanceMatches(...)` in
  `ExtraCastCondition`. A druid spell registers through `druid.RegisterSpell(formMask, config)`, which wraps
  `ExtraCastCondition` with the form check (`sim/druid/druid.go`). Core's `CastRequirement` exists and is checked when
  a spell sets it, but no TBC class sets it yet; do not mix the two on one spell.
- **A spell is named by its `ClassSpellMask`**, the sim's own bits. Talents, set bonuses and procs pick spells by that
  mask (`SpellModConfig.ClassMask`, `ProcTrigger.ClassSpellMask`), so a new spell a talent modifies needs its bit.
- **A hand-built physical special states its `DefenseType`** from the rank. The hit table reads it.
- **A cast that only activates its buff takes `aura.ActivateOnCast` as its `ApplyEffects`.** One that only rolls and
  puts up its dot calls `spell.CalcAndApplyDot(sim, target, outcome)`. A magic hit that deals one roll of the rank takes
  `shared.DealDamage(rank.Direct)`, `shared.DealDamageAfterTravel` for a missile or `shared.DealAreaDamage`.
- **The flags the game files state are set by hand** (`wowsims-spells` "Spell flags"): a bleed, No Active Defense,
  channel pushback, binary, suppressed procs.

## An aura or dot

- **A dot takes its tick and schedule from the table**: `NumberOfTicks` and `TickLength` from the rank's
  `SpellDataPeriodic`, the tick through `dot.Snapshot(target, tick)` (or `SnapshotPhysical`) in `OnSnapshot`, then
  `core.DealSnapshotTick` as the `OnTick`. `rank.Periodic.DotConfig(aura)` sets all four for a dot without a rule of its
  own.
- **A dot keeps the spell power and multipliers of its application** (EV-0020). `Dot.Apply` snapshots once, and every
  tick deals that amount until the dot is applied again. A buff gained mid-dot changes no tick.
- **A tick never crits, misses or fully resists** (EV-0017), and a physical tick ignores armor (EV-0019). A tick rolls
  no hit procs (R-0002, `wowsims-procs`).
- **A per-caster debuff carries the caster in its label and tag.** `CurseOfElementsAura(target, casterIndex, ranks)`
  labels itself "(Self)" or "(External)" and tags its action id with the index (`damageTakenDebuff` in
  `sim/core/debuffs.go`). Without it, the sim's own curse and the raid input's would be one aura.
- **A debuff the class casts is the raid input's constructor.** Sunder Armor builds
  `war.NewEnemyAuraArray(func(target) { return core.SunderArmorAura(target) })` (`sim/warrior/sunder_armor.go`), so the
  class copy and the raid input share one aura and one exclusive category. Never write a second aura for the same
  debuff.
- **A permanent aura is `core.MakePermanent(aura)`**, which sets `NeverExpires` and activates it on reset.
- **A buff that the next cast uses up takes `core.ConsumedByCast(mask)` as its `OnCastComplete`.**

## A talent's effect

How a talent is read (`ValueAt`, `FractionAt`, `MultiplierAt`, `ProcChanceAt`, `Effect(aura, misc)`) is
`wowsims-spells` "Using a talent".

- **Pick a talent's effect by what the call site does, never by which number fits.** The mod's `Kind` decides it:
  Improved Moonfire's two mods are `SpellMod_DamageDone_Flat` and `SpellMod_BonusCrit_Percent`.
- **Read the ladder. Never multiply rank 1.** Improved Righteous Fury is 16/33/50 and Elemental Weapons 7/14/20.
- **A talent that changes a spell is a spell mod on an aura** (`aura.AttachSpellMod(core.SpellModConfig{ClassMask, Kind,
  ...})`). A permanent talent puts it on a permanent aura.
- **The talent's points come from the talents string**, parsed into the class's talents proto (`war.Talents.X`). The
  trees and their order are `ui/sim/talents/trees/*.json`, which `tools/database/gen_protos.go` generates.

## Buffs and debuffs

- **A raid input applies in core.** `applyBuffEffects` (`sim/core/buffs.go`) and `applyDebuffEffects`
  (`sim/core/debuffs.go`) read the request's buffs and debuffs and call the same constructors a class does.
- **`NewExclusiveEffect` sets the category's `SingleAura` on every call.** So every registrant of a category passes the
  same value, or the last one decides for all. Curse of the Elements passes true; Windfury Totem's category passes
  false.
- **An exclusive effect's `Priority` decides which of two live effects applies.** Equal priorities keep the one with
  the longer time left.

## Traps

- **An aura whose label already exists takes the new aura's callbacks.** `GetOrRegisterAura` hands back the existing
  aura and overwrites its `OnCastComplete`, `OnSpellHitDealt` and the other callbacks with the new ones. So a trigger
  named like the buff it applies replaces the buff's callbacks. Name triggers "<Name> Trigger".
- **A literal beside a table read.** A duration, cost, cooldown, tick count or tick typed next to the rank it could
  read from. Read it from the rank, or leave the reason on the line.
- **A test that cannot see the change.** A port that moves no `.results` file proves nothing when the tests carry no
  spell id it touches (`wowsims-spells` "Traps").

## When the sim and the game files disagree

The decision rule is `wowsims-spells` "When a sim number disagrees with the game files". Apply it one spell at a time
and leave the outcome as a comment at the call site.

## Keeping this skill true

If this skill and the code disagree, the code is right. Fix the skill in the same change. The commands that re-derive
each claim and the "You changed → Update" table are in `references/maintenance.md`.

When this skill teaches you a ruling, trap or workflow fact, write it down in the same change. If one file owns the
rule, write a comment at the code. Otherwise write it in this skill, or in a `docs/rulings/` file. A memory file is a
pointer to this skill, not a second copy.
