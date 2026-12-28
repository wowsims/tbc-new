package protection

import (
	"fmt"
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

// A warrior who tanks the target at the start of a fight, in the phase 1 gear.
func newTankFight(talents string) (*core.Simulation, *ProtectionWarrior) {
	raid := core.SinglePlayerRaidProto(&proto.Player{
		Class: proto.Class_ClassWarrior, Race: proto.Race_RaceOrc, Spec: DefaultOptions, TalentsString: talents,
		Equipment: core.GetGearSet("../../../ui/specs/warrior/protection/gear_sets", "p1_bis").GearSet,
		Rotation:  &proto.APLRotation{Type: proto.APLRotation_TypeAPL}, InFrontOfTarget: true,
	}, nil, nil, nil)
	raid.Tanks = []*proto.UnitReference{{Type: proto.UnitReference_Player, Index: 0}}
	sim := core.NewSim(&proto.RaidSimRequest{
		Raid:       raid,
		Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.FreshDefaultTargetConfig()}},
		SimOptions: &proto.SimOptions{Iterations: 1, RandomSeed: 101},
	}, simsignals.CreateSignals())
	sim.Reset()
	return sim, sim.Raid.Parties[0].Players[0].(*ProtectionWarrior)
}

// Improved Sunder Armor takes 1 rage a rank off Sunder Armor and Devastate. Tactical Mastery does not.
func TestImprovedSunderArmorCost(t *testing.T) {
	costs := func(tacticalMastery, improvedSunderArmor int) [2]float64 {
		_, warrior := newTankFight(fmt.Sprintf("--0%d0000000%d000000000001", tacticalMastery, improvedSunderArmor))
		return [2]float64{
			warrior.GetSpell(core.ActionID{SpellID: 25225}).Cost.GetCurrentCost(),
			warrior.GetSpell(devastate).Cost.GetCurrentCost(),
		}
	}
	for rank := range 4 {
		want := [2]float64{15 - float64(rank), 15 - float64(rank)}
		if got := costs(3-rank, rank); got != want {
			t.Errorf("rank %d: Sunder Armor and Devastate cost %v rage, want %v", rank, got, want)
		}
	}
}
