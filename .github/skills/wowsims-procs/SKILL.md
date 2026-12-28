---
name: wowsims-procs
description: 'Use when WoWSims TBC Go code builds or fixes a proc: a core.ProcTrigger (Callback, ProcMask, Outcome, ProcChance, DPM, ICD, CanProcFromProcs, IsWeaponProc, TriggerImmediately), MakeProcTriggerAura or AttachProcTrigger, a procs-per-minute manager against a fixed chance, a proc-chance talent, an item, enchant, weapon, imbue or set proc, Windfury Totem, or a "consume on the next cast" buff. Use it too when a trigger never fires, fires on every hit, fires on a miss or on a dot tick, hears a channel tick, ignores a spell it should hear, a weapon proc rolls off a shield or seal hit, a caster never procs a PPM effect, or a measured rate disagrees with the tooltip. The buff a proc applies is wowsims-abilities-auras; when a handler runs against the cast is wowsims-core-mechanics; item effect routing is wowsims-consumables-items; reading a ladder is wowsims-spells.'
---

# wowsims-procs

A proc is a listener: which hits or casts it hears, how often it fires and how long it rests. In TBC it is a
hand-built `core.ProcTrigger` (`sim/core/aura_helpers.go`), or one the item builders in `sim/common/shared` make from
the rate and ICD `gen_db` wrote into `db.json`. The rule this skill exists for: a trigger fails silently. It compiles,
runs and never fires, or fires on every hit, and no test says so unless one counts its procs. The rulings the code
follows are in `references/rulings.md`. Text here follows `wowsims-conventions`.

## Where things live

| Path                                          | What it is                                                                                   |
| --------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `sim/core/aura_helpers.go`                    | `ProcTrigger`, `MakeProcTriggerAura`, `AttachProcTrigger`, the one-line handlers             |
| `sim/core/procs.go`                           | `DynamicProcManager` and its constructors: procs per minute or a fixed chance per weapon     |
| `sim/core/flags.go`                           | the `ProcMask` bits, the outcomes, the suppress-proc `SpellFlag`s                            |
| `sim/core/buffs.go`                           | Windfury Totem's trigger                                                                     |
| `sim/common/shared/shared_utils.go`           | `NewProcStatBonusEffect`, `NewProcDamageEffect` and the other item and enchant proc builders |
| `sim/common/itemhelpers/weaponprocs.go`       | chance-on-hit weapon builders                                                                |
| `sim/common/tbc/item_procs.go`                | `registerItemProc`, for a hand-written item proc                                             |
| `sim/common/tbc/stat_bonus_procs_auto_gen.go` | the generated item procs, one builder call per proc spell                                    |
| `tools/database/dbc/item_effect.go`           | how `gen_db` reads an item proc's ICD (`procIcdMs`)                                          |

## Building a trigger

