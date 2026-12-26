package dps

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
)

// The melee crit cap the sheet shows for an Orc Fury warrior in the P1 preset, dual wielding behind a level 73
// target. As on the TBC sheet, the cap assumes Heroic Strike or Cleave is queued, which takes the dual-wield
// miss off the main-hand auto: the 2.91% hit left is the one-hand miss. The client-side formula
// ui/sim/player/melee_crit_cap.test.ts pinned showed a cap of 71.39; this one is 2 higher, the 2% dodge Weapon
// Mastery takes off, which that formula left out. The preset has no expertise, and both hands have the same cap.
func TestMeleeCritCapOfTheP1FuryWarrior(t *testing.T) {
	player := &proto.Player{Class: proto.Class_ClassWarrior, Race: proto.Race_RaceOrc, TalentsString: DefaultFuryTalents,
		Spec:      &proto.Player_DpsWarrior{DpsWarrior: &proto.DpsWarrior{Options: &proto.DpsWarrior_Options{ClassOptions: &proto.WarriorOptions{}}}},
		Equipment: core.GetGearSet("../../../ui/specs/warrior/dps/gear_sets", "p1_fury").GearSet, Rotation: &proto.APLRotation{}}
	encounter := &proto.Encounter{Targets: []*proto.Target{{Name: "target", Level: 73}}, Duration: 180}
	sheet := core.ComputeStats(&proto.ComputeStatsRequest{Raid: core.SinglePlayerRaidProto(player, &proto.PartyBuffs{}, nil, nil), Encounter: encounter})
	if sheet.ErrorResult != "" {
		t.Fatal(sheet.ErrorResult)
	}
	want := &proto.MeleeCritCapInfo{Glancing: 24, Suppression: 4.8,
		RemainingHit: 2.9121959831527633, RemainingExpertise: 4.5, CritCap: 73.38780401684723, Delta: -47.45937331079276,
		HeroicStrikeQueued: true}
	core.CheckMeleeCritCap(t, sheet.RaidStats.Parties[0].Players[0].MeleeCritCap, want)
	core.CheckMeleeCritCap(t, sheet.RaidStats.Parties[0].Players[0].OffHandMeleeCritCap, want)
}
