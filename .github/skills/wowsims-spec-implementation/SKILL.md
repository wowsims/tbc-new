---
name: wowsims-spec-implementation
description: 'Use when building or porting a whole WoWSims TBC class or spec: where its Go code, agent and tests live, registering the spec, its talents and spec options protos, its preset rotations, gear sets and builds under ui/specs, its launch status, its .results tests, and how to know the work is done. Use it whenever the task names a class or spec to implement, port or finish, even without the word "spec", and when a healer spec is asked to simulate. Single spell, proc or consumable fixes outside a whole-spec task are wowsims-spells.'
argument-hint: 'Name the class and spec, and the issue to work from if there is one.'
---

# Implementing a spec for TBC

Text written here follows `wowsims-conventions`. Read the router `wowsims-spells`, then the leaf each step names. This
skill is the part specific to a whole class or spec: where it lives, what makes it complete and how to know it is done.
`docs/adding_sim.md` covers the protos and the page for a spec that does not exist yet.

## Where a spec lives

| Path                                                 | What it is                                                                                                                    |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `proto/<class>.proto`                                | the class's talents, its spec options and rotation messages                                                                   |
| `proto/api.proto`                                    | `Player.spec`, the oneof every spec's message sits in                                                                         |
| `sim/<class>/`                                       | the class: spells, talents, item effects only it uses, its spell table `spell_data_auto_gen.go`                               |
| `sim/<class>/<spec>/`                                | a spec's agent, its `Register…` function, its tests and `.results` files (druid, paladin, shaman, warrior, the healer priest) |
| `sim/register_all.go`                                | `RegisterAll()`, which calls every spec's `Register…`                                                                         |
| `ui/specs/<class>/<spec>/`                           | `spec.ts`, `presets.ts`, `inputs.ts`, and the preset files under `apls/`, `gear_sets/`, `builds/`                             |
| `ui/sim/player/specs/<class>.ts`                     | each spec's static facts: tank or healer, dual wield, and `launch`, its `LaunchStatus`                                        |
| `ui/sim/talents/<class>.ts`, `ui/sim/talents/trees/` | the talent trees                                                                                                              |

Hunter, mage, rogue, warlock and the Shadow priest are one spec per class, registered and tested in `sim/<class>/`.

## Building it

- **Every number the game files state comes from the class table**, `sim/<class>/spell_data_auto_gen.go`
  (`wowsims-spells`). A literal that survives carries its reason on the line.
- **Abilities, auras, dots and talents** are `wowsims-abilities-auras`; procs are `wowsims-procs`; set bonuses and
  class items are `wowsims-consumables-items`.
- **Pick ranks by spell id, never by rank number.** The game files carry rows the game never grants: Fireball 38692 and
  Frostbolt 38697 are rank 14 rows at level 70. A family the generator could not resolve is named in the
  `// Not generated:` comment at the head of the class table.
- **Register the agent** with `core.RegisterAgentFactory` in the spec's `Register…` function, and call it from
  `RegisterAll()` and from the spec test's `init()`.
- **If the sim and the game files disagree, decide rather than assume** (`wowsims-spells` "When a sim number disagrees
  with the game files"). Record the decision at the call site.
- **A spell the sim registers gets a SIML name.** Run `make siml-names` and commit `sim/siml/names.json` with the spell
  (`wowsims-siml`).

## Presets

TBC's presets are JSON. `presets.ts` imports each file and wraps it:

```ts
import DefaultFuryApl from './apls/fury.apl.json';
import P1FuryGear from './gear_sets/p1_fury.gear.json';

export const P1_BIS_FURY_PRESET = PresetUtils.makePresetGear('BIS', P1FuryGear, { phase: Phase.Phase1 });
```

- `apls/<name>.apl.json` holds an `APLRotation`. A rotation follows `wowsims-apl`.
- `gear_sets/<name>.gear.json` holds an `EquipmentSpec`.
- `builds/<name>.build.json` holds a whole setup a preset build loads (`ui/specs/hunter/dps/builds/`).
- A preset for a boss the sim defines names it by `presetPath` and takes the target from the database (the tank
  encounters in `ui/specs/tank_encounters.ts`).
- The Go tests read the same files: `core.GetAplRotation("../../../ui/specs/warrior/dps/apls", "fury")` and
  `core.GetGearSet("../../../ui/specs/warrior/dps/gear_sets", "p1_fury")`, by name without the extension.

## Healers

The healer specs (Restoration druid and shaman, Holy paladin, the healer priest) are gear planners:
`LaunchStatus.GearPlanner` in `ui/sim/player/specs/<class>.ts`. Gear, gems, enchants, talents and the gem optimizer
work; the page never sims, and no healing spells are implemented. Their tests pin the character's stats per gear set
alone (`SingleCharacterStatsTestGenerator`, `sim/druid/restoration/restoration_test.go`). A healer simulates only once a
TBC healers change implements its spells, rotation and healing model; do not add a healing rotation to one piecemeal.

## Verifying

```
go test --tags=with_db ./sim/<class>/... -count=1
git status --porcelain -- '*.results'      # empty unless a number was meant to move
```

- **A spec test is one `core.RunTestSuite`** over `core.FullCharacterTestSuiteGenerator`, with the spec's gear sets,
  talents, rotations, races and consumables (`sim/warrior/dps/dps_test.go`). Its `.results` file sits beside it.
- **Read `wowsims-testing` before promoting a `.results` file.** `make update-tests` deletes every `.results` file
  first, so a test that cannot run in a worktree loses its file outright. Promote one file with `cp` instead.
- **A suite that cannot see the change proves nothing.** If no `.results` file moves on a port meant to change a
  number, dump each constructed row against the literal it replaced, field by field.
- **Run the `wowsims-review` pass over your own diff before committing**, ideally from a fresh agent.

## Keeping this skill true

Where this skill and the code disagree, the code is right. Fix the skill in the same change. The "You changed → Update"
table is in `references/maintenance.md`.

When this skill teaches you a ruling, trap or workflow fact, write it down in the same change. If one file owns the
rule, write a comment at the code. Otherwise write it in this skill. A memory file is a pointer to this skill, not a
second copy.
