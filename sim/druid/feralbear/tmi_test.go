package feralbear

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
)

// Leaving bear form lowers the maximum health. That is no hit, so it does not count for TMI (#574).
func TestLeavingBearFormIsNoDamageTaken(t *testing.T) {
	// A target that never swings, so nothing else takes health.
	target := core.FreshDefaultTargetConfig()
	target.SwingSpeed = 0

	raid := core.SinglePlayerRaidProto(
		&proto.Player{
			Class:         proto.Class_ClassDruid,
			Race:          proto.Race_RaceNightElf,
			TalentsString: DefaultTalents,
			Equipment:     core.GetGearSet("../../../ui/specs/druid/feralbear/gear_sets", "p1").GearSet,
			Consumables:   &proto.ConsumesSpec{},
			Spec:          DefaultSpecOptions,
			HealingModel:  &proto.HealingModel{BurstWindow: 6},
			Rotation: core.APLRotationFromJsonString(`{"type": "TypeAPL", "priorityList": [
				{"action": {"condition": {"auraIsInactive": {"auraId": {"spellId": 9634}}}, "castSpell": {"spellId": {"spellId": 9634}}}},
				{"action": {"condition": {"cmp": {"op": "OpGe", "lhs": {"currentTime": {}}, "rhs": {"const": {"val": "10s"}}}}, "cancelAura": {"auraId": {"spellId": 9634}}}}
			]}`),
		},
		nil, nil, nil,
	)
	raid.Tanks = []*proto.UnitReference{{Type: proto.UnitReference_Player, Index: 0}}

	result := core.RunRaidSim(&proto.RaidSimRequest{
		Raid:       raid,
		Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{target}},
		SimOptions: &proto.SimOptions{Iterations: 1, RandomSeed: 101, IsTest: true},
	})
	if result.Error != nil {
		t.Fatalf("the sim failed: %s", result.Error.Message)
	}

	metrics := result.RaidMetrics.Parties[0].Players[0]
	formCasts := int32(0)
	for _, action := range metrics.Actions {
		if action.Id.GetSpellId() == 9634 {
			formCasts += action.Targets[0].Casts
		}
	}
	if formCasts < 2 {
		t.Fatalf("%d Dire Bear Form casts, want the druid to leave the form and go back", formCasts)
	}
	if metrics.Dtps.Avg != 0 || metrics.Tmi.Avg != 0 {
		t.Errorf("DTPS %0.2f and TMI %0.2f with no damage taken, want 0", metrics.Dtps.Avg, metrics.Tmi.Avg)
	}
}
