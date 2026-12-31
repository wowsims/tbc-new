---
name: wowsims-core-mechanics
description: 'Use when WoWSims TBC Go code depends on what sim/core does around a spell: the attack table against a level 73 boss (miss, dodge, parry, glancing, block, crush), hit and expertise caps, crit suppression and crit damage, partial and binary resists, dot tick outcomes, the order of applyEffects, OnCastComplete and proc handlers, costs and refunds, pushback of hardcasts and channels, mana ticks and the five-second rule, energy ticks, Aspect of the Viper, OOM time, flat damage taken, bleeds and armor, the area damage cap, versus bonuses against creature types, target death and the target lifecycle, the 20% and 35% execute phases, registration hooks, whose auras a tag reads, aura lifetimes, exclusive categories and proto field rules. Use it too when asked whether the sim models something (a cap, a resist, a regen rule, crit damage), a handler sees or misses the cast that procced it, a registration panics, or a new proto field breaks saved settings. The pick at a cast end is wowsims-apl; reading a spell row is wowsims-spell-store; class spell tables are wowsims-spells; proc triggers are wowsims-procs; runtime proofs are wowsims-testing.'
---

# wowsims-core-mechanics

The game files say what a spell is. `sim/core` decides how it rolls, when its effects run, what the cast uses, which
targets it reaches and whose state it reads. The rule this skill exists for: state a combat rule from the code and the
evidence it cites, never from memory of another WoW version. WoWSims Forever's rules (level 60, Classic resists, 100 ms
mana ticks) do not hold here. Prove a claim about core's timing (an order, a use, a refund) at runtime, never by
reading the call order alone. Text here follows `wowsims-conventions`.

## Where things live

| Path                              | What it is                                                                   |
| --------------------------------- | ---------------------------------------------------------------------------- |
| `sim/core/target.go`              | `NewAttackTable`: the level 70 attacker's table against each defender level  |
| `sim/core/spell_outcome.go`       | the outcome functions: hit, crit, glance, block, the dual-wield penalty      |
| `sim/core/spell_result.go`        | hit and crit chances, the spell miss floor, flat damage taken, the area cap  |
| `sim/core/spell_resistances.go`   | partial resists, binary spells, armor                                        |
| `sim/core/spell.go`               | `RegisterSpell`, `applyEffects`, `CritDamageMultiplier`, refunds and charges |
| `sim/core/cast.go`                | the cast: its checks, cost, GCD and cast time, then the effects; pushback    |
| `sim/core/character.go`           | the pushback trigger on every character                                      |
| `sim/core/mana.go`                | mana ticks, the five-second rule, OOM                                        |
| `sim/core/energy.go`              | energy ticks and combo points; `sim/core/rage.go` likewise                   |
| `sim/core/aura.go`                | aura registration and lifetime, tags                                         |
| `sim/core/aura_helpers.go`        | `core.ProcTrigger` and its deferral, `MakePermanent`                         |
| `sim/core/dot.go`                 | `Dot.Apply`, ticks, snapshots, the channel pushback cut                      |
| `sim/core/exclusive_effect.go`    | exclusive categories and effects                                             |
| `sim/core/target_health.go`       | the execute phases per target                                                |
| `sim/core/target_death.go`        | `Target.Die`: the killing blow, death and kill callbacks                     |
| `sim/core/target_raid_debuffs.go` | the raid's debuffs on an add: hold, schedule, land                           |
| `sim/core/versus.go`              | versus bonuses by mob type; `attack_table_helpers.go` the stat helpers       |

| You are…                                                               | Open                                   |
| ---------------------------------------------------------------------- | -------------------------------------- |
| asking what the rotation sees at a hardcast end                        | `wowsims-apl`                          |
| deciding a rule that a ruling settles                                  | `references/rulings.md`                |
| chasing a trap: an item swap, weapon reach, `GainHealth`, a proto bool | `references/traps.md`                  |
| looking for the measurement behind a rule                              | `docs/evidence/README.md`, then the id |

