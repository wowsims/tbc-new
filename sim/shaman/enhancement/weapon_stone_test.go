package enhancement

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
	"github.com/wowsims/tbc/sim/core/stats"
)

// A weapon holds one temporary enchant: Windfury Weapon and a Weightstone are both spell effect 54. The shaman's own
// imbue takes the place of the stone on the same weapon and leaves the other weapon's stone.
func TestShamanImbueReplacesStone(t *testing.T) {
	const weightstone, netherbane, criticalRating = 34340, 28438, 14
	const none, windfury, flametongue = proto.ShamanImbue_NoImbue, proto.ShamanImbue_WindfuryWeapon, proto.ShamanImbue_FlametongueWeapon

	for _, tc := range []struct {
		name                     string
		imbueMH, imbueOH         proto.ShamanImbue
		stoneMH, stoneOH, stones int32
	}{
		{"stones alone", none, none, weightstone, weightstone, 2},
		{"imbue and stone on the main hand", windfury, none, weightstone, 0, 0},
		{"imbue and stone on the off hand", none, windfury, 0, weightstone, 0},
		{"imbue on the main hand, stones on both", windfury, none, weightstone, weightstone, 1},
		{"imbue on the off hand, stones on both", none, flametongue, weightstone, weightstone, 1},
		{"imbues and stones on both", windfury, flametongue, weightstone, weightstone, 0},
	} {
		t.Run(tc.name, func(t *testing.T) {
			gear := make([]*proto.ItemSpec, proto.ItemSlot_ItemSlotRanged+1)
			for i := range gear {
				gear[i] = &proto.ItemSpec{}
			}
			gear[proto.ItemSlot_ItemSlotMainHand] = &proto.ItemSpec{Id: netherbane}
			gear[proto.ItemSlot_ItemSlotOffHand] = &proto.ItemSpec{Id: netherbane}

			critRating := func(consumables *proto.ConsumesSpec) float64 {
				sim := core.NewSim(&proto.RaidSimRequest{
					Raid: core.SinglePlayerRaidProto(&proto.Player{
						Class: proto.Class_ClassShaman, Race: proto.Race_RaceOrc,
						Spec: &proto.Player_EnhancementShaman{EnhancementShaman: &proto.EnhancementShaman{Options: &proto.EnhancementShaman_Options{
							ClassOptions: &proto.ShamanOptions{ImbueMh: tc.imbueMH}, ImbueOh: tc.imbueOH,
						}}},
						Equipment:   &proto.EquipmentSpec{Items: gear},
						Consumables: consumables,
						Rotation:    &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
					}, nil, nil, nil),
					Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
					SimOptions: &proto.SimOptions{Iterations: 1},
				}, simsignals.CreateSignals())
				sim.Reset()
				return sim.Raid.Parties[0].Players[0].GetCharacter().GetStat(stats.MeleeCritRating)
			}

			consumables := &proto.ConsumesSpec{MhImbueId: tc.stoneMH, OhImbueId: tc.stoneOH}
			if got, want := critRating(consumables)-critRating(nil), float64(tc.stones*criticalRating); got != want {
				t.Errorf("%v crit rating from the stones, want %v", got, want)
			}
			if consumables.MhImbueId != tc.stoneMH || consumables.OhImbueId != tc.stoneOH {
				t.Errorf("the request now names stones %d and %d, want %d and %d", consumables.MhImbueId, consumables.OhImbueId, tc.stoneMH, tc.stoneOH)
			}
		})
	}
}
