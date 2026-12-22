//go:build with_db

package main

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
	googleProto "google.golang.org/protobuf/proto"
)

func runNativeBulkSim(t *testing.T, request *proto.BulkSimRequest, requestId string) *proto.BulkSimResult {
	t.Helper()
	progress := make(chan *proto.ProgressMetrics, 100)
	go runBulkSimAsync(request, progress, requestId)
	var result *proto.BulkSimResult
	for update := range progress {
		if update.FinalBulkSimResult != nil {
			result = update.FinalBulkSimResult
		}
	}
	if result == nil {
		t.Fatal("the batch ended without a result")
	}
	if result.Error != nil {
		t.Fatalf("batch failed: %s", result.Error.Message)
	}
	return result
}

// A Batch Builds request with no stat constraint, for a spec without the gem optimizer, carries its candidates and no
// bulk settings or gem optimizer request: nothing is generated, regemmed or checked against a constraint, and a
// candidate that differs from the baseline only in its gems is ranked as sent.
func TestBulkSimBuildsRequestRanksItsCandidatesAsSent(t *testing.T) {
	const runedLivingRuby = 24030
	player, baseRequest := mageBulkBaseRequest()

	regemmed := googleProto.Clone(player.Equipment).(*proto.EquipmentSpec)
	swapped := 0
	for _, item := range regemmed.Items {
		for i, gem := range item.GetGems() {
			if gem != 0 && gem != runedLivingRuby && swapped == 0 && item != regemmed.Items[proto.ItemSlot_ItemSlotHead] {
				item.Gems[i] = runedLivingRuby
				swapped++
			}
		}
	}
	if swapped == 0 {
		t.Fatal("the gear set has no gem to swap; the case is unsuitable")
	}

	result := runNativeBulkSim(t, &proto.BulkSimRequest{
		BaseRequest: baseRequest,
		Candidates:  []*proto.BulkGearCandidate{{Index: 0, Gear: regemmed}},
		AllResults:  true,
	}, "bulk-builds-test-regemmed")
	if len(result.TopResults) != 1 || !googleProto.Equal(result.TopResults[0].Gear, regemmed) {
		t.Fatalf("the candidate should rank in its own gems, got %d results", len(result.TopResults))
	}
	if result.CheckedByConstraints != 0 || len(result.OptimizedCandidates) != 0 {
		t.Fatalf("no constraint check and no gem pre-pass should run: checked %d, optimized %d", result.CheckedByConstraints, len(result.OptimizedCandidates))
	}
}

// The ticked Current bundle alone sends the live gear as its baseline and no candidate.
func TestBulkSimBuildsRequestWithoutCandidatesRunsTheBaseline(t *testing.T) {
	_, baseRequest := mageBulkBaseRequest()

	result := runNativeBulkSim(t, &proto.BulkSimRequest{BaseRequest: baseRequest, AllResults: true}, "bulk-builds-test-baseline")
	if result.Baseline == nil || result.Baseline.DpsMetrics.GetAvg() <= 0 || len(result.TopResults) != 0 {
		t.Fatalf("the baseline should run alone, got baseline %+v and %d results", result.Baseline, len(result.TopResults))
	}
}

// A Fury warrior in its preset gear under `talents`, with no debuffs, so the hit its sheet shows is its own.
func warriorBuildsBaseRequest(talents string) *proto.RaidSimRequest {
	player := core.WithSpec(&proto.Player{
		Class:         proto.Class_ClassWarrior,
		Race:          proto.Race_RaceOrc,
		Equipment:     core.GetGearSet("../../ui/specs/warrior/dps/gear_sets", "p1_fury").GearSet,
		Consumables:   &proto.ConsumesSpec{},
		Buffs:         core.FullIndividualBuffs,
		TalentsString: talents,
		Rotation:      core.GetAplRotation("../../ui/specs/warrior/dps/apls", "fury").Rotation,
	}, &proto.Player_DpsWarrior{DpsWarrior: &proto.DpsWarrior{Options: &proto.DpsWarrior_Options{ClassOptions: &proto.WarriorOptions{
		DefaultShout:  proto.WarriorShout_WarriorShoutBattle,
		DefaultStance: proto.WarriorStance_WarriorStanceBerserker,
	}}}})
	return &proto.RaidSimRequest{
		Raid:       core.SinglePlayerRaidProto(player, core.FullPartyBuffs, core.FullRaidBuffs, &proto.Debuffs{}),
		Encounter:  core.MakeDefaultEncounterCombos()[0].Encounter,
		SimOptions: &proto.SimOptions{Iterations: 20, RandomSeed: 1},
	}
}

