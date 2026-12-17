package rounds

import (
	"math"
	"slices"
	"sync/atomic"
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

func dpsBlock(avg, sd float64, n int32) *proto.RaidSimResult {
	m := &proto.DistributionMetrics{Avg: avg, AggregatorData: &proto.AggregatorData{N: n, SumSq: float64(n) * (sd*sd + avg*avg)}}
	return &proto.RaidSimResult{
		IterationsDone: n,
		RaidMetrics:    &proto.RaidMetrics{Parties: []*proto.PartyMetrics{{Players: []*proto.UnitMetrics{{Dps: m}}}}},
	}
}

// Fails when a round before the k-th ends the run.
func decidePrecisionTarget(t *testing.T, target float64, maxIterations int32, k int, avg, sd float64) (*PrecisionTarget, Decision) {
	t.Helper()
	rule := NewPrecisionTarget(&proto.SimPrecision{TargetErrorPct: target}, maxIterations)
	var d Decision
	for round := range int32(k) {
		if d.End {
			t.Fatalf("target %v, cap %d: the run ended at round %d of %d", target, maxIterations, round-1, k)
		}
		d = rule.Decide(round, []int32{0}, []PrecisionTargetBlock{rule.Extract(0, dpsBlock(avg, sd, 100))})
	}
	return rule, d
}

func TestPrecisionTargetBeforeFloorContinues(t *testing.T) {
	for _, tc := range []struct {
		target float64
		sd     float64
		want   int64
	}{
		{0.1, 10, 38500},
		{0.7, 10, 1000},
		{0.1, 0, 1000},
	} {
		_, d := decidePrecisionTarget(t, tc.target, 1<<31-1, 9, 100, tc.sd)
		if d.End || d.ProjectedIterations != tc.want {
			t.Errorf("target %v, spread %v: got %+v, want End false and %d projected", tc.target, tc.sd, d, tc.want)
		}
	}
	if _, d := decidePrecisionTarget(t, 0.001, 50000, 1, 100, 10); d.End || d.ProjectedIterations != 50000 {
		t.Errorf("got %+v, want the projection held at the cap", d)
	}
}

func TestPrecisionTargetStopsUnderTarget(t *testing.T) {
	rule, d := decidePrecisionTarget(t, 0.7, 1<<31-1, 10, 100, 10)
	want := 1.96 * 10 / math.Sqrt(1000) / 100 * 100
	if !d.End || math.Abs(rule.ErrorPct-want) > 1e-9 {
		t.Fatalf("got %+v at ± %v, want End true at ± %v", d, rule.ErrorPct, want)
	}
}

func TestPrecisionTargetCapStops(t *testing.T) {
	if rule, d := decidePrecisionTarget(t, 0.01, 2000, 20, 100, 10); !d.End || rule.ErrorPct <= 0.01 {
		t.Fatalf("got %+v at ± %v, want End true above the target", d, rule.ErrorPct)
	}
	if _, d := decidePrecisionTarget(t, 0.1, 30000, 10, 100, 10); d.End || d.ProjectedIterations != 30000 {
		t.Fatalf("got %+v, want the projection capped at 30000", d)
	}
}

// A run with no spread, a mean of 0 or no iterations has no ± and stops at the floor.
func TestPrecisionTargetNoErrorStopsAtFloor(t *testing.T) {
	for name, block := range map[string]*proto.RaidSimResult{
		"no spread":     dpsBlock(100, 0, 100),
		"mean of 0":     dpsBlock(0, 0, 100),
		"no iterations": dpsBlock(0, 0, 0),
	} {
		rule := NewPrecisionTarget(&proto.SimPrecision{TargetErrorPct: 0.1}, 1<<20)
		var d Decision
		for round := range int32(10) {
			if d.End {
				t.Fatalf("%s: the run ended at round %d", name, round-1)
			}
			d = rule.Decide(round, []int32{0}, []PrecisionTargetBlock{rule.Extract(0, block)})
		}
		if !d.End || rule.ErrorPct != 0 {
			t.Errorf("%s: got %+v at ± %v, want End true at ± 0", name, d, rule.ErrorPct)
		}
	}
}

func TestPrecisionTargetCapBelowFloorStops(t *testing.T) {
	if _, d := decidePrecisionTarget(t, 0.1, 500, 5, 100, 10); !d.End {
		t.Fatalf("got %+v, want End true at the cap", d)
	}
}

// The cap's last block is short, and the run ends with it.
func TestPrecisionTargetShortLastBlockEnds(t *testing.T) {
	rule := NewPrecisionTarget(&proto.SimPrecision{TargetErrorPct: 0.001}, 1550)
	for round := range int32(16) {
		n := min(BlockIterations, 1550-round*BlockIterations)
		d := rule.Decide(round, []int32{0}, []PrecisionTargetBlock{rule.Extract(0, dpsBlock(100, 10, n))})
		if d.End != (round == 15) {
			t.Fatalf("round %d: End %v, want it only at round 15", round, d.End)
		}
	}
}

// A fixed count combines every block in block order and ends with the block that reaches the count, its last block
// short where the count is not whole blocks, and projects the count until then.
func TestFixedRunsEveryBlockOfTheCount(t *testing.T) {
	for _, c := range []struct{ count, blockIterations int32 }{{1, 100}, {100, 100}, {250, 100}, {1200, 100}, {1000, 334}, {12500, 1563}, {417, 417}} {
		count, size := c.count, c.blockIterations
		rule := NewFixed(count, size)
		var combined []*proto.RaidSimResult
		rule.Combine = func(block *proto.RaidSimResult) { combined = append(combined, block) }
		rounds := (count + size - 1) / size
		var blocks []*proto.RaidSimResult
		for round := range rounds {
			block := dpsBlock(float64(round), 1, min(size, count-round*size))
			blocks = append(blocks, block)
			d := rule.Decide(round, []int32{0}, []*proto.RaidSimResult{rule.Extract(0, block)})
			if last := round == rounds-1; d.End != last || (!last && d.ProjectedIterations != int64(count)) || len(d.Leave) != 0 {
				t.Fatalf("count %d in blocks of %d, round %d: got %+v, want End only at round %d and the count projected before it", count, size, round, d, rounds-1)
			}
		}
		if !slices.Equal(combined, blocks) {
			t.Fatalf("count %d in blocks of %d: combined %d blocks, want all %d in block order", count, size, len(combined), len(blocks))
		}
	}
}

// In a run whose workers finish blocks past the round that ends it before that round is decided, the Target ± rule
// combines the decided rounds' blocks in block order and none of the blocks past them.
func TestPrecisionTargetCombinesOnlyTheDecidedRounds(t *testing.T) {
	const maxRounds = 40
	blocks := make([]*proto.RaidSimResult, maxRounds)
	for round := range blocks {
		blocks[round] = dpsBlock(100, 10, BlockIterations)
	}
	decidedRounds := int32(FloorIterations / BlockIterations) // The spread meets the target at the floor.
	rule := NewPrecisionTarget(&proto.SimPrecision{TargetErrorPct: 5}, maxRounds*BlockIterations)
	var combined []*proto.RaidSimResult
	rule.Combine = func(block *proto.RaidSimResult) { combined = append(combined, block) }
	var ran atomic.Int32
	runError := Run(RunOptions[PrecisionTargetBlock]{
		LaneCount:       1,
		MaxRounds:       maxRounds,
		BlockIterations: BlockIterations,
		Workers:         8,
		Rule:            rule,
		Block: func(_, round int32, _ simsignals.Signals, _ func(int32, Sums, Sums)) *proto.RaidSimResult {
			if round == decidedRounds-1 {
				time.Sleep(50 * time.Millisecond)
			}
			ran.Add(1)
			return blocks[round]
		},
		Signals: simsignals.CreateSignals(),
	})
	if runError != nil || !slices.Equal(combined, blocks[:decidedRounds]) || ran.Load() <= decidedRounds {
		t.Fatalf("combined %d blocks of %d run, error %v; want the %d blocks of the decided rounds in block order, with more run", len(combined), ran.Load(), runError, decidedRounds)
	}
}

func TestPrecisionTargetFoldsTheChosenMetric(t *testing.T) {
	metrics := func(avg, sd float64) *proto.DistributionMetrics {
		return &proto.DistributionMetrics{Avg: avg, AggregatorData: &proto.AggregatorData{N: 100, SumSq: 100 * (sd*sd + avg*avg)}}
	}
	player := &proto.UnitMetrics{Dps: metrics(500, 50), Hps: metrics(300, 60), Threat: metrics(900, 20), Dtps: metrics(700, 90), Tmi: metrics(40, 15)}
	result := &proto.RaidSimResult{RaidMetrics: &proto.RaidMetrics{Parties: []*proto.PartyMetrics{{Players: []*proto.UnitMetrics{player}}}}}
	for metric, m := range map[proto.PrecisionMetric]*proto.DistributionMetrics{
		proto.PrecisionMetric_PrecisionMetricDps:  player.Dps,
		proto.PrecisionMetric_PrecisionMetricHps:  player.Hps,
		proto.PrecisionMetric_PrecisionMetricTps:  player.Threat,
		proto.PrecisionMetric_PrecisionMetricDtps: player.Dtps,
		proto.PrecisionMetric_PrecisionMetricTmi:  player.Tmi,
	} {
		rule := NewPrecisionTarget(&proto.SimPrecision{TargetErrorPct: 0.001, Metric: metric}, 1<<30)
		var want Sums
		for round := range int32(10) {
			rule.Decide(round, []int32{0}, []PrecisionTargetBlock{rule.Extract(0, result)})
			want = want.merge(SumsOfMetric(m))
		}
		if wantPct := want.HalfWidth(Z95) / want.Mean() * 100; rule.ErrorPct != wantPct {
			t.Errorf("%v: ErrorPct %v, want %v from the metric's ±", metric, rule.ErrorPct, wantPct)
		}
	}
}

// Before a round is decided the sums of the blocks that have reported forecast the total by the rule's own
// projection, held between the floor and the cap. They forecast none under ForecastFloorIterations, with no spread, or
// for a metric the blocks do not report while they run. ui/sim/wasm/single_sim.test.ts holds the same cases.
func TestPrecisionTargetForecastsFromTheSumsOfTheBlocks(t *testing.T) {
	// n iterations at a mean of 1000 and the given spread.
	spread := func(n int32, stdev float64) Sums {
		return Sums{N: n, Sum: float64(n) * 1000, SumSq: float64(n) * (stdev*stdev + 1000*1000)}
	}
	for name, tc := range map[string]struct {
		metric        proto.PrecisionMetric
		maxIterations int32
		dps, hps      Sums
		want          int64
	}{
		"the projection in whole blocks": {proto.PrecisionMetric_PrecisionMetricDps, 100000, spread(400, 100), Sums{}, 9700},
		"held at the cap":                {proto.PrecisionMetric_PrecisionMetricDps, 5000, spread(400, 100), Sums{}, 5000},
		"held at the floor":              {proto.PrecisionMetric_PrecisionMetricDps, 100000, spread(400, 1), Sums{}, FloorIterations},
		"none under the forecast floor":  {proto.PrecisionMetric_PrecisionMetricDps, 100000, spread(ForecastFloorIterations-1, 100), Sums{}, 0},
		"none with no spread":            {proto.PrecisionMetric_PrecisionMetricDps, 100000, spread(400, 0), Sums{}, 0},
		"the healing sums for HPS":       {proto.PrecisionMetric_PrecisionMetricHps, 100000, spread(400, 1), spread(400, 100), 9700},
		"none for a metric not reported": {proto.PrecisionMetric_PrecisionMetricTps, 100000, spread(400, 100), spread(400, 100), 0},
	} {
		rule := NewPrecisionTarget(&proto.SimPrecision{TargetErrorPct: 0.2, Metric: tc.metric}, tc.maxIterations)
		if got := rule.Forecast(tc.dps, tc.hps); got != tc.want {
			t.Errorf("%s: forecast %d, want %d", name, got, tc.want)
		}
	}
}
