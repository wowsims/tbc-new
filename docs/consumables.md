# Consumables

A consumable reaches the sim in two halves. The first is its entry in `assets/database/db.json`, which the UI
offers and the sim looks the id up in. The second is an effect registered for its id, which the sim applies when
the character's `ConsumesSpec` names it. The generator writes the first from the game files. It writes the second
for every consumable a builder in `sim/common/shared` can run from its rows. Where the rows are not enough or not
right, the effect is hand-written.

- [How a consumable gets into db.json](#how-a-consumable-gets-into-dbjson)
- [Regenerating](#regenerating)
- [How the effect is registered](#how-the-effect-is-registered)
- [What stacks](#what-stacks)
- [Where TBC differs from the rows](#where-tbc-differs-from-the-rows)
- [Drums, pets, poisons and shaman imbues](#drums-pets-poisons-and-shaman-imbues)
- [Adding, removing and correcting a consumable](#adding-removing-and-correcting-a-consumable)
- [What the settings offer](#what-the-settings-offer)
- [Old settings](#old-settings)
- [The browser path](#the-browser-path)
- [Tests](#tests)

## How a consumable gets into db.json

**The catalogue.** `ConsumableItemFilter` in `tools/database/tables.go` selects every item that states an on-use
spell and is one of:

- a Consumable-class item, except the permanent enhancements of subclass 6, which the enchant table carries
- a Trade Goods explosive
- an item whose on-use shares the explosives' spell category or casts a temporary enchant, whatever class the game
  files put it under (Crystal Charge 11566 is a Quest item)

An item that teaches a spell is left out, and so is one with a test name. The ids in `ConsumableAllowList`
(`tools/database/overrides.go`) join whatever the filter says. Items that share a name, a class and skill limit and
what they do are one consumable (`mergeIdenticalConsumables`). The catalogue's spells, and everything they trigger, are
carried in the spell store.

**Routing.** `RouteConsumable` in `tools/database/gen_consumables.go` reads the spell the consumable's first on-use row
casts, and the first effect that fits a shape decides it:

| kind                | what the spell does                                                     |
| ------------------- | ----------------------------------------------------------------------- |
| `damage`            | damages enemies (Goblin Sapper Charge 10646: 13241)                     |
| `heal`              | heals the user (Super Healing Potion 22829: 28495)                      |
| `energize`          | restores mana, rage or energy (Super Mana Potion 22832: 28499)          |
| `stat aura`         | applies an aura the parser attaches (Flask of Relentless Assault 22854) |
| `temporary enchant` | enchants a weapon (Superior Wizard Oil 22522: enchant 2678)             |
| `absorb`            | shields the user (Major Fire Protection Potion 22841: 28511)            |

It is unsupported, with a reason, when it fits no shape or fits one the builder cannot run. The builder names what
stops it (`shared.ConsumableUnsupported`, `StatConsumableUnsupported`, `ExplosiveUnsupported`), such as the stun a
Dreamless Sleep Potion puts on its drinker.

**What ships.** `ShipsConsumable` puts a consumable into db.json when it routes to a shape, or when
`ConsumableAllowList` or `ClassBuiltImbues` names it. `KeepConsumable` then drops what `ConsumableDenyList` names. The
allow list wins. `ShippedConsumable` adds what the rows leave out, from the tables in `overrides.go`:

| Table                        | What it states                                                                     |
| ---------------------------- | ---------------------------------------------------------------------------------- |
| `ConsumableCooldowns`        | the hour the power cores of the Ogri'la quests are on cooldown                     |
| `ConsumableRaces`            | Bloodthistle, which only a blood elf can use                                       |
| `ConsumablesWithADamageProc` | Flame Cap, whose proc counts as damage for every spec                              |
| `ConsumablesAtAnyLevel`      | consumables level 70 players use though they require less than the pickers' levels |
| `ClassBuiltImbues`           | the poisons, which the rogue builds                                                |

## Regenerating

`make db` extracts the game files, then writes the spell store, db.json and the store again. With
`tools/database/wowsims.db` in place, the last three steps are:

```sh
go run ./tools/database/gen_spelldata -classFiles=false
go run tools/database/gen_db/*.go -outDir=./assets -gen=db
go run ./tools/database/gen_spelldata -classFiles=false
```

gen_db routes every consumable through the store compiled into it, so a new `ConsumableAllowList` entry needs the store
first. The store takes its gear from db.json, so it is written again after.

The same gen_db run writes the registrations in `sim/common/tbc` and the names in
`ui/features/settings/model/consumables_auto_gen.ts`, one export for each shipped consumable.

## How the effect is registered

`sim/core/consumes.go` keeps one effect for each consumable id and applies the effect of every id the `ConsumesSpec`
names (`SelectedConsumableIDs`). There are two ways in:

- `core.NewConsumableEffect(id, apply)` registers a hand-written effect.
- `core.NewSpellDataConsumableEffect(id, apply)` registers one a builder made from the rows.

An effect applies only to a character of the race and profession the consumable needs (`canUse`). A hand-written effect
wins, whichever registers first. Two of the same kind for one id panic. An id db.json does not carry registers nothing.

`GenerateConsumableRegistrations` writes one file for each family into `sim/common/tbc`, and
`common.RegisterAllEffects` runs them. A test package that uses a consumable calls it in its `init`.

| family                                          | file                                 | builder                        |
| ----------------------------------------------- | ------------------------------------ | ------------------------------ |
| stones and oils                                 | `consumables_imbues_auto_gen.go`     | `NewSpellDataTemporaryEnchant` |
| explosives                                      | `consumables_explosives_auto_gen.go` | `NewSpellDataExplosive`        |
| potions and conjured items                      | `consumables_potions_auto_gen.go`    | `NewSpellDataOnUseConsumable`  |
| flasks, elixirs, food, scrolls, everything else | `consumable_stats_auto_gen.go`       | `NewSpellDataStatConsumable`   |

`sim/common/tbc/consumables.go` holds the three whose rows leave something out: the proc of Gift of Arthas 9088 and of
Flame Cap 22788, and Consecrated Sharpening Stone 23122, whose spell states 108 attack power where its tooltip and
enchantment state 100.

**Potions and conjured items.** Each picked one is a major cooldown, held back until its whole restore of mana or energy
fits. One that only heals waits until the missing health takes its largest heal, or for a tank's HP % for defensive
cooldowns where that is set. A rejuvenation potion goes by the mana, or by the health as the defensive pick or without
mana. One that only absorbs or raises survival stats is used by a tank alone, one a target attacks. On anyone else both
would hold back the mana potion or mana gem that shares their cooldown. The other potions
and conjured items a request lists are spells a rotation can cast by name. The three potion picks each have a
placeholder for the rotation: Resource, Defensive and Offensive Potion. The older Potion placeholder means the picked
potion: the offensive one, else the resource one, else the defensive one (`placeholderPotionID`).

**Cooldowns.** `consumableCooldownsOf` takes the item row's own cooldown and the category it shares, and the spell row's
where the item states -1 or none. Potions share category 4, conjured items and the mage's mana gems category 1153,
explosives and drums category 24.

**Explosives.** They roll to hit, and one with a stun hits in full or not at all. Bosses take the damage and no stun
(EV-0009). The user's share of a sapper always lands. The player walks up to use one, so its range is not checked.

## What stacks

| Kind                                  | Rule                                                        | Where                                     |
| ------------------------------------- | ----------------------------------------------------------- | ----------------------------------------- |
| Flask, battle and guardian elixir     | a flask replaces both elixirs, one elixir of each kind      | `SelectedConsumableIDs`, and the pickers  |
| Food                                  | one                                                         | a field of its own                        |
| Ranks of one scroll                   | one                                                         | `group_key`, `scroll <aura>/<misc>`       |
| Scroll and the raid buff of its stat  | the larger one: Agility, Strength, Intellect, Spirit, Armor | `StatBuffCategory` in `sim/core/buffs.go` |
| Scroll with elixirs, food and flasks  | all count                                                   |                                           |
| Potions, conjured items               | one of each kind on its cooldown                            | the shared cooldown categories            |
| Stones on both hands                  | both count                                                  | `RegisterTemporaryEnchant`                |
| Stone or oil and a shaman's own imbue | the shaman's                                                | `sim/shaman/enhancement/enhancement.go`   |
| Main-hand stone and Windfury Totem    | the totem                                                   | `applyTemporaryEnchants`                  |

Of the consumables of one `group_key` the spec names, only the first applies. An empty key stacks with everything.
`setConsumableGroup` (`tools/database/consumable_groups.go`) gives a key to the scrolls alone.

## Where TBC differs from the rows

These are kept on purpose in the builders:

- **A buff that runs out in the fight stays up.** Elixir of Demonslaying (300 s), Bogling Root and Bloodthistle (600 s)
  count for the whole fight, since players use them again.
- **A stone's 12 weapon damage goes to every weapon**, main hand, off hand and ranged. The crit rating of a sharpening
  stone goes to melee attacks alone.
- **Thistle Tea gives 40 energy at level 70.** Its spell's description states the loss of 2 for each level above 40.
- **The Alchemist's Stones raise the health and mana of a potion by 40 %**, and no rage, energy or conjured item.

## Drums, pets, poisons and shaman imbues

- **Drums** are the `Drums` enum, which the party buff shares, and `registerDrumsCD` in `sim/core/consumes.go`, for
  leatherworkers alone.
- **A pet's food and scrolls** are fields of the owner's spec (`pet_food_id`, `pet_scroll_agi`, `pet_scroll_str`).
- **Poisons** ship as imbues, named by their item, and `sim/rogue/poisons.go` builds them.
- **A shaman's imbues** are spec options (`sim/shaman/weapon_imbues.go`).

## Adding, removing and correcting a consumable

- **The rows support it:** nothing to do. It ships with the next regeneration unless the deny list names it.
- **The filter misses it:** add the id to `ConsumableAllowList`, then regenerate the store, db.json and the store.
- **The rows leave something out:** add it to the allow list and register it with `core.NewConsumableEffect` in
  `sim/common/tbc/consumables.go`. `shared.RegisterOnUseConsumable` and `shared.RegisterTemporaryEnchant` build the part
  the rows do state.
- **It should not ship:** add the id to `ConsumableDenyList` with the reason.
- **A number is missing or wrong in the rows:** a spell override (`tools/database/overrides/`), or a hand-written effect
  where the sim should not take the game files' number.

## What the settings offer

The pickers read db.json. `consumeConfigs` (`ui/features/settings/components/ConsumesPicker/utils.ts`) puts each
consumable into a picker by its type, and a potion into one picker for each of its `potion_classes`. The scrolls are one
picker per `group_key`, the ranks of one stat. A sapper has a cooldown of its own and is an on/off row beside the
explosive. Anything with no picker of its own is one too; where a section offers several, they come from the "Add a
consumable" list. Both go into `extra_ids`.

Stones, oils and poisons have a section per hand, "Main Hand" and "Off Hand", with one field each. Both hands can hold the
same pick, and a filled field does not name its hand, so the heading tells the hands apart. A section hides while its field
offers nothing: nothing fits what the hand holds, or the shaman's own imbue is on it and no stone is picked. The main hand's
hides under Windfury Totem too, except for a feral druid. The swap weapons' fields on the Character card carry the hand in
their label.

`ConsumesPicker` draws each picker as a row (`ui/features/settings/components/OptionRows/`):

- **The order.** A list goes by the EP its options add at the player's weights (`orderedByEp` in
  `ui/sim/settings/consumables.ts`). A stone counts its enchant, and stats against a creature type count while the first
  target is of that type. What grants no stat goes by how much it restores: one that fills the power bar stands before
  the stats and one that heals after them. A tank's healthstone stands first. One that takes a stat the player weighs,
  as a Fel Mana Potion does, follows those that take none. A rogue's poisons stand before the stones.
- **What an option gives.** `consumableStats` (`ui/features/settings/model/consumable_stats.ts`) names its stats, its
  enchant's, what it restores and the stats it takes (`ui/sim/settings/consumable_restores.ts`), all from db.json.
  Damage, absorbs and poisons are not in db.json, so those options show their name alone. A rune's health cost is not
  either, and a test holds the amount in `ui/sim/settings/consumable_restores.ts` to the spell store.
- **What overwrites a scroll.** `OVERWRITING_BUFFS` in `ui/features/settings/model/consumables.ts` repeats the raid buffs of
  `StatBuffCategory` with their amounts, which `consumables.test.ts` compares with `sim/core/buffs.go`.

A picker offers a consumable when all of these hold:

- the player can use it: class, race and profession from the game files, and two rules they leave out
  (`consumableAllowed` in `ui/sim/settings/consumables.ts`). A bear may drink a Mighty Rage Potion, and only tanks are
  offered Nightmare Seed.
- an imbue fits the weapon (`handTakesImbue`).
- its level reaches the minimum for its type, which the filter can change (`defaultMinConsumableLvl`), or its
  `any_level` is set.
- it does something for the stats the filter shows (`consumableStats`): it grants one, puts one on the weapon, or fills a
  bar the spec uses. One that deals damage or only absorbs counts for every spec.
- for a food, no other food on offer grants as much of every stat and more of one, unless "Show all food" is on.

The first two decide whether it can be picked at all. The rest only trim the list: a consumable already picked stays in
view, marked as kept.

`Player.getConsumes(true)` lists the potions and conjured items a rotation can reach, by the default levels and the
spec's own stats, whatever the filter shows (`usableOnUseIds`).

## Old settings

Settings from before version 17 hold a flag for every scroll, sapper and herb, one `pot_id`, and stones, oils and bombs
by the spell that applies them. `migrateConsumes` (`ui/sim/settings/migrate_consumes.ts`) carries them over, and
`MigrateConsumes` (`sim/core/consumes_migration.go`) does the same for a file given to the command line. Both go by what
the consumes hold, because a saved set states no version, and both leave today's alone. The swap weapons' stones are the
exception: before version 16 a stone counted for both weapon sets, so a player of such a version with an item swap gets
the stones copied (`Player.updateProtoVersion`, and `MigrateConsumes` in Go). They run the same table,
`migrate_consumes_cases.json`. A saved settings entry runs through it in `savedSettingsCodec`
(`ui/features/settings/model/saved_settings_codec.ts`).

`Player.setConsumes` keeps `extra_ids` in one order (`orderedExtraIds`), so a pick turned off and on again, or an import
that lists them in another, still matches a saved set or a preset, which are compared as they are.

## The browser path

`lib.wasm` is built without the database. Each request carries the consumables it needs in the player's `database`,
which `extendPlayerProtoWithMissingEffects` (`ui/sim/proto/proto_migration.ts`) fills from every id field and id list of
the `ConsumesSpec`. It carries both Adamantite stones for either, since the batch gives a weapon of the other kind the
other stone. The spell store is built into `lib.wasm`.

## Tests

- `TestEveryShippedConsumableIsRegistered` (`sim/common`) fails with the ids of every db.json consumable without an
  effect.
- `tools/database/consumables_test.go` pins what routes where, the types, limits, groups and potion classes.
- `sim/consumables_test.go` uses the shipped consumables in a sim: cooldowns, absorbs, explosives, runes and oils.
- `TestRequestCarriesEveryConsumableThePresetSelects` (`sim/core`) runs a warrior once with every consumable loaded and
  once with those a request carries.
- `ui/sim/settings/consumables.test.ts` pins what a player can use, and `ui/specs/consumable_filter.test.ts` that every
  spec is offered its own defaults.
- `ConsumesPicker.test.tsx` pins the rows, and `consumable_stats.test.ts` and `consumable_restores.test.ts` what they say.
