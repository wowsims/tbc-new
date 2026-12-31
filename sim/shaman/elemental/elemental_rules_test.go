package elemental

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

func newElemental(talents string) (*core.Simulation, *ElementalShaman) {
	sim := core.NewSim(&proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(&proto.Player{
			Class: proto.Class_ClassShaman, Race: proto.Race_RaceOrc, Spec: elementalOptions,
			TalentsString: talents,
			Equipment:     &proto.EquipmentSpec{},
			Rotation:      &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
		}, nil, nil, nil),
		Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
		SimOptions: &proto.SimOptions{Iterations: 1, RandomSeed: 101},
	}, simsignals.CreateSignals())
	sim.Reset()
	return sim, sim.Raid.Parties[0].Players[0].(*ElementalShaman)
}

// Logs list 147 mana, 5% of base mana. With 25% less from Totemic Focus the shaman's mana drops by 110.
func TestTotemOfWrathCost(t *testing.T) {
	_, shaman := newElemental("00000000000000000001")
	if got := shaman.TotemOfWrath.Cost.GetCurrentCost(); got != 147 {
		t.Errorf("Totem of Wrath costs %v mana, want 147", got)
	}
}

// 16166 lacks Can Proc From Procs: the overload of a bolt in flight leaves Elemental Mastery for the next cast.
func TestOverloadLeavesElementalMastery(t *testing.T) {
	const lightningBolt = 25449
	sim, shaman := newElemental("00000000000000001")
	mastery := shaman.GetAura("Elemental Mastery")
	mastery.Activate(sim)
	shaman.OnCastComplete(sim, shaman.LightningBoltOverloads[12])
	if !mastery.IsActive() {
		t.Error("the overload used up Elemental Mastery")
	}
	shaman.OnCastComplete(sim, shaman.GetSpell(core.ActionID{SpellID: lightningBolt}))
	if mastery.IsActive() {
		t.Error("Lightning Bolt did not use up Elemental Mastery")
	}
}

// The orc's Command names hunter and warlock pets.
func TestCommandLeavesTheElementalsAlone(t *testing.T) {
	_, shaman := newElemental("")
	for _, pet := range shaman.Pets {
		if pet.HasAura("Command") {
			t.Errorf("Command is on %s", pet.Name)
		}
	}
	if len(shaman.Pets) == 0 {
		t.Error("the shaman has no elementals")
	}
}

func TestLightningBoltCastTimePerRank(t *testing.T) {
	_, shaman := newElemental("")
	for spellID, want := range map[int32]float64{403: 1.5, 529: 2, 548: 2.5, 25449: 2.5} {
		if got := shaman.GetSpell(core.ActionID{SpellID: spellID}).DefaultCast.CastTime.Seconds(); got != want {
			t.Errorf("%d: %v sec cast, want %v", spellID, got, want)
		}
	}
}
