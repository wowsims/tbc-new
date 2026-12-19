package hunter

import (
	"math"
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

// Rapid Killing comes with a death the raid gets the kill for and adds 20% to the next Arcane Shot, Aimed Shot or
// Auto Shot, which spends it. A death with no kill credit grants nothing, and another shot does not spend it.
func TestRapidKillingComesWithACreditedKill(t *testing.T) {
	encounter := core.MakeSingleTargetEncounter(0)
	encounter.Targets = append(encounter.Targets, core.NewDefaultTarget())
	sim := core.NewSim(&proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(&proto.Player{Class: proto.Class_ClassHunter, Race: proto.Race_RaceOrc, Spec: DefaultOptions,
			Equipment: &proto.EquipmentSpec{}, TalentsString: "-0000000" + "2"}, &proto.PartyBuffs{}, &proto.RaidBuffs{}, &proto.Debuffs{}),
		Encounter:  encounter,
		SimOptions: &proto.SimOptions{RandomSeed: 1},
	}, simsignals.CreateSignals())
	sim.Reset()
	hunter := sim.Raid.Parties[0].Players[0].(HunterAgent).GetHunter()
	if hunter.Talents.RapidKilling != 2 {
		t.Fatalf("the talent string gives Rapid Killing %d, want 2", hunter.Talents.RapidKilling)
	}
	dying := sim.Encounter.AllTargets[0]
	buff := hunter.GetAura("Rapid Killing")
	arcane, auto := hunter.ArcaneShot, hunter.AutoAttacks.RangedAuto()
	baseArcane, baseAuto := arcane.DamageMultiplierAdditive, auto.DamageMultiplierAdditive

	dying.Die(sim, 0)
	if buff.IsActive() {
		t.Error("a death with no kill credit put up Rapid Killing")
	}

	dying.Enable(sim)
	dying.Die(sim, 1)
	if !buff.IsActive() || buff.ActionID.SpellID != 35099 {
		t.Fatalf("after a credited kill Rapid Killing is up %t as %v, want up as 35099", buff.IsActive(), buff.ActionID)
	}
	if got := arcane.DamageMultiplierAdditive - baseArcane; math.Abs(got-0.2) > 1e-9 {
		t.Errorf("Rapid Killing adds %v to Arcane Shot, want 0.2", got)
	}
	if got := auto.DamageMultiplierAdditive - baseAuto; math.Abs(got-0.2) > 1e-9 {
		t.Errorf("Rapid Killing adds %v to Auto Shot, want 0.2", got)
	}

	hunter.OnCastComplete(sim, hunter.SteadyShot)
	if !buff.IsActive() {
		t.Error("Steady Shot spent Rapid Killing")
	}
	hunter.OnCastComplete(sim, auto)
	if buff.IsActive() || arcane.DamageMultiplierAdditive != baseArcane {
		t.Errorf("after an Auto Shot Rapid Killing is up %t and Arcane Shot at %v, want gone and %v", buff.IsActive(), arcane.DamageMultiplierAdditive, baseArcane)
	}
}

// In a raid of two hunters with Rapid Killing, a kill is one hunter's: it puts up that hunter's Rapid Killing and not
// the other's, and both get some of the kills. A pet's killing blow is its hunter's kill.
func TestRapidKillingComesWithTheHuntersOwnKill(t *testing.T) {
	hunterProto := func(name string) *proto.Player {
		return &proto.Player{Name: name, Class: proto.Class_ClassHunter, Race: proto.Race_RaceOrc, Spec: DefaultOptions,
			Equipment: &proto.EquipmentSpec{}, TalentsString: "-0000000" + "2"}
	}
	encounter := core.MakeSingleTargetEncounter(0)
	encounter.Targets = append(encounter.Targets, core.NewDefaultTarget())
	sim := core.NewSim(&proto.RaidSimRequest{
		Raid: &proto.Raid{Parties: []*proto.Party{{
			Players: []*proto.Player{hunterProto("First"), hunterProto("Second")},
			Buffs:   &proto.PartyBuffs{},
		}}, Buffs: &proto.RaidBuffs{}, Debuffs: &proto.Debuffs{}},
		Encounter:  encounter,
		SimOptions: &proto.SimOptions{RandomSeed: 1},
	}, simsignals.CreateSignals())
	sim.Reset()
	var hunters []*Hunter
	var buffs []*core.Aura
	for _, agent := range sim.Raid.Parties[0].Players {
		hunter := agent.(HunterAgent).GetHunter()
		hunters = append(hunters, hunter)
		buffs = append(buffs, hunter.GetAura("Rapid Killing"))
	}
	dying := sim.Encounter.AllTargets[0]
	die := func(kill func()) []bool {
		for _, buff := range buffs {
			buff.Deactivate(sim)
		}
		dying.Enable(sim)
		kill()
		return []bool{buffs[0].IsActive(), buffs[1].IsActive()}
	}

	kills := []int{0, 0}
	for range 100 {
		up := die(func() { dying.Die(sim, 1) })
		if up[0] == up[1] {
			t.Fatalf("after a kill Rapid Killing is up %v, want on exactly one hunter", up)
		}
		if up[0] {
			kills[0]++
		} else {
			kills[1]++
		}
	}
	if kills[0] < 30 || kills[1] < 30 {
		t.Errorf("the hunters got %v of 100 kills, want about half each", kills)
	}

	for i, hunter := range hunters {
		up := die(func() { dying.DieBy(sim, &hunter.Pet.Unit) })
		if !up[i] || up[1-i] {
			t.Errorf("after %s's pet's kill Rapid Killing is up %v, want only on %s", hunter.Label, up, hunter.Label)
		}
	}
}
