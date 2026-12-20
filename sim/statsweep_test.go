package sim

import (
	"math"
	"slices"
	"sync"
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/rounds"
	"github.com/wowsims/tbc/sim/core/simsignals"
	"github.com/wowsims/tbc/sim/core/stats"
	googleProto "google.golang.org/protobuf/proto"
)

// One stat's sweep of the Fury warrior as the UI sends it: offsets in walk order, change 0 first, then the steps above
// it going up, then the steps below it going down, each lane's bonus stats the player's own plus base and the offset.
func furySweepRequest(stat stats.UnitStat, base float64, offsets []float64, iterations int32, target *proto.StatSweepTarget) *proto.StatSweepRequest {
	request := fixedAt(precisionWarriorRequest(), iterations)
	// A short fight keeps the runs quick.
	request.Encounter.Duration = 60
	request.SimOptions.UseLabeledRands = true
	sweep := &proto.StatSweepRequest{BaseRequest: request, Metric: proto.PrecisionMetric_PrecisionMetricDps, Target: target}
	for _, offset := range offsets {
		bonus := &proto.UnitStats{Stats: make([]float64, stats.ProtoStatsLen), PseudoStats: make([]float64, stats.PseudoStatsLen)}
		stat.AddToStatsProto(bonus, base+offset)
		sweep.BonusStats = append(sweep.BonusStats, bonus)
		if offset >= 0 {
			sweep.UpwardLanes++
		}
	}
	return sweep
}

// The native run's result, as the async route sends it last, and the progress reports before it.
func runFurySweep(id string, request *proto.StatSweepRequest) (*proto.StatSweepResult, []*proto.ProgressMetrics) {
	progress := make(chan *proto.ProgressMetrics, 100)
	core.StatSweepAsync(googleProto.Clone(request).(*proto.StatSweepRequest), progress, id)
	var reports []*proto.ProgressMetrics
	for message := range progress {
		if message.FinalSweepResult != nil {
			return message.FinalSweepResult, reports
		}
		reports = append(reports, message)
	}
	return nil, reports
}

var (
	strengthOffsets = []float64{0, 10, 20, -10, -20}
	hitOffsets      = []float64{0, 10, 20, 30, -10}
	// Whole expertise points: 4 rating is just over the 3.94 one point takes, so every step moves expertise.
	expertiseOffsets = []float64{0, 4, 8, 12, -4}
)

// Far above the dual wield white hit cap: 600 melee hit rating is 38% before gear and talents.
const cappedMeleeHitRating = 600

// Strength in fixed mode with a short last block and at a target, melee hit rating far above the cap in both, and
// expertise rating in whole points, which TBC floors to quarter percents.
func furySweeps() map[string]*proto.StatSweepRequest {
	strength, hit := stats.UnitStatFromStat(stats.Strength), stats.UnitStatFromStat(stats.MeleeHitRating)
	// A minute's Fury fight spreads about 190 DPS, so a ± of 7.8 stops the steps near 1,700 iterations, apart from each other.
	target := &proto.StatSweepTarget{Ci: 7.8}
	return map[string]*proto.StatSweepRequest{
		"Strength, fixed":      furySweepRequest(strength, 0, strengthOffsets, 1050, nil),
		"Strength, Target ±":   furySweepRequest(strength, 0, strengthOffsets, 1050, target),
		"capped hit, fixed":    furySweepRequest(hit, cappedMeleeHitRating, hitOffsets, 1050, nil),
		"capped hit, Target ±": furySweepRequest(hit, cappedMeleeHitRating, hitOffsets, 1050, target),
		"expertise, fixed":     furySweepRequest(stats.UnitStatFromStat(stats.ExpertiseRating), 0, expertiseOffsets, 1050, nil),
	}
}

// The native result and progress reports of each of furySweeps, run once for every test that reads them.
var (
	furySweepResults  = map[string]*proto.StatSweepResult{}
	furySweepProgress = map[string][]*proto.ProgressMetrics{}
)

func furySweepResult(name string, request *proto.StatSweepRequest) *proto.StatSweepResult {
	if furySweepResults[name] == nil {
		furySweepResults[name], furySweepProgress[name] = runFurySweep("stat-sweep "+name, request)
	}
	return furySweepResults[name]
}

func sweepBytes(t *testing.T, result *proto.StatSweepResult) []byte {
	t.Helper()
	bytes, err := googleProto.MarshalOptions{Deterministic: true}.Marshal(result)
	if err != nil {
		t.Fatal(err)
	}
	return bytes
}

