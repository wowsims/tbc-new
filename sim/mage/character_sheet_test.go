package mage

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
)

// Arcane Instability's crit reaches every mage spell, and the sheet shows it with the talents. It is a mod on the
// spells, so the crit a spell rolls holds it once.
func TestSheetShowsArcaneInstability(t *testing.T) {
	sheetOf := func(talents string) *proto.PlayerStats {
		player := &proto.Player{Class: proto.Class_ClassMage, Race: proto.Race_RaceTroll, TalentsString: talents, Equipment: &proto.EquipmentSpec{}, Rotation: &proto.APLRotation{},
			Spec: &proto.Player_Mage{Mage: &proto.Mage{Options: &proto.Mage_Options{ClassOptions: &proto.MageOptions{}}}}}
		result := core.ComputeStats(&proto.ComputeStatsRequest{Raid: core.SinglePlayerRaidProto(player, nil, nil, nil), Encounter: core.MakeSingleTargetEncounter(0)})
		if result.ErrorResult != "" {
			t.Fatal(result.ErrorResult)
		}
		return result.RaidStats.Parties[0].Players[0]
	}
	without, with := sheetOf("00000000000000000"), sheetOf("00000000000000003")
	const crit = proto.PseudoStat_PseudoStatSpellCritPercent
	for _, stage := range []struct {
		name          string
		without, with *proto.UnitStats
		want          float64
	}{
		{"gear", without.GearStats, with.GearStats, 0},
		{"talents", without.TalentsStats, with.TalentsStats, 3},
		{"consumes", without.ConsumesStats, with.ConsumesStats, 3},
		{"final", without.FinalStats, with.FinalStats, 3},
	} {
		if got := stage.with.PseudoStats[crit] - stage.without.PseudoStats[crit]; !core.WithinToleranceFloat64(stage.want, got, 1e-9) {
			t.Errorf("%s: 3 points move the sheet's spell crit by %v%%, want %v%%", stage.name, got, stage.want)
		}
	}
}
