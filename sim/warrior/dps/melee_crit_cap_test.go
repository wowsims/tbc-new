package dps

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
)

// The melee crit cap the sheet shows for an Orc Fury warrior in the P1 preset, dual wielding behind a level 73
// target. The client-side formula ui/sim/player/melee_crit_cap.test.ts pins showed a cap of 71.39: it left
// out the dual-wield miss, which the main-hand auto keeps unless Heroic Strike or Cleave is queued, and the
// 2% dodge Weapon Mastery takes off.
func TestMeleeCritCapOfTheP1FuryWarrior(t *testing.T) {
	player := &proto.Player{Class: proto.Class_ClassWarrior, Race: proto.Race_RaceOrc, TalentsString: DefaultFuryTalents,
		Spec:      &proto.Player_DpsWarrior{DpsWarrior: &proto.DpsWarrior{Options: &proto.DpsWarrior_Options{ClassOptions: &proto.WarriorOptions{}}}},
		Equipment: core.GetGearSet("../../../ui/specs/warrior/dps/gear_sets", "p1_fury").GearSet, Rotation: &proto.APLRotation{}}
	encounter := &proto.Encounter{Targets: []*proto.Target{{Name: "target", Level: 73}}, Duration: 180}
	sheet := core.ComputeStats(&proto.ComputeStatsRequest{Raid: core.SinglePlayerRaidProto(player, &proto.PartyBuffs{}, nil, nil), Encounter: encounter})
	if sheet.ErrorResult != "" {
		t.Fatal(sheet.ErrorResult)
	}
	core.CheckMeleeCritCap(t, sheet.RaidStats.Parties[0].Players[0].MeleeCritCap, &proto.MeleeCritCapInfo{Glancing: 24, Suppression: 4.8,
		RemainingHit: 21.912195983152763, RemainingExpertise: 4.5, CritCap: 54.38780401684724, Delta: -28.459373310792778})
}