## The combat model

The player is level 70 (`CharacterLevel`). `NewAttackTable` reads the defender's level through `UnitLevelFloat64`:
68, 70, 71, 72, and 73 for any other level. A raid boss is level 73. These numbers come from the code. No evidence
entry measures them.

| Against a level 73 enemy         | Value | Field                  |
| -------------------------------- | ----: | ---------------------- |
| melee and ranged miss            |    8% | `BaseMissChance`       |
| spell miss                       |   17% | `BaseSpellMissChance`  |
| dodge                            |  6.5% | `BaseDodgeChance`      |
| parry                            |   14% | `BaseParryChance`      |
| block                            |    5% | `BaseBlockChance`      |
| glancing blow, on white swings   |   24% | `BaseGlanceChance`     |
| a glancing blow's damage         |   75% | `GlanceMultiplier`     |
| hit suppression, on physical hit |    1% | `HitSuppression`       |
| melee crit suppression           |  4.8% | `MeleeCritSuppression` |
| spell crit suppression           |  2.1% | `SpellCritSuppression` |

- **The physical hit cap is 9%** against a level 73 enemy: hit counts 1% less (`physicalHitChance`), so 9% hit leaves
  the 8% miss at 0. Ranged hit adds `RangedHitPercent` on a ranged spell.
- **Dual wielding adds 19% miss to white swings only.** `OutcomeMeleeWhite` goes through `applyAttackTableMiss`, which
  adds 0.19 while `AutoAttacks.IsDualWielding`. The specials go through `applyAttackTableMissNoDWPenalty`. So a
  dual-wielder's white cap is 28% and its specials' 9%. A queued Heroic Strike or Cleave sets `DisableDWMissPenalty`, so
  the off hand swings at the special's miss while one waits (`sim/warrior/heroic_strike_cleave.go`).
- **The spell hit cap is 16%.** A spell misses at least 1% of the time whatever its hit (`SpellMissFloor`), so 16% hit
  takes the 17% to the floor. A school's own hit bonus applies only to a spell with a `ClassSpellMask`
  (`SpellHitChance`).
- **Expertise counts in whole points.** `DodgeParrySuppression` floors the rating over
  `ExpertisePerQuarterPercentReduction` (3.942308 at level 70), and each point takes 0.25% off both dodge and parry.
  26 points take the 6.5% dodge away.
- **Crit suppression comes off the crit chance**, floored at 0: 4.8% for physical hits (`physicalCritChanceUnclamped`)
  and 2.1% for spells (`SpellCritChance`).
- **Crit damage** is `(base × CritMultiplierPct × CritDamageMultiplier × table − 1) × (CritMultiplierAdditive + 1) + 1`
  (`CritDamageMultiplier` in `spell.go`). The base is 1.5 for a magic spell and 2.0 for a physical one. The 3% meta
  gems and the slaying talents scale the base, Beast Slaying does too (EV-0010), and so do Murder and Crusade against
  their creature types (EV-0038). Ruin and Impale scale only the bonus.
- **Partial resists take 0, 25, 50 or 75% off a magic hit** (`spell_resistances.go`). The thresholds follow a piecewise
  fit of the resist coefficient: resistance less Spell Penetration over five times the attacker's level, plus a level
  part for an enemy above the attacker. The level part is 2% average mitigation per level (`levelBasedResist`), so 0.08
  of the coefficient against a level 73 boss, added on top of any resistance and also at resistance 0 (`resistCoeff`,
  EV-0039). A level 73 boss with no resistance still resists. Expected damage takes the mean resist instead of a
  roll.
- **A binary spell takes no partial resist** (`SpellFlagBinary`, EV-0015). It misses more often instead: its base hit
  scales by `1 − 0.75 ×` the coefficient, and level-based resist does not apply. Whether the logs show such an excess is
  not settled for every spell (EV-0016). A class sets the flag by hand.
