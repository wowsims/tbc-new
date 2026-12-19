package core

import (
	"testing"

	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

// A health fight presims its duration unless the request carries the estimate, and with it runs no presim at all.
func TestHealthFightSkipsItsPresimWithACarriedEstimate(t *testing.T) {
	request := &proto.RaidSimRequest{
		Raid:       &proto.Raid{},
		Encounter:  &proto.Encounter{UseHealth: true, Targets: []*proto.Target{FreshDefaultTargetConfig()}},
		SimOptions: &proto.SimOptions{Iterations: 1, RandomSeed: 1, IsTest: true},
	}
	if !requestNeedsPresim(request) {
		t.Fatal("a health fight with no estimate needs no presim, want it to")
	}
	request.SimOptions.HealthFightEstimate = &proto.HealthFightEstimate{AvgIterationDuration: 90}
	if requestNeedsPresim(request) {
		t.Fatal("a health fight with an estimate needs a presim, want none")
	}
	started := false
	if result := NewSim(request, simsignals.CreateSignals()).runPresims(request, func() { started = true }, nil); result != nil || started {
		t.Fatalf("runPresims with an estimate started %v and gave %v, want no presim", started, result)
	}
}
