package core

import (
	"fmt"
	"math"
	"strings"
	"testing"

	"github.com/wowsims/tbc/sim/core/proto"
)

// The rule a sweep's request builds: the base request's count without a target, and with one a cap of Max × 1,000 or,
// without a Max, the int32 range.
func TestStatSweepRequestsBuildTheRule(t *testing.T) {
	for name, c := range map[string]struct {
		target         *proto.StatSweepTarget
		wantIterations int32
		wantTarget     float64
	}{
		"no target":            {nil, 2500, 0},
		"a target with a Max":  {&proto.StatSweepTarget{Ci: 1.5, MaxIterationMultiplier: 4}, 4000, 1.5},
		"a target with no Max": {&proto.StatSweepTarget{Ci: 1.5}, math.MaxInt32, 1.5},
	} {
		data := StatSweepRequests(&proto.StatSweepRequest{
			BaseRequest: &proto.RaidSimRequest{
				Raid:       &proto.Raid{Parties: []*proto.Party{{Players: []*proto.Player{{}}}}},
				SimOptions: &proto.SimOptions{Iterations: 2500, RandomSeed: 1},
			},
			BonusStats:  []*proto.UnitStats{{}, {}, {}},
			UpwardLanes: 2,
			Metric:      proto.PrecisionMetric_PrecisionMetricTps,
			Target:      c.target,
		})
		if data.Error != nil {
			t.Fatalf("%s: %v", name, data.Error)
		}
		sweep := data.Rule.Sweep
		if data.Rule.MaxIterations != c.wantIterations || sweep.TargetCi != c.wantTarget {
			t.Errorf("%s: at most %d iterations to a target of %v, want %d and %v", name, data.Rule.MaxIterations, sweep.TargetCi, c.wantIterations, c.wantTarget)
		}
		if sweep.Lanes != 3 || sweep.UpwardLanes != 2 || sweep.Metric != proto.PrecisionMetric_PrecisionMetricTps || len(data.Lanes) != 3 {
			t.Errorf("%s: the rule is %v over %d lanes, want 3 lanes, 2 of them upward, on TPS", name, sweep, len(data.Lanes))
		}
	}
}

// A target of 0 or below, or one that is not a number, is an error that names ci. Deciding a round refuses a rule whose
// target_ci is below 0 or not a number, where 0 is the rule without a target.
func TestStatSweepTargetOfZeroIsAnError(t *testing.T) {
	for _, ci := range []float64{0, -1, math.NaN()} {
		request := func() *proto.StatSweepRequest {
			return &proto.StatSweepRequest{
				BaseRequest: &proto.RaidSimRequest{
					Raid:       &proto.Raid{Parties: []*proto.Party{{Players: []*proto.Player{{}}}}},
					SimOptions: &proto.SimOptions{Iterations: 2500, RandomSeed: 1, IsTest: true},
				},
				BonusStats:  []*proto.UnitStats{{}, {}},
				UpwardLanes: 1,
				Target:      &proto.StatSweepTarget{Ci: ci, MaxIterationMultiplier: 4},
			}
		}
		if data := StatSweepRequests(request()); !strings.Contains(data.Error.GetMessage(), "StatSweepTarget.ci") || data.Rule != nil {
			t.Errorf("ci %v: the requests are %v, want only an error naming ci", ci, data)
		}
		progress := make(chan *proto.ProgressMetrics, 10)
		StatSweepAsync(request(), progress, fmt.Sprintf("sweep-target-%v", ci))
		if final := (<-progress).FinalSweepResult; !strings.Contains(final.GetError().GetMessage(), "StatSweepTarget.ci") {
			t.Errorf("ci %v: the run ended with %v, want an error naming ci", ci, final)
		}
	}
	for _, targetCi := range []float64{-1, math.NaN()} {
		decided := RoundDecide(&proto.RoundDecideRequest{
			Rule:   &proto.RoundRule{MaxIterations: 1000, Sweep: &proto.StatSweepRule{Lanes: 1, UpwardLanes: 1, TargetCi: targetCi}},
			Live:   []int32{0},
			Blocks: []*proto.RoundBlock{{Lane: 0, Player: &proto.UnitMetrics{}}},
		})
		if !strings.Contains(decided.Error.GetMessage(), "target_ci") {
			t.Errorf("target_ci %v: deciding the round gave %v, want a refusal naming target_ci", targetCi, decided)
		}
	}
}
