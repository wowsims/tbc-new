---
name: wowsims-consumables-items
description: 'Use when WoWSims TBC work touches the item, enchant or consumable database or the effects registered for it: a db.json or db.bin entry; a flask, elixir, food, scroll, potion, conjured item, explosive, drum or weapon imbue (oils, sharpening stones, weightstones, poisons, shaman imbues) and the ConsumesSpec field that carries it; a hand-written item, set, trinket or enchant effect and the folder it goes in; a slayer enchant or other stats against a creature type; a generated item proc or on-use. Use it too when an item works in tests but not in the browser, core.GetItemByID answers nil, the sim panics with "Cannot add multiple effects for one item" or "No item with ID", a stone lands on the wrong weapon, a main-hand imbue does nothing under Windfury Totem, or a versus bonus is missing from the stats sheet. Running gen_db and overrides is wowsims-db-pipeline; proc triggers and rates are wowsims-procs; a buff from a rank is wowsims-abilities-auras; the batch request is wowsims-bulk-sim.'
---

# wowsims-consumables-items

An item, enchant or consumable reaches the sim in two halves: an entry in the database `gen_db` writes, and an effect
registered for its id, generated or hand-written. Consumables are a third shape: the request's `ConsumesSpec` names
them and core applies them. The rule this skill exists for: what the sim reads must be in the database it loads, and
outside a `with_db` build that is only what the request carries. Text here follows `wowsims-conventions`.

## Where things live

| Path                                                     | What it is                                                                               |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `assets/database/db.json`, `assets/database/db.bin`      | one `proto.UIDatabase` written twice by `gen_db`                                         |
| `assets/database/leftover_db.json`, `leftover_db.bin`    | the items and enchants the filters leave out                                             |
| `assets/database/loader.go`                              | embeds the `.bin` files; only a `with_db` build loads them (`sim/core/database_load.go`) |
| `tools/database/gen_db/main.go`                          | `gen_db` and the order of its steps                                                      |
| `tools/database/overrides.go`                            | item, enchant, gem and consumable overrides, allow and deny lists                        |
| `tools/database/gen_effects.go`                          | the item and enchant effect generators and the missing-effects list                      |
| `sim/core/item_effects.go`                               | `NewItemEffect`, `NewEnchantEffect` and their registries                                 |
| `sim/core/item_sets.go`                                  | `NewItemSet`                                                                             |
| `sim/core/consumes.go`                                   | the consumable registry, `applyConsumeEffects`, the potion placeholders, drums           |
| `sim/common/shared/consumable_*.go`                      | the builders the generated consumable registrations call                                 |
| `sim/core/versus.go`, `sim/core/attack_table_helpers.go` | stats and damage against a creature type, `NewEnchantMobTypeStats`                       |
| `sim/common/tbc/`                                        | TBC items, enchants, sets and meta gems; the generated `*_auto_gen.go` registrations     |
| `sim/common/classic/`                                    | effects of pre-TBC items TBC players still use                                           |
| `sim/common/shared/shared_utils.go`                      | the proc and on-use builders the generated files call                                    |
| `sim/<class>/items.go`, `sim/<class>/item_sets.go`       | effects only one class can use                                                           |
| `ui/sim/settings/consumables.ts`                         | which consumables a player can use, read from `db.json`                                  |
| `ui/features/settings/model/consumables.ts`              | the consumable and imbue pickers, and which raid buffs overwrite a scroll                |
| `ui/sim/constants/missing_effects_auto_gen.ts`           | items and enchants no code registers an effect for                                       |

## The pipeline

`gen_db -gen=db` (`make db`, `wowsims-db-pipeline`) reads the game files, applies the overrides and filters, writes the
leftovers, then runs the effect generators: `GenerateItemEffects`, `GenerateEnchantEffects`,
`GenerateMissingEffectsFile` and `GenerateConsumableRegistrations`. `db.json` and `db.bin` are written last, so a run that stops partway leaves the old
database beside new registrations.

- **The generated registrations** are `sim/common/tbc/stat_bonus_procs_auto_gen.go` (procs),
  `stat_bonus_cds_auto_gen.go` (on-use), `enchants_auto_gen.go` and the consumables' four files. A commented-out block with a TODO is an effect the
  generator could not build; a hand-written effect for that id takes its place and the next run drops the block.
- **`common.RegisterAllEffects()`** registers the generated files. Every test binary that sims gear calls it in its
  `init()` (`sim/warrior/dps/dps_test.go`).

## Hand-written effects

- **An item or enchant takes one effect.** `core.NewItemEffect` and `core.NewEnchantEffect` panic on a second
  registration for one id. The generator skips an id that already has a hand-written effect.
- **A `with_db` build panics on an effect for an id the database lacks** ("No item with ID"). So an effect for an item
  the filters drop needs the item allowed first (`ItemAllowList`, `EnchantAllowList` in `tools/database/overrides.go`).
- **The folder follows who can use the item.** Shared TBC gear goes in `sim/common/tbc/`, pre-TBC gear in
  `sim/common/classic/`, gear only one class can use in `sim/<class>/items.go` or `item_sets.go`. A class test binary
  registers only its own package, so a shared item left in a class folder never reaches the other classes.
- **A set is one `core.NewItemSet`** with every bonus it has, in the folder its pieces' classes decide.
- **An effect in `sim/common/tbc/` takes a registration in `item_procs.go` where one fits**: `registerItemProc` for a
  proc, `registerSurvivalOnUse` for a survival use, `permanentAura` for an aura that is always up, `statBonus` and
  `exposedStatBonus` for a set bonus that raises stats.
