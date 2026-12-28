package rogue

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
)

func TestTwoRoguesWithWoundPoison(t *testing.T) {
	const dagger, woundPoison, woundPoisonDamage = 28768, 27188, 27189
	gear := make([]*proto.ItemSpec, proto.ItemSlot_ItemSlotRanged+1)
	for i := range gear {
		gear[i] = &proto.ItemSpec{}
	}
	gear[proto.ItemSlot_ItemSlotMainHand] = &proto.ItemSpec{Id: dagger}
	rogue := func() *proto.Player {
		return &proto.Player{
			Class: proto.Class_ClassRogue, Race: proto.Race_RaceHuman, Spec: DefaultOptions,
			Equipment:   &proto.EquipmentSpec{Items: gear},
			Consumables: &proto.ConsumesSpec{MhImbueId: woundPoison},
			Rotation:    &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
		}
	}
	raid := core.SinglePlayerRaidProto(rogue(), nil, nil, nil)
	raid.Parties[0].Players = append(raid.Parties[0].Players[:1], rogue())
	result := core.RunRaidSim(&proto.RaidSimRequest{
		Raid:       raid,
		Encounter:  &proto.Encounter{Duration: 120, Targets: []*proto.Target{core.NewDefaultTarget()}},
		SimOptions: &proto.SimOptions{Iterations: 1, RandomSeed: 101},
	})
	if result.Error != nil {
		t.Fatal(result.Error.Message)
	}
	for i, player := range result.RaidMetrics.Parties[0].Players {
		damage := 0.0
		for _, action := range player.Actions {
			if action.Id.GetSpellId() == woundPoisonDamage {
				for _, target := range action.Targets {
					damage += target.Damage
				}
			}
		}
		if damage == 0 {
			t.Errorf("rogue %d did no Wound Poison damage", i+1)
		}
	}
}
