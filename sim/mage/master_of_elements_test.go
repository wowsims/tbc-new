package mage

import (
	"fmt"
	"strings"
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
)

// Three points of Master of Elements give 30% of the base cost back for a cast of a Fire or Frost spell that crits, once
// for all its targets. Arcane Power does not raise it.
func TestMasterOfElements(t *testing.T) {
	const masterOfElements = 29076
	for _, tc := range []struct {
		name    string
		spellID int32
		refund  float64
	}{
		{"Fireball", 27070, 0.3 * 425}, {"Frostbolt", 27072, 0.3 * 330}, {"Blast Wave", 33933, 0.3 * 620}, {"Arcane Blast", 30451, 0},
	} {
		result := core.RunRaidSim(&proto.RaidSimRequest{
			Raid: core.SinglePlayerRaidProto(&proto.Player{
				Class: proto.Class_ClassMage, Race: proto.Race_RaceTroll,
				Spec:          &proto.Player_Mage{Mage: &proto.Mage{Options: &proto.Mage_Options{ClassOptions: &proto.MageOptions{}}}},
				TalentsString: strings.Repeat("0", 19) + "1-" + strings.Repeat("0", 11) + "3001-",
				Equipment:     &proto.EquipmentSpec{},
				BonusStats:    &proto.UnitStats{Stats: stats.Stats{stats.SpellHitRating: 5000, stats.SpellCritRating: 50000}.ToProtoArray()},
				Rotation: core.APLRotationFromJsonString(fmt.Sprintf(`{"type": "TypeAPL", "priorityList": [
					{"action": {"castSpell": {"spellId": {"spellId": 12042}}}},
					{"action": {"castSpell": {"spellId": {"spellId": %d}}}}
				]}`, tc.spellID)),
			}, nil, nil, nil),
			Encounter:  &proto.Encounter{Duration: 59, Targets: []*proto.Target{core.NewDefaultTarget(), core.NewDefaultTarget()}},
			SimOptions: &proto.SimOptions{Iterations: 1, RandomSeed: 101},
		})
		if result.Error != nil {
			t.Fatal(result.Error.Message)
		}
		player := result.RaidMetrics.Parties[0].Players[0]
		crits, refunds, mana := int32(0), int32(0), 0.0
		for _, action := range player.Actions {
			if action.Id.GetSpellId() == tc.spellID {
				crits += action.Targets[0].Crits
			}
		}
		for _, resource := range player.Resources {
			if resource.Id.GetSpellId() == masterOfElements {
				refunds, mana = resource.Events, resource.Gain
			}
		}
		if tc.refund == 0 {
			crits = 0
		}
		if refunds != crits || !core.WithinToleranceFloat64(tc.refund*float64(crits), mana, 0.01) {
			t.Errorf("%s: %d refunds of %.1f mana in all, want %d of %.1f each", tc.name, refunds, mana, crits, tc.refund)
		}
	}
}
