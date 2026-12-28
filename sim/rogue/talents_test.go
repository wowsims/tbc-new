package rogue

import (
	"fmt"
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
	"github.com/wowsims/tbc/sim/core/stats"
)

// A rogue at the start of a long fight, who only swings, with the given items.
func newTalentsFight(talents string, gear map[proto.ItemSlot]int32, swap map[proto.ItemSlot]int32) (*core.Simulation, *Rogue) {
	items := func(ids map[proto.ItemSlot]int32) []*proto.ItemSpec {
		specs := make([]*proto.ItemSpec, proto.ItemSlot_ItemSlotRanged+1)
		for i := range specs {
			specs[i] = &proto.ItemSpec{Id: ids[proto.ItemSlot(i)]}
		}
		return specs
	}
	sim := core.NewSim(&proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(&proto.Player{
			Class: proto.Class_ClassRogue, Race: proto.Race_RaceHuman, Spec: DefaultOptions, TalentsString: talents,
			Equipment:      &proto.EquipmentSpec{Items: items(gear)},
			EnableItemSwap: swap != nil, ItemSwap: &proto.ItemSwap{Items: items(swap)},
			Rotation: &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
		}, nil, nil, nil),
		Encounter:  &proto.Encounter{Duration: 3600, Targets: []*proto.Target{core.NewDefaultTarget()}},
		SimOptions: &proto.SimOptions{Iterations: 1, RandomSeed: 101},
	}, simsignals.CreateSignals())
	sim.Reset()
	sim.PrePull()
	sim.Step()
	return sim, sim.Raid.Parties[0].Players[0].(*Rogue)
}

// Elusiveness takes 45 seconds a rank off Vanish.
func TestElusivenessShortensVanish(t *testing.T) {
	for rank, want := range []time.Duration{300 * time.Second, 255 * time.Second, 210 * time.Second} {
		_, rogue := newTalentsFight(fmt.Sprintf("--000000000%d", rank), nil, nil)
		if got := rogue.Vanish.CD.Duration; got != want {
			t.Errorf("rank %d: Vanish has a cooldown of %s, want %s", rank, got, want)
		}
	}
}

// A rogue dodges 1% more for every 20 agility.
func TestAgilityGivesDodge(t *testing.T) {
	sim, rogue := newTalentsFight("", nil, nil)
	before := rogue.GetStat(stats.DodgeRating)
	rogue.AddStatsDynamic(sim, stats.Stats{stats.Agility: 100})
	if got := (rogue.GetStat(stats.DodgeRating) - before) / core.DodgeRatingPerDodgePercent; !core.WithinToleranceFloat64(5, got, 1e-9) {
		t.Errorf("100 agility give %.2f%% dodge, want 5%%", got)
	}
}

// The weapon specializations follow the weapon in hand through a swap.
func TestWeaponSpecializationsAfterSwap(t *testing.T) {
	const mace, sword = 28438, 28749
	hands := func(id int32) map[proto.ItemSlot]int32 {
		return map[proto.ItemSlot]int32{proto.ItemSlot_ItemSlotMainHand: id, proto.ItemSlot_ItemSlotOffHand: id}
	}
	sim, rogue := newTalentsFight("-000000000000505", hands(sword), hands(mace))
	target := sim.Encounter.ActiveTargetUnits[0]
	extraSwing := rogue.GetSpell(rogue.AutoAttacks.MHConfig().ActionID.WithTag(12281))

	for _, tc := range []struct {
		set           proto.APLActionItemSwap_SwapSet
		weapon        string
		swordProcs    bool
		maceCritBonus float64
	}{
		{proto.APLActionItemSwap_Main, "swords", true, 1},
		{proto.APLActionItemSwap_Swap1, "maces", false, 1.05},
		{proto.APLActionItemSwap_Main, "swords again", true, 1},
	} {
		rogue.ItemSwap.SwapItems(sim, tc.set, false)
		before := extraSwing.SpellMetrics[target.UnitIndex].Casts
		for end := sim.CurrentTime + 15*time.Minute; sim.CurrentTime < end; {
			sim.Step()
		}
		if procs := extraSwing.SpellMetrics[target.UnitIndex].Casts - before; (procs > 0) != tc.swordProcs {
			t.Errorf("%s: %d extra swings", tc.weapon, procs)
		}
		for hand, swing := range map[string]*core.Spell{"main hand": rogue.AutoAttacks.MHAuto(), "off hand": rogue.AutoAttacks.OHAuto()} {
			if !core.WithinToleranceFloat64(tc.maceCritBonus, swing.CritMultiplierPct, 1e-9) {
				t.Errorf("%s: the %s crits for %.3f times the damage, want %.3f", tc.weapon, hand, swing.CritMultiplierPct, tc.maceCritBonus)
			}
		}
	}
}
