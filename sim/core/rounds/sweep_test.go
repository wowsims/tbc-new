package rounds

import (
	"math"
	"slices"
	"testing"

	"github.com/wowsims/tbc/sim/core/proto"
)

// A made-up lane: every iteration's five values, uniform around the metric's mean with the lane's spread. Lanes with
// the same key repeat each other's values.
type madeUpLane struct {
	key    int32
	spread float64
}

func (lane madeUpLane) value(iteration int, metric int) float64 {
	x := uint64(lane.key+1)*0x9E3779B97F4A7C15 ^ uint64(iteration+1)*0xBF58476D1CE4E5B9 ^ uint64(metric+1)*0x94D049BB133111EB
	x ^= x >> 31
	x *= 0xBF58476D1CE4E5B9
	x ^= x >> 27
	return 1000*float64(metric+1) + 10*float64(lane.key) + lane.spread*(float64(x>>11)/(1<<53)-0.5)
}

func (lane madeUpLane) block(round, maxIterations int32) MetricValues {
	start := int(round) * BlockIterations
	n := min(BlockIterations, int(maxIterations)-start)
	var block MetricValues
	for metric := range block {
		for i := range n {
			block[metric] = append(block[metric], lane.value(start+i, metric))
		}
	}
	return block
}

// A spread whose 90 % ± comes down to 1 at about this many iterations.
func spreadFor(iterations float64) float64 {
	return math.Sqrt(12) * math.Sqrt(iterations) / Z90
}

func newSweepRule(lanes []madeUpLane, upward int32, target float64, maxIterations int32) *Sweep {
	return NewSweep(&proto.RoundRule{MaxIterations: maxIterations, Sweep: &proto.StatSweepRule{
		Lanes: int32(len(lanes)), UpwardLanes: upward, TargetCi: target,
	}})
}

// Runs the lanes through the rule until it ends the run, and returns the round each lane left in.
func decideSweepLanes(t *testing.T, rule *Sweep, lanes []madeUpLane) []int32 {
	t.Helper()
	leftIn := make([]int32, len(lanes))
	for round := int32(0); ; round++ {
		if round > 10000 {
			t.Fatal("the run never ended")
		}
		live := rule.Live()
		blocks := make([]MetricValues, len(live))
		for i, lane := range live {
			blocks[i] = lanes[lane].block(round, rule.maxIterations)
		}
		decision := rule.Decide(round, live, blocks)
		if !slices.IsSorted(decision.Leave) {
			t.Fatalf("round %d leaves %v, not ascending", round, decision.Leave)
		}
		for _, lane := range decision.Leave {
			leftIn[lane] = round
		}
		if decision.End {
			if live := rule.Live(); len(live) > 0 {
				t.Fatalf("round %d ends the run with lanes %v live", round, live)
			}
			return leftIn
		}
	}
}

func TestSweepRunsTheCountWithoutATarget(t *testing.T) {
	lanes := []madeUpLane{{0, 40}, {1, 40}, {2, 40}, {3, 40}, {4, 40}}
	rule := newSweepRule(lanes, 3, 0, 1250)
	first := rule.Decide(0, rule.Live(), []MetricValues{lanes[0].block(0, 1250), lanes[1].block(0, 1250), lanes[2].block(0, 1250), lanes[3].block(0, 1250), lanes[4].block(0, 1250)})
	if first.ProjectedIterations != 5*1250 {
		t.Errorf("projects %d, want every lane at the count", first.ProjectedIterations)
	}
	rule = newSweepRule(lanes, 3, 0, 1250)
	leftIn := decideSweepLanes(t, rule, lanes)
	for lane, round := range leftIn {
		if round != 12 {
			t.Errorf("lane %d left in round %d, want 12, the short last block's", lane, round)
		}
	}
	for lane, result := range rule.Result().Lanes {
		if result.Dropped || result.Capped || result.Dps.GetN() != 1250 || result.Tmi.GetN() != 1250 {
			t.Errorf("lane %d: %v, want 1,250 iterations in every metric", lane, result)
		}
	}
}

