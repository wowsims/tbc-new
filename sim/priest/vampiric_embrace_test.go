package priest

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
)

// Each priest has a Vampiric Embrace of their own on the target, which heals their own party for that priest's Shadow
// damage alone.
func TestTwoPriestsWithVampiricEmbrace(t *testing.T) {
	const vampiricEmbrace = 15286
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
	raid := core.SinglePlayerRaidProto(priest(`{"type": "TypeAPL", "priorityList": [
		{"action": {"castSpell": {"spellId": {"spellId": 15286}}}},
		{"action": {"castSpell": {"spellId": {"spellId": 25387}}}}
	]}`), nil, nil, nil)
	raid.Parties = append(raid.Parties, core.SinglePlayerRaidProto(priest(`{"type": "TypeAPL", "priorityList": [
		{"action": {"castSpell": {"spellId": {"spellId": 15286}}}}
	]}`), nil, nil, nil).Parties[0])
	result := core.RunRaidSim(&proto.RaidSimRequest{
		Raid:       raid,
		Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
		SimOptions: &proto.SimOptions{Iterations: 1, RandomSeed: 101},
	})
	if result.Error != nil {
		t.Fatal(result.Error.Message)
	}
	healing := func(party int) (gain float64) {
		for _, resource := range result.RaidMetrics.Parties[party].Players[0].Resources {
			if resource.Id.GetSpellId() == vampiricEmbrace && resource.Type == proto.ResourceType_ResourceTypeHealth {
				gain += resource.Gain
			}
		}
		return gain
	}
	if healing(0) == 0 {
		t.Error("the priest who casts Mind Flay gets no healing")
	}
	if got := healing(1); got != 0 {
		t.Errorf("the priest who deals no damage is healed for %v by the other's", got)
	}
}
