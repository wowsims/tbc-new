# Persistence and serialization

**Source of truth:** `ui/sim/state/persistence.ts` (load order + autosave),
`ui/sim/state/serialization.ts` (the `IndividualSimSettings` envelope),
`ui/sim/state/sim_links.ts` (URL-hash import),
`ui/features/settings/model/settings_split.ts` (the first-load split of saved settings). The load-order contract is
written as a comment at the top of `persistence.ts` — read it there if this file and the code disagree:

```
sed -n '1,20p' ui/sim/state/persistence.ts
```

All four are browser-free: the localStorage and `location` surfaces arrive through the injected
`Env` (`sim.env`), never through globals.

## The load-order contract — do not reorder

`loadIndividualSettings(host, opts)` runs the whole sequence inside one `batch()`, itself inside
`sim.applyLoadedSettings`, which holds back the stat recompute until the load ends:

1. `host.applyDefaults()`
2. saved settings from `env.storage`, read with `parseLegacySettingsJson` (`ui/sim/state/legacy_settings.ts`). Parse
   failures are warned and swallowed: a corrupt blob must not brick the page
3. the URL-hash link, which the `Sim` constructor decoded into `sim.linkedSettings`. **After** step 2 on purpose: a
   partial link import (rotation only, say) must keep the previous settings for the other categories
4. `env.location.setHash('')`
5. `player.setName('Player')`
6. `opts.autosaveSubscribe(schedulePersist)` — **last**, so initialization does not re-store what it
   just loaded
7. `opts.statWeightSettings.load()`, then `opts.statSweepSettings.load()`

Then one explicit `persist()` outside the batch, because the subscription registered in step 6 only
sees changes made after it existed.

Autosave is debounced by `AUTOSAVE_DEBOUNCE_MS` (300 ms): serializing and storing the full envelope
on every keystroke cost ~50 ms per APL edit. A pending write is flushed by `env.onPageHide`.

**The trap this cost an afternoon:** `persistTimer` must be declared _before_ the load batch. The
batch's flush can already schedule a persist, so declaring the timer after it is a TDZ error that
only fires on a path with saved settings.

## Storage keys

The key is built by the caller and handed in — the state layer never derives one.
`SimHostObject.getStorageKey(postfix)` (`ui/app/individual_sim_ui.tsx`) is the builder, over
`specStorageKey` in `ui/sim/state/storage_keys.ts`; `ui/sim/constants/other.ts` holds
`LOCAL_STORAGE_PREFIX`. Suffixes in use — the saved-data ones live in `storage_keys.ts`, the first
two in `persistence.ts`:

| Constant or file                                                      | Key                                                                                            |
| --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `SETTINGS_STORAGE_SUFFIX`                                             | the settings envelope, per spec                                                                |
| `SHARED_SAVED_ENCOUNTER_STORAGE_KEY`                                  | saved encounters — deliberately **not** per-spec prefixed, so they are shared across every sim |
| `SAVED_GEAR_STORAGE_KEY` and the other `SAVED_*` in `storage_keys.ts` | the saved-data slots                                                                           |
| `STAT_WEIGHT_SETTINGS_STORAGE_KEY`, `STAT_SWEEP_SETTINGS_STORAGE_KEY` | the stat weights' and the stat sweep's settings                                                |
| `PRESET_FILTER_STORAGE_KEY` (`ui/app/storage_keys.ts`)                | `__presetFilters__`: the phase the preset pickers show                                         |
| `PRESET_BUILDS_COLLAPSED_STORAGE_KEY` (`ui/app/storage_keys.ts`)      | `__presetBuildsCollapsed__`: the Preset builds block is folded in                              |
| the `bulk-*` keys in `ui/sim/settings/bulk_settings.ts`               | the batch's settings, mode, picks, enchant presets, Drops settings (`wowsims-bulk-sim`)        |

These have the `LOCAL_STORAGE_PREFIX` (`__tbc_new`) and no spec, so a browser holds one of each:

| Key                                                                        | What it holds                                                                                                     |
| -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `__tbc_new_onboarding` (`ONBOARDING_STORAGE_KEY`)                          | how the guided tour ended, `done` or `skipped`. While it is unset the tour opens by itself on the first spec page |
| `__tbc_new_wasmconcurrency`, `__tbc_new_showpowertools`                    | two app-wide preferences `Sim` (`ui/sim/sim.ts`) reads and writes itself. Restore Defaults leaves them alone      |
| `__tbc_new_notice-local-sim.v1`, `__tbc_new_notice-drops-missing-items.v1` | a notice the user closed: the native download, and the Drops note about items with no known source                |

The caches are IndexedDB, not local storage, under the same prefix: `ui/sim/cache/reforge_cache.ts`,
`ui/sim/cache/drops_cache.ts` and `ui/sim/cache/stat_sweep_history.ts`.

A component reads a key through `useTypedLocalStorage` (`ui/ui-kit/hooks/useTypedLocalStorage.ts`), whose parser turns a
value it does not know into unset. Where the state must still move with storage blocked, use `useLocalStorageState`.

The Settings tab shows one group at a time, under a summary card for each (`ui/features/settings/components/SettingsCards/`,
their views from `useSettingsCards`), or below `md` under a bar of plain tabs (`SettingsTabs/` beside it). The
Character, Consumables and Buffs & Debuffs groups save into three lists, one key each. `savedGroupStorageKey`
(`ui/features/settings/model/settings_groups.ts`) picks the key for a group. The card that shows an input is the one that
saves it: `splitOtherInputs` (`other_inputs.ts` beside it) sends a spec's `otherInputs` that write the party buffs or the
debuffs, such as Totem Twisting and the Expose Weakness uptime, to those sections. The Encounter card's tank inputs are
the exception: a saved encounter holds the healing model, HP % for Defensive CDs is part of the rotation, and Tank
Assignment is in no saved entry.

