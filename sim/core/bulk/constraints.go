package bulk

import (
	"fmt"
	"log"
	"runtime"
	"sync"
	"sync/atomic"
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
	"github.com/wowsims/tbc/sim/core/stats"
	googleProto "google.golang.org/protobuf/proto"
)

// Stat constraints (BulkSettings.stat_constraints) drop candidates whose final
// stats fail any constraint, after gem optimization and before the ranking.
// Final stats are the ones the character sheet shows, so a surviving candidate
// displays matching numbers once equipped. Mirrors ui/core/wasm/bulk_sim/constraints.ts.

func bulkFinalStatsPassConstraints(constraints []*proto.BulkStatConstraint, finalStats *proto.UnitStats) bool {
	for _, constraint := range constraints {
		// A constraint with no stat set is skipped, as in the UI and the gem optimizer.
		unitStat, ok := stats.BulkStatConstraintUnitStat(constraint)
		if !ok {
			continue
		}
		shown := stats.BulkStatConstraintValue(unitStat, func(stat stats.UnitStat) float64 { return stat.ValueFromStatsProto(finalStats) })
		if !stats.BulkStatConstraintPasses(constraint.GetOp(), shown, constraint.GetValue()) {
			return false
		}
	}
	return true
}

// Final stats of the bulk player wearing the candidate's gear, as the stats panel shows them:
// ComputeStats' final stats plus the raid debuffs the panel attributes to the character.
func bulkSimCandidateFinalStats(request *proto.BulkSimRequest, candidate BulkSimCandidate) (finalStats *proto.UnitStats, errOutcome *proto.ErrorOutcome) {
	defer func() {
		if r := recover(); r != nil {
			errOutcome = &proto.ErrorOutcome{Message: fmt.Sprintf("[Bulk Sim] Computing stats for constraint check: %v", r)}
		}
	}()
	raid := googleProto.Clone(request.BaseRequest.Raid).(*proto.Raid)
	player, err := getBulkSimPlayer(raid)
	if err != "" {
		return nil, &proto.ErrorOutcome{Message: err}
	}
	equipBulkSimCandidate(player, candidate.Gear)
	// Read before computing: building the character rewrites the raid's debuffs (a hunter with
	// Expose Weakness clears the raid's copy of it), and the panel shows the configured ones.
	debuffs := googleProto.Clone(raid.GetDebuffs()).(*proto.Debuffs)
	// Only the final stats are read, which the rotation and its prepull run do not change.
	result := core.ComputeStats(&proto.ComputeStatsRequest{Raid: raid, Encounter: request.BaseRequest.Encounter, SkipRotation: true})
	if result.ErrorResult != "" {
		return nil, &proto.ErrorOutcome{Message: result.ErrorResult}
	}
	return core.WithCharacterSheetDebuffs(result.RaidStats.Parties[0].Players[0].FinalStats, debuffs, player), nil
}

// Keeps the candidates whose final stats satisfy every constraint, in order.
// With no constraints every candidate survives without any stats being computed.
// Progress is reported as the constraints step; an abort or the first stats
// error ends the check.
func filterBulkSimCandidatesByConstraints(request *proto.BulkSimRequest, candidates []BulkSimCandidate, progress chan *proto.ProgressMetrics, signals simsignals.Signals) (survivors []BulkSimCandidate, skipped int, errOutcome *proto.ErrorOutcome) {
	constraints := request.GetBulkSettings().GetStatConstraints()
	if len(constraints) == 0 || len(candidates) == 0 {
		return candidates, 0, nil
	}

	startedAt := time.Now()
	log.Printf("[Bulk Sim] Stat constraint check started candidates=%d constraints=%d", len(candidates), len(constraints))
	emitBulkSimStepProgress(progress, proto.BulkRankingStep_BulkRankingStepConstraints, 0, len(candidates))

	passes := make([]bool, len(candidates))
	var (
		next      atomic.Int64
		failed    atomic.Bool
		mu        sync.Mutex
		firstErr  *proto.ErrorOutcome
		completed int
		lastEmit  time.Time
		wg        sync.WaitGroup
	)
	next.Store(-1)
	workers := max(1, min(runtime.NumCPU(), len(candidates)))
	for range workers {
		wg.Go(func() {
			for {
				i := int(next.Add(1))
				if i >= len(candidates) || failed.Load() || signals.Abort.IsTriggered() {
					return
				}
				finalStats, err := bulkSimCandidateFinalStats(request, candidates[i])
				if err != nil {
					mu.Lock()
					if firstErr == nil {
						firstErr = err
					}
					mu.Unlock()
					failed.Store(true)
					return
				}
				passes[i] = bulkFinalStatsPassConstraints(constraints, finalStats)

				mu.Lock()
				completed++
				done := completed
				emit := time.Since(lastEmit) >= BulkSimProgressThrottle
				if emit {
					lastEmit = time.Now()
				}
				mu.Unlock()
				if emit {
					emitBulkSimStepProgress(progress, proto.BulkRankingStep_BulkRankingStepConstraints, done, len(candidates))
				}
			}
		})
	}
	wg.Wait()

	if signals.Abort.IsTriggered() {
		return nil, 0, bulkSimAbortedError()
	}
	if firstErr != nil {
		return nil, 0, firstErr
	}
	// The final frame is sent here, once every worker's send has returned: a worker's throttled
	// frame is sent outside the lock, so sent from a worker it could be overtaken and arrive last.
	emitBulkSimStepProgress(progress, proto.BulkRankingStep_BulkRankingStepConstraints, len(candidates), len(candidates))
	survivors = make([]BulkSimCandidate, 0, len(candidates))
	for i, candidate := range candidates {
		if passes[i] {
			survivors = append(survivors, candidate)
		}
	}
	skipped = len(candidates) - len(survivors)
	log.Printf("[Bulk Sim] Stat constraint check completed total=%s candidates=%d survivors=%d skipped=%d", time.Since(startedAt), len(candidates), len(survivors), skipped)
	return survivors, skipped, nil
}