func TestSweepStopsEachLaneAtItsTarget(t *testing.T) {
	lanes := []madeUpLane{{0, spreadFor(1500)}, {1, spreadFor(3000)}, {2, spreadFor(500)}, {3, spreadFor(6000)}}
	rule := newSweepRule(lanes, 2, 1, math.MaxInt32)
	leftIn := decideSweepLanes(t, rule, lanes)
	if leftIn[2] != 9 {
		t.Errorf("the quiet lane left in round %d, want the floor's, 9", leftIn[2])
	}
	if leftIn[0] >= leftIn[1] || leftIn[1] >= leftIn[3] {
		t.Errorf("lanes left in rounds %v, want the wider spreads later", leftIn)
	}
	for lane, result := range rule.Result().Lanes {
		n := result.Dps.GetN()
		if ci := Z90 * result.Dps.Stdev / math.Sqrt(float64(n)); ci > 1 || n != (leftIn[lane]+1)*BlockIterations {
			t.Errorf("lane %d: ± %v at %d iterations after round %d, want at most 1", lane, ci, n, leftIn[lane])
		}
	}
}

func TestSweepStopsAtTheCap(t *testing.T) {
	lanes := []madeUpLane{{0, spreadFor(1e6)}, {1, spreadFor(500)}}
	rule := newSweepRule(lanes, 1, 1, 1550)
	leftIn := decideSweepLanes(t, rule, lanes)
	if leftIn[0] != 15 || leftIn[1] != 9 {
		t.Errorf("lanes left in rounds %v, want the noisy one at the cap's short block, 15, the quiet one at the floor", leftIn)
	}
	if n := rule.Result().Lanes[0].Dps.GetN(); n != 1550 {
		t.Errorf("the capped lane ran %d, want 1,550", n)
	}
}

// Lanes 2 to 5 repeat each other, so step 2 is capped: lane 4, the second repeat, leaves with what it ran, lane 5 leaves
// with nothing, and lane 3 runs on. The repeating steps below change 0 take no part.
func TestSweepFindsTheCappedStep(t *testing.T) {
	spread := spreadFor(2500)
	lanes := []madeUpLane{{0, spread}, {1, spread}, {2, spread}, {2, spread}, {2, spread}, {2, spread}, {6, spread}, {6, spread}, {6, spread}}
	for _, c := range []struct {
		name          string
		target        float64
		maxIterations int32
		capRound      int32
	}{
		{"Target ±", 1, math.MaxInt32, 9},
		{"fixed", 0, 3000, 9},
		{"fixed under the floor", 0, 650, 6},
	} {
		rule := newSweepRule(lanes, 6, c.target, c.maxIterations)
		leftIn := decideSweepLanes(t, rule, lanes)
		result := rule.Result().Lanes
		if leftIn[4] != c.capRound || leftIn[5] != c.capRound {
			t.Errorf("%s: lanes 4 and 5 left in rounds %d and %d, want %d", c.name, leftIn[4], leftIn[5], c.capRound)
		}
		if !result[2].Capped || slices.ContainsFunc(append(slices.Clone(result[:2]), result[3:]...), func(lane *proto.StatSweepLane) bool { return lane.Capped }) {
			t.Errorf("%s: %v, want lane 2 alone capped", c.name, result)
		}
		if n := result[4].Dps.GetN(); result[4].Dropped || n != min(1000, c.maxIterations) {
			t.Errorf("%s: the second repeat holds %v, want its first %d iterations", c.name, result[4], min(1000, c.maxIterations))
		}
		if !result[5].Dropped || result[5].Dps != nil {
			t.Errorf("%s: the lane above holds %v, want it dropped with no result", c.name, result[5])
		}
		if result[3].Dropped || result[3].Dps.GetN() != (leftIn[3]+1)*BlockIterations && result[3].Dps.GetN() != c.maxIterations {
			t.Errorf("%s: the first repeat holds %v after round %d, want it run on", c.name, result[3], leftIn[3])
		}
		if c.target > 0 && leftIn[3] <= c.capRound {
			t.Errorf("%s: the first repeat left in round %d, want it to run past the cap's round", c.name, leftIn[3])
		}
		for lane := 6; lane < len(lanes); lane++ {
			if result[lane].Dropped || result[lane].Dps == nil {
				t.Errorf("%s: lane %d below change 0 holds %v, want its result", c.name, lane, result[lane])
			}
		}
	}

	single := []madeUpLane{{0, spread}, {1, spread}, {1, spread}, {3, spread}, {3, spread}}
	rule := newSweepRule(single, 5, 0, 1000)
	decideSweepLanes(t, rule, single)
	if slices.ContainsFunc(rule.Result().Lanes, func(lane *proto.StatSweepLane) bool { return lane.Capped || lane.Dropped }) {
		t.Errorf("two single repeats apart cap the stat: %v", rule.Result().Lanes)
	}
}

