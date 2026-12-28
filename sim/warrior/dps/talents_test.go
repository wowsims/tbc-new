package dps

import (
	"fmt"
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

// A warrior at the start of a long fight, who only swings, with a weapon in hand and another in the swap set.
func newTalentsFight(talents string, weapon, swapWeapon int32) (*core.Simulation, *DpsWarrior) {
	mainHand := func(id int32) []*proto.ItemSpec {
		items := make([]*proto.ItemSpec, proto.ItemSlot_ItemSlotRanged+1)
		for i := range items {
			items[i] = &proto.ItemSpec{}
		}
		items[proto.ItemSlot_ItemSlotMainHand].Id = id
		return items
	}
	sim := core.NewSim(&proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(&proto.Player{
			Class: proto.Class_ClassWarrior, Race: proto.Race_RaceOrc, Spec: DefaultOptions, TalentsString: talents,
			Equipment:      &proto.EquipmentSpec{Items: mainHand(weapon)},
			EnableItemSwap: true, ItemSwap: &proto.ItemSwap{Items: mainHand(swapWeapon)},
			Rotation: &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
		}, nil, nil, nil),
		Encounter:  &proto.Encounter{Duration: 3600, Targets: []*proto.Target{core.NewDefaultTarget()}},
		SimOptions: &proto.SimOptions{Iterations: 1, RandomSeed: 101},
	}, simsignals.CreateSignals())
	sim.Reset()
	sim.PrePull()
	sim.Step()
	return sim, sim.Raid.Parties[0].Players[0].(*DpsWarrior)
}

// Improved Mortal Strike takes 0.2 seconds a rank off the cooldown.
func TestImprovedMortalStrikeCooldown(t *testing.T) {
	for rank := range 6 {
		_, warrior := newTalentsFight(fmt.Sprintf("000000000000000000010%d", rank), 28438, 28749)
		if got, want := warrior.MortalStrike.CD.Duration, 6*time.Second-time.Duration(rank)*200*time.Millisecond; got != want {
			t.Errorf("rank %d: Mortal Strike has a cooldown of %s, want %s", rank, got, want)
		}
	}
}
