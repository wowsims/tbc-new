package rogue

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
)

// The melee crit cap the sheet shows for a Human rogue in the P1 preset against a level 73 target. The
// client-side formula ui/sim/player/melee_crit_cap.test.ts pins showed a cap of 74.71 behind, 65.35 in
// front and 77.71 with the debuffs. The sim floors expertise to quarter percents, 4.5 rather than 4.64, which
// leaves 0.14 more dodge and as much parry, and from the front the target blocks 5%.
func TestMeleeCritCapOfTheP1Rogue(t *testing.T) {
	improved := proto.TristateEffect_TristateEffectImproved
	for _, tc := range []struct {
		name    string
		inFront bool
		debuffs *proto.Debuffs
		want    *proto.MeleeCritCapInfo
	}{
		{"behind", false, nil, &proto.MeleeCritCapInfo{Glancing: 24, Suppression: 4.8, RemainingHit: 4.229270948054353, RemainingExpertise: 2,
			CritCap: 74.57072905194565, Delta: -51.61877781807125}},
		{"in front", true, nil, &proto.MeleeCritCapInfo{Glancing: 24, Suppression: 4.8, RemainingHit: 4.229270948054353, RemainingExpertise: 11.5, Block: 5,
			CritCap: 60.07072905194565, Delta: -37.11877781807125}},
		{"behind with Improved Faerie Fire and Improved Seal of the Crusader", false, &proto.Debuffs{FaerieFire: improved, ImprovedSealOfTheCrusader: improved},
			&proto.MeleeCritCapInfo{Glancing: 24, Suppression: 4.8, RemainingHit: 1.2292709480543562, RemainingExpertise: 2,
				CritCap: 77.57072905194565, Delta: -51.61877781807125}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			player := &proto.Player{Class: proto.Class_ClassRogue, Race: proto.Race_RaceHuman, Spec: DefaultOptions, TalentsString: DefaultTalents,
				Equipment: core.GetGearSet("../../ui/specs/rogue/dps/gear_sets", "p1").GearSet, InFrontOfTarget: tc.inFront, Rotation: &proto.APLRotation{}}
			encounter := &proto.Encounter{Targets: []*proto.Target{{Name: "target", Level: 73}}, Duration: 180}
			sheet := core.ComputeStats(&proto.ComputeStatsRequest{Raid: core.SinglePlayerRaidProto(player, &proto.PartyBuffs{}, nil, tc.debuffs), Encounter: encounter})
			if sheet.ErrorResult != "" {
				t.Fatal(sheet.ErrorResult)
			}
			core.CheckMeleeCritCap(t, sheet.RaidStats.Parties[0].Players[0].MeleeCritCap, tc.want)
		})
	}
}

// A Human's Sword Specialization is 5 expertise, 1.25% less dodge, on the hand with the sword. With a dagger in
// the off hand that hand's cap is lower by as much. Without an off hand the sheet has no cap for it.
func TestMeleeCritCapOfEachHand(t *testing.T) {
	const latros, slicer, shanker = 28189, 28295, 28312 // Latro's Shifting Sword, Gladiator's Slicer and Shanker
	for _, tc := range []struct {
		name     string
		mainHand int32
		offHand  int32
		lowerBy  float64
	}{
		{"a sword in each hand", latros, slicer, 0},
		{"a dagger in the off hand", latros, shanker, 1.25},
		{"a dagger in the main hand", shanker, latros, -1.25},
		{"no off hand", latros, 0, 0},
	} {
		t.Run(tc.name, func(t *testing.T) {
			items := make([]*proto.ItemSpec, proto.ItemSlot_ItemSlotRanged+1)
			for slot := range items {
				items[slot] = &proto.ItemSpec{}
			}
			items[proto.ItemSlot_ItemSlotMainHand] = &proto.ItemSpec{Id: tc.mainHand}
			items[proto.ItemSlot_ItemSlotOffHand] = &proto.ItemSpec{Id: tc.offHand}
			player := &proto.Player{Class: proto.Class_ClassRogue, Race: proto.Race_RaceHuman, Spec: DefaultOptions, TalentsString: DefaultTalents,
				Equipment: &proto.EquipmentSpec{Items: items}, Rotation: &proto.APLRotation{}}
			encounter := &proto.Encounter{Targets: []*proto.Target{{Name: "target", Level: 73}}, Duration: 180}
			sheet := core.ComputeStats(&proto.ComputeStatsRequest{Raid: core.SinglePlayerRaidProto(player, &proto.PartyBuffs{}, nil, nil), Encounter: encounter})
			if sheet.ErrorResult != "" {
				t.Fatal(sheet.ErrorResult)
			}
			mainHand, offHand := sheet.RaidStats.Parties[0].Players[0].MeleeCritCap, sheet.RaidStats.Parties[0].Players[0].OffHandMeleeCritCap
			if tc.offHand == 0 {
				if offHand != nil {
					t.Fatalf("the off hand has the crit cap %v without a weapon in it", offHand)
				}
				return
			}
			want := &proto.MeleeCritCapInfo{Glancing: mainHand.Glancing, Suppression: mainHand.Suppression, RemainingHit: mainHand.RemainingHit,
				RemainingExpertise: mainHand.RemainingExpertise + tc.lowerBy, CritCap: mainHand.CritCap - tc.lowerBy, Delta: mainHand.Delta + tc.lowerBy}
			core.CheckMeleeCritCap(t, offHand, want)
		})
	}
}
