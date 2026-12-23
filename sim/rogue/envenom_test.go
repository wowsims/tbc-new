package rogue

import (
	"strings"
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
)

// A rogue casts Mutilate with any poison or none, and Envenom only with Deadly Poison on the target.
func TestMutilateAndEnvenomByPoison(t *testing.T) {
	const dagger, instantPoison, deadlyPoison, woundPoison = 28768, 26891, 27186, 27188
	const mutilate, envenom = 34413, 32645
	gear := make([]*proto.ItemSpec, proto.ItemSlot_ItemSlotRanged+1)
	for i := range gear {
		gear[i] = &proto.ItemSpec{}
	}
	gear[proto.ItemSlot_ItemSlotMainHand] = &proto.ItemSpec{Id: dagger}
	gear[proto.ItemSlot_ItemSlotOffHand] = &proto.ItemSpec{Id: dagger}

	for _, poison := range []int32{0, instantPoison, deadlyPoison, woundPoison} {
		result := core.RunRaidSim(&proto.RaidSimRequest{
			Raid: core.SinglePlayerRaidProto(&proto.Player{
				Class: proto.Class_ClassRogue, Race: proto.Race_RaceHuman, Spec: DefaultOptions,
				TalentsString: strings.Repeat("0", 20) + "1",
				Equipment:     &proto.EquipmentSpec{Items: gear},
				Consumables:   &proto.ConsumesSpec{MhImbueId: poison, OhImbueId: poison},
				Rotation: core.APLRotationFromJsonString(`{"type": "TypeAPL", "priorityList": [
					{"action": {"castSpell": {"spellId": {"spellId": 32645}}}},
					{"action": {"castSpell": {"spellId": {"spellId": 34413}}}}
				]}`),
			}, nil, nil, nil),
			Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
			SimOptions: &proto.SimOptions{Iterations: 1, RandomSeed: 101},
		})
		if result.Error != nil {
			t.Fatalf("poison %d: %s", poison, result.Error.Message)
		}

		casts := map[int32]int32{}
		for _, action := range result.RaidMetrics.Parties[0].Players[0].Actions {
			for _, target := range action.Targets {
				casts[action.Id.GetSpellId()] += target.Casts
			}
		}
		if casts[mutilate] == 0 || (casts[envenom] > 0) != (poison == deadlyPoison) {
			t.Errorf("poison %d: %d Mutilates and %d Envenoms", poison, casts[mutilate], casts[envenom])
		}
	}
}
