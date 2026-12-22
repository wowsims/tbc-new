package dps

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
)

// Endless Rage: 25% more rage from white hits, in every iteration.
func TestEndlessRageWhiteHitRage(t *testing.T) {
	// White hits only, so both runs roll the same swings.
	whiteHitRage := func(talents string) float64 {
		result := core.RunRaidSim(&proto.RaidSimRequest{
			Raid: core.SinglePlayerRaidProto(
				&proto.Player{
					Class:         proto.Class_ClassWarrior,
					Race:          proto.Race_RaceOrc,
					TalentsString: talents,
					Equipment:     core.GetGearSet("../../../ui/specs/warrior/dps/gear_sets", "p1_arms").GearSet,
					Spec:          DefaultOptions,
					Rotation:      core.APLRotationFromJsonString(`{"type": "TypeAPL"}`),
				},
				nil, nil, nil,
			),
			Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.FreshDefaultTargetConfig()}},
			SimOptions: &proto.SimOptions{Iterations: 3, RandomSeed: 101, IsTest: true},
		})
		if result.Error != nil {
			t.Fatalf("the sim failed: %s", result.Error.Message)
		}
		rage := 0.0
		for _, resource := range result.RaidMetrics.Parties[0].Players[0].Resources {
			if resource.Type == proto.ResourceType_ResourceTypeRage && resource.Id.GetOtherId() == proto.OtherAction_OtherActionAttack {
				rage += resource.Gain
			}
		}
		return rage
	}

	// The last digit is Endless Rage.
	without := whiteHitRage("32005011352010500221050")
	with := whiteHitRage("32005011352010500221051")
	if without <= 0 || !core.WithinToleranceFloat64(without*1.25, with, 0.01) {
		t.Errorf("white hits gave %0.2f rage without Endless Rage and %0.2f with it, want %0.2f", without, with, without*1.25)
	}
}
