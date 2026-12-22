package warlock

import (
	"slices"
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

// Corruptor Raiment's 2-piece heals the warlock's pet for 15% of the damage dealt. Only a summoned pet takes the
// heal; the pets the warlock did not summon are not healed.
func TestCorruptorRaiment2pcHealsOnlyTheSummonedPet(t *testing.T) {
	sim := core.NewSim(&proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(&proto.Player{Class: proto.Class_ClassWarlock, Race: proto.Race_RaceOrc,
			Spec: &proto.Player_Warlock{Warlock: &proto.Warlock{Options: &proto.Warlock_Options{
				ClassOptions: &proto.WarlockOptions{Summon: proto.WarlockOptions_Imp},
			}}},
			Equipment: &proto.EquipmentSpec{Items: []*proto.ItemSpec{{Id: 30212}, {Id: 30213}}}},
			&proto.PartyBuffs{}, &proto.RaidBuffs{}, &proto.Debuffs{}),
		Encounter:  core.MakeSingleTargetEncounter(0),
		SimOptions: &proto.SimOptions{RandomSeed: 1},
	}, simsignals.CreateSignals())
	sim.Reset()
	warlock := sim.Raid.Parties[0].Players[0].(WarlockAgent).GetWarlock()
	if !slices.Contains(warlock.GetActiveSetBonusNames(), ItemSetCorruptorRaiment.Name+" (2pc)") {
		t.Fatal("the Corruptor Raiment 2-piece is not active")
	}

	warlock.GetSpell(core.ActionID{SpellID: shadowBoltRank.SpellID}).Cast(sim, warlock.CurrentTarget)
	for end := sim.CurrentTime + 5*1e9; sim.CurrentTime < end && !sim.Step(); {
	}

	if len(warlock.Pets) != 5 {
		t.Fatalf("the warlock has %d pets, want 5", len(warlock.Pets))
	}
	for _, pet := range warlock.Pets {
		healing := 0.0
		for _, spell := range pet.Spellbook {
			if spell.SpellID == 37381 {
				healing += spell.SpellMetrics[pet.UnitIndex].TotalHealing
			}
		}
		if pet == warlock.Imp.GetPet() {
			if healing <= 0 {
				t.Errorf("the summoned %s took no healing", pet.Name)
			}
		} else if healing != 0 || pet.IsEnabled() {
			t.Errorf("the unsummoned %s took %v healing", pet.Name, healing)
		}
	}
}

// Death Coil heals the warlock for all the damage it dealt.
func TestDeathCoilHealsForTheDamageDealt(t *testing.T) {
	sim := core.NewSim(&proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(&proto.Player{Class: proto.Class_ClassWarlock, Race: proto.Race_RaceOrc,
			Spec:      &proto.Player_Warlock{Warlock: &proto.Warlock{Options: &proto.Warlock_Options{ClassOptions: &proto.WarlockOptions{}}}},
			Equipment: &proto.EquipmentSpec{}},
			&proto.PartyBuffs{}, &proto.RaidBuffs{}, &proto.Debuffs{}),
		Encounter:  core.MakeSingleTargetEncounter(0),
		SimOptions: &proto.SimOptions{RandomSeed: 1},
	}, simsignals.CreateSignals())
	sim.Reset()
	warlock := sim.Raid.Parties[0].Players[0].(WarlockAgent).GetWarlock()
	deathCoil := warlock.GetSpell(core.ActionID{SpellID: deathCoilRank.SpellID})
	heal := warlock.GetSpell(core.ActionID{SpellID: deathCoilRank.SpellID, Tag: 99996})
	if deathCoil == nil || heal == nil {
		t.Fatalf("the warlock has Death Coil %v and its heal %v, want both", deathCoil, heal)
	}
	if warlock.PseudoStats.SelfHealingMultiplier != 1 {
		t.Fatalf("the warlock's self healing multiplier is %v, want 1 with no armor", warlock.PseudoStats.SelfHealingMultiplier)
	}

	target := warlock.CurrentTarget
	for range 10 {
		deathCoil.SkipCastAndApplyEffects(sim, target)
	}
	damage := deathCoil.SpellMetrics[target.UnitIndex].TotalDamage
	healing := heal.SpellMetrics[warlock.UnitIndex].TotalHealing
	if damage <= 0 || healing != damage {
		t.Errorf("Death Coil dealt %v damage and healed %v, want the same positive amount", damage, healing)
	}
}
