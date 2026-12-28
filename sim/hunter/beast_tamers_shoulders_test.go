package hunter

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
	"github.com/wowsims/tbc/sim/core/stats"
)

// Beast-tamer's Shoulders give the pet 3% critical strike chance, and a hunter without a pet nothing.
func TestBeastTamersShoulders(t *testing.T) {
	newHunter := func(pet proto.HunterOptions_PetType, shoulders int32) *Hunter {
		gear := make([]*proto.ItemSpec, proto.ItemSlot_ItemSlotRanged+1)
		for i := range gear {
			gear[i] = &proto.ItemSpec{}
		}
		gear[proto.ItemSlot_ItemSlotShoulder] = &proto.ItemSpec{Id: shoulders}
		sim := core.NewSim(&proto.RaidSimRequest{
			Raid: core.SinglePlayerRaidProto(&proto.Player{
				Class: proto.Class_ClassHunter, Race: proto.Race_RaceOrc,
				Spec: &proto.Player_Hunter{Hunter: &proto.Hunter{Options: &proto.Hunter_Options{
					ClassOptions: &proto.HunterOptions{PetType: pet, PetUptime: 100},
				}}},
				Equipment: &proto.EquipmentSpec{Items: gear},
				Rotation:  &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
			}, nil, nil, nil),
			Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
			SimOptions: &proto.SimOptions{RandomSeed: 100},
		}, simsignals.CreateSignals())
		sim.Reset()
		return sim.Raid.Parties[0].Players[0].(*Hunter)
	}

	const beastTamersShoulders = 30892
	petCrit := func(shoulders int32) float64 {
		return newHunter(proto.HunterOptions_Ravager, shoulders).Pet.GetStat(stats.PhysicalCritPercent)
	}
	if got := petCrit(beastTamersShoulders) - petCrit(0); !core.WithinToleranceFloat64(3, got, 1e-6) {
		t.Errorf("the pet gains %v%% crit, want 3%%", got)
	}
	if newHunter(proto.HunterOptions_PetNone, beastTamersShoulders).Pet != nil {
		t.Error("a hunter without a pet has one")
	}
}