- **Register it one of two ways.** `unit.MakeProcTriggerAura(trigger)` gives it an aura of its own.
  `aura.AttachProcTrigger(trigger)` hears hits only while that aura is up (a set bonus, a talent's buff).
  `MakeDependentProcTriggerAura` is for a trigger on another unit than its parent aura.
- **A one-line handler is a core function**: `core.ActivateAura(aura)`, `ActivateAndStack(aura)`, `CastAtTarget(spell)`,
  `CastOnSelf(spell)` or `CastAtAttacker(spell)`. It binds its argument when the trigger is built, so register the spell
  or aura first. If a field is set later, keep a closure.
- **`Callback` names what it hears**: `CallbackOnSpellHitDealt`, `OnPeriodicDamageDealt`, `OnCastComplete`,
  `OnApplyEffects`, `OnHealDealt`, `OnSpellHitTaken` and the rest. Bits can be or-ed.
- **`ProcMask` names which hits**: white swings per hand, specials, ranged, spell damage, healing.
  `ProcMaskSpellDamageProc` is the hit of an imbue or poison, kept out of `ProcMaskSpellDamage` on purpose.
- **`ClassSpellMask` names the class's own spells** by the sim's bits. `ClassSpellsOnly` is the game files' "Only Proc
  From Class Abilities".
- **`Outcome` names which results**: `OutcomeLanded` for a hit that landed, `OutcomeCrit` for a crit.
- **`ICD` is the game files' proc category recovery** (EV-0022), never the trigger spell's own recovery time: Felsteel
  Shield Spike's 5 s spaces none of its hits. `gen_db` reads it that way for items (`procIcdMs`).
- **`TriggerImmediately` runs the handler inside the hit.** Without it the handler runs one `SpellBatchWindow`
  (10 ms) later, so a buff from a crit at a cast end misses a cast queued at the same instant. A "your next spell"
  buff sets it.

## Chance

- **A fixed chance is `ProcChance`, a rate is `DPM`.** `character.NewLegacyPPMManager(ppm, mask)` and the
  `NewDynamicLegacyProcFor*` constructors (`sim/core/procs.go`) give each hand a chance of ppm × its weapon speed / 60.
  A mask with neither ranged nor off-hand bits, a spell's included, takes the main hand's speed.
- **A PPM manager on a unit with no auto attacks never procs.** `newDynamicWeaponProcManager` returns an empty manager
  when neither melee nor ranged swings are on.
- **An item proc rolls a chance on every eligible hit** after its ICD, never a sure proc on the first one (EV-0021:
  Dragonspine Trophy, Band of the Eternal Champion, the Twin Blades and Madness of the Betrayer).
- **A measured rate cites its `EV-` file at the code.** Demonslaying is the case: the enchantment states no chance, and
  `NewDynamicLegacyProcForEnchant(912, 1.0, 0)` carries the logs' rate (EV-0029, `sim/common/tbc/enchants.go`).
- **A proc-chance talent reads its ladder** (`spellData.X.ProcChanceAt(rank)`, `wowsims-spells`). A 100 there can mean
  "on a crit" (Flurry, Enrage), not a sure roll.

## What a trigger hears

- **A tick rolls no hit procs** (R-0002, EV-0008). Dot, bleed, poison and channel ticks reach
  `OnPeriodicDamageDealt` alone, never `OnSpellHitDealt`. A proc the game rolls on periodic damage (Nightfall) listens
  on the periodic callback on purpose.
- **A channel's cast rolls them; its ticks do not** (R-0002). Mind Flay's cast rolls on-hit procs. A channel whose
  ticks are a separate spell dealing direct damage keeps on-hit procs off that spell. The sim's exceptions, named in
  R-0002: the tick spells of Hurricane and Blizzard are hidden only by `SpellFlagProc`, so an aura listening on
  `OnSpellHitDealt` directly still hears them, and Arcane Concentration rolls on every tick of Blizzard (a TODO). The
  start of Arcane Missiles rolls Arcane Concentration and its missiles do not.
- **A landed hit is enough for an attack proc.** Sunder Armor deals no damage and rolls Mongoose, Crusader and
  Dragonspine Trophy as a white swing does (EV-0024). So an attack proc sets no `RequireDamageDealt`.
- **A proc's own hits are hidden from listeners that cannot proc from procs.** A spell an aura or item casts carries
  `core.SpellFlagProc`. A listener hears it only with `CanProcFromProcs`, the game files' Can Proc From Procs bit, and
  the line says which spell carries the bit (Vengeance hears Seal of Blood crits, `sim/paladin/talents.go`, EV-0026).
- **A dot's tick is no cast, a proc's dot included** (EV-0048). A listener on `CallbackOnPeriodicDamageDealt` that cannot
  proc from procs hears the ticks of Deep Wounds, Ignite and Holy Vengeance. It does not hear the pulses of Hurricane and
  Blizzard, which are hits of a spell of their own. Where the sim deals such pulses as ticks (Searing and Magma Totem),
  the spell carries `SpellFlagTicksAreProcs`. Hellfire's do too in the game files, but no log shows them, so it lacks the
  flag. A bleed's tick carries a melee or an empty mask: a listener for every tick sets no `ProcMask`, and
  `OutcomeLanded` to skip resisted ones, as Deathfrost's (`sim/common/tbc/enchants.go`).
- **A weapon proc (`IsWeaponProc`) ignores proc-ness** and skips only `SpellFlagSuppressWeaponProcs`. It is a
  chance-on-hit item effect or a combat enchant (Mongoose, Crusader, poisons, imbues, Windfury Totem).
- **Shield Slam and Shield Bash roll no weapon procs** (EV-0004). They set `SpellFlagSuppressWeaponProcs` though
  their game files rows lack the bit; Shield Bash still rolls equip procs. Thunder Clap and Avenger's Shield are ranged
  specials, so a melee weapon proc never hears them.
- **A landed Execute rolls twice** (EV-0036). Its cast makes an always-hit attack that deals no damage, then the damage
  rolls the table (`sim/warrior/execute.go`). Both roll the main hand's weapon procs and the equip procs, so an avoided
  Execute rolls once.
- **Seal of Blood's hit rolls no weapon procs; Seal of Command's does** (EV-0025). The Seal of Blood and Righteousness
  procs carry `SpellFlagSuppressWeaponProcs` (`sim/paladin/seals.go`).
- **Windfury Totem hears white main-hand swings, Heroic Strike and Cleave only** (EV-0005). Its trigger listens on
  `ProcMaskMeleeMHAuto` with `IsWeaponProc`, a 20 % chance and a 1.5 s ICD (`sim/core/buffs.go`). A main-hand static
  imbue is not applied while Windfury Totem is in the party (`sim/core/consumes_imbues.go`).
- **Quagmirran's Eye procs on the cast, landed or not; Band of the Eternal Sage on the hit** (EV-0023). Both rows state
  the same mask. The generated registrations put both on `CallbackOnCastComplete`, so the Sage does not yet follow
  EV-0023.
- **`SpellFlagSuppressCasterProcs` and `SpellFlagSuppressTargetProcs`** keep a spell from the `ProcTrigger` callbacks on that
  side that read them (`aura_helpers.go`). A trigger on `OnApplyEffects` never checks `SpellFlagSuppressCasterProcs`. No hand-written TBC spell sets them yet.

## Traps

- **A trigger with no `Callback` hears nothing.** `AttachProcTriggerCallback` wires only the callbacks whose bits are
  set. `ProcMask`, `Outcome` and `ClassSpellMask` alone do nothing.
- **`MakeProcTriggerAura` activates the trigger on reset only when `Duration` is 0.** Any other duration,
  `core.NeverExpires` included, leaves it off until something activates it. Windfury Totem sets `NeverExpires` because
  its exclusive effect activates it. A permanent trigger leaves `Duration` out.
- **A `ProcChance` of 0 is 1.** A hand-typed trigger with no chance and no `DPM` fires on every qualifying hit.
- **A cast trigger skips `Outcome`, `RequireDamageDealt`, `RequireDamageComponent` and `DPM`.** The
  `OnCastComplete` and `OnApplyEffects` paths have no result to read and roll only `ProcChance`. It still applies
  `SpellFlags`, `SpellFlagsExclude`, the masks and the ICD (`matchesSpell`). A proc that needs the hit to land listens on
  the hit.
- **`SpellFlagNoOnCastComplete` turns off `OnCastComplete` and `OnApplyEffects` for the spell.** No cast trigger can
  hear it; hit triggers still can. Check the spell before hooking a cast trigger to it (Judgement 20271 carries it).
- **Two triggers on one aura with the same callback keep only the last.** `AttachProcTriggerCallback` assigns the
  aura's callbacks outright. Give each trigger its own aura or its own callback.
- **A trigger named like an existing aura takes over that aura's callbacks.** `MakeProcTriggerAura` registers through
  `GetOrRegisterAura`, which hands back the aura of the same label and overwrites its callbacks. Name it
  "<Name> Trigger".
- **A buff used up by the next cast needs two guards.** The proc lands a batch window after the hit, so the cast in
  flight never benefited: skip the consume while `aura.TimeActive(sim) < spell.CurCast.CastTime`. A proc that lands
  during the cast re-arms the buff for the next cast, so also skip it while the last proc is newer than the cast's start.
  Nature's Grace does both (`sim/druid/talents.go`).

## Item and enchant procs

- **Most item procs are generated.** `gen_db` writes each proc's rate and ICD into `db.json` (`ItemEffect.proc`, a
  `ProcEffect` in `proto/spell.proto`), and a builder call in `sim/common/tbc/stat_bonus_procs_auto_gen.go` registers it
  through `shared.NewProcStatBonusEffectWithVariants`. A commented-out block there is a proc the generator could not
  build. Which items take a hand-written effect is `wowsims-consumables-items`.
