package bulk

import (
	"fmt"
	"math"
	"strings"

	"github.com/wowsims/tbc/sim/core/proto"
)

// The run's counts as ProgressMetrics carries them, scaled together past the int32 range so the fractions hold.
func bulkSimProgressCounts(completed, total, projected int64) (int32, int32, int32) {
	largest := max(total, projected)
	if largest <= math.MaxInt32 {
		return int32(completed), int32(total), int32(projected)
	}
	scale := math.MaxInt32 / float64(largest)
	return int32(float64(completed) * scale), int32(float64(total) * scale), int32(float64(projected) * scale)
}

func formatBulkRankingSummary(ranking *bulkRanking, result *proto.BulkSimResult, candidates []BulkSimCandidate) string {
	var ties []string
	endedBy := "order clear"
	for _, pair := range ranking.pairs {
		if pair.tie && !pair.ordered {
			ties = append(ties, fmt.Sprintf("%d-%d", candidates[pair.upper-1].Index, candidates[pair.lower-1].Index))
			endedBy = "tie within precision"
		}
	}
	switch {
	case ranking.iterations >= ranking.maxIterations:
		endedBy = "cap"
	case ranking.settledAt > 0 && ranking.settledAt < ranking.iterations:
		endedBy = "precision"
	}
	return fmt.Sprintf("Ranking finished: %d candidates, top %d, h %.6f, %d threshold drops, %d tie drops, %d duplicate drops, %d ceiling drops, "+
		"narrow step to %d iterations, run to %d, cap %d, %d iterations in all, at most %d values stored, best %.2f DPS against the baseline's %.2f, "+
		"order settled at %d, finish %.2f %% or %d iterations, ended by %s, ties [%s]",
		ranking.candidateCount, ranking.topResults, ranking.threshold, ranking.thresholdDrops, ranking.tieDrops, ranking.duplicateDrops, ranking.ceilingDrops, ranking.narrowSnapshot.iterations,
		ranking.iterations, ranking.maxIterations, ranking.spent, ranking.peakStoredValues, bestBulkSimDps(result), result.Baseline.GetDpsMetrics().GetAvg(),
		ranking.settledAt, ranking.finish.targetErrorPct, ranking.finish.iterations, endedBy, strings.Join(ties, " "))
}

func bestBulkSimDps(result *proto.BulkSimResult) float64 {
	if len(result.TopResults) == 0 {
		return 0
	}
	return result.TopResults[0].GetDpsMetrics().GetAvg()
}

// A pre-pass's progress, the stat constraint check's here, counted in gear sets.
func emitBulkSimStepProgress(progress chan *proto.ProgressMetrics, step proto.BulkRankingStep, completedSims int, totalSims int) {
	if progress == nil {
		return
	}
	progress <- &proto.ProgressMetrics{
		RankingStep:   step,
		CompletedSims: int32(completedSims),
		TotalSims:     int32(totalSims),
	}
}
