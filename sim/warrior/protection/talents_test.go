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

// Revenge follows a dodge, parry or block of the warrior, not of the target.
func TestRevengeWindow(t *testing.T) {
	sim, warrior := newTankFight(DefaultProtectionTalents)
	boss := sim.Encounter.ActiveTargetUnits[0]
	window := warrior.GetAura("Revenge")

	for _, tc := range []struct {
		name  string
		swing *core.Spell
		on    *core.Unit
		opens bool
	}{
		{"the boss's swing", boss.AutoAttacks.MHAuto(), &warrior.Unit, true},
		{"the warrior's swing", warrior.AutoAttacks.MHAuto(), boss, false},
	} {
		metrics := &tc.swing.SpellMetrics[tc.on.UnitIndex]
		avoided := func() int32 { return metrics.Dodges + metrics.Parries + metrics.Blocks + metrics.BlockedCrits }
		for range 200 {
			window.Deactivate(sim)
			before := avoided()
			tc.swing.Cast(sim, tc.on)
			if got, want := window.IsActive(), tc.opens && avoided() > before; got != want {
				t.Errorf("%s, avoided %t: the window is open %t, want %t", tc.name, avoided() > before, got, want)
				break
			}
		}
		if avoided() == 0 {
			t.Errorf("%s: no dodge, parry or block", tc.name)
		}
	}
}
