package rounds

import (
	"math"

	"github.com/wowsims/tbc/sim/core/proto"
)

// The single sim's rule: it stops once the 95 % ± of the role metric's mean is at most the target percent, or at the
// cap, and never before FloorIterations below the cap.
type PrecisionTarget struct {
	target        float64
	metric        proto.PrecisionMetric
	maxIterations int32
	sums          Sums
	Combine       func(*proto.RaidSimResult) // Hears every block of the decided rounds, in block order; nil hears none.
	ErrorPct      float64                    // The ± at the last decided round.
}

// The role metric of one block, beside the block's result.
type PrecisionTargetBlock struct {
	Sums   Sums
	Result *proto.RaidSimResult
}

func NewPrecisionTarget(precision *proto.SimPrecision, maxIterations int32) *PrecisionTarget {
	return &PrecisionTarget{target: precision.TargetErrorPct, metric: precision.Metric, maxIterations: maxIterations}
}

// What the rule needs to go on after the rounds it decided. Rounds is left for the caller to set.
func (s *PrecisionTarget) Save() *proto.RoundState {
	return &proto.RoundState{MetricSums: s.sums.Proto()}
}

func (s *PrecisionTarget) Load(state *proto.RoundState) {
	s.sums = SumsOf(state.GetMetricSums())
}

func (s *PrecisionTarget) Extract(_ int32, result *proto.RaidSimResult) PrecisionTargetBlock {
	return PrecisionTargetBlock{Sums: SumsOfMetric(s.MetricOf(result.RaidMetrics.Parties[0].Players[0])), Result: result}
}

func (s *PrecisionTarget) Decide(round int32, _ []int32, blocks []PrecisionTargetBlock) Decision {
	block := blocks[0]
	if s.Combine != nil {
		s.Combine(block.Result)
	}
	s.sums = s.sums.merge(block.Sums)

	done := int64(round+1) * BlockIterations
	capped := done >= int64(s.maxIterations)
	s.ErrorPct = ErrorPct(s.sums)
	// Before the floor the run goes on whatever the error, and the error only sizes the progress bar.
	if done < FloorIterations && !capped {
		return Decision{ProjectedIterations: s.withinFloorAndCap(s.projected())}
	}
	if s.ErrorPct <= s.target || capped {
		return Decision{End: true}
	}
	return Decision{ProjectedIterations: s.projected()}
}

func (s *PrecisionTarget) projected() int64 {
	return ProjectedIterations(s.sums, s.target, s.maxIterations)
}

func (s *PrecisionTarget) withinFloorAndCap(iterations int64) int64 {
	return min(max(FloorIterations, iterations), int64(s.maxIterations))
}

// The run's total as the blocks that have reported forecast it before a round is decided, from the raid's DPS or HPS
// sums over their iterations, held between the floor and the cap as Decide holds its own. 0 for no forecast: under
// ForecastFloorIterations, with no spread, or for a metric the blocks do not report while they run.
func (s *PrecisionTarget) Forecast(dps, hps Sums) int64 {
	sums := dps
	switch s.metric {
	case proto.PrecisionMetric_PrecisionMetricDps:
	case proto.PrecisionMetric_PrecisionMetricHps:
		sums = hps
	default:
		return 0
	}
	if sums.N < ForecastFloorIterations || ErrorPct(sums) == 0 {
		return 0
	}
	return s.withinFloorAndCap(ProjectedIterations(sums, s.target, s.maxIterations))
}

// The iterations at which the sums' error would reach the target, in whole blocks, at most maxIterations.
func ProjectedIterations(sums Sums, target float64, maxIterations int32) int64 {
	ratio := ErrorPct(sums) / target
	needed := math.Ceil(float64(sums.N) * ratio * ratio)
	return int64(math.Min(WholeBlocks(needed), float64(maxIterations)))
}

func (s *PrecisionTarget) MetricOf(player *proto.UnitMetrics) *proto.DistributionMetrics {
	return Metrics(player)[MetricIndex(s.metric)]
}

// The single sim's 95 % ± of the mean in percent of the mean. It stays 0 with no iterations, no spread or a mean of 0
// or less.
func ErrorPct(sums Sums) float64 {
	if sums.N == 0 {
		return 0
	}
	if mean, sd := sums.Mean(), sums.Stdev(); mean > 0 && sd > 0 {
		return sums.HalfWidth(Z95) / mean * 100
	}
	return 0
}
