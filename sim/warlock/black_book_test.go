package warlock

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
	"github.com/wowsims/tbc/sim/core/stats"
)

// The Black Book gives the active pet 325 attack power, whatever the number of targets.
func TestBlackBookWithSeveralTargets(t *testing.T) {
	const blackBook = 19337
	for _, targets := range []int{1, 2, 5} {
		gear := make([]*proto.ItemSpec, proto.ItemSlot_ItemSlotRanged+1)
		for i := range gear {
			gear[i] = &proto.ItemSpec{}
		}
		gear[proto.ItemSlot_ItemSlotTrinket1] = &proto.ItemSpec{Id: blackBook}
		encounter := &proto.Encounter{Duration: 60}
		for range targets {
			encounter.Targets = append(encounter.Targets, core.NewDefaultTarget())
		}
		sim := core.NewSim(&proto.RaidSimRequest{
			Raid: core.SinglePlayerRaidProto(&proto.Player{
				Class: proto.Class_ClassWarlock, Race: proto.Race_RaceOrc,
				Spec: &proto.Player_Warlock{Warlock: &proto.Warlock{Options: &proto.Warlock_Options{
					ClassOptions: &proto.WarlockOptions{Summon: proto.WarlockOptions_Imp},
				}}},
				Equipment: &proto.EquipmentSpec{Items: gear},
				Rotation:  &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
			}, nil, nil, nil),
			Encounter:  encounter,
			SimOptions: &proto.SimOptions{RandomSeed: 100},
		}, simsignals.CreateSignals())
		sim.Reset()
		warlock := sim.Raid.Parties[0].Players[0].(WarlockAgent).GetWarlock()

		before := warlock.ActivePet.GetStat(stats.AttackPower)
		warlock.GetSpell(core.ActionID{ItemID: blackBook}).Cast(sim, warlock.CurrentTarget)
		if got := warlock.ActivePet.GetStat(stats.AttackPower) - before; got != 325 {
			t.Errorf("%d targets: The Black Book gives the pet %v attack power, want 325", targets, got)
		}
	}
}
