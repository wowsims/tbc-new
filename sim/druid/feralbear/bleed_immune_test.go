package feralbear

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
)

// Lacerate's direct hit lands on a bleed-immune target, and its Dot stays off.
func TestLacerateAgainstABleedImmuneTarget(t *testing.T) {
	target := core.FreshDefaultTargetConfig()
	target.BleedImmune = true
	lacerate := &proto.APLListItem{Action: &proto.APLAction{Action: &proto.APLAction_CastSpell{CastSpell: &proto.APLActionCastSpell{
		SpellId: &proto.ActionID{RawId: &proto.ActionID_SpellId{SpellId: 33745}},
	}}}}
	result := core.RunRaidSim(&proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(
			&proto.Player{
				Class:         proto.Class_ClassDruid,
				Race:          proto.Race_RaceTauren,
				TalentsString: DefaultTalents,
				Equipment:     core.GetGearSet("../../../ui/specs/druid/feralbear/gear_sets", "p1").GearSet,
				Spec:          DefaultSpecOptions,
				Rotation:      &proto.APLRotation{PriorityList: []*proto.APLListItem{lacerate}},
			},
			nil, nil, nil,
		),
		Encounter: &proto.Encounter{
			Duration: 60,
			Targets:  []*proto.Target{target},
		},
		SimOptions: &proto.SimOptions{Iterations: 10, RandomSeed: 101, IsTest: true},
	})
	if result.Error != nil {
		t.Fatalf("the sim failed: %s", result.Error.Message)
	}

	var metrics *proto.TargetedActionMetrics
	for _, action := range result.RaidMetrics.Parties[0].Players[0].Actions {
		if action.Id.GetSpellId() == 33745 {
			metrics = action.Targets[0]
		}
	}
	if metrics == nil || metrics.Hits+metrics.Crits == 0 {
		t.Fatalf("Lacerate's direct hit never landed on a bleed-immune target: %v", metrics)
	}
	if metrics.Ticks+metrics.CritTicks != 0 {
		t.Errorf("Lacerate ticked %d times on a bleed-immune target", metrics.Ticks+metrics.CritTicks)
	}
}
