package bulk

import (
	"math"

	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/rounds"
)

// The factor by which two candidates' marginal half-widths added together overstate the standard error of their
// difference. m(C) keeps it, so pairing removes only the variance the shared seeds cancel.
const BulkSimPairedIntervalConservatism = math.Sqrt2

func bulkSimCombinationErrorMultiplier(candidateCount int) float64 {
	return math.Sqrt(math.Max(1, math.Log10(math.Max(float64(candidateCount), BulkSimCombinationLogMin))))
}

// A row's ranked metric from its per-iteration values, iteration i at seed `seed + i`, as the sim computes them over one
// run: the first maximum and the last minimum keep their seeds. The values themselves and the histogram are left out.
func bulkSimDistributionMetrics(lane *rankingLane, seed int64) *proto.DistributionMetrics {
	sums := lane.sums
	metrics := &proto.DistributionMetrics{Min: -1}
	i := int64(0)
	for _, values := range lane.blocks {
		for _, value := range values {
			if value > metrics.Max {
				metrics.Max, metrics.MaxSeed = value, seed+i
			}
			if value <= metrics.Min || metrics.Min < 0 {
				metrics.Min, metrics.MinSeed = value, seed+i
			}
			i++
		}
	}
	if sums.N == 0 {
		return &proto.DistributionMetrics{AggregatorData: &proto.AggregatorData{}}
	}
	metrics.Avg = sums.Mean()
	metrics.Stdev = sums.Stdev()
	metrics.AggregatorData = &proto.AggregatorData{N: sums.N, SumSq: sums.SumSq}
	return metrics
}

// A row's metrics besides the ranked one, in PrecisionMetric order.
func (ranking *bulkRanking) otherMetricResults(lane int32) []*proto.BulkMetricResult {
	var results []*proto.BulkMetricResult
	for metric := proto.PrecisionMetric_PrecisionMetricDps; metric <= proto.PrecisionMetric_PrecisionMetricTmi; metric++ {
		if metric == ranking.metric {
			continue
		}
		other := ranking.lanes[lane].others[rounds.MetricIndex(metric)]
		results = append(results, &proto.BulkMetricResult{
			Metric: metric,
			Distribution: &proto.DistributionMetrics{
				Avg:            other.sums.Mean(),
				Stdev:          other.sums.Stdev(),
				AggregatorData: &proto.AggregatorData{N: other.sums.N, SumSq: other.sums.SumSq},
			},
			PairedErrorToBaseline: pairedError(other.toBaseline),
			PairedDiffToBaseline:  other.toBaseline.Mean(),
		})
	}
	return results
}
