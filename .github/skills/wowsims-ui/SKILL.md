---
name: wowsims-ui
description: "Work on the wowsims TBC frontend, ui/ (React 19 + TypeScript). Use when touching ui/sim (the Sim/Player/Raid/Encounter facades, the Zustand store in ui/sim/state, the store hooks in ui/sim/hooks, batching, persistence, the IndividualSimSettings envelope), ui/ui-kit, ui/features, ui/app, ui/i18n, ui/specs or ui/generated/proto; when an import trips the oxlint layer rules; the page shell (the Single sim and Upgrades sides, the phone dock, the guided tour, the release info); or when a UI change needs verifying (type-check, lint, vitest, the golden snapshot harness, a dev-server or real-sim smoke); also the power tools setting and what it gates (the run precision line, EP Target ±, the stat sweep, saved data transfer, the batch's Builds mode), the stat sweep and stat weights features, and the versus UI (mob type chips, the stats sheet's versus bonuses, the results' versus tags). Start here, then open the one file under references/ that owns the subject — the routing table is in this file. Batch work is wowsims-bulk-sim and the gem optimizer's model is wowsims-reforge-optimizer; their panels' layout and store wiring stay here."
---

# wowsims-ui

`ui/` is the frontend: TypeScript, built by vite, no server-side rendering. The sim engine is
Go compiled to WASM behind `ui/worker/*`; the UI only ever speaks protobuf to it, so nothing in
`ui/` models combat.

