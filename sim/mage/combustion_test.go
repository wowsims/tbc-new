package mage

import (
	"strings"
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
)

// Combustion looks out for Ignite, which only a mage with that talent has.
func TestCombustionWithoutIgnite(t *testing.T) {
	const combustion, fireball = 11129, 27070
	result := core.RunRaidSim(&proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(&proto.Player{
			Class: proto.Class_ClassMage, Race: proto.Race_RaceTroll,
			Spec: &proto.Player_Mage{Mage: &proto.Mage{Options: &proto.Mage_Options{
				ClassOptions: &proto.MageOptions{DefaultMageArmor: proto.MageArmor_MageArmorMageArmor},
			}}},
			TalentsString: "-" + strings.Repeat("0", 18) + "1-",
			Equipment:     &proto.EquipmentSpec{},
			Rotation: core.APLRotationFromJsonString(`{"type": "TypeAPL", "priorityList": [
				{"action": {"castSpell": {"spellId": {"spellId": 11129}}}},
				{"action": {"castSpell": {"spellId": {"spellId": 27070}}}}
			]}`),
		}, nil, nil, nil),
		Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
		SimOptions: &proto.SimOptions{Iterations: 1, RandomSeed: 101},
	})
	if result.Error != nil {
		t.Fatal(result.Error.Message)
	}
	casts := map[int32]int32{}
	for _, action := range result.RaidMetrics.Parties[0].Players[0].Actions {
		for _, target := range action.Targets {
			casts[action.Id.GetSpellId()] += target.Casts
		}
	}
	if casts[combustion] == 0 || casts[fireball] == 0 {
		t.Errorf("%d casts of Combustion and %d of Fireball, want both", casts[combustion], casts[fireball])
	}
}