- `SAVED_CHARACTER_STORAGE_KEY`: the Character list.
- `SAVED_CONSUMABLES_STORAGE_KEY`: the Consumables list.
- `SAVED_BUFFS_STORAGE_KEY`: the Buffs & Debuffs list.

An entry in any of them is a `SavedSettings` that holds only its group's fields. In `settings_groups.ts`, `groupOf`
cuts a group's part out of a whole `SavedSettings` and `mergeSettings` lays parts over the live one. Two fields break the
one-group rule:

- The swap set's two imbues are fields of `ConsumesSpec`, but the item swap picks them. A Character entry holds them in a
  `consumables` of their own, which is unset while both are 0. A Consumables entry holds them as 0, and loading one keeps
  the live two. A new swap field goes in `SWAP_IMBUES`.
- The healing model belongs to no group: a tank's travels with the saved encounter (`SavedEncounter.healing_model`).

`settings_groups.test.ts` walks the fields of both messages and fails on one that no group holds.

If you add a key, add it via `getStorageKey` unless you positively want it shared across specs, and
say which in a comment: the shared form is easy to copy by accident.

## The envelope

`individualSimSettingsToProto(ctx, exportCategories?)` and `applyIndividualSimSettings(...)` in
`serialization.ts` assemble and apply `IndividualSimSettings`. `SimHostObject.toProto` /
`fromProto` are thin wrappers. The envelope covers more than the store:
`IndividualSimSerializationContext` also carries the reforge settings model and the EP
reference-stat selections owned by the sim UI.

`updateIndividualSimProtoVersion` migrates older blobs — a settings shape change usually belongs
there rather than in a new field default.

Category filtering is shared with link import: `SimSettingCategories`, and
`LINK_DEFAULT_CATEGORIES` in `sim_links.ts` is every category except `UISettings` and `Batch` (your show-flags
and language do not travel through a shared link). `Batch` is the batch tab's selection and the enchant presets, which
only the JSON and SIML exports write and their imports load (`exportedSettings` in
`ui/features/import-export/exporters/json.ts`). The envelope functions never touch it.

## The first-load split of saved settings

`splitSavedSettingsOnce` (`ui/features/settings/model/settings_split.ts`) fills the three settings lists and the Builds
bundles from the data stored before them. It runs once per spec. `SimHostObject` calls it on the line before `initBulk`,
so the bundles load converted in the same page load.

- **Marker:** `SAVED_SETTINGS_SPLIT_STORAGE_KEY`. While it is stored, the step does nothing, so a deleted entry stays
  deleted. The step writes it last.
- **Saved settings:** the step reads the whole-settings list under `SAVED_SETTINGS_STORAGE_KEY` and writes each entry's
  parts under its name into the three lists. A name a list already holds keeps its entry. The healing model belongs to
  no group and is left out.
- **Bundles:** `convertStoredBulkBundles` (`ui/sim/settings/bulk_settings.ts`) reads the `v1` bundles key and writes the
  `v2` one. A bundle's whole-settings pick goes to each group that holds the name. If none does, it goes to Character, so
  the bundle shows a missing part.
- **Old keys:** both stay as stored. Beside the split only `storedItems` reads the settings one, for the items its entries name.
  A tab still open on an older build keeps working, but what it saves after the split stays in the old list.
- **Refused write:** if storage refuses a write, the step ends without the marker and the next load runs it again. That
  run adds back an entry deleted from a new list in between, and writes the `v2` bundles from the `v1` ones again, over
  any changes made in between.

The step reads an old entry through `savedSettingsCodec`, as the lists and Builds do through `savedGroupCodec`. A change
to how settings are stored needs its migration in that codec, or the split drops what the old form held. For an old
entry's consumables the order counts: `migrate` gives the stones to both weapon sets by their old ids (version 16), then
`fromJson` runs `migrateConsumes`, which brings every id to today's (version 17), and only then is the entry split.
`live_saved_settings.test.ts` beside it loads the storage the live site wrote before the split.

## Moving saved entries between browsers

`ui/features/saved-data-transfer/` exports and imports a saved panel's own entries, a power tool. The text is
`wowsims-saved:v1:` and the compressed entries (`ui/features/saved-data-transfer/model/transfer_text.ts`). Names and
contents come from other people, so `ui/features/saved-data-transfer/model/saved_data_types.ts` checks each entry, and an
import never overwrites a saved one.

The text names its panel's type: `gear`, `talents`, `rotation`, `character`, `consumables`, `buffs` or `encounter`. A
settings group panel also takes a text of the older `settings` type and keeps only its own group's fields of each entry.

## What is gated

`npm run test:snapshots` covers this end to end: for every launched spec it builds `Sim` + `Player`
in node, applies defaults, serializes, and compares byte-for-byte against `golden.json`, then
asserts `fromProto(toProto(x))` is a fixed point. A persistence change that alters the serialized
shape shows up there as a diff — which is the point, so read the diff before regenerating.

Two `Sim` round-tripping quirks will bite you here specifically — the filter-array collapse and the
fact that `Sim.fromProto` mutates its **argument**. They are written up once, under "The snapshot
harness" in `verification.md`; read them before you write a round-trip.
