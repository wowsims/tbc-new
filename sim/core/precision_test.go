package core

import (
	"math"
	"strings"
	"testing"

	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

// A Target ± run's cap is Max thousand iterations, held to the int32 range. Without a Max it is the request's
// iterations, and with neither there is no cap.
func TestSimTargetCap(t *testing.T) {
	for name, c := range map[string]struct {
		multiplier, iterations int32
		want                   int32
	}{
		"a Max":                       {3, 12500, 3000},
		"a Max past the int32 range":  {math.MaxInt32, 0, math.MaxInt32},
		"no Max, the iterations":      {0, 12500, 12500},
		"no Max and no iterations":    {0, 0, math.MaxInt32},
		"no Max, negative iterations": {0, -5, math.MaxInt32},
	} {
		options := &proto.SimOptions{Iterations: c.iterations, Precision: &proto.SimPrecision{TargetErrorPct: 0.2, MaxIterationMultiplier: c.multiplier}}
		if got := simMaxIterations(options); got != c.want {
			t.Errorf("%s: cap %d, want %d", name, got, c.want)
		}
	}
}

// A precision with a target of 0 or below, or one that is not a number, ends the run with an error that names
// target_error_pct, on every entry and in a round decision. The run builds nothing first.
func TestSimTargetOfZeroIsAnError(t *testing.T) {
	for _, target := range []float64{0, -0.5, math.NaN()} {
		request := func() *proto.RaidSimRequest {
			return &proto.RaidSimRequest{SimOptions: &proto.SimOptions{Iterations: 1000, IsTest: true, Precision: &proto.SimPrecision{TargetErrorPct: target}}}
		}
		for entry, run := range map[string]func() *proto.RaidSimResult{
			"one goroutine":   func() *proto.RaidSimResult { return RunRaidSim(request()) },
			"many goroutines": func() *proto.RaidSimResult { return RunRaidSimConcurrent(request()) },
			"with progress": func() *proto.RaidSimResult {
				progress := make(chan *proto.ProgressMetrics, 1)
				RunSim(request(), progress, simsignals.CreateSignals())
				final, open := <-progress
				if _, stillOpen := <-progress; !open || stillOpen {
					t.Errorf("target %v: progress sent %v and stayed open, want the final result and then closed", target, final)
				}
				return final.GetFinalRaidResult()
			},
		} {
			if result := run(); !strings.Contains(result.GetError().GetMessage(), "target_error_pct") {
				t.Errorf("target %v, %s: the run ended with %v, want an error naming target_error_pct", target, entry, result.GetError())
			}
		}
		decided := RoundDecide(&proto.RoundDecideRequest{
			Rule:   &proto.RoundRule{MaxIterations: 1000, Sim: &proto.SimPrecision{TargetErrorPct: target}},
			Live:   []int32{0},
			Blocks: []*proto.RoundBlock{{Lane: 0, Player: &proto.UnitMetrics{}}},
		})
		if !strings.Contains(decided.Error.GetMessage(), "target_error_pct") || decided.State != nil {
			t.Errorf("target %v: deciding the round gave %v, want a refusal naming target_error_pct and no state", target, decided)
		}
	}
}
