package enhancement

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

// An Orc Enhancement shaman in the P1 preset with the given talents, dual wielding behind a level 73 target.
func critCapRequest(talents string) *proto.RaidSimRequest {
	player := &proto.Player{Class: proto.Class_ClassShaman, Race: proto.Race_RaceOrc, TalentsString: talents,
		Spec:      &proto.Player_EnhancementShaman{EnhancementShaman: &proto.EnhancementShaman{Options: &proto.EnhancementShaman_Options{ClassOptions: &proto.ShamanOptions{}}}},
		Equipment: core.GetGearSet("../../../ui/specs/shaman/enhancement/gear_sets", "p1").GearSet, Rotation: &proto.APLRotation{}}
	return &proto.RaidSimRequest{
		Raid:       core.SinglePlayerRaidProto(player, &proto.PartyBuffs{}, nil, nil),
		Encounter:  &proto.Encounter{Targets: []*proto.Target{{Name: "target", Level: 73}}, Duration: 180},
		SimOptions: &proto.SimOptions{RandomSeed: 1},
	}
}

func sheetCritCap(t *testing.T, request *proto.RaidSimRequest) *proto.MeleeCritCapInfo {
	t.Helper()
	sheet := core.ComputeStats(&proto.ComputeStatsRequest{Raid: request.Raid, Encounter: request.Encounter})
	if sheet.ErrorResult != "" {
		t.Fatal(sheet.ErrorResult)
	}
	return sheet.RaidStats.Parties[0].Players[0].MeleeCritCap
}

// The preset's talents with 3/3 Elemental Devastation.
const elementalDevastationTalents = "00000000003-500502210501133531151-50005301"

// The crit cap counts Elemental Devastation's 9% as the spec's offset, since the sheet shows it only while the buff is
// up. Thundering Strikes' 5% is in the sheet's crit.
func TestMeleeCritCapOfTheP1EnhancementShaman(t *testing.T) {
	core.CheckMeleeCritCap(t, sheetCritCap(t, critCapRequest(elementalDevastationTalents)), &proto.MeleeCritCapInfo{Glancing: 24, Suppression: 4.8,
		RemainingHit: 9.995123225080128, RemainingExpertise: 4, SpecOffset: 9, CritCap: 57.80487677491986, Delta: -33.40067813976586})

	if without := sheetCritCap(t, critCapRequest("03-500502210501133531151-50005301")); without.SpecOffset != 0 {
		t.Errorf("without Elemental Devastation the spec offset is %v, want none", without.SpecOffset)
	}
}

// With Elemental Devastation's buff up, the crit the auto rolls less the white-hit table's room for it is the
// delta the sheet shows.
func TestMeleeCritCapDeltaIsTheCritTheAutoRollsWithElementalDevastation(t *testing.T) {
	request := critCapRequest(elementalDevastationTalents)
	info := sheetCritCap(t, request)

	sim := core.NewSim(request, simsignals.CreateSignals())
	sim.Reset()
	enh := sim.Raid.Parties[0].Players[0].(*EnhancementShaman)
	devastation := enh.GetAuraByID(core.ActionID{SpellID: 29178})
	if devastation == nil {
		t.Fatal("Elemental Devastation's buff is not registered")
	}
	devastation.Activate(sim)
	if enh.PseudoStats.InFrontOfTarget {
		t.Fatal("the shaman stands in front of the target, and the room below leaves out parry and block")
	}
	auto := enh.AutoAttacks.MHAuto()
	table := enh.AttackTables[enh.CurrentTarget.UnitIndex]
	room := 1 - auto.GetPhysicalMissChance(table) - enh.CurrentTarget.GetTotalDodgeChanceAsDefender(auto, table) - table.BaseGlanceChance
	if want := 100*auto.PhysicalCritChance(table) - 100*room; !core.WithinToleranceFloat64(want, info.Delta, 1e-9) {
		t.Errorf("delta %v, want the crit the auto rolls with the buff up less the white-hit table's room for it, %v", info.Delta, want)
	}
}
