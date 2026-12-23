package rogue

import (
	"strings"
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
)

// A rogue casts Mutilate with any poison or none, and Envenom only with Deadly Poison on the target.
func TestMutilateAndEnvenomByPoison(t *testing.T) {
	const dagger, mutilate, envenom = 28768, 34413, 32645
	windfury := &proto.PartyBuffs{WindfuryTotem: proto.TristateEffect_TristateEffectRegular}
	gear := make([]*proto.ItemSpec, proto.ItemSlot_ItemSlotRanged+1)
	for i := range gear {
		gear[i] = &proto.ItemSpec{}
	}
	gear[proto.ItemSlot_ItemSlotMainHand] = &proto.ItemSpec{Id: dagger}
	gear[proto.ItemSlot_ItemSlotOffHand] = &proto.ItemSpec{Id: dagger}

	for _, tc := range []struct {
		name              string
		mainHand, offHand int32
		partyBuffs        *proto.PartyBuffs
		wantEnvenom       bool
	}{
		{"no poison", 0, 0, nil, false},
		{"Instant Poison", instantPoison, instantPoison, nil, false},
		{"Deadly Poison", deadlyPoison, deadlyPoison, nil, true},
		{"Wound Poison", woundPoison, woundPoison, nil, false},
		{"Deadly Poison under Windfury Totem", deadlyPoison, instantPoison, windfury, false},
	} {
		result := core.RunRaidSim(&proto.RaidSimRequest{
			Raid: core.SinglePlayerRaidProto(&proto.Player{
				Class: proto.Class_ClassRogue, Race: proto.Race_RaceHuman, Spec: DefaultOptions,
				TalentsString: strings.Repeat("0", 20) + "1",
				Equipment:     &proto.EquipmentSpec{Items: gear},
				Consumables:   &proto.ConsumesSpec{MhImbueId: tc.mainHand, OhImbueId: tc.offHand},
				Rotation: core.APLRotationFromJsonString(`{"type": "TypeAPL", "priorityList": [
					{"action": {"castSpell": {"spellId": {"spellId": 32645}}}},
					{"action": {"castSpell": {"spellId": {"spellId": 34413}}}}
				]}`),
			}, tc.partyBuffs, nil, nil),
			Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
			SimOptions: &proto.SimOptions{Iterations: 1, RandomSeed: 101},
		})
		if result.Error != nil {
			t.Fatalf("%s: %s", tc.name, result.Error.Message)
		}

		casts := map[int32]int32{}
		for _, action := range result.RaidMetrics.Parties[0].Players[0].Actions {
			for _, target := range action.Targets {
				casts[action.Id.GetSpellId()] += target.Casts
			}
		}
		if casts[mutilate] == 0 || (casts[envenom] > 0) != tc.wantEnvenom {
			t.Errorf("%s: %d Mutilates and %d Envenoms", tc.name, casts[mutilate], casts[envenom])
		}
	}
}
