package retribution

import (
	"slices"
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
)

// Crusade raises damage and crit damage against Humanoids, Demons, Undead and Elementals (EV-0038), named by the rank taken.
func TestCrusadeIsAVersusBonus(t *testing.T) {
	player := &proto.Player{Class: proto.Class_ClassPaladin, Race: proto.Race_RaceHuman, Equipment: &proto.EquipmentSpec{},
		Spec: &proto.Player_RetributionPaladin{RetributionPaladin: &proto.RetributionPaladin{
			Options: &proto.RetributionPaladin_Options{ClassOptions: &proto.PaladinOptions{}},
		}},
		TalentsString: "--000000000003"}
	encounter := &proto.Encounter{Targets: []*proto.Target{{Name: "target", Level: 73}}, Duration: 180}
	sheet := core.ComputeStats(&proto.ComputeStatsRequest{Raid: core.SinglePlayerRaidProto(player, &proto.PartyBuffs{}, nil, nil), Encounter: encounter})
	if sheet.ErrorResult != "" {
		t.Fatal(sheet.ErrorResult)
	}

	var got []proto.MobType
	for _, bonus := range sheet.RaidStats.Parties[0].Players[0].MobTypeBonuses {
		got = append(got, bonus.MobType)
		if !core.WithinToleranceFloat64(1.03, bonus.DamageMultiplier, 1e-9) || !core.WithinToleranceFloat64(1.03, bonus.CritDamageMultiplier, 1e-9) ||
			len(bonus.Sources) != 1 || core.ProtoToActionID(bonus.Sources[0].ActionId) != (core.ActionID{SpellID: 31868}) {
			t.Errorf("against %v the sheet lists %v, want x1.03 damage and crit damage from Crusade 31868", bonus.MobType, bonus)
		}
	}
	if want := []proto.MobType{proto.MobType_MobTypeDemon, proto.MobType_MobTypeElemental, proto.MobType_MobTypeHumanoid, proto.MobType_MobTypeUndead}; !slices.Equal(got, want) {
		t.Errorf("the sheet lists bonuses against %v, want %v", got, want)
	}
}
