# State: one Zustand store per page

**Source of truth:** `ui/sim/state/sim_store.ts` for the shape, `ui/sim/state/subscriptions.ts` for
the read side, `ui/sim/state/batch.ts` for gating. `ui/sim/state/README.md` is the long-form
companion and has the add-a-field recipe — it predates the `runs` slice, so read the slice list from
the code:

```
sed -n '/^export interface SimState {/,/^}/p' ui/sim/state/sim_store.ts
```

There is exactly one store per page: `Sim.store`, built by `createSimStore()` and wrapped in
`subscribeWithSelector`. It is UI-free _and_ browser-free (see the `no-restricted-globals` ban in
`layers.md`), which is what lets the developer-local tools/state-snapshots harness construct the whole model in node.

## Slices and who owns them

| Slice                   | Owner facade                       | Contents                                                                                            |
| ----------------------- | ---------------------------------- | --------------------------------------------------------------------------------------------------- |
| `ui`                    | `Sim`                              | show\* flags, language, `wasmConcurrency` — presentation                                            |
| `sim`                   | `Sim`                              | iterations, phase, faction, `fixedRngSeed`, filters, `lastUsedRngSeed(+version)`, `metadataVersion` |
| `encounter`             | `Encounter`                        | duration, execute proportions, `targets` (replace-on-write)                                         |
| `raid`                  | `Raid` / `Party`                   | buffs, debuffs, tanks, targetDummies, numActiveParties, `partyBuffs[5]`, `composition[5][5]`        |
| `players[storeKey]`     | `Player` / `ItemSwapSettings`      | the values, as `PlayerSlice`, plus a per-field version counter `v` keyed by `PLAYER_FIELDS`         |
| `reforge[storeKey]`     | `ReforgeSettings`                  | reforge-optimizer settings (`REFORGE_FIELDS`) + counters                                            |
| `statWeights[storeKey]` | `StatWeightActionSettings`         | excluded stats, EP precision + counter                                                              |
| `statSweep[storeKey]`   | `StatSweepSettings`                | the stat sweep's stats, range, step, plotted metric and precision + counter                         |
| `bulk[storeKey]`        | `ui/sim/settings/bulk_settings.ts` | the settings, picks and last results of the three batch modes, plus `v: { settings, items }`        |
| `runs`                  | `SimRuns` (`ui/sim/sim_runs.ts`)   | `{ isRunning, isAborting }` per `SimRunKind` — one _user-visible operation_, not one worker request |

`runs` is keyed by `SimRunKind` (`individual-sim`, `bulk-sim`, `stat-weights`, `stat-sweep`,
`reforge-optimize`) and written only through `patchRun`. A bulk-sim run issues many worker requests
(the gem pre-pass, then blocks of the ranking — see the `wowsims-bulk-sim` skill) under one progress
bar and one stop button; that is why the unit is the operation, not the worker request.

Class-side by design, deliberately not in the store: the Party↔Player object graph (composition in
the store is the notification source, the objects stay on the classes), `aplRotation` (tracked by
the `rotation` counter), caches, and server-derived metadata objects.

## The write path

A facade setter is `setX(value)`. It guards equality, then writes ONCE:

- `patchSlice(store, 'sim', patch)` — the unkeyed slices
- `patchKeyed(store, 'players', key, patch, bumps)` — the per-entity slices, with `seedKeyed` /
  `deleteKeyed` for lifetime
- `patchRun(store, kind, patch)` — the `runs` slice

One logical change is one `setState`: the value and its counter bump go in the same write, so a
subscriber sees it once. Values that must notify even when the new value compares equal
(`epWeights`, `epRatios`, `currentStats`, `rotation`, `itemSwap`, `lastUsedRngSeed`, the reforge and
stat-weight counters) bump a version counter instead of relying on reference identity. Never
content-hash to force a notification.

Features are lint-banned from importing the four writers directly — go through a facade.

## The read path

Subscribe through `ui/sim/state/subscriptions.ts`, never by hand:

- field level: `subscribePlayerField(player, 'gear')`, `subscribeSimField`, `subscribeUiField`,
  `subscribeEncounterField`, `subscribeRaidField`, `subscribePartyBuffs`, `subscribeReforgeField`,
  `subscribePlayerReforgeField`, `subscribePlayerStatWeightsField`, `subscribeBulkField`,
  `subscribeUnitMetadata`, `subscribeRunState(sim, kind)`