func countGems(gear *proto.EquipmentSpec, id int32) int {
	count := 0
	for _, item := range gear.GetItems() {
		for _, gem := range item.GetGems() {
			if gem == id {
				count++
			}
		}
	}
	return count
}

func finalStatsIn(baseRequest *proto.RaidSimRequest, gear *proto.EquipmentSpec) *proto.UnitStats {
	raid := googleProto.Clone(baseRequest.Raid).(*proto.Raid)
	raid.Parties[0].Players[0].Equipment = gear
	return core.ComputeStats(&proto.ComputeStatsRequest{Raid: raid, Encounter: baseRequest.Encounter}).RaidStats.Parties[0].Players[0].FinalStats
}

// Two Builds bundles in one gear set whose talents differ only in Precision (3% melee hit): each request carries its
// bundle's talents, so the gem pre-pass gems each for its own gap to the hit cap. The cap sits 2% above the hit the gear
// gives without its gems, which Precision alone covers.
func TestBulkSimBuildsGemsEachBundleForItsOwnTalents(t *testing.T) {
	const (
		boldLivingRuby = 24027 // +8 Strength
		rigidDawnstone = 24051 // +8 hit rating
		withoutPrecis  = "3500501130201-05050005505012050115"
		withPrecision  = "3500501130201-05050005505012053115"
	)
	if gem, _ := core.GetGemByID(rigidDawnstone); gem.Stats[proto.Stat_StatMeleeHitRating] <= 0 {
		t.Fatalf("gem %d should carry hit rating", rigidDawnstone)
	}
	gemless := googleProto.Clone(warriorBuildsBaseRequest(withoutPrecis).Raid.Parties[0].Players[0].Equipment).(*proto.EquipmentSpec)
	for _, item := range gemless.Items {
		for i, gemID := range item.GetGems() {
			if gem, ok := core.GetGemByID(gemID); ok && gem.Color != proto.GemColor_GemColorMeta {
				item.Gems[i] = 0
			}
		}
	}
	gearHit := finalStatsIn(warriorBuildsBaseRequest(withoutPrecis), gemless).PseudoStats[proto.PseudoStat_PseudoStatMeleeHitPercent]
	if precisionHit := finalStatsIn(warriorBuildsBaseRequest(withPrecision), gemless).PseudoStats[proto.PseudoStat_PseudoStatMeleeHitPercent]; precisionHit < gearHit+2 {
		t.Fatalf("Precision should add 3%% melee hit, got %.2f%% over %.2f%%; the case is unsuitable", precisionHit, gearHit)
	}

	gemmed := func(talents string) *proto.EquipmentSpec {
		baseRequest := warriorBuildsBaseRequest(talents)
		weights := &proto.UnitStats{Stats: make([]float64, int(proto.Stat_StatPhysicalDamage)+1), PseudoStats: make([]float64, int(proto.PseudoStat_PseudoStatReducedCritTakenPercent)+1)}
		weights.Stats[proto.Stat_StatStrength] = 1
		weights.Stats[proto.Stat_StatMeleeHitRating] = 3
		caps := &proto.UnitStats{Stats: make([]float64, int(proto.Stat_StatPhysicalDamage)+1), PseudoStats: make([]float64, int(proto.PseudoStat_PseudoStatReducedCritTakenPercent)+1)}
		caps.PseudoStats[proto.PseudoStat_PseudoStatMeleeHitPercent] = gearHit + 2
		result := runNativeBulkSim(t, &proto.BulkSimRequest{
			BaseRequest:            baseRequest,
			Candidates:             []*proto.BulkGearCandidate{{Index: 0, Gear: googleProto.Clone(baseRequest.Raid.Parties[0].Players[0].Equipment).(*proto.EquipmentSpec)}},
			AllResults:             true,
			BaselineFromCandidates: true,
			ReforgeRequest: &proto.ReforgeOptimizeRequest{
				PreCapEpWeights: weights,
				Settings: &proto.ReforgeSettings{
					MaxGemPhase:   5,
					MaxGemQuality: proto.ItemQuality_ItemQualityEpic,
					StatCaps:      caps,
					EpStats:       []proto.Stat{proto.Stat_StatStrength, proto.Stat_StatMeleeHitRating},
				},
				GemOptions: []*proto.ReforgeGemOption{reforgeGemOption(t, boldLivingRuby), reforgeGemOption(t, rigidDawnstone)},
			},
		}, "bulk-builds-test-talent-gems-"+talents)
		if result.Baseline == nil || result.Baseline.CandidateIndex != 0 {
			t.Fatalf("talents %s: the bundle's gear set should be the baseline, got %+v", talents, result.Baseline)
		}
		return result.Baseline.Gear
	}

	without, with := countGems(gemmed(withoutPrecis), rigidDawnstone), countGems(gemmed(withPrecision), rigidDawnstone)
	if without == 0 || with >= without {
		t.Fatalf("without Precision the gems should close the hit gap, with it fewer hit gems are needed: %d hit gems without, %d with", without, with)
	}
}

