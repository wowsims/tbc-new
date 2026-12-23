package core

import (
	"testing"

	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
)

// A caller of the API can leave out the stats, and the pseudo stats at the end of their list.
func TestBonusStatsCanEndEarly(t *testing.T) {
	request := fakeSimRequest()
	request.Raid.Parties[0].Players[0].BonusStats = &proto.UnitStats{
		PseudoStats: []float64{proto.PseudoStat_PseudoStatMainHandDps: 5, proto.PseudoStat_PseudoStatBlockPercent: 3},
	}
	character := setupFakeSimFrom(request).Raid.Parties[0].Players[0].GetCharacter()

	if got := character.bonusStats[stats.BlockPercent]; got != 3 {
		t.Errorf("block bonus %v, want 3", got)
	}
	if got := character.PseudoStats.BonusMHDps; got != 5 {
		t.Errorf("main hand DPS bonus %v, want 5", got)
	}
}

func TestStatWeightsTakeBonusStatsThatEndEarly(t *testing.T) {
	request := fakeSimRequest()
	player := request.Raid.Parties[0].Players[0]
	player.BonusStats = &proto.UnitStats{Stats: []float64{1}, PseudoStats: []float64{1}}

	requests := buildStatWeightRequests(&proto.StatWeightsRequest{
		Player:          player,
		Encounter:       request.Encounter,
		SimOptions:      &proto.SimOptions{Iterations: 10, RandomSeed: 1},
		StatsToWeigh:    []proto.Stat{proto.Stat_StatSpellDamage},
		EpReferenceStat: proto.Stat_StatSpellDamage,
	})
	if len(requests.StatSimRequests) == 0 {
		t.Error("no request to weigh Spell Damage")
	}
	if bonus := requests.BaseRequest.Raid.Parties[0].Players[0].BonusStats; bonus.Stats[0] != 1 || bonus.PseudoStats[0] != 1 {
		t.Errorf("the given bonus stats changed to %v", bonus)
	}
}
