//go:build with_db

package sim

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

// A spell's health cost is booked under the spell and not as damage taken.
func TestHealthCostsAreBookedUnderTheirSpell(t *testing.T) {
	for _, tc := range []struct {
		name    string
		player  *proto.Player
		spellID int32
	}{
		{"Bloodrage", warrior(), 2687},
		{"Life Tap", &proto.Player{Class: proto.Class_ClassWarlock, Spec: &proto.Player_Warlock{
			Warlock: &proto.Warlock{Options: &proto.Warlock_Options{ClassOptions: &proto.WarlockOptions{}}}}}, 27222},
		{"Shadow Word: Death", &proto.Player{Class: proto.Class_ClassPriest, Spec: &proto.Player_DpsPriest{
			DpsPriest: &proto.DpsPriest{Options: &proto.DpsPriest_Options{ClassOptions: &proto.PriestOptions{}}}}}, 32996},
	} {
		t.Run(tc.name, func(t *testing.T) {
			tc.player.Name = "Tester"
			tc.player.Race = proto.Race_RaceHuman
			tc.player.Equipment = &proto.EquipmentSpec{}
			tc.player.Rotation = &proto.APLRotation{Type: proto.APLRotation_TypeAPL}
			sim := core.NewSim(&proto.RaidSimRequest{
				SimOptions: &proto.SimOptions{RandomSeed: 1},
				Raid:       &proto.Raid{Parties: []*proto.Party{{Players: []*proto.Player{tc.player}, Buffs: &proto.PartyBuffs{}}}},
				Encounter:  STEncounter,
			}, simsignals.CreateSignals())
			sim.Reset()
			character := sim.Raid.Parties[0].Players[0].GetCharacter()
			spell := character.GetSpell(core.ActionID{SpellID: tc.spellID})
			if spell == nil {
				t.Fatalf("no spell %d", tc.spellID)
			}

			before := character.CurrentHealth()
			spell.SkipCastAndApplyEffects(sim, sim.Encounter.ActiveTargetUnits[0])
			cost := before - character.CurrentHealth()
			if cost <= 0 {
				t.Fatal("it took no health")
			}
			if got := -spell.HealthMetrics(&character.Unit).Gain; !core.WithinToleranceFloat64(cost, got, 1e-9) {
				t.Errorf("it booked %v health under its own action, want %v", got, cost)
			}
			if events := character.DamageTakenHealthMetrics.Events; events != 0 {
				t.Errorf("damage taken counted %d health events, want none", events)
			}
		})
	}
}
