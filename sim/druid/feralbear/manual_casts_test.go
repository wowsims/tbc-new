package feralbear

import (
	"strings"
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
)

// The optimal rotation action picks and casts its own spells, and each is a press of the line it sits on.
func TestOptimalRotationActionPressesItsSpells(t *testing.T) {
	player := &proto.Player{
		Name:          "Bear",
		Race:          proto.Race_RaceTauren,
		Class:         proto.Class_ClassDruid,
		Equipment:     core.GetGearSet("../../../ui/specs/druid/feralbear/gear_sets", "preraid").GearSet,
		TalentsString: DefaultTalents,
		Spec:          DefaultSpecOptions,
		Rotation: &proto.APLRotation{Type: proto.APLRotation_TypeAPL, PriorityList: []*proto.APLListItem{{Action: &proto.APLAction{
			Action: &proto.APLAction_BearOptimalRotationAction{BearOptimalRotationAction: &proto.APLActionBearOptimalRotationAction{
				MaintainFaerieFire: true, MaulRageThreshold: 40,
			}},
		}}}},
	}
	result := core.RunRaidSim(&proto.RaidSimRequest{
		Raid:       core.SinglePlayerRaidProto(player, &proto.PartyBuffs{}, &proto.RaidBuffs{}, &proto.Debuffs{}),
		Encounter:  core.MakeSingleTargetEncounter(0),
		SimOptions: &proto.SimOptions{Iterations: 1, RandomSeed: 1, Debug: true},
	})
	if result.Error != nil {
		t.Fatal(result.Error.Message)
	}

	pressed := 0
	for _, action := range result.RaidMetrics.Parties[0].Players[0].Actions {
		if action.Id.GetSpellId() == 0 || action.IsPassive {
			continue
		}
		for _, target := range action.Targets {
			// Maul's press counts even when its swing never fires.
			if target.ManualCasts < target.Casts {
				t.Errorf("%s: ManualCasts = %d, Casts = %d, want at least as many presses as casts", action.Id, target.ManualCasts, target.Casts)
			}
			pressed += int(target.ManualCasts)
		}
	}
	if named := strings.Count(result.Logs, " APL: priority 1\n"); pressed == 0 || named < pressed {
		t.Errorf("%d Casting lines name the rotation line, want at least the %d presses, above 0", named, pressed)
	}
}