- aggregate level: `subscribePlayerChange`, `subscribePartyChange`, `subscribeRaidChange`,
  `subscribeEncounterChange`, `subscribeSimSettingsChange`, `subscribeSimChange`,
  `subscribeReforgeChange`, `subscribeStatWeightsChange`, `subscribeBulkChange`,
  `subscribeStatsInputs`
- `subscribeAll([...])` folds several selector sources into ONE tuple selector, so a write or batch
  touching all of them notifies exactly once. Prefer it over a hand-written combined selector;
  only non-selector sources fall back to one fire per source.

Everything above is **batch-gated** through `subscribeGated` (`ui/sim/state/batch.ts`): inside
`batch(() => …)` a subscriber is deferred and fires once at the end with final state. `batch()`
replaced `freezeAllAndDo` and logs errors the same way. `TypedEvent` is gone.

Aggregates deliberately exclude server-derived state: `PLAYER_CHANGE_FIELDS` drops `currentStats`
and `simSettingsKey` drops the rng seed and metadata counters. Including them makes stat
recomputation re-trigger itself — a self-sustaining loop that looks like a perf bug.

## Reading the store from React

Four kinds of read. Picking the wrong one is the most common defect in this codebase — see the last
section of this file. In order of preference:

**`usePlayerStore('gear')`** (`ui/sim/hooks/usePlayerStore.ts`) for one player field. It is typed on
`keyof Omit<PlayerSlice, 'v'>`, deliberately **not** on `PlayerField`. `PlayerSlice` holds the real
values as stable references, and `patchKeyed` replaces one only on a real change, so Zustand's own
identity check is the entire subscription: no counter, no snapshot cache, no read callback.
`PlayerField` is the version-_counter_ list (`PLAYER_FIELDS`) and is a **different set** in both
directions — it carries `rotation`, `itemSwap` and `epRefStat`, which have no value in the slice at
all, and it omits the six slice values the last two stand for (`itemSwap*`, `*RefStat`). Reach for
the one that matches what you want: a value, or a notification. The hook reads its player from
`usePlayer()`, and there is exactly one — there is no raid sim UI, so "which player" is never a
question a component has to answer.

**A named store field on an `InputConfig`.** `InputConfig` (`ui/features/inputs/input.ts`) takes
`storeField`, resolved by `ui/sim/hooks/useStoreField.ts` against the host from context. A
`StoreField` is either a bare player field or a scoped one — `sim:` `ui:` `encounter:` `raid:`
`reforge:` `bulk:` `statWeights:` — and an array of them folds into one `subscribeAll`, so several
fields still notify once. The `StoreBinding` type requires one of `storeField` / `storeSubscribe`,
and `storeSubscribe` wins where a config carries both. Prefer naming the field: it is data rather
than a closure, it is greppable, and it cannot capture the wrong object.

`StoreField` also has two aggregates, `'player:*'` and `'encounter:*'`, which watch a whole slice.
**They are a last resort** — each one is a component re-rendering on writes it does not read. There
are five uses today; that number should fall and never rise:

```
/usr/bin/grep -rn "player:\*\|encounter:\*" --include=*.ts --include=*.tsx ui/ | /usr/bin/grep -v useStoreField.ts
```

**`useStoreSubscribe(source, read)`** (`ui/sim/hooks/useStoreSubscribe.ts`) for a source that is not
a field: an APL per-row source, a facade that owns its own `.subscribe`, an aggregate. It caches the
snapshot and invalidates on notification, because `useSyncExternalStore` reports a fresh object from
`getSnapshot` as _"The result of getSnapshot should be cached to avoid an infinite loop"_ and most
model getters here return one. Its before-init form is
`useReadyStoreSubscribe(source, read, ready)`, and the shape is the point: `ready` is folded into the
**subscription's identity**, not only into the read. `getSnapshot` runs on the first render, long
before a `useSimReady` gate can flip, so gating the read alone caches a `null` that nothing ever
invalidates.

**Not a subscription at all.** `useSpecConfig()` and `useSpecPresets()`
(`ui/sim/context/SimHostContext.tsx`) are plain context reads: the spec declaration is built once in
the `SimHostObject` constructor and never replaced, so they re-render nothing, by design. That makes
them the wrong tool for anything reactive — a value read through one is correct on mount and stale
afterwards. `useSimHost()` / `usePlayer()` / `useSim()` are the same kind of read.
`useOptionalSimHost()` is the nullable variant, for a hook that needs the host on only some paths
and still has to run unconditionally.

Composite hooks, so nobody rebuilds one: `useIsBlacksmithing()` (`ui/sim/hooks/`, both profession
fields), `useTalents()` (`ui/features/talents/hooks/useTalents.ts`), and `useAplRotation(select)` —
the rotation is the one player field with no value in the store, so that hook keys a `useMemo` on the
`rotation` counter and reads `player.aplRotation` through it.

