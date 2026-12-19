package hunter

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
)

// Monster Slaying and Humanoid Slaying raise damage and crit damage against their mob types, each
// named by the rank taken.
func TestSlayingTalentsAreVersusBonuses(t *testing.T) {
	player := &proto.Player{Class: proto.Class_ClassHunter, Race: proto.Race_RaceOrc, Spec: DefaultOptions,
		Equipment: &proto.EquipmentSpec{}, TalentsString: "--33"}
	encounter := &proto.Encounter{Targets: []*proto.Target{{Name: "target", Level: 73}}, Duration: 180}
	sheet := core.ComputeStats(&proto.ComputeStatsRequest{Raid: core.SinglePlayerRaidProto(player, &proto.PartyBuffs{}, nil, nil), Encounter: encounter})
	if sheet.ErrorResult != "" {
		t.Fatal(sheet.ErrorResult)
	}

	want := map[proto.MobType]int32{
		proto.MobType_MobTypeBeast:     24295,
		proto.MobType_MobTypeDragonkin: 24295,
		proto.MobType_MobTypeGiant:     24295,
		proto.MobType_MobTypeHumanoid:  19153,
	}
	bonuses := sheet.RaidStats.Parties[0].Players[0].MobTypeBonuses
	if len(bonuses) != len(want) {
		t.Fatalf("the sheet lists %v, want Beasts, Dragonkin, Giants and Humanoids", bonuses)
	}
	for _, bonus := range bonuses {
		if !core.WithinToleranceFloat64(1.03, bonus.DamageMultiplier, 1e-9) || !core.WithinToleranceFloat64(1.03, bonus.CritDamageMultiplier, 1e-9) ||
			len(bonus.Sources) != 1 || core.ProtoToActionID(bonus.Sources[0].ActionId) != (core.ActionID{SpellID: want[bonus.MobType]}) {
			t.Errorf("against %v the sheet lists %v, want x1.03 and crit x1.03 from spell %d", bonus.MobType, bonus, want[bonus.MobType])
		}
	}
}
