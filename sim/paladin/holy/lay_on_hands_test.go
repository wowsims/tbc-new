package holy

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

// Lay on Hands takes all of the paladin's mana and gives its target 900.
func TestLayOnHandsDrainsThePaladin(t *testing.T) {
	player := func() *proto.Player {
		return core.WithSpec(&proto.Player{
			Class:     proto.Class_ClassPaladin,
			Race:      proto.Race_RaceHuman,
			Equipment: &proto.EquipmentSpec{},
			Rotation:  &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
		}, PlayerOptions)
	}
	raid := core.SinglePlayerRaidProto(player(), nil, nil, nil)
	raid.Parties[0].Players = append(raid.Parties[0].Players[:1], player())
	sim := core.NewSim(&proto.RaidSimRequest{
		Raid:       raid,
		Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
		SimOptions: &proto.SimOptions{RandomSeed: 100},
	}, simsignals.CreateSignals())
	sim.Reset()

	paladin, ally := sim.Raid.Parties[0].Players[0].GetCharacter(), sim.Raid.Parties[0].Players[1].GetCharacter()
	ally.SpendMana(sim, ally.CurrentMana(), ally.NewManaMetrics(core.ActionID{SpellID: 1}))

	layOnHands := paladin.GetSpell(core.ActionID{SpellID: 27154})
	layOnHands.ApplyEffects(sim, &ally.Unit, layOnHands)
	if paladin.CurrentMana() != 0 || ally.CurrentMana() != 900 {
		t.Fatalf("the paladin has %v mana and the target %v, want 0 and 900", paladin.CurrentMana(), ally.CurrentMana())
	}

	layOnHands.ApplyEffects(sim, &paladin.Unit, layOnHands)
	if paladin.CurrentMana() != 900 {
		t.Fatalf("the paladin has %v mana after Lay on Hands on itself, want 900", paladin.CurrentMana())
	}
}
