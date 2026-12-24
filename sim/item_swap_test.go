//go:build with_db

package sim

import (
	"math"
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

const dragonmaw, bladeOfMisfortune, skullflameShield = 28438, 31134, 1168

// A fight at its start, with Dragonmaws in both hands and the given weapons in the swap set.
func newSwapFight(player *proto.Player, mainHand, offHand int32) (*core.Simulation, *core.Character) {
	hands := func(mainHand, offHand int32) []*proto.ItemSpec {
		items := make([]*proto.ItemSpec, proto.ItemSlot_ItemSlotRanged+1)
		for i := range items {
			items[i] = &proto.ItemSpec{}
		}
		items[proto.ItemSlot_ItemSlotMainHand] = &proto.ItemSpec{Id: mainHand}
		items[proto.ItemSlot_ItemSlotOffHand] = &proto.ItemSpec{Id: offHand}
		return items
	}
	player.Race = proto.Race_RaceOrc
	player.Equipment = &proto.EquipmentSpec{Items: hands(dragonmaw, dragonmaw)}
	player.EnableItemSwap, player.ItemSwap = true, &proto.ItemSwap{Items: hands(mainHand, offHand)}
	player.Rotation = &proto.APLRotation{Type: proto.APLRotation_TypeAPL}

	sim := core.NewSim(&proto.RaidSimRequest{
		Raid:       core.SinglePlayerRaidProto(player, nil, nil, nil),
		Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
		SimOptions: &proto.SimOptions{Iterations: 1},
	}, simsignals.CreateSignals())
	sim.Reset()
	sim.PrePull()
	sim.Step()
	return sim, sim.Raid.Parties[0].Players[0].GetCharacter()
}

// After a swap back to two weapons both hands are due at once, the main hand first. When the rotation swaps at that
// swing to a set without an off hand weapon, the off hand has nothing left to swing.
func TestSwapAtMainHandSwingStopsOffHand(t *testing.T) {
	for _, tc := range []struct {
		name              string
		mainHand, offHand int32
	}{
		{"two-hander", bladeOfMisfortune, 0},
		{"shield", dragonmaw, skullflameShield},
	} {
		t.Run(tc.name, func(t *testing.T) {
			sim, character := newSwapFight(&proto.Player{
				Class: proto.Class_ClassWarrior,
				Spec:  &proto.Player_DpsWarrior{DpsWarrior: &proto.DpsWarrior{Options: &proto.DpsWarrior_Options{ClassOptions: &proto.WarriorOptions{}}}},
			}, tc.mainHand, tc.offHand)
			auto := &character.AutoAttacks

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

// Without an off hand weapon the next attack is the main hand's, also where a shaman syncs the swings.
func TestNextAttackWithoutOffHand(t *testing.T) {
	for _, syncType := range []proto.ShamanSyncType{
		proto.ShamanSyncType_NoSync, proto.ShamanSyncType_SyncMainhandOffhandSwings,
		proto.ShamanSyncType_DelayOffhandSwings, proto.ShamanSyncType_Auto,
	} {
		t.Run(syncType.String(), func(t *testing.T) {
			sim, character := newSwapFight(&proto.Player{
				Class: proto.Class_ClassShaman,
				Spec: &proto.Player_EnhancementShaman{EnhancementShaman: &proto.EnhancementShaman{Options: &proto.EnhancementShaman_Options{
					ClassOptions: &proto.ShamanOptions{}, SyncType: syncType,
				}}},
			}, bladeOfMisfortune, 0)
			auto := &character.AutoAttacks

			character.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Swap1, false)
			for !sim.Step() {
				if next := auto.NextAttackAt(); next != auto.MainhandSwingAt() {
					t.Fatalf("at %s the next attack is at %s, want the main hand's at %s", sim.CurrentTime, next, auto.MainhandSwingAt())
				}
			}
		})
	}
}
