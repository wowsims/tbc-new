package feralcat

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
)

func castSpell(spellID int32) *proto.APLListItem {
	return &proto.APLListItem{Action: &proto.APLAction{Action: &proto.APLAction_CastSpell{CastSpell: &proto.APLActionCastSpell{
		SpellId: &proto.ActionID{RawId: &proto.ActionID_SpellId{SpellId: spellID}},
	}}}}
}

// Rake's direct hit lands on a bleed-immune target, so it builds the combo points Rip spends, while its Dot
// stays off. Rip is a bleed in full: every cast misses and none ticks.
func TestRakeAndRipAgainstABleedImmuneTarget(t *testing.T) {
	target := core.FreshDefaultTargetConfig()
	target.BleedImmune = true
	result := core.RunRaidSim(&proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(
			&proto.Player{
				Class:         proto.Class_ClassDruid,
				Race:          proto.Race_RaceNightElf,
				TalentsString: DefaultTalents,
				Equipment:     core.GetGearSet("../../../ui/specs/druid/feralcat/gear_sets", "p1_realistic_6p").GearSet,
				Spec:          DefaultSpecOptions,
				Rotation:      &proto.APLRotation{PriorityList: []*proto.APLListItem{castSpell(27008), castSpell(27003)}},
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

	metrics := map[int32]*proto.TargetedActionMetrics{}
	for _, action := range result.RaidMetrics.Parties[0].Players[0].Actions {
		metrics[action.Id.GetSpellId()] = action.Targets[0]
	}
	rake, rip := metrics[27003], metrics[27008]
	if rake == nil || rake.Hits+rake.Crits == 0 {
		t.Fatalf("Rake's direct hit never landed on a bleed-immune target: %v", rake)
	}
	if rake.Ticks+rake.CritTicks != 0 {
		t.Errorf("Rake ticked %d times on a bleed-immune target", rake.Ticks+rake.CritTicks)
	}
	if rip == nil || rip.Casts == 0 || rip.Misses != rip.Casts || rip.Hits+rip.Crits+rip.Ticks+rip.CritTicks != 0 {
		t.Errorf("Rip landed on a bleed-immune target: %v", rip)
	}
}

// The default rotation casts no Rip at a bleed-immune target, where every Rip misses, and spends its combo points
// elsewhere; at a target that takes bleeds it keeps Rip up.
func TestDefaultRotationSkipsRipOnABleedImmuneTarget(t *testing.T) {
	ripCasts := func(bleedImmune bool) int32 {
		target := core.FreshDefaultTargetConfig()
		target.BleedImmune = bleedImmune
		result := core.RunRaidSim(&proto.RaidSimRequest{
			Raid: core.SinglePlayerRaidProto(
				&proto.Player{
					Class:         proto.Class_ClassDruid,
					Race:          proto.Race_RaceNightElf,
					TalentsString: DefaultTalents,
					Equipment:     core.GetGearSet("../../../ui/specs/druid/feralcat/gear_sets", "p1_realistic_6p").GearSet,
					Spec:          DefaultSpecOptions,
					Rotation:      core.GetAplRotation("../../../ui/specs/druid/feralcat/apls", "default").Rotation,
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
		for _, action := range result.RaidMetrics.Parties[0].Players[0].Actions {
			if action.Id.GetSpellId() == 27008 {
				return action.Targets[0].Casts
			}
		}
		return 0
	}
	if casts := ripCasts(true); casts != 0 {
		t.Errorf("the rotation cast Rip %d times at a bleed-immune target", casts)
	}
	if casts := ripCasts(false); casts == 0 {
		t.Errorf("the rotation never cast Rip at a target that takes bleeds")
	}
}