- **`registerItemProc` registers the listener of a hand-written item proc in `sim/common/tbc/`.** It sets the listener's
  name and the item's action, and keeps the proc live while the item is worn. Two listeners on one item need a name each.
- **A hand-written proc keeps its rate in its code** with the reason on the line, or the `EV-` id when measured.
- **An enchant proc on a weapon** uses `NewDynamicLegacyProcForEnchant(effectID, ppm, chance)`, which follows the
  enchant across hands and item swaps, and registers its aura with `character.ItemSwap.RegisterEnchantProc`.

## Measuring a rate

- **A chance column can mislead.** A 100 can mean "on a crit" (Flurry, Enrage), and an enchantment can state no chance
  at all (Demonslaying). Check what the tooltip says the proc does before wiring the column.
- **A rate the game files do not state is measured in logs** and lives in an `EV-` file (`wowsims-evidence`); the code
  cites it (EV-0029).
- **A class `.results` file moves with a rate but cannot show the rate is right.** Count the procs in a test of their
  own (`wowsims-testing`).
- **A rate that disagrees with the tooltip** is decided by `wowsims-spells` "When a sim number disagrees with the game
  files", and the outcome is a comment at the proc's code.

## Keeping this skill true

Where this skill and the code disagree, the code is right. Fix the skill in the same change. The commands that
re-derive each claim and the "You changed → Update" table are in `references/maintenance.md`.

When this skill teaches you a ruling, trap or workflow fact, write it down in the same change. If one file owns the
rule, write a comment at the code. Otherwise write it in this skill, or in a `docs/rulings/` file that
`references/rulings.md` indexes. A memory file is a pointer to this skill, not a second copy.