// A Builds request's candidates are its bundles' gear sets, the first of them standing in as the base request's gear: a
// gear set that fails a stat constraint is skipped, whichever it is, and the lowest-index one kept is the baseline.
func TestBulkSimBuildsSkipsAFailingBaseline(t *testing.T) {
	const infernoweaveRobe = 30762
	player, baseRequest := mageBulkBaseRequest()
	robeGear := googleProto.Clone(player.Equipment).(*proto.EquipmentSpec)
	robeGear.Items[proto.ItemSlot_ItemSlotChest] = &proto.ItemSpec{Id: infernoweaveRobe}
	equippedStamina := finalStatsIn(baseRequest, player.Equipment).Stats[proto.Stat_StatStamina]
	robeStamina := finalStatsIn(baseRequest, robeGear).Stats[proto.Stat_StatStamina]
	if equippedStamina == robeStamina {
		t.Fatal("the robe should change Stamina; the case is unsuitable")
	}
	// Kept: the gear set with more Stamina, listed second.
	low, high := player.Equipment, robeGear
	if robeStamina < equippedStamina {
		low, high = robeGear, player.Equipment
	}

	run := func(floor float64, requestId string) *proto.BulkSimResult {
		request := &proto.BulkSimRequest{
			BaseRequest: googleProto.Clone(baseRequest).(*proto.RaidSimRequest),
			Candidates: []*proto.BulkGearCandidate{
				{Index: 0, Gear: googleProto.Clone(low).(*proto.EquipmentSpec)},
				{Index: 1, Gear: googleProto.Clone(high).(*proto.EquipmentSpec)},
			},
			AllResults:             true,
			BaselineFromCandidates: true,
			BulkSettings: &proto.BulkSettings{StatConstraints: []*proto.BulkStatConstraint{{
				UnitStat: &proto.BulkStatConstraint_Stat{Stat: proto.Stat_StatStamina},
				Op:       proto.BulkStatConstraintOp_BulkStatConstraintOpGreaterThanOrEqual,
				Value:    floor,
			}}},
		}
		request.BaseRequest.Raid.Parties[0].Players[0].Equipment = googleProto.Clone(low).(*proto.EquipmentSpec)
		return runNativeBulkSim(t, request, requestId)
	}

	between := run(max(equippedStamina, robeStamina), "bulk-builds-test-failing-baseline")
	if between.CheckedByConstraints != 2 || between.SkippedByConstraints != 1 {
		t.Fatalf("skipped %d of %d gear sets checked, want 1 of 2: the stand-in baseline counts", between.SkippedByConstraints, between.CheckedByConstraints)
	}
	if between.Baseline == nil || between.Baseline.CandidateIndex != 1 || !googleProto.Equal(between.Baseline.Gear, high) || len(between.TopResults) != 0 {
		t.Fatalf("the gear set that meets the floor should be the baseline, alone: baseline %+v, %d results", between.Baseline, len(between.TopResults))
	}

	both := run(min(equippedStamina, robeStamina), "bulk-builds-test-both-kept")
	if both.SkippedByConstraints != 0 || both.Baseline.GetCandidateIndex() != 0 || len(both.TopResults) != 1 || both.TopResults[0].CandidateIndex != 1 {
		t.Fatalf("both gear sets meet the floor: the first should be the baseline and the second ranked, got baseline %+v, %d results, skipped %d", both.Baseline, len(both.TopResults), both.SkippedByConstraints)
	}

	none := run(max(equippedStamina, robeStamina)+1, "bulk-builds-test-none-kept")
	if none.CheckedByConstraints != 2 || none.SkippedByConstraints != 2 || none.Baseline != nil || len(none.TopResults) != 0 {
		t.Fatalf("no gear set meets the floor: want 2 of 2 skipped and no ranking, got %d of %d, baseline %+v", none.SkippedByConstraints, none.CheckedByConstraints, none.Baseline)
	}
}