// A spread that is not a number reads as 0, so the lane leaves at the floor.
func TestSweepReadsAStdevThatIsNotANumberAs0(t *testing.T) {
	lanes := []madeUpLane{{0, math.Inf(1)}, {1, spreadFor(1e6)}}
	rule := newSweepRule(lanes, 2, 1, math.MaxInt32)
	rule.precision.Metric = proto.PrecisionMetric_PrecisionMetricTmi
	for round := range int32(10) {
		live := rule.Live()
		blocks := make([]MetricValues, len(live))
		for i, lane := range live {
			blocks[i] = lanes[lane].block(round, rule.maxIterations)
		}
		decision := rule.Decide(round, live, blocks)
		if round < 9 && len(decision.Leave) > 0 || round == 9 && !slices.Equal(decision.Leave, []int32{0}) {
			t.Fatalf("round %d leaves %v, want lane 0 alone at the floor", round, decision.Leave)
		}
	}
	if sd := rule.Result().Lanes[0].Tmi.Stdev; !math.IsNaN(sd) {
		t.Errorf("the lane's TMI stdev reads %v, want the sim's, not a number", sd)
	}
}

// A step that changes TMI alone is no repeat, whatever metric the run follows.
func TestSweepKeepsGoingWhileOneMetricChanges(t *testing.T) {
	spread := spreadFor(2500)
	lanes := []madeUpLane{{0, spread}, {0, spread}, {0, spread}, {0, spread}}
	rule := newSweepRule(lanes, 4, 0, 1000)
	for round := range int32(10) {
		live := rule.Live()
		blocks := make([]MetricValues, len(live))
		for i, lane := range live {
			blocks[i] = lanes[lane].block(round, 1000)
			blocks[i][4] = madeUpLane{lane, spread}.block(round, 1000)[4]
		}
		rule.Decide(round, live, blocks)
	}
	if slices.ContainsFunc(rule.Result().Lanes, func(lane *proto.StatSweepLane) bool { return lane.Capped || lane.Dropped }) {
		t.Errorf("lanes that differ in TMI alone cap the stat: %v", rule.Result().Lanes)
	}
}

// One block of a lane whose metrics alternate around 1,000, each by its own distance, which is that metric's stdev.
func alternatingBlock(distances [5]float64) MetricValues {
	var block MetricValues
	for metric, distance := range distances {
		for i := range BlockIterations {
			block[metric] = append(block[metric], 1000+distance*float64(1-2*(i%2)))
		}
	}
	return block
}