- **In game a periodic tick never crits, misses or is fully resisted.** A magic tick takes partial resists unless its
  spell is binary (EV-0017). The hit is rolled once, when the dot lands.
- **Physical damage over time meets no armor** (EV-0019): a physical tick without `SpellFlagApplyArmorReduction`
  ignores it (`spell_resistances.go`). A tick keeps the spell power of its application (EV-0020), as `Dot.Apply`'s
  snapshot does.
- **In game Stormstrike, Judgement of Blood, Sweeping Strikes and Ignite never miss and are never avoided**
  (EV-0018). For a physical hit that cannot be dodged, parried or blocked, core reads `SpellFlagNoActiveDefense`,
  which a class sets by hand (Ambush, Overpower).
- **A copied hit (Sweeping Strikes, Blade Flurry) is the hit with the second target's armor in place of the first's**
  (EV-0050). The second target's percent damage taken applies, its flat physical damage taken does not
  (`SpellFlagIgnoreTargetFlatPhysical`), and the attacker's bonuses do not apply again. No target's level takes anything
  off a copy, a burn or a leech's heal.

## Cast order

- **`applyEffects` runs before `OnCastComplete`** (`cast.go`). `SpellFlagNoOnCastComplete` skips both `OnCastComplete`
  (`cast.go`) and the unit's `OnApplyEffects` callbacks (`applyEffects` in `spell.go`).
- **A proc handler runs inside `applyEffects` only with `TriggerImmediately`.** Without it, it is a pending action one
  `SpellBatchWindow` (10 ms) later (`aura_helpers.go`), after `OnCastComplete`. A stepped test needs `sim.Step()` to
  see it fire.
- **Same-time, same-priority pending actions run in queue order** (`AddPendingAction` in `sim.go`).
- **`sim.RunAt(at, priority, action)` runs an action once at a later time.** If the action has to be cancelled or moved,
  use `core.NewDelayedAction`.
- **`CallbackOnCastComplete` carries no result**, so a trigger's `ExtraCondition` gets a nil result, and its `Outcome`
  and `RequireDamageDealt` are never read on it (`aura_helpers.go`). Prove an order at runtime: `wowsims-testing`.

## What a cast uses

- **Core takes the cost at the cast, and a refund is the spell's own call.** `spell.IssueRefund(sim)` gives back the
  cost's refund share, and `spell.RefundOnMiss(sim, result)` does so where the hit did not land. A mana cost refunds
  nothing (`ManaCost.IssueRefund` in `mana.go`). An avoided Sinister Strike gets 80% of its energy back and an avoided
  finisher nothing (EV-0028).
- **Combo points are not part of the cost.** A finisher spends them through `SpendComboPoints` (`energy.go`), apart
  from its energy.
- **A spell's own charges (`MaxCharges`) are used by `ConsumeCharge`** and refuse the cast at zero.
- **Core checks `CastRequirement` on every cast** (form, aura, leaving a form to cast) in `Cast` and in
  `CanCompleteCast`, before `ExtraCastCondition` (`castRequirementFailure` in `shapeshift.go`). The spell store does not
  fill it from the row (`wowsims-spell-store`).

## Pushback

- **A hit pushes a hardcast back 1.0 s, then 0.8, 0.6, 0.4 and 0.2 s for every hit after, each capped at the cast's
  progress** (`Hardcast.pushback` in `cast.go`, EV-0001).
- **A hit cuts a third of a channel's full duration off its end**, and ends it at once when no tick is left before the
  new end (`dot.go`, EV-0002). Only a channel with `SpellFlagChannelPushback` is cut.
- **Periodic damage pushes nothing back** (EV-0001). `character.go` leaves out a spell with a dot. A hit rolls
  `PseudoStats.PushbackChance`, which talents lower.

## Regen and OOM

- **Mana comes in whole ticks 2.0235 s apart** on a grid whose phase each bar draws for the iteration (EV-0032). The
  ticks are not events: a read or a change of the mana credits the ticks due first, each at the rate of its own instant.
