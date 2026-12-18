---
name: wowsims-bulk-sim
description: 'Use when working on WoWSims TBC Bulk Sim: local/server bulk sim, browser WASM concurrent bulk sim, BulkSimRequest/BulkSimResult protos, candidate generation, the gem pre-pass and stat constraints, the ranking of the candidates (its rule in Go, the session one wasm worker holds, culling, settling the shown rows), deterministic seeds, IndexedDB gem-optimizer caching, tie-group result display, progress, or abort behavior.'
argument-hint: 'Describe the TBC Bulk Sim candidate flow, ranking behavior, cache behavior, or validation task.'
---

# WoWSims TBC Bulk Sim Guide

## Scope

- Bulk candidate generation, then the gem pre-pass, the stat constraint check and the ranking (Forever's, #1294), in that order on both paths.
- Bulk gem-optimizer pre-pass integration and cache behavior ("reforge" naming is inherited from MoP; TBC has no reforging — the optimizer chooses gems/socket bonuses only).
- Deterministic content-derived seeding and statistical result display.
- Progress, abort semantics, and local vs WASM orchestration.

## Architecture

- Shared messages: proto/api.proto (BulkSimRequest, BulkSimResult, BulkGearResult, BulkRankingStepMetrics, ReforgeOptimizeRequest; the session's BulkRankingOpenRequest, BulkRankingDecideRequest, BulkRankingBlock, BulkRankingCloseRequest). BulkRankingStep sends Reforge, then Constraints, then Narrow, then Sort, then Complete; Error ends a failed run. TBC's numbering differs from Forever's (Narrow is 9, Constraints 8, 3 to 5 reserved), so never copy Forever's field numbers.
- Core runner: sim/core/bulk/bulk_sim.go (runBulkSim: the constraint check, then runBulkRanking on core.RunLanes; a lane's request; the result); the rule: sim/core/bulk/ranking.go (its BulkRanking* constants); the session a wasm worker holds: sim/core/bulk/ranking_session.go; a row's metrics from its values: sim/core/bulk/statistics.go; progress and the estimate: progress.go, estimate.go.
- Local/server optimizer pre-pass wrapper: sim/web/bulk.go; endpoint wiring: sim/web/main.go.
- Frontend orchestration, content seed, cache partitioning: ui/sim/sim.ts (runBulkSim); the batch: ui/features/bulk/model/run.ts (runBulkBatch) and core_sim.ts.
- Bulk utilities: ui/sim/bulk/utils.ts (dedupeGearSets, rowsBesideBaseline, bulkRankingStepName).
- Results display (tie boxes, ±CI, change icons): ui/features/bulk/components/BulkResults + ui/features/bulk/model/tie_chains.ts + ui/features/gear/components/GearChangeIcon (gem markers + Wowhead cover link; no reforge glyph in TBC).
- Generic cache storage: ui/sim/bulk/reforge_cache.ts (sync hashString from ui/sim/utils/misc.ts; values are plain `equipmentSpec:`-prefixed proto JSON; age-index-ranged prune).
- Browser WASM path: ui/sim/wasm/bulk_sim/ — index.ts (runConcurrentBulkSim: the pre-passes, then the ranking on runLanes with the session on worker 0), reforge.ts (gem pre-pass), constraints.ts (constraint check), step_progress.ts. Go makes every ranking decision on both paths; TypeScript adds no floats.
- Generated constants (never hand-edit; `make go-to-ts`): ui/sim/bulk/constants_auto_gen.ts (slot maps) and ui/sim/wasm/bulk_sim/constants_auto_gen.ts (the default top results), emitted by tools/database/gen_bulksim_constants.ts.go from the exported consts in sim/core/bulk. The block size and the z values come from ui/sim/wasm/rounds_constants_auto_gen.ts.

## TBC-Specific Differences From MoP

- No reforging: the optimizer is gem/socket-bonus only; EquippedItem has no reforge field; no reforge glyph anywhere in the UI.
- No Titan's Grip / dual-wield-2H capability; a two-hander never occupies the off-hand.
- The Ranged slot is a real bulk slot that iterates like any non-weapon slot (bulkSimNonWeaponOrder is built by filtering, not slicing).
- No required-set-bonus combination matcher (matchingCombinations == rawCombinations).
- Single locale (en); no fr translation file.

## Determinism and Statistics

- Content-derived seed: runBulkSim hashes baseline gear + BulkSettings + cache-relevant optimizer config into simOptions.randomSeed (utils hashString; per-part digests combined). Same setup → bit-identical results; any change → fresh sample. An explicit fixed RNG seed takes precedence; lastUsedRngSeed is updated to the seed actually used.
- Lanes: lane 0 is the baseline, lane i the i-th surviving candidate. Every lane runs blocks of BulkRankingBlockIterations (rounds.BlockIterations) at the same seeds and keeps its per-iteration raid DPS, so comparisons are paired differences over the iterations both lanes ran, far tighter than a row's own stdev.
- Narrow step: while candidates outside the shown rows (`top_results`, BulkSimDefaultTopResults without one, every candidate with `all_results`) run, each round culls those that cannot reach the cutoff (the last shown row): a threshold drop from BulkRankingMinCompareIterations, duplicate and tie drops from BulkRankingResultFloorIterations, and a ceiling on the field.
- Sort step: the shown rows and the baseline run on together until every adjacent pair is settled (past BulkRankingSettleZ paired standard errors, or measured to the tie margin) and each meets the request's precision rule (its Target ±, or at least its fixed count), or the cap (BulkRankingMaxIterations, 40,000, lowered with many rows to stay within BulkRankingMaxValues). A fixed count is therefore a minimum per row. validateBulkSimFinish refuses a target of 0 or below, NaN, or neither a precision nor a count, natively before candidate generation and in the browser before the gem pre-pass.
- Shipped per top result: paired_error_to_baseline (0 where the pair has no spread) and tie_group, counted from 1: a row joins the current group while its paired difference to the group's first row is not past BulkRankingSettleZ (pastSettleZ). The values stay in Go; a row's metrics are built from them.
- FE display: buildTieChains (ui/features/bulk/model/tie_chains.ts) boxes rows by tie group, each against the box's first row (unpaired zTest fallback for rows without one); each row shows a ±95% CI (stDevToConf95, the unpaired per-row error, a different quantity from the grouping test). The results UI reads each row's own aggregatorData.n.
- rounds.Z95 (sim/core/rounds/rule.go) is the single significance threshold. The tie boxes' paired test reads the generated ROUND_Z95 (ui/sim/wasm/rounds_constants_auto_gen.ts); zTest and stDevToConf95 in ui/sim/utils/math.ts use their own Z_95, which must stay equal to it.
- The estimate (estimateBulkSimIterations in estimate.go) gates Simulate, is the progress bar's first total and the iteration-limit warning's count. Progress shows iterations and the ± (ProgressMetrics.precision_error, settled_pairs/total_pairs) instead of gear-set counts.

## Core Invariants

- Baseline gear source is base_request.raid.parties[0].players[0].equipment.
- Candidate identity remains stable through BulkGearCandidate.index.
- With reforge_request enabled:
    - Cache hits go to optimized_candidates.
    - Work-to-optimize goes to candidates.
- Before the ranking opens:
    - Merge cache hits with newly optimized candidates.
    - Clear request.ReforgeRequest.
- Dedup for sim input must exclude baseline-equivalent gear and duplicate optimized gear.
- Keep full optimized candidate outputs for cache writing so every input key can be persisted.
- Spec lookup goes through core.PlayerProtoToSpecSafe; eligible-slot logic through core.EligibleSlotsForItem / core.ItemTypeToSlotsMap (single source, shared with item swap); entry-point validation via newGeneratorFromRequest.

## Stat Constraints

- BulkSettings.stat_constraints (Stat or PseudoStat, op, value) restrict which candidates are simmed; the picker is ui/features/bulk/components/BulkStatConstraints and pure evaluation lives in ui/sim/bulk/stat_constraints.ts.
- They are rows of the gem optimizer's model: ReforgeOptimizeRequest.stat_constraints (set by sim.ts, so the solver and the reforge cache key read the same copy; sim/web/bulk.go and ui/sim/wasm/bulk_sim/reforge.ts fall back to BulkSettings only for a request that set none. The cache key covers every one of them, including those that cannot become rows: such a constraint still decides whether a solve is infeasible, and so whether a candidate keeps its own gems; see cacheRelevantReforgeRequest) become gap-to-base bounds in sim/core/reforge_optimizer/stat_constraints.go. A stat no variable moves is decided on the base stats. An infeasible model (blamed on the constraints only when the model without their rows is feasible) sets ReforgeOptimizeResult.infeasible_stat_constraints; the pre-pass then keeps the candidate's own gear, as for any failed solve, without logging it, and the browser skips its retry without gems.
- The gate stays the final stats: sim/core/bulk/constraints.go and ui/sim/wasm/bulk_sim/constraints.ts run ComputeStats on every remaining candidate after the pre-pass (progress step BulkRankingStepConstraints) and drop failures, so optimizer-off runs and cache-restored gear are covered; the ranking then ranks the survivors alone. BulkSimResult.skipped_by_constraints counts the candidates it drops, out of checked_by_constraints it examined, both leaving out every gear set in the baseline's items whatever its gems (bulkSimConstraintCounts; getGearIdentityKey in the browser). The gem pre-pass keeps the equipped combination only when it can regem it within the constraints and otherwise drops it as the baseline, so counting it would move the total with the constraint's value. Duplicates are removed before the check, so this is not the combination count; the tab shows both above the results. Every result, an aborted or failed one too, carries both counts once the check ran, and the optimized candidates.
- Constraint rows have their own keys (`StatConstraint_<stat>`, with the stat's coefficients copied under them), so a cap on the same stat still adds its refinement row and zeroes the stat's value past the cap, and a soft cap does not overwrite the constraint.

## Settings Boundaries

- BulkSettings controls bulk-tab constraints.
- ReforgeSettings controls Suggest Gems constraints.
- Never merge or alias these domains in request shaping or serialization.

## Local/Server Optimizer Flow

- Candidate generation runs unless request is fully cache-restored.
- Optimizer progress emits BulkRankingStepReforge, then the constraint check BulkRankingStepConstraints, then the ranking's Narrow and Sort.
- Per-candidate optimizer failure falls back to original candidate gear.
- Abort returns partial optimized candidates that already completed.

## Frontend/WASM Flow

- WASM optimizer path is frontend-orchestrated with per-gear optimizer calls.
- Cache entries store optimized output gear; cache key is input-identity hash (sync, from utils hashString).
- Incremental cache writes are batched (setGearMany); the final write only covers keys not already written incrementally.
- The ranking runs on runLanes: one raidSimAsync per block of a lane, and per round one bulkRankingDecide to the session on worker 0 (bulkRankingOpen first, bulkRankingClose in a finally). Each lane's request is built per block by laneRequestOf, its weapon stones adjusted from the base character's, never from another lane's.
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
npx vitest run ui/features/bulk ui/sim/bulk ui/sim/wasm/bulk_sim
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
rg -n "pairedErrorToBaseline|tieGroup|pastSettleZ|ROUND_Z95|Z_95" sim ui
```

## Common Pitfalls

- Conflating BulkSettings and ReforgeSettings.
- Porting MoP-only assumptions directly into TBC request/proto shapes (reforging, Titan's Grip, required set bonuses, fr locale).
- Writing cache metadata without optimized gear payload.
- Dropping partial optimized candidates on abort paths.