// The sweep's rounds decided by RoundDecide alone, as the browser runs them: each block cut to what the browser sends
// and the state round-tripped as bytes.
type roundDecideSweep struct {
	t      *testing.T
	rule   *proto.RoundRule
	state  *proto.RoundState
	result *proto.StatSweepResult
	error  float64 // The last round's.
}

func (r *roundDecideSweep) Extract(lane int32, result *proto.RaidSimResult) *proto.RoundBlock {
	return browserBlock(lane, result)
}

func (r *roundDecideSweep) Decide(round int32, live []int32, blocks []*proto.RoundBlock) rounds.Decision {
	got := core.RoundDecide(&proto.RoundDecideRequest{Rule: r.rule, State: r.state, Round: round, Live: live, Blocks: blocks})
	if got.Error != nil {
		r.t.Fatalf("round %d: RoundDecide failed %v", round, got.Error)
	}
	r.state = overTheWire(r.t, got.State)
	r.result = got.Sweep
	r.error = got.PrecisionError
	return rounds.Decision{Leave: got.Leave, End: got.End, ProjectedIterations: got.ProjectedIterations}
}

// Within the 1e-8 absolute or 1e-9 relative difference CompareConcurrentSimResultsTest allows.
func withinCombiningNoise(got, want float64) bool {
	diff := math.Abs(got - want)
	return diff <= 1e-8 || diff <= 1e-9*min(math.Abs(got), math.Abs(want))
}

// A sweep run on RunLanes with every round decided by RoundDecide equals the native entry point's byte for byte, and each
// kept lane's five metrics are a plain sim's of that lane's request at the same seed and count. A lane folds every
// value one at a time and a plain sim combines its blocks, so the two agree within the float noise of that combining,
// the tolerance CompareConcurrentSimResultsTest holds results to.
func TestStatSweepLanesThroughRoundDecideArePlainSims(t *testing.T) {
	for name, request := range furySweeps() {
		native := furySweepResult(name, request)
		if native.Error != nil {
			t.Fatalf("%s: %v", name, native.Error)
		}
		data := core.StatSweepRequests(googleProto.Clone(request).(*proto.StatSweepRequest))
		decider := &roundDecideSweep{t: t, rule: data.Rule}
		if err := core.RunLanes(core.RunLanesOptions[*proto.RoundBlock]{
			LaneCount:     int32(len(data.Lanes)),
			LaneRequest:   laneClones(data.Lanes),
			MaxIterations: data.Rule.MaxIterations,
			Workers:       2,
			Rule:          decider,
			Signals:       simsignals.CreateSignals(),
		}); err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		if !slices.Equal(sweepBytes(t, decider.result), sweepBytes(t, native)) {
			t.Errorf("%s: RoundDecide's run gives %v, the native run %v", name, decider.result, native)
		}
		reports := furySweepProgress[name]
		if last := reports[len(reports)-1]; last.PrecisionError != decider.error {
			t.Errorf("%s: the native run's last report carries ± %v, RoundDecide's last round %v", name, last.PrecisionError, decider.error)
		}

		stops := map[int32]bool{}
		plains := make([]*proto.RaidSimResult, len(native.Lanes))
		var wg sync.WaitGroup
		for lane, got := range native.Lanes {
			if got.Dropped {
				continue
			}
			stops[got.Dps.N] = true
			plain := googleProto.Clone(data.Lanes[lane]).(*proto.RaidSimRequest)
			plain.SimOptions.SaveAllValues = false
			plain.SimOptions.Iterations = got.Dps.N
			wg.Go(func() { plains[lane] = core.RunRaidSim(plain) })
		}
		wg.Wait()
		for lane, got := range native.Lanes {
			if got.Dropped {
				continue
			}
			player := plains[lane].RaidMetrics.Parties[0].Players[0]
			for i, want := range []*proto.DistributionMetrics{player.Dps, player.Hps, player.Threat, player.Dtps, player.Tmi} {
				sample := []*proto.StatSweepSample{got.Dps, got.Hps, got.Tps, got.Dtps, got.Tmi}[i]
				if !withinCombiningNoise(sample.Avg, want.Avg) || !withinCombiningNoise(sample.Stdev, want.Stdev) || sample.N != want.AggregatorData.N {
					t.Errorf("%s: lane %d's metric %d is %v ± %v over %d, a plain sim's %v ± %v over %d", name, lane, i, sample.Avg, sample.Stdev, sample.N, want.Avg, want.Stdev, want.AggregatorData.N)
				}
			}
		}
		if name == "Strength, Target ±" && len(stops) < 2 {
			t.Errorf("%s: every kept lane stopped at %v, want lanes that stop apart", name, stops)
		}
	}
}

