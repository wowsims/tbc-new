---
name: wowsims-apl
description: 'Use when a WoWSims TBC rotation (APL) misbehaves or changes: a preset line that never fires or fires every time it is ready, a cast skipped with no error, "does not know spell", "No aura found", "never cast" or "Nothing swaps back" validations, a new or changed APL value or action in sim/core/apl_values_*.go or apl_actions_*.go and getting it into the rotation editor''s kind picker, a preset under ui/specs/<class>/<spec>/apls/, what a value reads at a hardcast end (Spell Is Casting, reaction time, stacks), the reaction and channel clip delay ranges, Is Execute Phase, Strict Sequence, Multidot, a major cooldown waiting on the GCD, or hand-writing .apl.json with the JSON schema. Use it before trusting a class suite''s numbers after a preset edit. The order of a cast''s effects and procs is wowsims-core-mechanics; the rotation editor''s components and store are wowsims-ui; SIML, the text form of a rotation, is wowsims-siml; proving cast counts at runtime is wowsims-testing; judging a preset change is wowsims-review.'
---

# wowsims-apl

The rotation is an APL: a prepull list, a priority list and groups of actions with conditions. `sim/core/apl*.go`
parses it from `proto/apl.proto`. You edit it in the UI or as a preset file. This skill exists for one rule. A preset
reference the sim does not resolve fails silently in the class suites. So trust a preset edit only after you dump its
validations (§What fails silently). Text here follows `wowsims-conventions`.

## Where things live

| Path                                   | What it is                                                                     |
| -------------------------------------- | ------------------------------------------------------------------------------ |
| `sim/core/apl.go`                      | parsing, the validations per line, the look, the channel clip, OOM             |
| `sim/core/apl_action.go`               | the action switch, condition resolution and pruning                            |
| `sim/core/apl_value.go`                | the value switch, `APLValue` and `DefaultAPLValueImpl`                         |
| `sim/core/apl_helpers.go`              | `GetAPLSpell`, `GetAPLAura`, `GetAPLDot`: id lookups and their warnings        |
| `sim/core/apl_values_spell.go`         | spell values; `apl_values_aura.go`, `apl_values_dot.go` and the rest by topic  |
| `sim/core/apl_actions_casting.go`      | Cast Spell, Multidot, Strict Multidot, Autocast Other Cooldowns, range warning |
| `sim/core/apl_actions_sequences.go`    | Sequence and Strict Sequence; `apl_action_group_reference.go` Group Reference  |
| `sim/core/gcd.go`                      | the pick at a cast end, `drawReactionTime`, `ReactToEvent`                     |
| `sim/core/spell_queueing.go`           | the spell queued for the GCD's end or a cast's end                             |
| `sim/warlock/apl_values.go`            | class values and actions; `sim/shaman/apl_values.go` and the feral druids' too |
| `ui/features/apl/model/value_kinds.ts` | the kind picker's value entries; `action_kinds.ts` beside it                   |
| `ui/specs/`                            | presets, in `<class>/<spec>/apls/` (§Presets)                                  |
| `sim/core/test_utils.go`               | `GetAplRotation`, which loads a preset into a class suite                      |
| `tools/APL.md`                         | hand-editing an `.apl.json` with the JSON schema and completion                |

## Values and actions

A value or action reaches the rotation and the kind picker in five places, all in one change:

1. A message and a oneof field in `proto/apl.proto`. Field numbers follow `wowsims-core-mechanics` §Protos.
2. A case in `newAPLValueWithContext` (`apl_value.go`) or `newAPLActionImpl` (`apl_action.go`). A class-only one goes in
   the class's `NewAPLValue` or `NewAPLAction`, which runs before core's switch.
3. The constructor in the topic file. It resolves ids through `rot.GetAPLSpell` or `rot.GetAPLAura`, which warn on a
   miss, and returns nil when they find nothing. A value's struct starts with its type marker (`APLBoolValue`,
   `APLIntValue`, `APLFloatValue`, `APLDurationValue`), which gives it `Type()`. After the marker, embed
   `DefaultAPLValueImpl`. A value in `sim/core` that reads one spell, aura, dot or sequence embeds `spellValue`,
   `auraValue`, `dotValue` or `sequenceValue` in its place. Never embed both, since each base already holds
   `DefaultAPLValueImpl`. The value implements the getter for its `Type()`. The other getters panic. Core's switch sets
   `Uuid`. A class `NewAPLValue` returns before it, so a class value passes `config.Uuid` along itself
   (`sim/shaman/apl_values.go`).
