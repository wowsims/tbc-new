package hunter

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
)

// The swing casts Raptor Strike with no rotation line behind it, and each cast is still a press of the hunter's.
func TestRaptorStrikeCountsItsSwingsAsManualCasts(t *testing.T) {
	player := &proto.Player{
		Name:               "Weaver",
		Race:               proto.Race_RaceOrc,
		Class:              proto.Class_ClassHunter,
		Equipment:          core.GetGearSet("../../ui/specs/hunter/dps/gear_sets/phase_2/bm", "2h_6p").GearSet,
		TalentsString:      DefaultBMTalents,
		Spec:               DefaultOptions,
		Rotation:           core.GetAplRotation("../../ui/specs/hunter/dps/apls", "default").Rotation,
		DistanceFromTarget: 7,
	}
	result := core.RunRaidSim(&proto.RaidSimRequest{
		Raid:       core.SinglePlayerRaidProto(player, &proto.PartyBuffs{}, &proto.RaidBuffs{}, &proto.Debuffs{}),
		Encounter:  core.MakeSingleTargetEncounter(0),
		SimOptions: &proto.SimOptions{Iterations: 5, RandomSeed: 1},
	})
	if result.Error != nil {
		t.Fatal(result.Error.Message)
	}

	for _, action := range result.RaidMetrics.Parties[0].Players[0].Actions {
		if action.Id.GetSpellId() == raptorStrikeRank.SpellID && action.Targets[0].Casts > 0 {
			if got := action.Targets[0]; got.ManualCasts != got.Casts {
				t.Errorf("ManualCasts = %d, Casts = %d, want both equal", got.ManualCasts, got.Casts)
			}
			return
		}
	}
	t.Fatal("the run has no Raptor Strike, so it proves nothing")
}
