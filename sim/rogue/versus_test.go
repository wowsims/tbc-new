package rogue

import (
	"slices"
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
)

// Murder raises damage and crit damage against Humanoids, Giants, Beasts and Dragonkin, named by the rank taken.
func TestMurderIsAVersusBonus(t *testing.T) {
	player := &proto.Player{Class: proto.Class_ClassRogue, Race: proto.Race_RaceHuman, Spec: DefaultOptions,
		Equipment: &proto.EquipmentSpec{}, TalentsString: "00002"}
	encounter := &proto.Encounter{Targets: []*proto.Target{{Name: "target", Level: 73}}, Duration: 180}
	sheet := core.ComputeStats(&proto.ComputeStatsRequest{Raid: core.SinglePlayerRaidProto(player, &proto.PartyBuffs{}, nil, nil), Encounter: encounter})
	if sheet.ErrorResult != "" {
		t.Fatal(sheet.ErrorResult)
	}

	var got []proto.MobType
	for _, bonus := range sheet.RaidStats.Parties[0].Players[0].MobTypeBonuses {
		got = append(got, bonus.MobType)
		if !core.WithinToleranceFloat64(1.02, bonus.DamageMultiplier, 1e-9) || !core.WithinToleranceFloat64(1.02, bonus.CritDamageMultiplier, 1e-9) ||
			len(bonus.Sources) != 1 || core.ProtoToActionID(bonus.Sources[0].ActionId) != (core.ActionID{SpellID: 14159}) {
			t.Errorf("against %v the sheet lists %v, want x1.02 and crit x1.02 from Murder 14159", bonus.MobType, bonus)
		}
	}
	if want := []proto.MobType{proto.MobType_MobTypeBeast, proto.MobType_MobTypeDragonkin, proto.MobType_MobTypeGiant, proto.MobType_MobTypeHumanoid}; !slices.Equal(got, want) {
		t.Errorf("the sheet lists bonuses against %v, want %v", got, want)
	}
}
