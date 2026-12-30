---
name: wowsims-bulk-sim
description: 'Use when working on the WoWSims TBC Bulk Sim (the "Batch" tab, the page''s Upgrades side): the local/server, browser WASM and concurrent runs, the BulkSimRequest/BulkSimResult protos, candidate generation with the enchant presets, Drops mode (one new item per candidate, by source: single_change, rank_to_baseline, the regemmed baseline, the per-item cache, Combined gain), Combinations (stored as gear) and Builds modes (bundles of gear set, talents, rotation and settings, run over ticked encounters), the gem pre-pass and stat constraints, the ranking of the candidates (its rule in Go, the session one wasm worker holds, culling, settling the shown rows) and the metric it ranks on, Top results, the meta gem a candidate''s final gems decide, deterministic seeds, IndexedDB caching, tie-group result display, outdated results, Compare encounters, the batch part of a JSON or SIML file, progress, or abort behavior.'
argument-hint: 'Describe the TBC Bulk Sim candidate flow, ranking behavior, cache behavior, or validation task.'
---

# WoWSims TBC Bulk Sim Guide

## Scope

- Candidate generation, then the gem pre-pass, the stat constraint check and the ranking (Forever's), in that order on both paths.
- The three modes: Drops, Combinations and Builds.
- Bulk gem-optimizer pre-pass integration and cache behavior ("reforge" naming is inherited from MoP; TBC has no reforging — the optimizer chooses gems/socket bonuses only).
- Deterministic content-derived seeding and statistical result display.
- Progress, abort semantics, and local vs WASM orchestration.

## Architecture

- Shared messages: `proto/api.proto` (BulkSimRequest, BulkSimResult, BulkGearResult, BulkMetricResult, BulkRankingStepMetrics, ReforgeOptimizeRequest; the session's BulkRankingOpenRequest, BulkRankingDecideRequest, BulkRankingBlock, BulkRankingCloseRequest). BulkRankingStep sends Reforge, then Constraints, then Narrow, then Sort, then Complete; Error ends a failed run. TBC's numbering differs from Forever's (Narrow is 9, Constraints 8, 3 to 5 reserved), so never copy Forever's field numbers.
- Candidate generator, in `sim/core/bulk`: `generator.go` (the combination table), `weapons.go`, `slots.go`, `enchants.go` (the enchant variants), `single_change.go` (Drops' sets), `item_keys.go` and `item_rules.go` (dedupe and equip rules), `candidates.go` (the entry points).
- Core runner: `sim/core/bulk/bulk_sim.go` (runBulkSim: the constraint check, then runBulkRanking on core.RunLanes; a lane's request; the result); the rule: `sim/core/bulk/ranking.go` (its BulkRanking* constants); the session a wasm worker holds: `sim/core/bulk/ranking_session.go`; a row's metrics from its values: `sim/core/bulk/statistics.go`; progress and the estimate: progress.go, estimate.go.
- Local/server optimizer pre-pass wrapper: `sim/web/bulk.go`; endpoint wiring: `sim/web/main.go`.
- Frontend orchestration, content seed, cache partitioning: `ui/sim/sim.ts` (runBulkSim); the batch: `ui/features/bulk/model/run/run.ts` (runBulkBatch and each mode's plan), `ui/features/bulk/model/run/core_sim.ts` and `ui/features/bulk/model/run/metric.ts` (the ranking metric).
- Bulk utilities: `ui/sim/bulk/utils.ts` (dedupeGearSets, rowsBesideBaseline, bulkRankingStepName).
- Results display (tie boxes, ±CI, change icons): `ui/features/bulk/components/BulkResults` + `ui/features/bulk/model/results/tie_chains.ts` + `ui/features/bulk/model/results/row_metrics.ts` + `ui/features/gear/components/GearChangeIcon` (gem markers + Wowhead cover link; no reforge glyph in TBC).
- Modes and Top results: `ui/features/bulk/model/mode.ts` (bulkRunMode, the one gate), `ui/features/bulk/model/run/top_results.ts` (bulkTopResults), `ui/features/bulk/components/BulkModeTabs` (the Upgrades side's tab strip) and `ui/features/bulk/components/BulkSettings` (the run card and the setting groups, one component per mode). `ui/sim/settings/bulk_settings.ts` stores every setting.
- Drops mode, in `ui/features/bulk/model/drops/`: sources.ts (leaf keys, labels, tree, quick picks), items.ts (what is listed and selected), filters.ts and rail.ts (the items dialog), settings.ts (the setters and dropsRequestSettings), request.ts (dropsRequest and its keys), results.ts (cards, orders, dropsStale), combined.ts (Combined gain), cache.ts. The run side is `ui/features/bulk/model/run/drops_request.ts` (sendDropsRequest) and `ui/features/bulk/model/run/baseline.ts` (solveDropsBaseline). Components: DropsSetup, DropsSources, DropsSourcesDialog, DropsItemsCard, DropsItemsDialog, DropsRunCount and DropsResults.
- Enchant presets: `ui/features/enchant-presets/` (the model, the tiles and the dialog).
- Builds mode: `ui/features/bulk/model/builds/` (builds.ts: bulkBundlePlans, bulkBuildPlan, bulkPlanRuns, bulkBuildsCount; bundles.ts; encounters.ts; gear_sets.ts, gear_setups.ts, talents.ts, rotations.ts, settings_entries.ts, saved_refs.ts), the per-encounter merge in `ui/features/bulk/model/results/results.ts` (rankEncounterResults, equipBulkResult) and Compare encounters in `ui/features/bulk/model/results/compare.ts` (compareMatrix). Components: BuildBundles, BulkBundleDialog, BulkBuildsColumns, EncounterList, BulkEncounterResults, BulkCompareDialog.
- Request overrides: BulkSimOverrides in `ui/sim/bulk/types.ts` (encounter, settings, build, baselineGear, topResults), read by Sim.runBulkSim.
- Cache: the IndexedDB storage is `ui/sim/cache/reforge_cache.ts` (ReforgeGearCache; values are plain `equipmentSpec:`-prefixed proto JSON; age-index-ranged prune), and the batch reads and fills it through `ui/sim/bulk/reforge_cache.ts`. The Drops results have a database of their own, `ui/sim/cache/drops_cache.ts`. Keys hash synchronously with hashString from `ui/sim/utils/misc.ts`.
- Browser WASM path: `ui/sim/wasm/bulk_sim/` — index.ts (runConcurrentBulkSim: the pre-passes, then the ranking on runLanes with the session on worker 0), reforge.ts (gem pre-pass), constraints.ts (constraint check), step_progress.ts. Go makes every ranking decision on both paths; TypeScript adds no floats.
- Generated constants (never hand-edit; `make go-to-ts`): `ui/sim/bulk/constants_auto_gen.ts` (slot maps) and `ui/sim/wasm/bulk_sim/constants_auto_gen.ts` (the default top results), emitted by `tools/database/gen_bulksim_constants.ts.go` from the exported consts in `sim/core/bulk`. The block size and the z values come from `ui/sim/wasm/rounds_constants_auto_gen.ts`.

## TBC-Specific Differences From MoP

- No reforging: the optimizer is gem/socket-bonus only; EquippedItem has no reforge field; no reforge glyph anywhere in the UI.
- No Titan's Grip / dual-wield-2H capability; a two-hander never occupies the off-hand.
- The Ranged slot is a real bulk slot that iterates like any non-weapon slot (bulkSimNonWeaponOrder is built by filtering, not slicing).
- No required-set-bonus combination matcher (matchingCombinations == rawCombinations).
- Single locale (en); no fr translation file.

## Differences From Forever's Batch

The ranking, the three modes, the enchant presets, Top results and Compare encounters are Forever's. What TBC keeps apart:

- Gems exist, so every mode runs the gem pre-pass and the stat constraint check before the ranking. Forever has
  neither. The run card's Options (the stat constraints) and Gem settings groups go out with every mode's requests.
- The gear a Drops run compares with is the worn gear with the gems Suggest Gems gives it (below). Forever's is the worn
  gear.
- A gem optimizer request reads no enchant preset. Forever's optimizer can.
- Builds runs the gem pre-pass and the stat constraint check per bundle, in the same order. A request
  sends its gear sets as candidates (never generated: its BulkSettings carry the stat constraints alone, and only with
  candidates), the gem optimizer request from the batch's gem settings, and its gem cache key from the request's own
  talents, bonus stats and settings (getReforgeConfigHash's build, in `ui/sim/state/reforge_request.ts`); the solve
  reads the request's raid.
- Drops' sources and level cutoff are TBC's (§Drops): Heroic dungeons, the Badge of Justice and Sunmote vendors, the
  arena seasons and honor gear, tier tokens, and an item level in place of a required level.
- An item of a limit category excludes every other item of it. TBC's categories state no quantity.
- Drops and Combinations rank under the loaded encounter alone, the one the run card's picker shows. Only Builds runs
  over the ticked encounters.

## Modes and Top Results

- Drops sims each selected item from the selected sources on its own. Combinations, stored as `gear`, crosses the picked
  items and the enchant presets under the current settings, talents and rotation. Builds runs every ticked bundle on
  every ticked encounter.
- The page's Upgrades side is the batch tab. On that side BulkModeTabs takes the place of the single sim's tabs: one tab
  per mode, then Settings, which opens the single sim's Settings pane.
- Drops and Combinations always show. Builds is a power tool (bulkMenuModes). bulkRunMode is the one gate: with power
  tools off a stored Builds runs as Combinations and stays stored. The mode is stored per spec under `bulk-mode.v1` and
  is Drops until set.
- Top results is a power tool too: with it on, the run card of Combinations and Builds holds a Top results field and an
  All box, one value per mode, stored per spec under `bulk-top-results.v1` (BulkTopResults, 0 for All). Combinations
  defaults to BulkSimDefaultTopResults (5) and Builds to All. With power tools off Combinations ranks 5 whatever is
  stored. Drops ranks every candidate.
- The request carries it through BulkSimOverrides.topResults: N goes out as `top_results` N, and 0 sets
  `all_results`. A cap at or above a request's candidates culls nothing; every row and the baseline run until every
  adjacent pair is settled or the cap.
- The Rank by picker shows while more than one metric is offered (offeredRankingMetrics): DPS always, TPS with the
  threat metrics shown, DTPS and TMI for a tank spec with them shown, HPS for a healing spec with the healing metrics
  shown. A stored metric that is not offered ranks as DPS. It goes out as BulkSimOverrides.rankingMetric.
  Combinations and Builds store theirs under `bulk-ranking-metrics.v1`, Drops in its own settings.
- Each mode keeps its own last results (gearResults, dropsResults and buildsResults on the slice, BULK_MODE_FIELDS and
  bulkModeResults). A run writes only those of the mode it started in, and a mode with none has its Results tab
  disabled.

## Enchant Presets

- A preset names enchants per slot. enchantPresetPool turns the checked ones into BulkSettings.enchants on every
  Combinations and Drops request. Finger 1 stands for both rings, and the Main Hand enchants go to both hands. The pool
  is derived, never stored, and sorted, so preset order does not move the seed.
- The generator crosses each slot's pool with the items (`enchants.go`). An item no pooled enchant fits
  carries over the replaced item's enchant where that fits, else none, and keeps its own in an empty slot.
- The presets are stored per spec under `bulk-enchant-presets.v1`. Builds ticks the same presets on its own
  (`bulk-build-enchant-presets.v1`) and pools them per slot on every bundle's gear set (gear_setups.ts). That pick holds
  preset names, so a rename carries it over and a delete drops it.

## Drops

- The request (dropsRequestSettings) is BulkSettings with `single_change`, the selected items, the checked enchant
  presets' pool and the stat constraints. It goes out with rank_to_baseline and always runs to the Drops Target ±, 0.1%
  without power tools, whatever Simulate's precision is.
- single_change (`single_change.go`): each candidate is the worn gear with one new item on. A new item is a selected item
  and random suffix worn in no slot. It takes the gems of the item it replaces, and the slot's enchant pool or
  carry-over. A ring or trinket goes in either slot. For a dual wielder the other one-hander may change hands. A
  two-hander empties the off hand, and under a worn two-hander only another two-hander makes a candidate.
- **The baseline is regemmed first.** solveDropsBaseline asks Suggest Gems for the worn gear's gems under the stat
  constraints, once more without them if none fit, and keeps the worn gems when it fails or the spec has no gem
  optimizer. The results say which (BulkResults.baselineGems). The candidates are made from that gear and then regemmed
  by the pre-pass, so both sides of every gain are gemmed under the same rules. The worn gear itself never changes.
- Drops always sends its candidates, on a native server too (getBulkCandidates on the regemmed baseline), so its
  request carries the stat constraints alone of its settings.
- The seed takes neither the selected items nor their count, so a cached item, a new one and a baseline simmed alone run
  on one seed.
- **What is listed** (dropsSetupFor): the items the level cutoff, the phase, the player's side and the class let through.
  Every raid drop stays, and every drop of a TBC dungeon whose best drop is DROPS_MIN_ILVL (100) or above, normal and
  Heroic apart. Any other source needs an item of that level. A random-suffix item is listed once, with the suffix the
  EP weights rate highest, and only when it drops. The gear picker's filters never reach Drops.
- **Leaf keys**: `drop:<zone>:<npc>`, `heroic:<zone>:<npc>`, `world:<zone>:<npc>` for a drop with no difficulty (a
  world boss), each also as `<kind>:<zone>:other:<name>`, `quest:<zone>`, `crafted:<profession>`, `rep:<faction>`,
  `soldBy:<badge or sunmote>`, `pvp:<arena season>` and `pvp:honor`. The zone tells a raid, not the drop's difficulty.
  Honor gear is one source whatever its season, and level 60 PvP gear has no key. A vendor VENDOR_BY_NPC does not list has no key, so its items are not listed for it. The sources come from
  the database (`wowsims-db-pipeline` §Item sources), never from the UI.
- One blob holds the Drops settings per spec, a BulkDropsSettings under `bulk-drops.v1`: the sources, the excluded item
  ids, the view and orders, Hide downgrades, the dialog's filters, Combined gain, the target and the metric.
- **The cache** keeps one entry per item, so a rerun sims only what no earlier run under the same request simmed. The key
  (dropsCacheKey) is the request on the worn gear, its ids, database, APL uuids and items cleared, with the API version
  and the build's commit, then the item and suffix. An entry also names the baseline its rows were measured against
  (dropsBaselineKey: the gems and how they were found), and a run takes only the entries of its own baseline. It is off
  outside a production build that names its commit (dropsCacheOn). Entries unused for 14 days go, and the oldest past
  50,000.
- **Gains**: every difference and percent reads baselineGap, the paired difference a row carries, never the gap between
  two means, since each row ends at its own count and a cached row pairs with another run's baseline. A percent is of the
  baseline's value (gainPct), in the rows, the cards, the summary, the CSV and Compare alike. An upgrade is a gain the
  paired test tells apart from the baseline.
- **Hide downgrades** (off until set) leaves an item out of the Items view when its listed row is a proven loss in the
  run's metric and a proven gain in none of the other metrics shown (dropsDowngrades). So a tank keeps an item that costs
  DPS and lowers DTPS. An item within its error and the baseline's row stay, and the CSV holds every row.
- **Combined gain** (opt-in) sends one more request after the run: each source card's upgrades worn together, best first,
  leaving out what a slot, a Unique-Equipped item or a limit category conflicts with. The pre-pass gems each set anew.
  A set the stat constraints drop shows no figure.
- **Outdated results** (dropsStale) checks the worn gear, then the selection, the metric and the rest of the request. The
  worn gear may be the gear the run started on or its regemmed baseline, which the note above the results can equip:
  the rows hold for both. The rest is dropsSetupKey, the request's key without its gear. dropsRequestKey, with the gear,
  is the cache's.
- Equip on a Drops row or card stays on the Upgrades side, with a toast that offers the run again. The baseline's Equip has a plain toast, as its gear is what the run was measured against. A Combinations or Builds row opens the Gear tab.

## The Selection in a JSON or SIML File

- The Upgrades box of the JSON and SIML exports (SimSettingCategories.Batch) writes IndividualSimSettings.batch, a
  BulkSelection (`proto/ui.proto`): the selection of the mode the tab shows (Drops' sources and excluded items, or
  Combinations' picks, none for Builds) and every enchant preset with its checked flag. An empty part is left out, as it
  would clear the importer's. `ui/features/bulk/model/selection.ts` reads and applies it.
- An import applies the parts the file holds. Enchant presets merge and never overwrite a local one
  (mergeEnchantPresets). Links and the autosave never carry the batch, and a gear planner page refuses a file that holds
  only that.
- In SIML it is the `batch:` section (`sim/siml/SPEC.md` §5.4).

## Builds Mode and Encounters

- A bundle is one gear set, one talents and one rotation, and one Character, one Consumables and one Buffs & Debuffs
  entry. Each is Current, a preset or a saved entry. The Current bundle (the live setup) heads the list, ticked by
  default. Bundles are stored per spec under `bulk-build-bundles.v2`, the ticked encounters under `bulk-encounters.v1`.
  `v1` held one whole-settings pick, which `splitSavedSettingsOnce` converts on the first load
  (the persistence reference of `wowsims-ui`).
- A bundle sends the live settings with each picked group laid over them (`mergeSettings`), as
  BulkSimOverrides.settings. With all three Current it sends none. The three picks show as one settings label
  (`settingsPartsLabel`): the name they share, else the three joined with " / ".
- applyBulkSettings writes the fields applySavedSettings loads, the spec options included. A Character entry without
  spec options, as every one saved before they were stored, runs with the live ones (`withLiveSpecOptions`).
- The Encounters column lists the current encounter, the spec's preset encounters and the saved ones. A bundle or an
  encounter with the content of an earlier ticked one is disabled as "Same as …" and does not run.
- For a tank the healing model of a preset or saved encounter is part of what it sims. Builds sends it beside the
  encounter (BulkSimOverrides.healingModel), over the live one, as loading the encounter would. A model of zeros is
  filled from that encounter's boss (`getHealingModelFor`). An entry without a model, or with the live one, counts as the
  same encounter, and any other spec's entries compare and run by the encounter alone (`bulkEncounterEntries`).
- bulkBuildPlan groups the bundles with the same talents, rotation and three settings picks. A group splits into one request per
  bonus stats and resolved rotation its setups give (BulkSimOverrides.build). The order is encounter outer, group inner,
  and each encounter's group is one step of the progress dialog.
- A ticked Current bundle's first request is the reference request: it goes out without baselineGear, so its baseline is
  the live gear as worn, never regemmed or checked, the row every bundle ranks against (Combinations' rule). With the gem
  optimizer it sends the live gear again as a candidate, for the pre-pass to regem.
- Every other request sends its first setup as a stand-in baseline (baselineGear) and every setup as a candidate, with
  BulkSimRequest.baseline_from_candidates: after the gems and the constraints, the lowest-index candidate kept is the
  baseline (runBulkSim natively, runConcurrentBulkSim in the browser), so a bundle whose gear set fails a constraint is
  skipped whichever its place, and a request that keeps none ranks nothing. Such a request counts every candidate it
  checks and drops none as the stand-in's copy; of two gear sets the pre-pass regems alike, the lowest index stays
  (dedupeBulkSimCandidates in `sim/web/bulk.go`, dedupeBulkSimReforgeCandidates in the browser).
- bulkRequestCandidates (builds.ts) lists what a request sends, by candidate index; result rows and the baseline name
  their setup by that index (rankEncounterResults), since a regemmed row no longer matches its setup's gear. A row
  carries the pre-pass's gems and its setup's ring enchants. The live gear's regemmed copy names its gear "Current
  Gear, regemmed", apart from the reference row's "Current Gear" (rowGearLabel).
- rankEncounterResults merges an encounter's requests into one list with the batch's top results and sums their
  constraint counts: in Builds the skip note counts gear setups summed over the bundles. Only rows from the reference
  request keep the backend's paired errors and tie groups; the others fall back to the unpaired test. An encounter's
  results are kept only when all its requests finished, and an encounter that ranked nothing (no Current bundle, every
  bundle skipped) shows a warning instead.
- With two or more finished encounters and power tools on, the encounter list offers Compare encounters (compareMatrix):
  each set's gain over the current gear per encounter.
- Equip (equipBulkResult) applies a Builds row's gear, talents, rotation, bonus stats and settings in one batch, and a
  Drops or Combinations row's gear alone.

## Inactive Meta Gems

- The sim cannot tell an inactive meta gem from an active one; the UI flags it (ItemSpec.meta_gem_disabled) before a
  normal sim. A batch decides the flag where a candidate's gear becomes the simmed player's equipment, from its final
  gems after the gem pre-pass, and overwrites any flag already on the spec.
- Natively that is equipBulkSimCandidate in `sim/core/bulk/bulk_sim.go`, used by the per-candidate sim and the constraint
  stats, through core.SetMetaGemDisabledFromGems and the one condition table core.MetaGemConditions
  (`sim/core/meta_gems.go`), which the gem optimizer reads too. In the browser it is bulkSimCandidateEquipment
  (`ui/sim/wasm/bulk_sim/candidate_equipment.ts`), through Gear.hasInactiveMetaGem. The two mirror each other; change
  both.
- The candidate's own spec (cache keys, results, Equip) keeps its gems and flag untouched. So a gear set whose gems
  miss its meta's requirement ranks without the meta's stats, as Equip → Simulate would sim it.

## Determinism and Statistics

- Content-derived seed: describeBulkSimRequest (`ui/sim/sim.ts`) hashes the baseline gear, BulkSettings with the candidate count, and the cache-relevant optimizer config into simOptions.randomSeed (utils hashString; per-part digests combined). Same setup → bit-identical results; any change → fresh sample. Under single_change neither the items nor the candidate count is hashed. An explicit fixed RNG seed takes precedence; lastUsedRngSeed is updated to the seed actually used.
- Lanes: lane 0 is the baseline, lane i the i-th surviving candidate. Every lane runs blocks of BulkRankingBlockIterations (rounds.BlockIterations) at the same seeds and keeps its per-iteration values of the ranked metric, so comparisons are paired differences over the iterations both lanes ran, far tighter than a row's own stdev.
- Narrow step: while candidates outside the shown rows (`top_results`, BulkSimDefaultTopResults without one, every candidate with `all_results`) run, each round culls those that cannot reach the cutoff (the last shown row): a threshold drop from BulkRankingMinCompareIterations, duplicate and tie drops from BulkRankingResultFloorIterations, and a ceiling on the field.
- Sort step: the shown rows and the baseline run on together until every adjacent pair is settled (past BulkRankingSettleZ paired standard errors, or measured to the tie margin) and each meets the request's precision rule (its Target ±, or at least its fixed count), or the cap (BulkRankingMaxIterations, 40,000, lowered with many rows to stay within BulkRankingMaxValues). A fixed count is therefore a minimum per row. validateBulkSimFinish refuses a target of 0 or below, NaN, or neither a precision nor a count, natively before candidate generation and in the browser before the gem pre-pass.
- rank_to_baseline (Drops and its Combined gain; decideToBaseline) ranks every candidate against the baseline alone: no narrow step, and from BulkRankingResultFloorIterations a candidate leaves once its pair with the baseline is settled. Each row ends at its own count, and the baseline runs on until none is live and it meets the request's finish. Its estimate is estimateRankToBaselineIterations on both sides.
- ranking_metric picks what a lane keeps: the raid's DPS, or the first player's HPS, TPS, DTPS or TMI. DTPS and TMI rank the lowest mean first (lowerFirst; metricLead in the UI).
- The other four metrics never decide anything. Each lane folds them as they come (foldOthers): one sum of the values and one of the differences to the baseline's block of the same round. Their values are not kept, so the caps count the ranked metric alone. Every row and the baseline carry them as other_metrics, at the ± the row's iterations give.
- Shipped per top result: paired_error_to_baseline (0 where the pair has no spread), paired_diff_to_baseline (the mean per-iteration difference over those iterations) and tie_group, counted from 1: a row joins the current group while its paired difference to the group's first row is not past BulkRankingSettleZ (pastSettleZ). The values stay in Go; a row's metrics are built from them.
- FE display: buildTieChains (`ui/features/bulk/model/results/tie_chains.ts`) boxes rows by tie group, each against the box's first row (unpaired zTest fallback for rows without one); each row shows a ±95% CI (stDevToConf95, the unpaired per-row error, a different quantity from the grouping test). The results UI reads each row's own aggregatorData.n.
- A Combinations or Drops row lists the metrics the run did not rank on under its value (BulkOtherMetrics): those Rank by offers, DPS only while the damage metrics are shown (otherMetricsOf). otherRowMetrics reads each through bulkRowMetrics with the metric's own paired difference and error. A metric the baseline reads 0 in has no line, and Builds rows list none (useOtherMetrics). The CSV has four columns per listed metric.
- rounds.Z95 (`sim/core/rounds/rule.go`) is the single significance threshold. The tie boxes' paired test reads the generated ROUND_Z95 (`ui/sim/wasm/rounds_constants_auto_gen.ts`); zTest and stDevToConf95 in `ui/sim/utils/math.ts` use their own Z_95, which must stay equal to it.
- The estimate (estimateBulkSimIterations in estimate.go) gates Simulate, is the progress bar's first total and the iteration-limit warning's count. Progress shows iterations and the ± (ProgressMetrics.precision_error, settled_pairs/total_pairs) instead of gear-set counts.

## Core Invariants

- Baseline gear source is base_request.raid.parties[0].players[0].equipment. BulkSimOverrides.baselineGear stands in for the live gear there (Drops, and Builds past its reference request).
- Candidate identity remains stable through BulkGearCandidate.index.
- With reforge_request enabled:
    - Cache hits go to optimized_candidates.
    - Work-to-optimize goes to candidates.
- Before the ranking opens:
    - Merge cache hits with newly optimized candidates.
    - Clear request.ReforgeRequest.
- Dedup for sim input must exclude baseline-equivalent gear and duplicate optimized gear.
- Keep full optimized candidate outputs for cache writing so every input key can be persisted.
- Spec lookup goes through core.PlayerProtoToSpecSafe; eligible-slot logic through core.EligibleSlotsForItem (single source, shared with item swap); entry-point validation via newGeneratorFromRequest.

## Stat Constraints

- BulkSettings.stat_constraints (Stat or PseudoStat, op, value) restrict which candidates are simmed; the picker is `ui/features/bulk/components/BulkStatConstraints` and pure evaluation lives in `ui/sim/bulk/stat_constraints.ts`.
- They are rows of the gem optimizer's model: ReforgeOptimizeRequest.stat_constraints (set by sim.ts, so the solver and the reforge cache key read the same copy; `sim/web/bulk.go` and `ui/sim/wasm/bulk_sim/reforge.ts` fall back to BulkSettings only for a request that set none. The cache key covers every one of them, including those that cannot become rows: such a constraint still decides whether a solve is infeasible, and so whether a candidate keeps its own gems; see cacheRelevantReforgeRequest) become gap-to-base bounds in `sim/core/reforge_optimizer/stat_constraints.go`. A stat no variable moves is decided on the base stats. An infeasible model (blamed on the constraints only when the model without their rows is feasible) sets ReforgeOptimizeResult.infeasible_stat_constraints; the pre-pass then keeps the candidate's own gear, as for any failed solve, without logging it.
- The gate stays the final stats: `sim/core/bulk/constraints.go` and `ui/sim/wasm/bulk_sim/constraints.ts` run ComputeStats on every remaining candidate after the pre-pass (progress step BulkRankingStepConstraints) and drop failures, so optimizer-off runs and cache-restored gear are covered; the ranking then ranks the survivors alone. BulkSimResult.skipped_by_constraints counts the candidates it drops, out of checked_by_constraints it examined, both leaving out every gear set in the baseline's items whatever its gems (bulkSimConstraintCounts; getGearIdentityKey in the browser). The gem pre-pass keeps the equipped combination only when it can regem it within the constraints and otherwise drops it as the baseline, so counting it would move the total with the constraint's value. Duplicates are removed before the check, so this is not the combination count; the tab shows both above the results. Every result, an aborted or failed one too, carries both counts once the check ran, and the optimized candidates.
- A constraint compares the number the stats sheet shows: `BulkStatConstraintValue` in `sim/core/stats/stat_constraint.go`, mirrored by `constraintStatValue` in `ui/sim/bulk/stat_constraints.ts`. Expertise leaves out a weapon racial's points, block value takes its multiplier and a school's damage adds spell damage. Caps go on reading the raw stat, the racial included.
- Constraint rows have their own keys (`StatConstraint_<stat>`, holding what each variable moves the compared number by), so a cap on the same stat still adds its refinement row and zeroes the stat's value past the cap, and a soft cap does not overwrite the constraint.

## Settings Boundaries

- BulkSettings controls bulk-tab constraints.
- ReforgeSettings controls Suggest Gems constraints.
- Never merge or alias these domains in request shaping or serialization.

## Local/Server Optimizer Flow

- Candidate generation runs for Combinations alone, unless the request is fully cache-restored. A Drops or Builds request brings its candidates.
- Optimizer progress emits BulkRankingStepReforge, then the constraint check BulkRankingStepConstraints, then the ranking's Narrow and Sort.
- Per-candidate optimizer failure falls back to original candidate gear.
- Abort returns partial optimized candidates that already completed.

## Frontend/WASM Flow

- WASM optimizer path is frontend-orchestrated with per-gear optimizer calls.
- Cache entries store optimized output gear; cache key is input-identity hash (sync, from utils hashString).
- Incremental cache writes are batched (setGearMany); the final write only covers keys not already written incrementally.
- The ranking runs on runLanes: one raidSimAsync per block of a lane, and per round one bulkRankingDecide to the session on worker 0 (bulkRankingOpen first, bulkRankingClose in a finally). A block carries the ranked metric as doubles and the other four as one `bytes` field of little-endian doubles, which the page encodes faster. Each lane's request is built per block by laneRequestOf, its weapon stones adjusted from the base character's, never from another lane's.
- Results tab: changed items render the shared gear-change icon (gem markers + Wowhead cover link) instead of a border; a slot-change renders the item plainly. Rows in the baseline's gear are dropped (rowsBesideBaseline): by item identity without the gem optimizer, by full gear with it, since the equipped items with better gems are a real row. Starting a new run returns to the Setup tab.

## Candidate Counting and Filtering

- rawCombinations is the mixed-radix candidate index space.
- combinations is the filtered runnable count.
- User-visible progress/counts should reflect filtered candidate totals.

## Performance Guardrails

- Avoid per-candidate allocations in hot loops.
- Prefer preallocated imperative loops in candidate/cache helpers.
- Keep optimizer candidate-cache lookup path read-friendly and hash reuse-aware.
- Progress emission is throttled (BulkSimProgressThrottle Go-side for the pre-passes, the rounds runner's 100 ms for the ranking, step_progress.ts in the browser).
- A lane's request is built when its block runs (RunLanesOptions.LaneRequest, laneRequestOf), so no request is held per candidate.

## Logging Expectations

- Candidate generation logs started and completed with duration and counts.
- The optimizer pre-pass logs one started event and one completion summary.
- The ranking logs one summary (formatBulkRankingSummary); its step_metrics hold a Narrow entry when candidates outside the shown rows ran and a Sort entry when the shown rows ran alone, with the Target ± met and the widest observed ±.

## Validation Commands

```bash
make proto      # after a proto change
make go-to-ts   # after changing an exported constant or slot map in sim/core/bulk
npm run type-check
go test -tags with_db -count=1 ./sim/core/bulk ./sim/web
npx vitest run ui/features/bulk ui/features/enchant-presets ui/sim/bulk ui/sim/cache ui/sim/wasm/bulk_sim ui/sim/sim.test.ts
```

For optimizer-integration changes:

```bash
go test -tags with_db -count=1 ./sim/core/reforge_optimizer ./sim/web
```

Reproducibility check: run the same BulkSimRequest twice through BulkSimAsync with the same seed — results must be bit-identical.

## Fast Search Aids

```bash
rg -n "BulkSimReforge|reforge_request|optimized_candidates|BulkRankingStep" proto sim ui
rg -n "bulkSimAsync|/bulkSimAsync|bulkRanking(Open|Decide|Close)" sim ui
rg -n "singleChange|single_change|rankToBaseline|rank_to_baseline|solveDropsBaseline|dropsSetupKey|dropsCacheKey" sim ui
rg -n "pairedErrorToBaseline|pairedDiffToBaseline|tieGroup|pastSettleZ|ROUND_Z95|Z_95" sim ui
```

## Common Pitfalls

- Conflating BulkSettings and ReforgeSettings.
- Reading a Drops gain off two rows' averages instead of baselineGap.
- Porting MoP-only assumptions directly into TBC request/proto shapes (reforging, Titan's Grip, required set bonuses, fr locale).
- Writing cache metadata without optimized gear payload.
- Dropping partial optimized candidates on abort paths.
