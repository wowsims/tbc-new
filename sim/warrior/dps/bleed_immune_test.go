package dps

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
)

// Deep Wounds misses a bleed-immune target in full and leaves no Dot, which Blood Frenzy then has nothing
// to time its debuff by.
func TestArmsAgainstABleedImmuneTarget(t *testing.T) {
	target := core.FreshDefaultTargetConfig()
	target.BleedImmune = true
	result := core.RunRaidSim(&proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(
			&proto.Player{
				Class:         proto.Class_ClassWarrior,
				Race:          proto.Race_RaceOrc,
				TalentsString: DefaultArmsTalents,
				Equipment:     core.GetGearSet("../../../ui/specs/warrior/dps/gear_sets", "p1_arms").GearSet,
				Consumables:   DefaultConsumables,
				Spec:          DefaultOptions,
				Rotation:      core.GetAplRotation("../../../ui/specs/warrior/dps/apls", "arms").Rotation,
			},
			nil, nil, nil,
		),
		Encounter: &proto.Encounter{
			Duration: 120,
			Targets:  []*proto.Target{target},
		},
		SimOptions: &proto.SimOptions{Iterations: 20, RandomSeed: 101, IsTest: true},
	})
	if result.Error != nil {
		t.Fatalf("the sim failed: %s", result.Error.Message)
	}
	if result.RaidMetrics.Dps.Avg <= 0 {
		t.Fatal("the warrior dealt no damage")
	}
}