// With a target the rule carries the widest 90 % ± of the lanes each round decided, over the target until the run ends;
// without one, none.
func TestSweepCarriesTheWidestErrorOfTheLanesItDecided(t *testing.T) {
	noisy, quiet := alternatingBlock([5]float64{40, 1, 1, 1, 1}), alternatingBlock([5]float64{20, 1, 1, 1, 1})
	for _, target := range []float64{1.5, 0} {
		rule := NewSweep(&proto.RoundRule{MaxIterations: 3000, Sweep: &proto.StatSweepRule{TargetCi: target, Lanes: 2, UpwardLanes: 2}})
		if rule.ErrorCi != 0 {
			t.Fatalf("target %v: ± %v before the first round, want none", target, rule.ErrorCi)
		}
		for round := int32(0); ; round++ {
			live := rule.Live()
			blocks := []MetricValues{noisy, quiet}[:len(live)]
			decision := rule.Decide(round, live, blocks)
			want := 0.0
			if target > 0 {
				want = Z90 * 40 / math.Sqrt(float64(round+1)*BlockIterations)
			}
			if math.Abs(rule.ErrorCi-want) > 1e-9 {
				t.Fatalf("target %v, round %d: ± %v, want the noisy lane's %v", target, round, rule.ErrorCi, want)
			}
			if decision.End {
				if target > 0 && (round != 19 || rule.ErrorCi > target) {
					t.Errorf("target %v: the run ends in round %d at ± %v, want round 19 within the target", target, round, rule.ErrorCi)
				}
				break
			}
			if target > 0 && round >= 9 && rule.ErrorCi <= target {
				t.Errorf("target %v, round %d: the run goes on at ± %v, within the target", target, round, rule.ErrorCi)
			}
		}
	}

	// Lane 5 is dropped at the capped step and takes no part from that round on.
	spread := spreadFor(2500)
	lanes := []madeUpLane{{0, spread}, {1, spread}, {2, spread}, {2, spread}, {2, spread}, {9, 100 * spread}}
	rule := newSweepRule(lanes, 6, 1, math.MaxInt32)
	for round := int32(0); round <= 9; round++ {
		live := rule.Live()
		blocks := make([]MetricValues, len(live))
		for i, lane := range live {
			blocks[i] = lanes[lane].block(round, rule.maxIterations)
		}
		rule.Decide(round, live, blocks)
		widest := 0.0
		for lane := range 5 {
			widest = max(widest, rule.ci(&rule.lanes[lane]))
		}
		dropped := rule.ci(&rule.lanes[5])
		if want := map[bool]float64{true: widest, false: dropped}[round == 9]; rule.ErrorCi != want {
			t.Fatalf("round %d: ± %v, want %v (lanes 0 to 4 at %v, lane 5 at %v)", round, rule.ErrorCi, want, widest, dropped)
		}
	}
	if !rule.lanes[5].dropped {
		t.Fatal("lane 5 is not dropped, so the check above proves nothing")
	}
}

// A lane leaves in the first round where the picked metric's 90 % ± is at most the target. At a target of 1.5, a stdev
// of 40 needs (1.645 × 40 / 1.5)² = 1,925 iterations, so 2,000, and one of 80 needs 7,698, so 7,700. A stdev of 1
// leaves at the floor.
func TestSweepStopsOnThePickedMetricsNinetyPercentInterval(t *testing.T) {
	block := alternatingBlock([5]float64{1, 1, 40, 1, 80})
	for metric, want := range map[proto.PrecisionMetric]int32{
		proto.PrecisionMetric_PrecisionMetricDps: 9,
		proto.PrecisionMetric_PrecisionMetricTps: 19,
		proto.PrecisionMetric_PrecisionMetricTmi: 76,
	} {
		rule := NewSweep(&proto.RoundRule{MaxIterations: math.MaxInt32, Sweep: &proto.StatSweepRule{Metric: metric, TargetCi: 1.5, Lanes: 1, UpwardLanes: 1}})
		round := int32(0)
		for ; round < 1000 && !rule.Decide(round, []int32{0}, []MetricValues{block}).End; round++ {
		}
		if round != want {
			t.Errorf("%v: the lane left in round %d, want %d", metric, round, want)
		}
	}
}
