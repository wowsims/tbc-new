package dps

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
)

// A Rend that misses with no Rend up leaves no Dot, which Blood Frenzy then has nothing to time its debuff by.
// Activating the debuff with that 0 duration panics.
func TestArmsBloodFrenzyMissedRend(t *testing.T) {
	target := core.FreshDefaultTargetConfig()
	target.Level = core.CharacterLevel + 13 // a high-level target, where Rend can miss
	result := core.RunRaidSim(&proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(
			&proto.Player{
				Class:         proto.Class_ClassWarrior,
				Race:          proto.Race_RaceOrc,
				TalentsString: DefaultArmsTalents,
				Equipment:     core.GetGearSet("../../../ui/specs/warrior/dps/gear_sets", "p1_arms").GearSet,
				Consumables:   DefaultConsumables,
				Spec:          DefaultOptions,
				Rotation:      core.APLRotationFromJsonString(rendOnlyAPL),
			},
			nil, nil, nil,
		),
		Encounter: &proto.Encounter{
			Duration: 120,
			Targets:  []*proto.Target{target},
		},
		SimOptions: &proto.SimOptions{Iterations: 100, RandomSeed: 101, IsTest: true},
	})
	if result.Error != nil {
		t.Fatalf("the sim failed: %s", result.Error.Message)
	}
	if result.RaidMetrics.Dps.Avg <= 0 {
		t.Fatal("the warrior dealt no damage")
	}
}

// The Arms preset never casts Rend, so cast Rend alone, in Battle Stance.
const rendOnlyAPL = `{
	"type": "TypeAPL",
	"priorityList": [
		{"action": {"castSpell": {"spellId": {"spellId": 2457}}}},
		{"action": {"castSpell": {"spellId": {"spellId": 25208}}}}
	]
}`