4. The entry in `valueKinds` or `actionKinds`: label, submenu, `includeIf` (prepull, spec) and fields. The mapped type
   fails `npm run type-check` without one. Only boolean, number and string fields put their label in the row
   (`INLINE_KINDS` in `ui/features/apl/components/FieldGroup/utils.ts`). A labelled enum or picker stacks its label
   above the input and breaks the row. So a value's enum field goes unlabelled and lets its options name it.
5. The label and tooltip keys in `assets/locales/en/translation.json`, which `ui/i18n/locale_keys.test.ts` checks.

Then run `make siml`, since SIML derives its kinds from `proto/apl.proto` (`wowsims-siml`). It writes the SIML skill
again, which `TestLLMTextIsCurrent` checks against the protos.

- **Nothing forces step 2.** The switch's `default` returns nil with no warning, so a oneof without a case is dropped
  like an unresolved value.
- **A field reads its value through `coerceTo`** (`apl_values_operators.go`). It leaves out a computed value it cannot
  read as the field's type, such as yes/no as a duration or text as a number, and logs a "Cannot read" warning.
- **An action with a value field implements `GetAPLValues` and `ReplaceAPLValues`.** Through the first, the sim
  finalizes its values and scans them for placeholders. The second is how a Group Reference fills them
  (`apl_action_group_reference.go`). Without them a placeholder there reads zero.
- **A group's variables override value variables only in the conditions of its own actions** (`reResolveVariableRefs`).
- **`Spell Is Known` and `Aura Is Known` fold to a constant at parse.** A constant false condition prunes the line, and
  a constant true one is no condition (`newAPLAction`).
- **The kind picker lists the spells flagged `SpellFlagAPL`** and every aura with an ActionID (`metadata` in
  `sim/core/unit.go`). In a hand-written row, name only a spell the picker lists, with the tag the picker gives.
  `GetAPLSpell` falls back to the unflagged spell with that id and tag, and the sim casts it. Heroic Strike and Cleave
  register the attack untagged and the press the rotation casts at tag 1 (`sim/warrior/heroic_strike_cleave.go`). A row
  naming the untagged attack fires it on the spot, off the swing and the GCD. SIML refuses such a name as "a spell no
  build lets a rotation cast".
- **The pickers file a spell or an aura by where it was registered**: item, talent, consumable, racial, profession or
  the buff settings (`sim/core/action_source.go`, `CATEGORY_SUBMENUS` in `ui/features/apl/model/action_id_sets.ts`). A
  class's own takes no submenu. If the phase that registers it is not where it belongs, set `Source` on it.
- **An ICD trigger with no ActionID is listed only for the ICD values** (`icd_auras` in `proto/api.proto`), by the action
  it procs from. No other aura value finds that id.
- **A major cooldown a Cast Spell names leaves Autocast Other Cooldowns** (`removeFromMajorCooldowns`, `apl.go`),
  pruned lines included. Every other major cooldown, racials included, fires only through Autocast Other Cooldowns. A
  rotation without it never casts them. A hidden row is never built, so it names nothing. To keep a cooldown out of
  Autocast Other Cooldowns, name it in a visible row: a visible `cast x if false` is pruned and still names it.
- **With the combat log on, a `Casting` line of a rotation cast ends with ` APL: <path>`.** The path joins segments with
  a spaced `>`. Every number is a 1-based config position that counts hidden rows. The segments are `prepull N`,
  `priority N`, `group G.N` and `step N`. In `group G.N`, G is the group's index in the rotation's groups and N is the
  action's index in it. `step N` is a step inside a Sequence or Strict Sequence. `assignEntryPaths`
  (`sim/core/apl_entry_path.go`) builds the paths, `aplEntrySuffix` (`sim/core/spell_queueing.go`) writes them and
  `parseAplEntryPath` (`ui/sim/proto/combat_log/apl_entry_path.ts`) reads them. Auto and Simple rotations, pets and boss
  AI log none. A queued spell and a next-swing attack carry the entry path of the press that queued them.
- **If a class action casts its own spells, cast them with `CastForRotation`** (`sim/core/spell_queueing.go`), as the
  feral druids' optimal rotations do. A plain `Cast` counts no press and names no entry path. If a spell is pressed
  through another one, credit the press with `CountManualCast`.

## Presets

- **A preset is `ui/specs/<class>/<spec>/apls/<name>.apl.json`**, imported by the spec's `presets.ts` and loaded by
  `core.GetAplRotation` in the class suite. `GetAplRotation` reads `<name>.apl.siml` first when one exists. TBC's
  presets are JSON. The `builds/` folders hold encounter builds, and no suite loads them through
  `GetTestBuildFromJSON`.
