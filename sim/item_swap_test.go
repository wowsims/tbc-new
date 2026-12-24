//go:build with_db

package sim

import (
	"math"
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

// After a swap back to two weapons both hands are due at once, the main hand first. When the rotation swaps at that
// swing to a set without an off hand weapon, the off hand has nothing left to swing.
func TestSwapAtMainHandSwingStopsOffHand(t *testing.T) {
	const dragonmaw, bladeOfMisfortune, skullflameShield = 28438, 31134, 1168
	hands := func(mainHand, offHand int32) []*proto.ItemSpec {
		items := make([]*proto.ItemSpec, proto.ItemSlot_ItemSlotRanged+1)
		for i := range items {
			items[i] = &proto.ItemSpec{}
		}
		items[proto.ItemSlot_ItemSlotMainHand] = &proto.ItemSpec{Id: mainHand}
		items[proto.ItemSlot_ItemSlotOffHand] = &proto.ItemSpec{Id: offHand}
		return items
	}

	for _, tc := range []struct {
		name    string
		swapSet []*proto.ItemSpec
	}{
		{"two-hander", hands(bladeOfMisfortune, 0)},
		{"shield", hands(dragonmaw, skullflameShield)},
	} {
		t.Run(tc.name, func(t *testing.T) {
			sim := core.NewSim(&proto.RaidSimRequest{
				Raid: core.SinglePlayerRaidProto(&proto.Player{
					Class: proto.Class_ClassWarrior, Race: proto.Race_RaceOrc,
					Spec:           &proto.Player_DpsWarrior{DpsWarrior: &proto.DpsWarrior{Options: &proto.DpsWarrior_Options{ClassOptions: &proto.WarriorOptions{}}}},
					Equipment:      &proto.EquipmentSpec{Items: hands(dragonmaw, dragonmaw)},
					EnableItemSwap: true, ItemSwap: &proto.ItemSwap{Items: tc.swapSet},
					Rotation: &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
				}, nil, nil, nil),
				Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
				SimOptions: &proto.SimOptions{Iterations: 1},
			}, simsignals.CreateSignals())
			character := sim.Raid.Parties[0].Players[0].GetCharacter()
			auto := &character.AutoAttacks

			sim.Reset()
			sim.PrePull()
			sim.Step()
			character.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Swap1, false)
			character.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Main, false)
			if auto.MainhandSwingAt() != auto.OffhandSwingAt() {
				t.Fatalf("the hands swing at %s and %s, want the same time", auto.MainhandSwingAt(), auto.OffhandSwingAt())
			}
			auto.SetReplaceMHSwing(func(sim *core.Simulation, mhSwingSpell *core.Spell) *core.Spell {
				character.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Swap1, false)
				return mhSwingSpell
			})
			for !sim.Step() {
			}

			target := sim.Encounter.ActiveTargetUnits[0].UnitIndex
			mainHand, offHand := auto.MHAuto().SpellMetrics[target], auto.OHAuto().SpellMetrics[target]
			if mainHand.Casts == 0 || math.IsNaN(mainHand.TotalDamage) {
				t.Errorf("the main hand swings %d times for %v damage", mainHand.Casts, mainHand.TotalDamage)
			}
			if offHand.Casts != 0 {
				t.Errorf("the off hand swings %d times for %v damage without a weapon", offHand.Casts, offHand.TotalDamage)
			}
		})
	}
}
