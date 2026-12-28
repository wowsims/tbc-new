package balance

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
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

func moonkin(talents string) *proto.Player {
	return core.WithSpec(
		&proto.Player{
			Class:         proto.Class_ClassDruid,
			Race:          proto.Race_RaceNightElf,
			Equipment:     &proto.EquipmentSpec{},
			TalentsString: talents,
			Rotation:      &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
		},
		&proto.Player_BalanceDruid{BalanceDruid: &proto.BalanceDruid{
			Options: &proto.BalanceDruid_Options{ClassOptions: &proto.DruidOptions{}},
		}},
	)
}

func TestDreamstateReadsItsOwnRank(t *testing.T) {
	sheet := func(talents string) []float64 {
		return core.ComputeStats(&proto.ComputeStatsRequest{
			Raid: core.SinglePlayerRaidProto(moonkin(talents), nil, nil, nil),
		}).RaidStats.Parties[0].Players[0].FinalStats.Stats
	}

	base := sheet("")
	for points, share := range map[string]float64{"1": 0.04, "2": 0.07, "3": 0.1} {
		// Dreamstate is the 17th Balance talent.
		got := sheet("0000000000000000" + points)[stats.MP5] - base[stats.MP5]
		if want := base[stats.Intellect] * share; !core.WithinToleranceFloat64(want, got, 0.001) {
			t.Errorf("%s points: %0.3f mana per 5 sec, want %0.3f", points, got, want)
		}
	}
}