// A Builds request gems its gear sets before it checks them: a gear set whose own gems miss a Stamina floor that the
// pool's Stamina gem reaches is regemmed, kept, and ranked as the baseline in its new gems.
func TestBulkSimBuildsGemsBeforeTheConstraints(t *testing.T) {
	const (
		runedLivingRuby  = 24030 // +9 spell damage
		solidStarOfElune = 24033 // Stamina
	)
	player, baseRequest := mageBulkBaseRequest()
	rubies := googleProto.Clone(player.Equipment).(*proto.EquipmentSpec)
	for _, item := range rubies.Items {
		for i, gemID := range item.GetGems() {
			if gem, ok := core.GetGemByID(gemID); ok && gem.Color != proto.GemColor_GemColorMeta {
				item.Gems[i] = runedLivingRuby
			}
		}
	}
	solid, _ := core.GetGemByID(solidStarOfElune)
	floor := finalStatsIn(baseRequest, rubies).Stats[proto.Stat_StatStamina] + solid.Stats[proto.Stat_StatStamina]

	weights := make([]float64, int(proto.Stat_StatPhysicalDamage)+1)
	weights[proto.Stat_StatSpellDamage] = 1
	request := &proto.BulkSimRequest{
		BaseRequest:            baseRequest,
		Candidates:             []*proto.BulkGearCandidate{{Index: 0, Gear: rubies}},
		AllResults:             true,
		BaselineFromCandidates: true,
		BulkSettings: &proto.BulkSettings{StatConstraints: []*proto.BulkStatConstraint{{
			UnitStat: &proto.BulkStatConstraint_Stat{Stat: proto.Stat_StatStamina},
			Op:       proto.BulkStatConstraintOp_BulkStatConstraintOpGreaterThanOrEqual,
			Value:    floor,
		}}},
		ReforgeRequest: &proto.ReforgeOptimizeRequest{
			PreCapEpWeights: &proto.UnitStats{Stats: weights, PseudoStats: make([]float64, int(proto.PseudoStat_PseudoStatReducedCritTakenPercent)+1)},
			Settings: &proto.ReforgeSettings{
				MaxGemPhase:   5,
				MaxGemQuality: proto.ItemQuality_ItemQualityEpic,
				EpStats:       []proto.Stat{proto.Stat_StatSpellDamage, proto.Stat_StatStamina},
			},
			GemOptions: []*proto.ReforgeGemOption{reforgeGemOption(t, runedLivingRuby), reforgeGemOption(t, solidStarOfElune)},
		},
	}
	request.BaseRequest.Raid.Parties[0].Players[0].Equipment = googleProto.Clone(rubies).(*proto.EquipmentSpec)

	result := runNativeBulkSim(t, request, "bulk-builds-test-gems-first")
	if result.SkippedByConstraints != 0 || result.CheckedByConstraints != 1 || result.Baseline.GetCandidateIndex() != 0 {
		t.Fatalf("the regemmed gear set meets the floor and should be the baseline: skipped %d of %d, baseline %+v", result.SkippedByConstraints, result.CheckedByConstraints, result.Baseline)
	}
	if countGems(result.Baseline.Gear, solidStarOfElune) == 0 || finalStatsIn(baseRequest, result.Baseline.Gear).Stats[proto.Stat_StatStamina] < floor {
		t.Fatalf("the baseline should be simmed in its new Stamina gems, got %v", result.Baseline.Gear)
	}
}