- **A misspelled preset name stops the suite.** `GetAplRotation` calls `log.Fatalf` on a file it cannot read.
- **A line is written against the pick at the cast end** (§Timing). After an edit, dump the validations (below) and
  judge the preset's cast counts from a debug log, not from the line as written.
- **A rotation the owner hands over goes in as exported.** A review that finds a branch dead reports it and leaves it
  in, even when dropping it leaves the `.results` unchanged. The preset changes only when the owner agrees.

## What fails silently

The class suites run a rotation whatever its validations say. Each of these runs a different rotation from the one the
preset names:

- **An unknown spell.** A Cast Spell, Multidot or value on a spell the unit lacks logs "does not know spell". The line
  or value is dropped (`GetAPLSpell`). A `spellIsKnown` guard prunes the line, and the warning stays.
- **An aura under another ActionID.** An `auraIsActive` or `auraNumStacks` naming a spell id core registers under
  another ActionID logs "No aura found". The value is dropped. An `auraIsKnown` on such an id folds to false and the
  line never runs. An And drops that branch with a warning, unless a constant false branch decides it first
  (`newValueAnd` in `sim/core/apl_values_operators.go`). An Or or a Not drops it silently, so an Or reads it as false.
  If a condition has nothing left, it reads true and the line runs every time it is ready. The line logs "Condition
  could not be resolved and will be treated as always true" (`sim/core/apl_action.go`).
- **A spell out of reach.** A cast whose `MaxRange` is below the character's start distance, in a rotation with no Move,
  custom rotation or cast that carries the caster to the target, logs that it is never cast (`warnIfNeverInRange`).
- **A prepull item swap with no way back.** A prepull Item Swap away from the main set that no priority line swaps back
  keeps the swapped set on for the whole fight and logs "Nothing swaps back to the main set"
  (`warnOnPrepullSwapWithoutMain`). A prepull Strict Sequence, or one a group line hands control to, runs its Item
  Swap steps at the pull, after every prepull row. It stays silent when it cannot tell: a swap under a condition that
  is not constant, a group line of another action, or with a condition that is not constant, ahead of the swap, or a
  Strict Sequence group line that holds a spell (it also waits while the GCD is more than the queue window away).
- **A removed execute band.** `Is Execute Phase` with the 25%, 45% or 90% band, or none, reads false with a warning
  (`newValueIsExecutePhase`). Its proto values are reserved.

**Dump the validations** before trusting a preset. Write a throwaway `_test.go` in the class package that does these
steps:

- Build the suite's player with `core.SinglePlayerRaidProto` and the rotation from `core.GetAplRotation`.
- Call `core.ComputeStats`.
- Print every `Validations` entry of the player's `RotationStats`: `PrepullActions`, `PriorityList`,
  `Groups[i].Actions` and `UuidValidations`.

Run the test as `wowsims-testing` says, then delete it.

## Timing

- **At the end of a player's hardcast that holds the rotation, the rotation picks its next cast before the cast
  lands**, so without its outcome, and queues it for after the cast (`pickAtCastEnd` in `sim/core/gcd.go`). The pick
  goes off in the rotation's pass at the cast end, a major cooldown ahead of it. A hardcast holds the rotation when
  the GCD ends with it (`hardcastHoldsRotation`). After a cast the GCD outlasts, the rotation looks when the GCD ends.
  After a channel, or a pet's or an enemy's cast, it looks once the cast has landed.