## Bindings: `useInput`, hide/restore, kept selections, text fields, lists

`ui/features/inputs/` is the one place a kit picker meets the store. An `InputConfig` (`ui/features/inputs/input.ts`)
goes to a `Connected*` adapter (`ui/features/inputs/components/`), which calls `useInput`
(`ui/features/inputs/hooks/useInput.ts`) and hands the kit picker plain `value` / `onChange`. A config names its source
with `storeField` (preferred, resolved by `useStoreField`) or `storeSubscribe`. The `StoreBinding` type requires one,
and `storeSubscribe` wins when both are set. Omit both for an input its parent re-syncs (the nested APL pickers) or a
UI-local toggle. `useInput` then notifies itself after `setValue`.

**Adding an input.** Pick the adapter by the value: `ConnectedBooleanPicker`, `ConnectedChoiceField`,
`ConnectedNumberField` / `ConnectedStringField` / `ConnectedNumberListField` (`ConnectedTextField/`),
`ConnectedIconPicker`, `ConnectedIconEnumPicker`. Their config types come from `ui/features/inputs/configs.ts`. The two
icon adapters draw the consumables alone. Every other icon input is a row of
`ui/features/settings/components/OptionRows/`: `ToggleRow` for one that is on or off, counts or has levels, `ChoiceRow`
for one with several choices, and `GroupRow` for buffs of which the sim applies only the strongest. A spec's settings inputs are built with `input_helpers.ts` and `icon_inputs.ts` and
drawn by `ConnectedInput`. When the caller already holds the value (`useState`, a hook read), use the plain kit field
with `value` and `onChange`: a `getValue` is re-read on a notification, not on a render.

`useInput` returns `{ value, setValue, hidden, disabled, revision }`. `revision` increments on every notification,
including ones that leave the value unchanged, so it is not a change counter. Its reader is `useHideZeroRestore`
(`ui/features/inputs/hooks/useHideZeroRestore.ts`). The hook uses it to tell a real notification from construction and
a StrictMode replay, before it zeroes a hidden input or restores a shown one. The stored value comes back only onto a
source that still reads as zeroed, so a value set while hidden (a loaded build) is kept. `useIconField` and
`useIconEnumField` (same folder) call it for the rows, and `ConnectedIconPicker` and `ConnectedIconEnumPicker` for the
consumables. An icon-enum config with `keepWhenHidden: true` is left alone while hidden. A component that reads several
fields in its render body, such as a picker's `showWhen`, calls `useRedrawOn([...])` (`ui/sim/hooks/useRedrawOn.ts`),
which renders it again on every notification of those fields.

**Values that change with the model.** An icon-enum config's `values` may be an array or `(obj) => Array`
(`iconEnumValues` in `ui/features/inputs/icon_input_values.ts`).

**Choice options that change.** A Base UI select writes the option it mounted with back when its list gets shorter
than the picked position. `ChoiceField` drops that write, so a field whose options depend on the model needs no `key`.

**Kept and overwritten selections.** A config may implement `KeptInput.keptBy(obj, value)`: true while a filter hides
a selection that stays offered because it is selected (`ui/features/settings/model/consumables.ts` and
`stat_options.ts`). The swatch then dims and explains why. `OverwrittenInput.overwritten` badges a selection another
one overwrites.

**Text fields.** `TextField` (`ui/ui-kit/TextField/TextField.tsx`) holds an uncommitted edit in `useDraft`
(`ui/ui-kit/hooks/useDraft.ts`), keyed on the formatted display string, so a same-value write keeps a mid-edit draft.
The connected text fields commit through `useCommitChange` on the native `change` event (blur after an edit, or Enter),
so typing writes nothing to the store until the edit is committed. `SearchField` commits per keystroke or when typing
pauses, and `ChoiceField` on selection.

**Lists.** `useListItems` (`ui/features/inputs/hooks/useListItems.ts`) binds an array field. `create`, `append`,
`remove`, `copy`, `move` and each row's `itemConfig` write one fresh array through `config.setValue`. Rows find their
item by key (`ui/features/inputs/list_ids.ts`), so a row keeps its item through a reorder and through a source that
returns clones. The caller renders the array on the kit `Tree` (`ui/ui-kit/Tree/`) and wires `move` to
`sortable.onMove`.

## The dominant defect: reading state you did not subscribe to

