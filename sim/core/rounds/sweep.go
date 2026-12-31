package rounds

import (
	"math"
	"slices"

	"github.com/wowsims/tbc/sim/core/proto"
)

type sweepLane struct {
	metrics [5]Sums
	left    bool
	dropped bool
	capped  bool
}

// The stat sweep's rule over one stat's steps. Each lane folds its five metrics one value at a time, so a lane's
// result is a plain sim's of its request at the same seed and count. A lane decides alone: without a target every lane
// runs the count. With one, a lane leaves once it has FloorIterations and its metric's 90 % ± is at most the target, or
// at the cap. In the round where the lanes reach FloorIterations, or the count when it is lower, an upward lane whose
// five sums equal the lane below's bit for bit is a repeat. At the first lane i where lanes i-1 and i both repeat,
// step i-2 is the capped step, lane i leaves with its iterations and every upward lane above it leaves with no result.
type Sweep struct {
	precision     *proto.StatSweepRule
	maxIterations int32
	lanes         []sweepLane
	ErrorCi       float64 // With a target, the widest 90 % ± among the lanes the last round decided, those dropped at the capped step left out; 0 before the first round.
}

func NewSweep(rule *proto.RoundRule) *Sweep {
	return &Sweep{precision: rule.Sweep, maxIterations: rule.MaxIterations, lanes: make([]sweepLane, rule.Sweep.Lanes)}
}

// What the rule needs to go on after the rounds it decided. Rounds is left for the caller to set.
func (s *Sweep) Save() *proto.RoundState {
	state := &proto.RoundState{}
	for _, lane := range s.lanes {
		saved := &proto.StatSweepLaneState{Left: lane.left, Dropped: lane.dropped, Capped: lane.capped}
		for _, sums := range lane.metrics {
			saved.Metrics = append(saved.Metrics, sums.Proto())
		}
		state.SweepLanes = append(state.SweepLanes, saved)
	}
	return state
}

func (s *Sweep) Load(state *proto.RoundState) {
	for i, saved := range state.GetSweepLanes() {
		lane := &s.lanes[i]
		lane.left, lane.dropped, lane.capped = saved.Left, saved.Dropped, saved.Capped
		for metric, sums := range saved.Metrics {
			lane.metrics[metric] = SumsOf(sums)
		}
	}
}

// Whether the lanes run to a target: a target_ci above 0.
func (s *Sweep) IsPrecisionRun() bool {
	return s.precision.TargetCi > 0
}

// The lanes that have not left, ascending.
func (s *Sweep) Live() []int32 {
	var live []int32
	for i, lane := range s.lanes {
		if !lane.left {
			live = append(live, int32(i))
		}
	}
	return live
}

func (s *Sweep) Extract(_ int32, result *proto.RaidSimResult) MetricValues {
	return MetricValuesOf(result)
}

func (s *Sweep) Decide(round int32, live []int32, blocks []MetricValues) Decision {
	for i, index := range live {
		lane := &s.lanes[index]
		for metric, values := range blocks[i] {
			for _, value := range values {
				lane.metrics[metric].Add(value)
			}
		}
	}

	var leave []int32
	floor := min(FloorIterations, s.maxIterations)
	if start := int64(round) * BlockIterations; start < int64(floor) && start+BlockIterations >= int64(floor) {
		leave = s.findCap()
	}
	for _, index := range live {
		lane := &s.lanes[index]
		n := lane.metrics[0].N
		if !lane.left && (n >= s.maxIterations || (s.IsPrecisionRun() && n >= floor && s.ci(lane) <= s.precision.TargetCi)) {
			lane.left = true
			leave = append(leave, index)
		}
	}
	slices.Sort(leave)
	if s.IsPrecisionRun() {
		s.ErrorCi = 0
		for _, index := range live {
			if lane := &s.lanes[index]; !lane.dropped {
				s.ErrorCi = max(s.ErrorCi, s.ci(lane))
			}
		}
	}
	if !slices.ContainsFunc(s.lanes, func(lane sweepLane) bool { return !lane.left }) {
		return Decision{Leave: leave, End: true}
	}
	return Decision{Leave: leave, ProjectedIterations: s.projected()}
}

// Marks the capped step, and returns the lanes that leave for it: the second repeat, which keeps its iterations, and
// every upward lane above it, which keeps none.
func (s *Sweep) findCap() []int32 {
	repeats := func(i int) bool { return sameBits(s.lanes[i].metrics, s.lanes[i-1].metrics) }
	upward := int(s.precision.UpwardLanes)
	for i := 2; i < upward; i++ {
		if !repeats(i-1) || !repeats(i) {
			continue
		}
		s.lanes[i-2].capped = true
		var leave []int32
		for above := i; above < upward; above++ {
			s.lanes[above].left = true
			s.lanes[above].dropped = above > i
			leave = append(leave, int32(above))
		}
		return leave
	}
	return nil
}

func sameBits(a, b [5]Sums) bool {
	for metric := range a {
		if a[metric].N != b[metric].N || math.Float64bits(a[metric].Sum) != math.Float64bits(b[metric].Sum) ||
			math.Float64bits(a[metric].SumSq) != math.Float64bits(b[metric].SumSq) {
			return false
		}
	}
	return true
}

// The picked metric's stdev, 0 where it is not a number.
func (s *Sweep) stdev(lane *sweepLane) float64 {
	if sd := lane.metrics[MetricIndex(s.precision.Metric)].Stdev(); !math.IsNaN(sd) {
		return sd
	}
	return 0
}

// The 90 % ± of the picked metric's mean, in the metric's unit.
func (s *Sweep) ci(lane *sweepLane) float64 {
	return HalfWidth(Z90, s.stdev(lane), float64(lane.metrics[0].N))
}

// The iterations every lane together is expected to reach: each lane that left at what it ran, and each live lane at
// the count without a target, or with one at the whole blocks its ± asks for, at least the floor and what it ran and
// at most the cap.
func (s *Sweep) projected() int64 {
	var total int64
	for i := range s.lanes {
		lane := &s.lanes[i]
		switch {
		case lane.left:
			total += int64(lane.metrics[0].N)
		case !s.IsPrecisionRun():
			total += int64(s.maxIterations)
		default:
			ratio := Z90 * s.stdev(lane) / s.precision.TargetCi
			needed := math.Ceil(ratio*ratio/BlockIterations) * BlockIterations
			total += int64(math.Min(math.Max(needed, math.Max(float64(lane.metrics[0].N), FloorIterations)), float64(s.maxIterations)))
		}
	}
	return total
}

// Every lane that has left (its metrics as a plain sim of its request reports them, or that it was dropped), and the
// capped step.
func (s *Sweep) Result() *proto.StatSweepResult {
	result := &proto.StatSweepResult{}
	for _, lane := range s.lanes {
		out := &proto.StatSweepLane{Dropped: lane.dropped, Capped: lane.capped}
		if lane.left && !lane.dropped {
			samples := make([]*proto.StatSweepSample, len(lane.metrics))
			for metric, sums := range lane.metrics {
				samples[metric] = sweepSample(sums)
			}
			out.Dps, out.Hps, out.Tps, out.Dtps, out.Tmi = samples[0], samples[1], samples[2], samples[3], samples[4]
		}
		result.Lanes = append(result.Lanes, out)
	}
	return result
}

// The sim's own mean and stdev of a metric's values, without Sums.Stdev's floor at 0, so the sample has a plain sim's
// bits.
func sweepSample(sums Sums) *proto.StatSweepSample {
	return &proto.StatSweepSample{Avg: sums.Mean(), Stdev: math.Sqrt(sums.Variance()), N: sums.N}
}