// A Target ± sweep reports its target throughout, no ± before its first decision and the widest ± of its lanes after. A
// fixed sweep reports neither.
func TestStatSweepProgressCarriesTheWidestErrorOfTheLanes(t *testing.T) {
	for name, request := range furySweeps() {
		furySweepResult(name, request)
		target := request.GetTarget().GetCi()
		decided := false
		for i, report := range furySweepProgress[name] {
			decided = decided || report.TotalIterations > 0
			if report.PrecisionTarget != target || (report.PrecisionError > 0) != (target > 0 && decided) {
				t.Fatalf("%s, report %d of %d iterations: ± %v against %v, want the target %v and a ± from the first decision on",
					name, i, report.TotalIterations, report.PrecisionError, report.PrecisionTarget, target)
			}
		}
		if !decided {
			t.Errorf("%s: no report after the first decision", name)
		}
	}
}

// Melee hit rating far above the cap changes nothing, so change 0 is the capped step: the second step above it leaves with its
// first 1,000 iterations, the one above that leaves with no result, the first step above it runs on as any step, and the
// step below change 0 runs as any step.
func TestStatSweepFindsTheCappedStep(t *testing.T) {
	for name, request := range furySweeps() {
		result := furySweepResult(name, request)
		lanes := result.Lanes
		if name == "Strength, fixed" || name == "Strength, Target ±" || name == "expertise, fixed" {
			if slices.ContainsFunc(lanes, func(lane *proto.StatSweepLane) bool { return lane.Capped || lane.Dropped }) {
				t.Errorf("%s: %v, want no capped step", name, lanes)
			}
			continue
		}
		if !lanes[0].Capped || lanes[2].Dps.GetN() != 1000 || !lanes[3].Dropped || lanes[3].Dps != nil || lanes[1].Dropped || lanes[4].Dropped {
			t.Errorf("%s: %v, want change 0 capped, lane 2 at 1,000, lane 3 dropped, lanes 1 and 4 run", name, lanes)
		}
		if n := lanes[1].Dps.GetN(); request.Target == nil && n != 1050 {
			t.Errorf("%s: the first repeat ran %d, want the count", name, n)
		}
	}
}

// An abort once a lane has left ends the run with the abort, and the result keeps every lane a progress message showed
// as left.
func TestStatSweepAbortKeepsTheLanesThatLeft(t *testing.T) {
	const requestId = "stat-sweep-abort"
	// The capped step's second repeat leaves at 1,000 iterations, and the other steps run on to the count.
	request := furySweepRequest(stats.UnitStatFromStat(stats.MeleeHitRating), cappedMeleeHitRating, hitOffsets, 50000, nil)
	progress := make(chan *proto.ProgressMetrics, 100)
	core.StatSweepAsync(request, progress, requestId)
	var shown *proto.StatSweepResult
	for message := range progress {
		if final := message.FinalSweepResult; final != nil {
			if final.Error.GetType() != proto.ErrorOutcomeType_ErrorOutcomeAborted {
				t.Fatalf("the run ended with %v, want the abort", final.Error)
			}
			if shown == nil {
				t.Fatal("no progress message showed a lane that left")
			}
			for lane, got := range final.Lanes {
				if shown.Lanes[lane].Dps != nil && !googleProto.Equal(got, shown.Lanes[lane]) {
					t.Errorf("lane %d: the result holds %v, where progress showed %v", lane, got, shown.Lanes[lane])
				}
			}
			if !slices.ContainsFunc(final.Lanes, func(lane *proto.StatSweepLane) bool { return lane.Dps == nil && !lane.Dropped }) {
				t.Errorf("every lane left before the abort: %v", final.Lanes)
			}
			return
		}
		if shown == nil && slices.ContainsFunc(message.SweepLanes.GetLanes(), func(lane *proto.StatSweepLane) bool { return lane.Dps != nil }) {
			shown = message.SweepLanes
			simsignals.AbortById(requestId)
		}
	}
	t.Fatal("the run sent no final result")
}