This layout — and this skill — are ported from wowsims/mop's React/Tailwind migration
(wowsims/mop#1579). TBC differs from that source in ways load-bearing enough to change the docs, not
just the paths: 18 spec pages instead of 34 (no death knight, no monk, and TBC collapses several specs
MoP splits, e.g. one `mage/dps` instead of `mage/{arcane,fire,frost}`), no glyphs anywhere in the
proto or the locale set, `en` is the only shipped locale, and talents are classic three-tree/61-point
TBC talents rather than MoP's row-gated trees.

The view layer is **React 19**, and it is now the only dialect. The `tsx-vanilla` runtime that half
of `ui/` used to be written in has been retired: the package is uninstalled, no file carries a
`@jsxImportSource` pragma, and the shim they pointed at is deleted — along with the vanilla
`Component`/`Input` stack and every picker built on it, tippy, and the ui/index.ts entry that
booted the old landing page. Bootstrap and SCSS are gone too, JavaScript and stylesheet both: there
is no `.scss` file anywhere in `ui/`, both HTML entries link a single `ui/styles/style.css`, and
`form-control`/`d-none`/`btn` are retired class names, not classes to reach for. Styling is Tailwind
utilities plus co-located `ui-*` composition classes — see `ui/STYLING.md`.

What the view is built from — reach for the existing thing before writing a new one:
**Base UI** (`@base-ui/react`) for Dialog, Menu, Popover, Tabs and Toast, and also for the Field,
Input, Button and Progress primitives the pickers are built on; **`react-tooltip`** behind
`ui/ui-kit/Tooltip/`; **`@tanstack/react-table`** and **`@tanstack/react-virtual`** for the results
tables, the log runner and `ui/ui-kit/VirtualList/`; **`react-i18next`** — `<Trans>` only where a
locale string carries markup, `i18n.t` everywhere else; and **Zustand**, which is the whole subject
of `references/state.md`.

**Differences from WoWSims Forever's UI**, whose skill this one is kept in step with: there are gems, sockets and a
gem optimizer, talents have no trait definitions, and several classes have one spec page.

**Look in Storybook before writing a component** (`npm run storybook:dev`). Kit components, feature views and app pieces
have stories, and the docs pages under `ui/design-system/` show the tokens and `ui-*` classes. `ui/README.md`,
"Storybook is the component registry", says how to write one.

**Use the kit component that already draws the markup.** Before writing a component, look in `ui/ui-kit/`: a block with
a heading is `ContentBlock`, a bordered box is `Box`, a card is `InfoCard` or `RunCard`, a tag is `Pill` or `Chip`, a tile
or row that is one checkbox is `CheckTile`, a dialog is `Dialog`, a menu is `Menu`. A form control goes through `Field`,
`TextField` or `ChoiceField`, and a list to search through `ComboBox`, `SearchComboBox` or `MultiComboBox`. Pieces that look alike
but work differently, a card that is a button and a tile that is a radio, keep their own markup rather than one
component with an option for each.

**This skill documents everything below the view layer.** Components and co-located CSS are covered by
`ui/STYLING.md`, `ui/README.md` and the layer map below.

## Layer map

Each layer may import only from layers to its left. `ui/sim` and `ui/i18n` are peers: both are
leaves everything above may depend on, and they may depend on each other.

```
generated → worker → {sim, i18n} → ui-kit → features → app → specs → pages
```

| Directory                  | Alias        | What lives there                                                                                                                                                                                                        |
| -------------------------- | ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ui/generated/`            | `@generated` | protobuf-ts output (`proto/**`) and `*_auto_gen.ts`. Tool output — never hand-edit, never lint (`ignorePatterns`)                                                                                                       |
| `ui/worker/`               | `@worker`    | the three worker entries (`local_worker`, `net_worker`, `sim_worker`) plus the Go package that `go:embed`s `highs.wasm`                                                                                                 |
| `ui/sim/`                  | `@sim`       | node-runnable model: the facades, `state/` (Zustand), `player/`, `raid/`, `settings/`, `talents/`, `presets/`, plus the React bindings in `context/` and `hooks/`. DOM-free and browser-global-free, **not** React-free |
| `ui/i18n/`                 | `@i18n`      | LEAF: i18next config, entity/label tables, `localization.ts`                                                                                                                                                            |
| `ui/ui-kit/`               | `@ui-kit`    | sim-agnostic React widgets, one folder per component (`TextField/`, `Dialog/`, `Tooltip/`, …), plus `hooks/` and `utils/` — no `Player`/`Sim` types except through generic params                                       |
| `ui/features/<x>/`         | `@features`  | one folder per capability; `model/` is DOM-free _and_ React-free, `components/` + `hooks/` are React; `inputs/` binds the kit's pickers to the store                                                                    |
| `ui/app/`                  | `@app`       | composition root: `SimHostObject` (`individual_sim_ui.tsx`), `SimApp`/`SimShell`/`SimTabs`/`SimDock`, `header/`, `tabs/`, `landing/`, `spec_entry.tsx`, `browser_env.ts`                                                |
| `ui/specs/<class>/<spec>/` | `@specs`     | spec data — one `spec.ts` per spec, may import everything                                                                                                                                                               |

Not layers, and not in the arrow: `ui/styles/` (Tailwind entry, tokens, the spec themes as CSS
variables — see `ui/STYLING.md`), `ui/design-system/` (the Storybook docs pages), `ui/shared/` (two browser helpers — `pointer.ts` and
`page_boot.ts`; the DOM helpers a component reaches for are `ui/ui-kit/utils/dom.ts`),
`ui/testing/` (alias `@testing`: the render helpers, the sim fakes and fixtures of tests, and the Tailwind class checkers), `ui/types/` (ambient `.d.ts`),
`ui/tracking/` (the analytics shim), and `ui/index.html` / `ui/index_template.html` at the root.
The React entry points are `ui/app/spec_entry.tsx` and `ui/app/landing_entry.tsx`.

The direction is **enforced, not conventional** — `.oxlintrc.json` fails the build on a violation.
Read the exact bans, and the three ways they surprise people, in `references/layers.md` before
arguing with one.

## The page shell

`ui/app/SimShell.tsx` lays a spec page out. The parts to know before touching it:

- **Two sides.** `SimSideSwitch` (`ui/app/SimSide.tsx`) switches between Single sim and Upgrades. The Upgrades side is the
  batch tab, plus the single sim's Settings pane when the Upgrades strip opened it. Every other tab is the single sim's.
  Both sides share one `Tabs.Root` (`ui/app/SimTabs.tsx`). On the Upgrades side `BulkModeTabs` stands in for the tab
  strip. `useSimSide` names the side, `SimSideOnly` unmounts a part on the other one, and `useSideHidden` is for a part
  that stays mounted and hides. A gear planner has no batch tab, so it has no switch.
- **The dock.** Below `lg` (`useWideLayout`) the sidebar is not mounted and `SimDock` (`ui/app/SimDock.tsx`) is: a bar with
  the run's action and readout per side, the tabs under it, and a bottom sheet with the rest of the sidebar. The two never
  mount together, because the run's actions hold their own state; a Simulate button that mounts during a run takes its Stop over.
  `SimSidebarBody` is the content they share. A sidebar entry marked `powerTool` (`ui/app/sidebar_registry.ts`) and the
  precision cog go in the sheet (`SimPowerTools`), as the bar has no room for them.
- **The Upgrades run card** reads the providers of `BulkTabBody`, so the tab body portals it into the element the sidebar
  or the dock registers (`ui/app/UpgradesRunSlot.tsx`).
- **The guided tour** is `ui/features/onboarding/` with its steps in `ui/app/SimOnboarding/sim_tour.ts`. It opens by
  itself once per browser, never on the dev server, and again from the Settings dialog. A step finds its target by test
  id, so a renamed id breaks the step. It ends on the tab and side it started on (`useReturnToSimTab`).
- **The release info** (`ui/app/ReleaseInfo/`) shows the build's commit and each spec's last change to its presets and
  engine. `tools/vite/build_info.mts` reads them from git at build time into `BUILD_INFO`
  (`ui/sim/constants/build_info.ts`). A shallow clone gives the commit and no per-spec dates. `BUILD_COMMIT` names
  another commit than the checkout's.
- **A page left on an older build** (`ui/app/new_build.tsx`) compares its commit with the deployed one's, which the build
  writes to `version.json` at the root of the site (`vite.config.mts`). A page that opens on an older build reloads once.
  A page that is open when a newer one is deployed offers a reload. The dev server has neither.

## Power tools and the run features

**Power tools** is one setting, `ui.showPowerTools` in the store (`ui/sim/state/sim_store.ts`), off by default and
kept in local storage under `SHOW_POWER_TOOLS_STORAGE_KEY` (`Sim.setShowPowerTools` in `ui/sim/sim.ts`). The
Settings dialog toggles it (`ui/app/SettingsDialog/SettingsDialog.tsx`). A component reads it through
`useUiStore('showPowerTools')`. What it gates:

- the run precision cog beside Simulate (`ui/features/results/components/SimPrecisionCog.tsx`): Target ± and its target, or
  a fixed count. Without power tools a run takes the defaults (`Sim.getRunPrecision`), whatever is saved. The batch's
  Drops run has its own cog (`ui/features/components/PrecisionCog/` draws both).
- the stat weights' precision block (`ui/features/stat-weights/components/EpWeightsDialog/EpWeightsDialog.tsx`). EP runs
  to a Target ± by default (`STAT_WEIGHTS_PRECISION_DEFAULTS` in `ui/sim/settings/stat_weight_settings.ts`); with power
  tools the saved precision applies and the progress title reads the widest EP ± against the target.
- the progress readout of a Target ± run (`ui/features/results/components/SimResultsPanel/SimProgress.tsx`): the widest ±
  against the target in place of the iteration count.
- the stat sweep (`ui/features/stat-sweep/`), never on a gear planner.
- saved data export and import (`ui/features/saved-data-transfer/`).
- the batch's Builds mode, Top results and Compare encounters (`wowsims-bulk-sim`). Drops and Combinations are not
  power tools.

A power tool's component returns nothing while the setting is off, and a run reads the defaults; turning the setting
off never rewrites what is saved.

**The stat sweep** sims a stat at steps either side of the current gear and charts each metric
(`ui/features/stat-sweep/model/stat_sweep.ts` for the steps and the CSV, `ui/features/stat-sweep/model/run.ts` for the
run, the history in `ui/sim/cache/stat_sweep_history.ts`). The backend runs one lane per step on the rounds engine
(`StatSweepRule` in `proto/api.proto`, `sim/core/statsweep.go`).

**A weapon's EP** counts three pseudo-stats per hand: DPS, average hit (DPS times speed) and speed
(`getWeaponStatsBySlot` in `ui/sim/proto/equipped_item.ts`). Speed is in seconds for a melee hand and in attacks per
second for the ranged hand.

- A spec that lists all three of a hand in `epPseudoStats` gets them weighed. The average hit and speed rows follow the
  DPS row's include toggle (`exclusionPseudoStat`). Casters, healers and the ferals list none. A druid form swings its
  own weapon.
- The presets give DPS alone. Average hit and speed read 0 there until a calculation writes them, so a weapon counts by
  its DPS.
- The speed row runs the weapon at the far end of its kind's speeds (`weaponSpeedRange` in `sim/core/statweight.go`) at
  the same DPS, with bonus DPS below and above. `solveWeaponSpeedWeights` turns it and the DPS row into the three
  weights.
- The speed row's runs share few rolls with the baseline, so its ± narrows slowly. In Target ± mode the target applies
  per 0.005 seconds or 0.001 attacks per second (`statWeightPointsPerUnit`). A hand's DPS and speed rows leave the run
  together. The DPS row is judged at the weapon's own speed, so the solved DPS weight can show a wider ±.

**The versus UI** shows stats and damage against creature types, which the sim reports per source:

- the gear picker's chips (`ui/features/gear/components/VersusChips/`, state in `ui/features/gear/model/versus_state.ts`):
  on, partial or off against the encounter's targets, and a click toggles the mob type
  (`ui/features/encounter/hooks/useToggleCondition.ts`).
- the stats sheet's versus bonuses
  (`ui/features/character-stats/components/CharacterStats/VersusBonuses.tsx`).
- the results' versus sources and the timeline's versus tag (`ui/features/results/components/VersusSources/`,
  `ui/features/results/components/VersusTag/`), read off the combat log (`ui/sim/proto/combat_log/`).

## Which reference to open

| You are…                                                                                                     | Open                            |
| ------------------------------------------------------------------------------------------------------------ | ------------------------------- |
| moving a file, adding an import that lints, or deciding which directory something belongs in                 | `references/layers.md`          |
| adding a settings field, wiring a picker, or chasing a component that renders stale data or re-renders twice | `references/state.md`           |
| touching saved settings, the URL hash, autosave, or `IndividualSimSettings`                                  | `references/persistence.md`     |
| writing, reviewing or removing a vitest test: where it goes, what it asserts, what gets no case              | `references/testing.md`         |
| about to call a change done, or wondering what CI actually runs                                              | `references/verification.md`    |
| running the sim in a browser, in a fresh worktree, or measuring a perf regression                            | `references/running-locally.md` |
| adding a spec, formatting code, or about to re-litigate a decision that was already made                     | `references/conventions.md`     |
| styling a component, adding state, or locating an element in a test/tool                                     | `ui/STYLING.md`                 |

## The short version of "done"

All from the repo root, all needing `npm ci` first:

```
npm run type-check     # tsc --noEmit over the whole repo, tools/ and .storybook/ included
npm run lint:js        # oxlint on ui/ and .storybook/ with --max-warnings 0 — zero no-restricted-imports allowed
npm run lint:css       # stylelint ui/**/*.css
npm run fmt            # oxfmt . --check — the whole repo, not just ui/
npm run test:unit      # vitest + happy-dom, ui/**/*.test.ts(x)
npm run test:locales   # ajv, assets/locales/** against schemas/**
npm run storybook:build  # storybook build into storybook-static/
```

There is no `test:snapshots` script on this tree — the harness it would run is developer-local, see
`references/verification.md`. That file says what each command actually covers, which of them CI
runs, and which gate catches which class of mistake.

## Working on this tree

The port is finished: ui/core, ui/scss and the eleven per-class spec directories are gone, the
whole repo type-checks, and every gate in `references/verification.md` runs against the layout above.
Two habits survive from the migration because they are about this machine, not about the port:

- **Every diff uses `/usr/bin/diff`.** The bare `diff` here is wrapper-intercepted and has produced a
  false "files are identical" reading — never trust it. The same goes for `grep` and `find`, and
  `rtk` compresses some command output: if a result looks summarised rather than raw, re-run it
  through `rtk proxy` or redirect to a file and read that.
- **Rename detection needs the full `-- ui/` pathspec.** The restructure moved files across
  top-level directories, so a pathspec naming only a source directory filters away every
  destination and reports plain deletions with zero renames — a convincing-looking "this file has no
  ancestor" that is purely an artefact of the query. Compare `master..<branch> -- ui/` when reviewing
  the port's history. Eight files genuinely have no lineage even then — `bulk_tab.tsx`,
  `character_stats.tsx`, `talents_picker.tsx`, `suggest_reforges_action.tsx`, `apl_helpers.tsx`,
  `preset_configuration_picker.tsx`, `individual_sim_ui.tsx` and `encounter.ts` — because they are
  rewrites driven from the TBC original as a behavioural spec, not diff-and-reapply.

## Keeping this skill true

The old version of this file rotted because it described the tree in prose and nothing checked the
prose. Two rules keep that from recurring.

**Point at code, not at copies of code.** Every reference file opens with a _Source of truth_ line
naming the file that defines the behaviour and a command that re-derives the claim. When the two
disagree, the code is right and the reference is a bug — fix it in the same commit as the code
change, the way you would a stale comment.

**Route by kind of change, so nobody has to re-read everything:**

| You changed…                                                                                          | Update                                         |
| ----------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| `.oxlintrc.json`, `tsconfig.json` `paths`, or a top-level `ui/` directory                             | `references/layers.md` and the layer map above |
| `ui/sim/state/sim_store.ts`, `subscriptions.ts`, `batch.ts`, `events.ts`                              | `references/state.md`                          |
| `ui/sim/hooks/*`, `ui/sim/context/SimHostContext.tsx`, `ui/features/inputs/`                          | `references/state.md`                          |
| `ui/sim/state/persistence.ts`, `serialization.ts`, `sim_links.ts`                                     | `references/persistence.md`                    |
| a `package.json` script, `.github/workflows/run_tests.yml`, or the snapshot harness                   | `references/verification.md`                   |
| `vite.config.mts`, `vite.build-workers.mts`, `tools/vite/spec_pages.mts`, the makefile's dist targets | `references/running-locally.md`                |
| `.oxfmtrc.json`, `ui/specs/**` authoring, or a decision recorded as settled                           | `references/conventions.md`                    |
| `ui/styles/*.css`, a `ui-*` class, a class-hook gate, or how elements are located in tests/tools      | `ui/STYLING.md`                                |
| `ui/app/SimShell.tsx`, a side, the dock, the tour or the release info                                 | "The page shell" above                         |
| what `showPowerTools` gates, the stat sweep or stat weights features, a versus component              | "Power tools and the run features" above       |

Then run the path check, which fails on any file this skill names that no longer exists:

```
sh .github/skills/check_paths.sh .github/skills/wowsims-ui
```

There is no change log here any more. It was 73% of this file, it was a worse copy of
`git log`, and by the end it was naming three tools that had been deleted. The narrative is still
in git — `git log --oneline -- .github/skills/wowsims-ui/SKILL.md`, then `git show <rev>:<path>` —
and every claim from it that was still load-bearing was promoted into the reference file that owns
the subject. Facts about how the UI works go in a reference; the record of when they changed stays
in git.