Every other bug class here is rarer than this one. A component subscribes to the fields it obviously
uses, then calls a facade method that reads a field it did not name, and the render is correct on
mount and silently stale afterwards. There is no error, no warning and no failing test; the value is
simply the one it had when the component last re-rendered for some other reason.

A shape worth checking for on sight, because it has bitten this exact architecture before: a
component calling `player.isBlacksmithing()` — which decides whether an item's extra Blacksmithing
socket counts — while subscribing only to `gear`, so toggling the profession leaves gem totals and
the favourite-gem socket colour stale until the next gear edit; or a component reading
`player.hasProfession(...)` inside a `useMemo(…, [player, item])` with no profession subscription
anywhere in the file, so a bulk-sim gear-change tooltip keeps whichever socket count was current
when it mounted. The fix in both cases is `useIsBlacksmithing()`, which selects `profession1` and
`profession2` directly. What surfaces this class of bug is naming the fields at the subscription
site: an aggregate, or a hand-built `storeSubscribe`, hides the read set, and `storeField` puts it
in one greppable place. That is the practical argument for the preference order above.

**No lint can find these.** The read is a method call on a facade, so the dependency is only visible
by following `player.isBlacksmithing()` into `ui/sim/player/player.ts` and seeing which slice fields
it touches. When you add a facade call to a component, audit what that method reads, not what the
component names.

**And `react-hooks/exhaustive-deps` reports the inverse case backwards.** This architecture has
already hit one case where `ui/features/gear/components/SelectorModal/ItemList.tsx`'s
`itemsToDisplay` memo listed `filters` in its dependency array while its body never named it
directly — it read as a stray entry to delete. It was load-bearing: the body called
`player.filterItemData(…)`, and that method reaches `sim.getFilters()` internally. Deleting the
entry on a lint's word left the memo's correctness resting on another dependency happening to close
over `filters` too — an accident of the code, not the reason the entry was there. Check for the same
shape once `SelectorModal/ItemList.tsx` exists here: treat a dependency a lint calls unnecessary the
same way you treat a missing one — go read the callee, don't trust the lint's diff.

## State vs events — the rule that gets got wrong

- A **value in the store changed** → a store subscription. Class-side values (`aplRotation`, item
  swap, rng seed, reforge / stat-weight settings) are tracked by version counters in their slice;
  bump the counter where the old emitter fired.
- **Something happened** (a sim result, a crash, a reference set or swapped, progress, "filters
  changed") → `Emitter<T>` from `ui/sim/state/events.ts`. `on` returns an unsubscribe function,
  `emit` fires synchronously. No batching, no dedup. **Never put these in the store.**

`Emitter.on` is an arrow property, so `storeSubscribe: () => this.changeEmitter.on` is valid.

## Writes that need a specific shape

**Rotation.** `player.modifyAplRotation(r => …)` is sugar for "mutate, then
`player.touchRotation()`". The APL pickers hold references _into_ the rotation tree, so they
mutate in place and call `touchRotation` themselves — either form is fine, but a missed
`touchRotation` is silently stale, with no error anywhere.

**Targets.** `encounter.modifyTarget(i, draft => …)`. Mutate **only the draft**: targets are
replace-on-write, so re-reading state inside the closure hands you a stale object and your edit
disappears.

**Lists.** Write a list through `useListItems` (below), which never mutates the array it read.

## Adding a field

1. Add it to the slice with its default in `sim_store.ts`. Player fields must also be appended to
   `PLAYER_FIELDS` (the version counters are derived from that list), reforge fields to
   `REFORGE_FIELDS`.
2. Facade getter reads the store; setter keeps the old equality guard and writes via `patchSlice` /
   `patchKeyed`. If the old code notified unconditionally, pass the field in `bumps`.
3. Consumers read it through `usePlayerStore('<field>')` where it is a player field, or by naming it
   as an `InputConfig.storeField` — see "Reading the store from React". A non-React consumer calls
   the matching `subscribe*` helper and keeps the returned unsubscribe.
4. `npm run test:snapshots` — the store contract test runs first and asserts the notification
   contract, so a field that notifies twice fails there rather than in the browser.

## Player lifetime

`Player.dispose()` unsubscribes its store reactions and drops its `players` / `reforge` /
`statWeights` / `bulk` slices on the next tick. The discard rule: `Party.setPlayer` disposes a
_displaced_ player on the next microtask if it still has no party — moves and swaps re-place the
instance within the same task and are never disposed, and removals (`setPlayer(…, null)`) never
dispose. Explicit `dispose()` remains for `Party.fromProto` spec changes and import temporaries.
