package bulk

import (
	"fmt"
	"math"
	"strings"
	"time"

	"github.com/wowsims/tbc/sim/core/proto"
)

// The ties a finished run's log lists before it only counts the rest.
const bulkRankingLogTies = 10

// The run's counts as ProgressMetrics carries them, scaled together past the int32 range so the fractions hold.
func bulkSimProgressCounts(completed, total, projected int64) (int32, int32, int32) {
	largest := max(total, projected)
	if largest <= math.MaxInt32 {
		return int32(completed), int32(total), int32(projected)
	}
	scale := math.MaxInt32 / float64(largest)
	return int32(float64(completed) * scale), int32(float64(total) * scale), int32(float64(projected) * scale)
}

// The log's block for a run about to start: what it ranks and the rule it ranks by.
func formatBulkRankingStart(ranking *bulkRanking, workers int) string {
	lines := []string{
		"- Ranking - Starting",
		"Sims:",
		fmt.Sprintf("  Candidates: %d", ranking.candidateCount),
		"  Shown rows: " + ranking.logShownRows(),
		"  Ranked by: " + ranking.logMetric(),
		"Config:",
		fmt.Sprintf("  Workers: %d", workers),
		"  Finish: " + ranking.logFinish(),
		fmt.Sprintf("  Iteration cap: %d per gear set", ranking.maxIterations),
	}
	if ranking.step == proto.BulkRankingStep_BulkRankingStepNarrow {
		lines = append(lines, fmt.Sprintf("  Drop threshold: %.2f paired standard errors", ranking.threshold))
	}
	lines = append(lines, fmt.Sprintf("  Estimated iterations: %d", ranking.estimatedIterations()))
	return strings.Join(lines, "\n")
}

// The log's block for the narrow step's end: who is left, what dropped the others and how long it took.
func formatBulkRankingNarrow(ranking *bulkRanking, startedAt time.Time) string {
	return strings.Join([]string{
		"- Step: narrow - Finished",
		"Sims:",
		fmt.Sprintf("  Candidates: %d", ranking.candidateCount),
		fmt.Sprintf("  Survivors: %d", ranking.narrowSnapshot.topResults),
		"  Dropped: " + ranking.logDrops(),
		"Results:",
		fmt.Sprintf("  Iterations: %d per gear set", ranking.narrowSnapshot.iterations),
		fmt.Sprintf("  Best candidate %s: %.2f", ranking.logMetric(), ranking.narrowSnapshot.bestAvg),
		fmt.Sprintf("  Baseline %s: %.2f", ranking.logMetric(), ranking.narrowSnapshot.baselineAvg),
		"Timing:",
		fmt.Sprintf("  Duration: %.2fs", ranking.narrowEndedAt.Sub(startedAt).Seconds()),
	}, "\n")
}

// The log's block for a finished run. The narrow step's lines are there when the run had one.
func formatBulkRankingSummary(ranking *bulkRanking, result *proto.BulkSimResult, candidates []BulkSimCandidate, narrowSeconds, sortSeconds float64) string {
	var ties []string
	endedBy := "order clear"
	for _, pair := range ranking.pairs {
		if pair.tie && !pair.ordered {
			ties = append(ties, fmt.Sprintf("%d-%d", candidates[pair.upper-1].Index, candidates[pair.lower-1].Index))
			endedBy = "tie within precision"
		}
	}
	perGearSet := "Per gear set"
	if ranking.toBaseline {
		endedBy, perGearSet = "every candidate settled against the baseline", "Baseline"
	}
	switch {
	case ranking.iterations >= ranking.maxIterations:
		endedBy = "cap"
	case ranking.settledAt > 0 && ranking.settledAt < ranking.iterations:
		endedBy = "precision"
	}
	hadNarrowStep := ranking.narrowSnapshot.iterations > 0

	lines := []string{
		"- Ranking - Finished",
		"Sims:",
		fmt.Sprintf("  Candidates: %d", ranking.candidateCount),
		fmt.Sprintf("  Shown rows: %d", len(result.TopResults)),
	}
	if hadNarrowStep {
		lines = append(lines, "  Dropped: "+ranking.logDrops())
	}
	lines = append(lines,
		"Results:",
		fmt.Sprintf("  Best candidate %s: %.2f", ranking.logMetric(), bestBulkSimDps(result)),
		fmt.Sprintf("  Baseline %s: %.2f", ranking.logMetric(), result.Baseline.GetDpsMetrics().GetAvg()),
		"  Ended by: "+endedBy,
	)
	if len(ties) > 0 {
		lines = append(lines, "  Tied pairs: "+logTies(ties))
	}
	lines = append(lines,
		"Iterations:",
		fmt.Sprintf("  %s: %d of at most %d", perGearSet, ranking.iterations, ranking.maxIterations),
	)
	if hadNarrowStep {
		lines = append(lines, fmt.Sprintf("  Narrow step: %d per gear set", ranking.narrowSnapshot.iterations))
	}
	if ranking.settledAt > 0 {
		lines = append(lines, fmt.Sprintf("  Order settled at: %d", ranking.settledAt))
	}
	lines = append(lines,
		fmt.Sprintf("  Total: %d", ranking.spent),
		fmt.Sprintf("  Most values stored: %d", ranking.peakStoredValues),
		"Timing:",
	)
	if hadNarrowStep {
		lines = append(lines,
			fmt.Sprintf("  Narrow step: %.2fs", narrowSeconds),
			fmt.Sprintf("  Sort step: %.2fs", sortSeconds),
		)
	}
	lines = append(lines, fmt.Sprintf("  Duration: %.2fs", result.Timings.GetSimmingSeconds()))
	return strings.Join(lines, "\n")
}

func (ranking *bulkRanking) logShownRows() string {
	if ranking.toBaseline {
		return "every candidate, each against the baseline"
	}
	return fmt.Sprintf("top %d", ranking.topResults)
}

func (ranking *bulkRanking) logMetric() string {
	return strings.ToUpper(strings.TrimPrefix(ranking.metric.String(), "PrecisionMetric"))
}

func (ranking *bulkRanking) logFinish() string {
	if ranking.finish.targetErrorPct > 0 {
		return fmt.Sprintf("Target ± %.2f%%", ranking.finish.targetErrorPct)
	}
	return fmt.Sprintf("%d iterations", ranking.finish.iterations)
}

func (ranking *bulkRanking) logDrops() string {
	return fmt.Sprintf("%d by threshold, %d as ties, %d as duplicates, %d by the ceiling", ranking.thresholdDrops, ranking.tieDrops, ranking.duplicateDrops, ranking.ceilingDrops)
}

// The count of tied pairs and the first bulkRankingLogTies of them, each as its two candidate indexes.
func logTies(ties []string) string {
	if len(ties) <= bulkRankingLogTies {
		return fmt.Sprintf("%d (%s)", len(ties), strings.Join(ties, " "))
	}
	return fmt.Sprintf("%d (%s and %d more)", len(ties), strings.Join(ties[:bulkRankingLogTies], " "), len(ties)-bulkRankingLogTies)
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