- **A tick is at the full rate 5 s or more after the last costed cast completes, and after a channel ends**, and at the
  casting rate otherwise (EV-0032). `ManaCost.SpendCost` sets `FiveSecondRuleRefreshTime`.
- **Innervate multiplies only the full-rate Spirit regen by 5**, in or out of the five-second rule. MP5 is not
  multiplied (EV-0034).
- **A higher maximum mana or health leaves the current amount alone, and a lower maximum clamps it** (EV-0013).
- **Energy comes in ticks 2.0245 s apart that pay 20.245 energy in whole energy**, the fraction carried to the next tick
  (`EnergyTickDuration`, `EnergyPerTick`, EV-0033). A rate change such as Adrenaline Rush restarts the tick timer,
  unpaid (`ResetEnergyTick`).
- **Aspect of the Viper restores a lump every 5 s from its application**, apart from the regen ticks
  (`sim/hunter/aspects.go`, EV-0031).
- **Rage from damage taken converts at the attacker's level**, for hits and a unit's periodic ticks alike (`rage.go`,
  EV-0006). In the logs the ticks of Toxic Spores and Conflagration give none. The sim has no rule for them.
- **A unit is OOM from the first rotation pass that skips a spell it wants for its mana cost to the first pass that
  skips none** (`apl.go`). Only a pass the unit starts free to act counts, since a pass during the GCD or a cast sees
  the costs of few spells. A pet never goes OOM. A custom rotation that checks a cost itself calls `SkipForMana`.

## Damage

- **A flat change to damage taken adds after the attacker's multipliers and before armor**, and periodic damage takes
  none of it except Deep Wounds (R-0001, EV-0003).
- **The area damage cap is not modeled.** In game an area spell's total per cast or tick is capped at a fixed amount
  per spell, before crits (EV-0014). The cap is a TODO in `ApplyPostOutcomeDamageModifiers` (`spell_result.go`).
- **A versus bonus counts against a target's mob type, and the combat log names it** (`versusLogTag` in
  `attack_table_helpers.go`).
    - Stats against a mob type go through `AddMobTypeBonusStats` or `AttachMobTypeBonusStats`. Damage and crit damage
      go through `MultiplyDamageVersus` and `MultiplyCritDamageVersus`.
    - A factor on base damage is `SpellConfig.VersusBonus`, and a proc that fires only or more often against some
      targets sets `VersusProc`.
    - A source's factor goes through `character.RegisterVersus`, and a proc against the targets alone through
      `RegisterVersusProc` (`versus.go`). Both list it on the stats sheet.
    - A formula that adds a versus stat by hand reads it through `spell.VersusStat`, never a bare check of `MobType`.
    - Cleave and area hits that read attack power once pass it to `CalcCleaveDamageReading` or `CalcAoeDamageReading`,
      so each target takes its own versus share.
    - An item's bonus against mob types comes from its data (`wowsims-db-pipeline`).

## Targets

- **Fights are time-based.** A fight lasts its rolled duration, and no damage moves a target's health.
- **Execute phases are 35% and 20% only, per target** (`target_health.go`). Each target reaches them at the encounter's
  `execute_proportion_35` and `execute_proportion_20` of the fight. An execute check reads the hit's target, or the
  target an extra hit lands on (EV-0052), never the encounter's first target. The 25%, 45% and 90% phases are gone,
  their proto fields reserved.
- **A death runs in one order** (`Target.Die`, `target_death.go`). The kill goes to the killing blow: the raid unit,
  of any role, whose hit or tick last dealt damage to the target, if that landed within `killingBlowWindow` (3 s)
  before the death. A pet's kill is its owner's, and with no recent damage the kill is no one's. No roll is drawn.
  `OnTargetDies` runs for every raid unit, `OnKill` after it on the killer and its pets, and the target is disabled
  last. In a normal sim only the Dynamic Adds add dies (`sim/encounters/dynamic_adds_ai.go`).