// Two bundles' gear sets with the same items and other gems are two setups, which the gem pre-pass can regem alike. The
// lowest index stays, whichever order the gem cache and the solves leave them in: here the later one is restored from
// the cache, listed first.
func TestBulkSimBuildsKeepsTheLowestIndexOfGearSetsRegemmedAlike(t *testing.T) {
	const (
		runedLivingRuby  = 24030 // +9 spell damage: the only gem in the pool
		solidStarOfElune = 24033 // Stamina
	)
	player, baseRequest := mageBulkBaseRequest()
	regemmedTo := func(gemID int32) *proto.EquipmentSpec {
		gear := googleProto.Clone(player.Equipment).(*proto.EquipmentSpec)
		for _, item := range gear.Items {
			for i, id := range item.GetGems() {
				if gem, ok := core.GetGemByID(id); ok && gem.Color != proto.GemColor_GemColorMeta {
					item.Gems[i] = gemID
				}
			}
		}
		return gear
	}
	staminaGems, rubies := regemmedTo(solidStarOfElune), regemmedTo(runedLivingRuby)

	weights := make([]float64, int(proto.Stat_StatPhysicalDamage)+1)
	weights[proto.Stat_StatSpellDamage] = 1
	request := &proto.BulkSimRequest{
		BaseRequest:            baseRequest,
		Candidates:             []*proto.BulkGearCandidate{{Index: 0, Gear: googleProto.Clone(staminaGems).(*proto.EquipmentSpec)}},
		OptimizedCandidates:    []*proto.BulkGearCandidate{{Index: 1, Gear: googleProto.Clone(rubies).(*proto.EquipmentSpec)}},
		AllResults:             true,
		BaselineFromCandidates: true,
		ReforgeRequest: &proto.ReforgeOptimizeRequest{
			PreCapEpWeights: &proto.UnitStats{Stats: weights, PseudoStats: make([]float64, int(proto.PseudoStat_PseudoStatReducedCritTakenPercent)+1)},
			Settings:        &proto.ReforgeSettings{MaxGemPhase: 5, MaxGemQuality: proto.ItemQuality_ItemQualityEpic, EpStats: []proto.Stat{proto.Stat_StatSpellDamage}},
			GemOptions:      []*proto.ReforgeGemOption{reforgeGemOption(t, runedLivingRuby)},
		},
	}
	request.BaseRequest.Raid.Parties[0].Players[0].Equipment = googleProto.Clone(staminaGems).(*proto.EquipmentSpec)

	optimizeBulkSimReforgeCandidates(request, nil, simsignals.CreateSignals())
	if len(request.Candidates) != 1 || request.Candidates[0].Index != 0 {
		indices := make([]int32, len(request.Candidates))
		for i, candidate := range request.Candidates {
			indices[i] = candidate.Index
		}
		t.Fatalf("both gear sets regem to rubies: the lowest index should stay alone, got %v", indices)
	}
	if countGems(request.Candidates[0].Gear, runedLivingRuby) == 0 {
		t.Fatal("the stamina gear set should have been regemmed to rubies; the case is unsuitable")
	}
}
