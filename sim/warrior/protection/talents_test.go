package protection

import (
	"fmt"
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
	"github.com/wowsims/tbc/sim/core/stats"
	"github.com/wowsims/tbc/sim/warrior"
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

// Focused Rage names the offensive abilities. Shield Block, Sweeping Strikes and Death Wish keep their cost.
func TestFocusedRageCosts(t *testing.T) {
	cost := func(talents string, mask int64) float64 {
		_, war := newTankFight(talents)
		for _, spell := range war.Spellbook {
			if spell.Matches(mask) && spell.Cost != nil {
				return spell.Cost.GetCurrentCost()
			}
		}
		t.Fatalf("no spell with mask %d", mask)
		return 0
	}
	const without, with = "0000000000001-0000000000001", "0000000000001-0000000000001-00000000000000000003"
	for name, tc := range map[string]struct {
		mask int64
		cuts float64
	}{
		"Revenge":          {warrior.SpellMaskRevenge, 3},
		"Shield Block":     {warrior.SpellMaskShieldBlock, 0},
		"Sweeping Strikes": {warrior.SpellMaskSweepingStrikes, 0},
		"Death Wish":       {warrior.SpellMaskDeathWish, 0},
	} {
		if got := cost(without, tc.mask) - cost(with, tc.mask); got != tc.cuts {
			t.Errorf("Focused Rage takes %.0f rage off %s, want %.0f", got, name, tc.cuts)
		}
	}
}

// Improved Demoralizing Shout adds 8% a rank to the 300 attack power Demoralizing Shout takes.
func TestImprovedDemoralizingShout(t *testing.T) {
	for rank, want := range []float64{300, 324, 348, 372, 396, 420} {
		sim, war := newTankFight(fmt.Sprintf("-00%d", rank))
		boss := sim.Encounter.ActiveTargetUnits[0]
		before := boss.GetStat(stats.AttackPower)
		war.DemoralizingShoutAuras.Get(boss).Activate(sim)
		if got := before - boss.GetStat(stats.AttackPower); !core.WithinToleranceFloat64(want, got, 1e-9) {
			t.Errorf("rank %d: the boss loses %.0f attack power, want %.0f", rank, got, want)
		}
	}
}

// Toughness raises the armor of items, not the armor agility gives.
func TestToughness(t *testing.T) {
	armor := func(talents string) (atStart, of100Agility float64) {
		sim, war := newTankFight(talents)
		atStart = war.GetStat(stats.Armor)
		war.AddStatsDynamic(sim, stats.Stats{stats.Agility: 100})
		return atStart, war.GetStat(stats.Armor) - atStart
	}
	without, _ := armor("")
	with, ofAgility := armor("--00005")
	_, war := newTankFight("")
	items := war.EquipStats()
	if got, want := with-without, 0.1*(items[stats.Armor]+items[stats.BonusArmor]); !core.WithinToleranceFloat64(want, got, 1e-6) {
		t.Errorf("Toughness adds %.1f armor, want %.1f", got, want)
	}
	if !core.WithinToleranceFloat64(200, ofAgility, 1e-6) {
		t.Errorf("100 agility give %.1f armor with Toughness, want 200", ofAgility)
	}
}

// The warrior takes 10% less damage in Defensive Stance, 10% more in Berserker Stance.
func TestDamageTakenByStance(t *testing.T) {
	sim, war := newTankFight("")
	for _, tc := range []struct {
		stance *core.Spell
		want   float64
	}{
		{war.DefensiveStance, 0.9},
		{war.BattleStance, 1},
		{war.BerserkerStance, 1.1},
		{war.DefensiveStance, 0.9},
	} {
		tc.stance.RelatedSelfBuff.Activate(sim)
		if got := war.PseudoStats.DamageTakenMultiplier; !core.WithinToleranceFloat64(tc.want, got, 1e-9) {
			t.Errorf("%s: takes %.3f times the damage, want %.3f", tc.stance.RelatedSelfBuff.Label, got, tc.want)
		}
	}
}

// Improved Defensive Stance takes 6% off the damage of spells in Defensive Stance alone.
func TestImprovedDefensiveStance(t *testing.T) {
	sim, war := newTankFight("--000000000000000003")
	for _, tc := range []struct {
		stance *core.Spell
		want   float64
	}{
		{war.DefensiveStance, 0.94},
		{war.BattleStance, 1},
		{war.DefensiveStance, 0.94},
	} {
		tc.stance.RelatedSelfBuff.Activate(sim)
		for school := stats.SchoolIndexArcane; school <= stats.SchoolIndexShadow; school++ {
			if got := war.PseudoStats.SchoolDamageTakenMultiplier[school]; !core.WithinToleranceFloat64(tc.want, got, 1e-9) {
				t.Errorf("%s: takes %.3f times the damage of school %d, want %.3f", tc.stance.RelatedSelfBuff.Label, got, school, tc.want)
			}
		}
		if got := war.PseudoStats.SchoolDamageTakenMultiplier[stats.SchoolIndexPhysical]; got != 1 {
			t.Errorf("%s: takes %.3f times physical damage, want 1", tc.stance.RelatedSelfBuff.Label, got)
		}
	}
}