- **Every package has these in core**: `core.NewWornItemAura` for an item whose effect is one aura,
  `character.AddItemStatProc` for an item's stat proc, `core.SpellModSetBonus` for a set bonus that is one spell mod.
- **An enchant on a weapon follows the hand it is on.** A proc reads its hand through
  `NewDynamicLegacyProcForEnchant` and registers with `character.ItemSwap.RegisterEnchantProc`
  (`wowsims-procs`). Mongoose builds one aura per hand.
- **Keep the item's name, its Wowhead link and its tooltip above the effect**, then one id line, as
  `sim/common/tbc/enchants.go` does.

## Stats against a creature type

- **An item's own stats against a type come from the data.** TBC item stats state no creature type stat, so `gen_db`
  reads such a bonus off the item's equip spell (`addEquipSpellMobTypeStats` in `tools/database/dbc/item_effect.go`:
  Mark of the Champion's 150 attack power against Undead and Demons, Seal of the Dawn's 81) into
  `ScalingItemProperties.mob_type_stats` (`proto/common.proto`). Core adds them on equip and takes them off on a swap
  (`addItemMobTypeStats` in `sim/core/attack_table_helpers.go`), so the item needs no hand-written effect.
- **A slayer enchant is `core.NewEnchantMobTypeStats(effectID, source, stats, mobTypes...)`.** Minor Beastslayer 249,
  Lesser Beastslayer 853 and Lesser Elemental Slayer 854 add flat damage done as `PhysicalDamage` and `SpellDamage`
  against their type, per item carrying the enchant, and follow item swaps (`sim/common/tbc/enchants.go`).
- **A stat bonus a consumable grants against a type is an aura the spell store's parser attaches**: Elixir of
  Demonslaying, Blessed Wizard Oil and Scourgebane. The stats sheet names its spell. Consecrated Sharpening Stone attaches
  its own (`aura.AttachMobTypeBonusStats`).
- **A proc only a type can take checks the target.** Demonslaying's Smite Demon rolls off a hit on a Demon only, through
  `VersusTargets.Matches` in its `ExtraCondition`, and registers its spell with `RegisterVersusProc` (EV-0029).

## Consumables and imbues

`docs/consumables.md` holds the whole path: what ships, how an effect is registered, what stacks, what the settings
offer. The rules that bite:

- **The game files decide what ships and what it does.** `gen_db` routes every consumable by the spell it casts and
  writes its registration onto a builder in `sim/common/shared/consumable_*.go`. A consumable takes a hand-written effect
  only where its rows leave something out (`sim/common/tbc/consumables.go`: Gift of Arthas, Flame Cap, Consecrated
  Sharpening Stone).
- **`ConsumesSpec` names items.** Flask, the two elixirs, food, three potion picks, conjured, explosive and the four
  imbues each have a field, and scrolls, sappers and herbs share `extra_ids`. Drums are an enum, and a pet's food and
  scrolls are fields of their own. The deprecated fields are read by `MigrateConsumes` alone.
- **A new `ConsumableAllowList` id needs the spell store first**, since `gen_db` reads the store built into it. `make db`
  runs store, `gen_db`, store.
- **A test package that uses a consumable calls `common.RegisterAllEffects()`.** Without it the spec's ids do nothing and
  no error says so.
- **An Adamantite Sharpening Stone or Weightstone adds its 12 damage to every weapon**, main hand, off hand and ranged,
  and its 14 crit rating to melee only, whichever hand it is on. Each stone applies once per hand that carries it.
  This is intended: never narrow a stone to the hand it is on. The picker offers a stone for the weapons its mask names,
  and the batch rewrites a candidate's stone to its weapon's type (`adjustWeaponImbueID`, `sim/core/bulk/weapons.go`), so
  a request carries both.
- **A main-hand stone or oil is not applied while Windfury Totem is in the party** (`applyTemporaryEnchants`). The UI's
  main-hand imbue picker reads the totem too.
- **A class imbue is class code.** Rogue poisons ship as imbues and are built in `sim/rogue/poisons.go`. Shaman imbues are
  spec options (`sim/shaman/weapon_imbues.go`).
- **Explosives damage a boss and never stun it, and reset no swing timer** (EV-0009,
  `sim/common/shared/consumable_explosives.go`). They roll to hit. A swing due inside a grenade's 1 s cast lands in the
  sim, where it is delayed or lost in game.

## The request database

- **Only `with_db` builds load every item.** The dev server and the WASM know only the items in the request's
  `SimDatabase`, so `core.GetItemByID` answers nil there for an item nobody wears, while every test passes. Check code
  that reads an unworn item against a build without the tag. The batch's way of shipping items is `wowsims-bulk-sim`.

## Traps

- **A tooltip and a spell's base points can disagree.** Consecrated Sharpening Stone's equip spell 28893 states 108,
  and its tooltip, enchantment 2684 and spell name state 100; the sim keeps 100 with the reason at the code.

## Keeping this skill true

Where this skill and the code disagree, the code is right. Fix the skill in the same change. The commands that
re-derive each claim and the "You changed → Update" table are in `references/maintenance.md`.

When this skill teaches you a ruling, trap or workflow fact, write it down in the same change. If one file owns the
rule, write a comment at the code. Otherwise write it in this skill, or in a `docs/rulings/` file. A memory file is a
pointer to this skill, not a second copy.
