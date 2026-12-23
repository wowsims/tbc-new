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
	const weightstone, dragonmaw, criticalRating = 34340, 28438, 14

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
			gear[proto.ItemSlot_ItemSlotMainHand] = &proto.ItemSpec{Id: dragonmaw}
			gear[proto.ItemSlot_ItemSlotOffHand] = &proto.ItemSpec{Id: dragonmaw}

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

// Each item swap set goes by its own imbues.
func TestShamanImbueReplacesStoneOfItsSet(t *testing.T) {
	const weightstone, criticalRating = 34340, 14
	stones := &proto.ConsumesSpec{MhImbueId: weightstone, OhImbueId: weightstone, SwapMhImbueId: weightstone, SwapOhImbueId: weightstone}

	for _, tc := range []struct {
		name           string
		worn, swapped  imbues
		first, swapSet float64
	}{
		{"no imbue", imbues{}, imbues{}, 2, 2},
		{"imbues on the first set", imbues{windfury, windfury}, imbues{}, 0, 2},
		{"imbues on the swap set", imbues{}, imbues{windfury, windfury}, 2, 0},
		{"one hand each", imbues{mainHand: windfury}, imbues{offHand: flametongue}, 1, 1},
	} {
		t.Run(tc.name, func(t *testing.T) {
			critRating := func(consumables *proto.ConsumesSpec) (first, swapSet float64) {
				sim, enh := newImbuedShaman(tc.worn, tc.swapped, consumables, nil)
				first = enh.GetStat(stats.MeleeCritRating)
				enh.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Swap1, false)
				return first, enh.GetStat(stats.MeleeCritRating)
			}
			bareFirst, bareSwapSet := critRating(nil)
			first, swapSet := critRating(stones)
			if first, swapSet := (first-bareFirst)/criticalRating, (swapSet-bareSwapSet)/criticalRating; first != tc.first || swapSet != tc.swapSet {
				t.Errorf("%v stones on the first set and %v on the swap set, want %v and %v", first, swapSet, tc.first, tc.swapSet)
			}
		})
	}
}
