//go:build with_db

package main

import (
	"testing"

	"github.com/wowsims/tbc/sim/core/proto"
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

// A Batch Builds request carries its candidates and no bulk settings or gem optimizer request: nothing is generated,
// regemmed or checked against a constraint, and a candidate that differs from the baseline only in its gems is ranked
// as sent.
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

// A bundle with one gear setup sends its gear as the baseline and no candidate.
func TestBulkSimBuildsRequestWithoutCandidatesRunsTheBaseline(t *testing.T) {
	_, baseRequest := mageBulkBaseRequest()

	result := runNativeBulkSim(t, &proto.BulkSimRequest{BaseRequest: baseRequest, AllResults: true}, "bulk-builds-test-baseline")
	if result.Baseline == nil || result.Baseline.DpsMetrics.GetAvg() <= 0 || len(result.TopResults) != 0 {
		t.Fatalf("the baseline should run alone, got baseline %+v and %d results", result.Baseline, len(result.TopResults))
	}
}