- **Zero active targets is a legal state** (`Target.Disable` in `target.go`).
    - Units on a disabled target move to the active target with the lowest index and look at their rotation again.
      With none left they keep the disabled target, their auto attacks stop, and `Target.Enable` resumes them
      (`returnStrandedRaid`).
    - `Disable` interrupts the target's own hardcast and ends every raid unit's channel on it with no further tick. A
      ground channel lives on its caster and runs on.
    - A target disabled while the sim resets only starts the iteration disabled, and the pull moves the raid off it
      (`moveRaidOffDisabledTargets`).
- **The AI that spawns an add decides when it gets the raid's debuffs** (`target_raid_debuffs.go`). It calls
  `Encounter.ScheduleAddRaidDebuffs` at each spawn with its own apply, delay and jitter. The jitter rolls on a stream
  apart from the combat rolls. `DisableRaidDebuffs` holds them off a target the AI takes away, since `Disable` leaves
  every permanent aura on.

- **Each enemy opens at a random point of its swing timer** (`AutoAttacks.reset` in `attack.go`), so a pack does not hit
  in volleys.

## Hooks, tags and auras

- **An event walks a copy of its callback list** (`beginDispatch` in `aura.go`). It runs each aura that was active when
  it fired at most once. An aura that drops during the event is skipped, and one gained during it first hears the next.
- **An item effect or set piece the wearer's class cannot use does nothing** (`Item.UsableBy` in `database.go`).
- **A hook is attached once, at registration.** Never attach one in a reset, which runs every iteration.
  `RegisterSpell` panics past 1000 spells, the sign of a per-iteration registration. It also panics on a
  `DamageMultiplier` or `ThreatMultiplier` other than 0 with `ProcMaskUnknown` (`spell.go`).
- **Tags are every caster's.** `GetAurasWithTag` returns every registered aura with the tag, any caster's, active or
  not. `HasAuraWithTag` is true for a registered aura that is not up (`aura.go`). Filter by caster and use
  `GetActiveAuraWithTag` or `IsActive()`.
- **`MakePermanent` sets `NeverExpires` and activates the aura again in its `OnReset`** (`aura_helpers.go`). An aura
  with duration 0 panics on activation (`aura.go`).
- **`Dot.Apply` on an active dot deactivates and reactivates it**, so its tick timer restarts and it takes a new
  snapshot (`dot.go`).
- **Within an exclusive category the enabled effect with the highest `Priority` applies** (`exclusive_effect.go`).

## Protos

- **Saved settings and sim links carry the field numbers.** A field taken out keeps its number and name reserved, so
  old links still decode, as the removed execute phase bands do (`proto/apl.proto`, `proto/common.proto`).
- **`TestProtoVersioning` (`sim/core/proto_test.go`) runs `buf breaking` with the `FILE` rules of `buf.yaml` against
  master** (`PROTO_BASELINE_REF` names another ref). A breaking change fails unless `current_version_number` in
  `proto/common.proto` goes up with it, and a raised number with no breaking change fails too. The test compares the
  number with `.deployedprotoversion`. A raise comes with a front-end migration for settings saved under the older
  number, as the test's message says.
- **TBC's protos have one proto3 `optional` field** (`hps_reference_stat` in `proto/api.proto`), and the makefile passes
  `--experimental_allow_proto3_optional` to `protoc`.

## Keeping this skill true

Where this skill and the code disagree, the code is right. Fix the skill in the same change. The commands that re-derive
each claim, the "You changed → Update" table and the path check are in `references/maintenance.md`.

When this skill teaches you a ruling, trap or workflow fact, write it down in the same change. `AGENTS.md` says where.
If one file owns the rule, write a comment at the code. Otherwise write it in this skill, or in a `docs/rulings/` file
that `references/rulings.md` indexes. A memory file is a pointer to this skill, not a second copy.
