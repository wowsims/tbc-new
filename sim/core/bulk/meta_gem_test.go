//go:build with_db

package bulk

import (
	"slices"
	"testing"

	"github.com/wowsims/tbc/sim"
	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	googleProto "google.golang.org/protobuf/proto"
)

// A batch candidate whose gems miss its meta gem's requirement ranks without the meta gem, as
// Equip -> Simulate runs it (the UI flags the meta off), and a meta flag already on a candidate
// is re-decided from its gems. Its ranking lane sims as the equipped gear does.
func TestBulkSimCandidateWithUnmetMetaGem(t *testing.T) {
	sim.RegisterAll()
	const runedLivingRuby = 24030

	player := core.WithSpec(&proto.Player{
		Class:          proto.Class_ClassMage,
		Race:           proto.Race_RaceTroll,
		Equipment:      core.GetGearSet("../../../ui/specs/mage/dps/gear_sets", "p1Arcane").GearSet,
		Consumables:    &proto.ConsumesSpec{},
		Buffs:          core.FullIndividualBuffs,
		TalentsString:  "2500052300030150330125--053500031003001",
		Profession1:    proto.Profession_Engineering,
		Rotation:       core.GetAplRotation("../../../ui/specs/mage/dps/apls", "arcane").Rotation,
		ReactionTimeMs: 100,
	}, &proto.Player_Mage{Mage: &proto.Mage{Options: &proto.Mage_Options{ClassOptions: &proto.MageOptions{DefaultMageArmor: proto.MageArmor_MageArmorMageArmor}}}})
	base := &proto.RaidSimRequest{
		Raid:       core.SinglePlayerRaidProto(player, core.FullPartyBuffs, core.FullRaidBuffs, core.FullDebuffs),
		Encounter:  core.MakeDefaultEncounterCombos()[0].Encounter,
		SimOptions: &proto.SimOptions{Iterations: 50, RandomSeed: 1},
	}

	// The preset's Chaotic Skyfire Diamond needs two blue gems; regemming every other socket with
	// a red gem leaves it unmet.
	head := player.Equipment.Items[proto.ItemSlot_ItemSlotHead]
	if len(head.Gems) == 0 || head.Gems[0] != 34220 {
		t.Fatalf("preset head should carry a Chaotic Skyfire Diamond, has gems %v", head.Gems)
	}
	unmetGear := googleProto.Clone(player.Equipment).(*proto.EquipmentSpec)
	for _, item := range unmetGear.Items {
		for i, gemID := range item.Gems {
			if gem, _ := core.GetGemByID(gemID); gemID != 0 && gem.Color != proto.GemColor_GemColorMeta {
				item.Gems[i] = runedLivingRuby
			}
		}
	}
	// The preset itself, with a stale flag that says its (met) meta gem is off.
	staleFlagGear := googleProto.Clone(player.Equipment).(*proto.EquipmentSpec)
	staleFlagGear.Items[proto.ItemSlot_ItemSlotHead].MetaGemDisabled = true

	withMetaDisabled := func(gear *proto.EquipmentSpec, disabled bool) *proto.EquipmentSpec {
		gear = googleProto.Clone(gear).(*proto.EquipmentSpec)
		gear.Items[proto.ItemSlot_ItemSlotHead].MetaGemDisabled = disabled
		return gear
	}
	simDps := func(gear *proto.EquipmentSpec) float64 {
		request := googleProto.Clone(base).(*proto.RaidSimRequest)
		request.Raid.Parties[0].Players[0].Equipment = gear
		result := core.RunRaidSim(request)
		if result.Error != nil {
			t.Fatalf("sim failed: %s", result.Error.Message)
		}
		return result.RaidMetrics.Dps.Avg
	}
	finalStats := func(gear *proto.EquipmentSpec) []float64 {
		raid := googleProto.Clone(base.Raid).(*proto.Raid)
		raid.Parties[0].Players[0].Equipment = gear
		debuffs := googleProto.Clone(raid.Debuffs).(*proto.Debuffs)
		result := core.ComputeStats(&proto.ComputeStatsRequest{Raid: raid, Encounter: base.Encounter, SkipRotation: true})
		return core.WithCharacterSheetDebuffs(result.RaidStats.Parties[0].Players[0].FinalStats, debuffs, raid.Parties[0].Players[0]).Stats
	}

	request := &proto.BulkSimRequest{
		BaseRequest: base,
		Candidates: []*proto.BulkGearCandidate{
			{Index: 0, Gear: unmetGear},
			{Index: 1, Gear: staleFlagGear},
		},
	}
	for _, tc := range []struct {
		name      string
		index     int32
		candidate *proto.EquipmentSpec
		uiSpec    *proto.EquipmentSpec
		otherSpec *proto.EquipmentSpec
	}{
		{"unmet meta ranks without it", 0, unmetGear, withMetaDisabled(unmetGear, true), withMetaDisabled(unmetGear, false)},
		{"met meta with a stale flag ranks with it", 1, staleFlagGear, withMetaDisabled(staleFlagGear, false), withMetaDisabled(staleFlagGear, true)},
	} {
		t.Run(tc.name, func(t *testing.T) {
			candidate := BulkSimCandidate{Index: tc.index, Gear: tc.candidate}
			laneResult := core.RunRaidSim(bulkSimLaneRequest(request, candidate.Gear, base.SimOptions.RandomSeed))
			if laneResult.Error != nil {
				t.Fatalf("batch lane sim failed: %s", laneResult.Error.Message)
			}
			equipDps := simDps(tc.uiSpec)
			if laneResult.RaidMetrics.Dps.Avg != equipDps {
				t.Fatalf("batch lane dps %.4f, Equip -> Simulate dps %.4f", laneResult.RaidMetrics.Dps.Avg, equipDps)
			}
			if otherDps := simDps(tc.otherSpec); otherDps == equipDps {
				t.Fatalf("the meta flag does not move dps (%.4f); the case proves nothing", otherDps)
			}

			got, errOutcome := bulkSimCandidateFinalStats(request, candidate)
			if errOutcome != nil {
				t.Fatalf("final stats: %s", errOutcome.Message)
			}
			if want := finalStats(tc.uiSpec); !slices.Equal(got.Stats, want) {
				t.Fatalf("constraint stats differ from the equipped gear's:\n got %v\nwant %v", got.Stats, want)
			}
		})
	}

	if unmetGear.Items[proto.ItemSlot_ItemSlotHead].MetaGemDisabled || !staleFlagGear.Items[proto.ItemSlot_ItemSlotHead].MetaGemDisabled {
		t.Fatal("the candidates' own specs must not be rewritten")
	}
}