- **During a hardcast the pick reads the cast's own aura as landed.** While the unit hardcasts the aura's own spell on
  the aura's unit, Aura Is Active, Aura Num Stacks and the dot values read the aura as up from the cast end, a stacking
  aura with one more stack (`readAura`, `readLanding` in `sim/core/apl_values_aura.go`). Any other aura, a proc the
  cast triggers among them, reads as it is. So a line that reads an aura of another id than the cast (Arcane Blast's
  debuff, Improved Scorch's stacks) needs `not(Spell Is Casting X)` to decide it after X lands.
- **`Spell Is Casting` is true while the hardcast of that spell runs, the pick at its end included**, and false for a
  channel (`APLValueSpellIsCasting`).
- **Each look draws its own reaction time** between `reaction_time_ms` and `reaction_time_max_ms` (`drawReactionTime`).
  Every reaction read until the next draw is that one. Every spec reacts between 150 and 350 ms by default, and the
  suites use the same range when they set none (EV-0030). A channel draws its clip delay the same way between
  `channel_clip_delay_ms` and its max, 100 to 250 ms for the suites.
- **A major cooldown's Cast Spell is ready only at a GCD-ready look** unless it is reactive or inside a sequence
  (`majorCooldownWaits`). So an off-GCD cooldown can wait a GCD after its window opens. A look in the last 400 ms of the
  GCD queues the next spell, which goes off at the GCD's end (`MaxSpellQueueWindow`). The rotation always looks at the
  GCD's end when its next look would come later.
- **A rotation with a Move line looks every reaction time through the GCD**, not once at its end (`hasMove`,
  `looksThroughGCD` in `sim/core/apl.go`). So does a unit that moves.
- **A Strict Sequence starts only with the GCD within 400 ms and its first step ready**
  (`APLActionStrictSequence.IsReady`), then holds the rotation until its cast goes or its queued cast fires. It waits
  for a spell the pick queued after a hardcast from its own line or a line above it (`belowQueuedPick`).
- **A Strict Sequence step that casts nothing itself, such as a walk, goes at once, even while the GCD runs**
  (`APLActionStrictSequence.GetNextAction`). A group step runs one action, the first that is ready. With a spell on the
  GCD above a spell off it, the group runs the second while the GCD runs, and the sequence goes on without the first.
  A step with a cast time is not ready while the unit moves, unless an aura makes the cast instant (`stepReady`), so
  after a walk that outlasts the GCD the sequence ends there. Nor is a Strict Multidot of such a spell.
- **A major cooldown inside a Schedule, a Sequence or a group goes at a cast end as one on its own line does**
  (`canBeMajorCooldown`, `isMajorCooldown` in `sim/core/apl.go`).
- **A channel's `until` clip is held when the next action would start the same channel again**, unless the channel line
  says `recast` (`shouldInterruptChannel`, `firstActionRecasts`). The guard reads the rotation with the channel ended
  and its aura down (`withChannelEnded`), and it walks into group references and a sequence's current step.
- **`Aura Is Inactive` with reaction time is the refresh check** for an aura the rotation keeps up:
  `not(Aura Is Active)` with reaction time reads a fresh landing as inactive and recasts (`APLValueAuraIsInactive`).
- **`Aura Num Stacks` with reaction time returns the previous stacks for a full reaction time after any change**, the
  unit's own included, so a stack-gated line can cast again right after its own cast. Add an `Aura Is Active` check
  without reaction time (`APLValueAuraNumStacks`).
- **A prepull Do At is read once, when the rotation is built** (`newAPLRotation`). If it reads the encounter (the
  current time, a unit's health), it has no sim to read then, and the line is left out with a warning that names the
  panic (`prepullTime`).
- **The earliest prepull line the rotation keeps starts the prepull** (`PrepullStartTime` in `sim/core/environment.go`),
  and the mana tick grid starts from there (`sim/core/mana.go`).
- **`GCD Is Ready` is true from 400 ms before the GCD ends** (`APLValueGCDIsReady`), so a line gated on it fires on
  every look in that window.
- **Change Target is ready once per instant, and never for the unit already targeted** (`APLActionChangeTarget.IsReady`).
  Inside a sequence such a step is ready and does nothing. Gate it on what the new target needs.
- **`Is Execute Phase` takes a target**, the current target when none is set, and knows 20% and 35% only. An enemy has
  no health bar, so `Current Health` on one warns and does not resolve. Fights are time-based
  (`wowsims-core-mechanics` §Targets).
- **A Strict Multidot reads its condition again before each dot after the first**, with the conditions of the Group
  References above it (`APLActionStrictMultidot.Execute`). When one is false, the chain ends.
- **A prepull action runs only when its condition holds at its time** (`newAPLRotation`). A condition that is not constant
  on a prepull Item Swap keeps the "Nothing swaps back" warning silent.
- **Multidot and Strict Multidot count active targets**: a disabled or dead target is skipped, so `max_dots` dots the
  first targets still up (`sim/core/apl_actions_casting.go`).
- **`Is Hit Capped` and `Is Expertise Capped` read one spell on the current target**: the spell table's miss above the
  1% floor for magic, the special's weapon miss without the dual-wield penalty for melee and ranged
  (`sim/core/apl_values_spell.go`).
- **A rotation's OOM time runs from the first pass that skips a spell for its mana cost** (`wowsims-core-mechanics`
  §Regen and OOM).

## Keeping this skill true

Where this skill and the code disagree, the code is right. Fix the skill in the same change. The commands that re-derive
each claim, the "You changed → Update" table and the path check are in `references/maintenance.md`.

When this skill teaches you a ruling, trap or workflow fact, write it down in the same change. `AGENTS.md` says where.
If one file owns the rule, write a comment at the code. Otherwise write it in this skill, or in a `docs/rulings/` file.
A memory file is a pointer to this skill, not a second copy.
