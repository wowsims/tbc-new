package priest

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
)

// Vampiric Touch gives mana for the Shadow damage of the priest who cast it, not for another priest's.
func TestTwoPriestsWithVampiricTouch(t *testing.T) {
	const vampiricTouch = 34917
	priest := func(rotation string) *proto.Player {
		return &proto.Player{
			Class: proto.Class_ClassPriest, Race: proto.Race_RaceTroll,
			Spec: &proto.Player_DpsPriest{DpsPriest: &proto.DpsPriest{Options: &proto.DpsPriest_Options{
				ClassOptions: &proto.PriestOptions{},
			}}},
			TalentsString: defaultTalents,
			Equipment:     &proto.EquipmentSpec{},
			Rotation:      core.APLRotationFromJsonString(rotation),
		}
	}
	touch := `{"action": {"condition": {"not": {"val": {"dotIsActive": {"spellId": {"spellId": 34917}}}}}, "castSpell": {"spellId": {"spellId": 34917}}}}`
	flay := `{"action": {"castSpell": {"spellId": {"spellId": 25387}}}}`

	manaPerDamage := func(second string) float64 {
		raid := core.SinglePlayerRaidProto(priest(`{"type": "TypeAPL", "priorityList": [`+touch+`]}`), nil, nil, nil)
		raid.Parties[0].Players = append(raid.Parties[0].Players[:1], priest(`{"type": "TypeAPL", "priorityList": [`+second+`]}`))
		result := core.RunRaidSim(&proto.RaidSimRequest{
			Raid:       raid,
			Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
			SimOptions: &proto.SimOptions{Iterations: 1, RandomSeed: 101},
		})
		if result.Error != nil {
			t.Fatal(result.Error.Message)
		}
		metrics := result.RaidMetrics.Parties[0].Players[0]
		mana, damage := 0.0, 0.0
		for _, resource := range metrics.Resources {
			if resource.Id.GetSpellId() == vampiricTouch && resource.Type == proto.ResourceType_ResourceTypeMana && resource.Gain > 0 {
				mana += resource.Gain
			}
		}
		for _, action := range metrics.Actions {
			if action.Id.GetSpellId() == vampiricTouch {
				for _, target := range action.Targets {
					damage += target.Damage
				}
			}
		}
		return mana / damage
	}
	for name, second := range map[string]string{"no spells": "", "Mind Flay": flay} {
		if got := manaPerDamage(second); got == 0 || got > 0.05 {
			t.Errorf("the other priest casts %s: %.4f mana per point of damage, want some, and no more than 0.05", name, got)
		}
	}
}
