package balance

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
)

func TestBalanceOfPowerSheetSpellHit(t *testing.T) {
	sheetSpellHit := func(talents string) float64 {
		player := core.WithSpec(
			&proto.Player{
				Class:         proto.Class_ClassDruid,
				Race:          proto.Race_RaceNightElf,
				Equipment:     &proto.EquipmentSpec{},
				TalentsString: talents,
			},
			&proto.Player_BalanceDruid{BalanceDruid: &proto.BalanceDruid{
				Options: &proto.BalanceDruid_Options{ClassOptions: &proto.DruidOptions{}},
			}},
		)
		result := core.ComputeStats(&proto.ComputeStatsRequest{
			Raid: core.SinglePlayerRaidProto(player, nil, nil, nil),
		})
		return result.RaidStats.Parties[0].Players[0].FinalStats.PseudoStats[proto.PseudoStat_PseudoStatSpellHitPercent]
	}

	base := sheetSpellHit("")
	for points, want := range map[string]float64{"1": 2, "2": 4} {
		// Balance of Power is the 16th Balance talent.
		if got := sheetSpellHit("000000000000000"+points) - base; got != want {
			t.Errorf("%s points: sheet spell hit +%v, want +%v", points, got, want)
		}
	}
}
