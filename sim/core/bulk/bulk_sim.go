package bulk

import (
	"fmt"
	"log"
	"slices"
	"strings"
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/rounds"
	"github.com/wowsims/tbc/sim/core/simsignals"
	googleProto "google.golang.org/protobuf/proto"
)

const (
	BulkSimDefaultTopResults          = 5
	BulkSimCullingCoefficient         = 1.35
	BulkSimCombinationLogMin  float64 = 10
	BulkSimProgressThrottle           = 100 * time.Millisecond // Minimum interval between the pre-passes' progress emits
)

type BulkSimCandidate struct {
	Index int32
	Gear  *proto.EquipmentSpec
}

func BulkSim(request *proto.BulkSimRequest) *proto.BulkSimResult {
	return runBulkSim(request, nil, simsignals.CreateSignals())
}

func BulkSimAsync(request *proto.BulkSimRequest, progress chan *proto.ProgressMetrics, requestId string) {
	signals, err := simsignals.RegisterWithId(requestId)
	if err != nil {
		progress <- &proto.ProgressMetrics{
			RankingStep: proto.BulkRankingStep_BulkRankingStepError,
			FinalBulkSimResult: &proto.BulkSimResult{
				Error:               &proto.ErrorOutcome{Message: "Couldn't register for signal API: " + err.Error()},
				OptimizedCandidates: request.GetOptimizedCandidates(),
			},
		}
		close(progress)
		return
	}

	go func() {
		defer simsignals.UnregisterId(requestId)
		defer close(progress)

		// A panic outside every sim's recover, in the setup or in the ranking's decision, ends the run with its error.
		result := func() (result *proto.BulkSimResult) {
			defer core.RecoverUnlessTest(request.GetBaseRequest().GetSimOptions().GetIsTest(), func(err *proto.ErrorOutcome) {
				result = &proto.BulkSimResult{Error: err, OptimizedCandidates: request.GetOptimizedCandidates()}
			})
			return runBulkSim(request, progress, signals)
		}()
		if result != nil && result.Error != nil && result.Error.Type == proto.ErrorOutcomeType_ErrorOutcomeAborted {
			log.Printf("[Bulk Sim] Cancelled")
		}
		progress <- &proto.ProgressMetrics{
			RankingStep:        proto.BulkRankingStep_BulkRankingStepComplete,
			FinalBulkSimResult: result,
		}
	}()
}

// The candidates the request carries, after the gem optimizer's pre-pass (sim/web/bulk.go) has gemmed them: those whose
// final stats fail a stat constraint leave first, then the rest rank. Every result carries the pre-pass's optimized
// candidates, which the browser writes to its reforge cache whatever the outcome, and the constraint counts. A Builds
// request (baseline_from_candidates) ranks its lowest-index survivor as the baseline and counts every candidate.
func runBulkSim(request *proto.BulkSimRequest, progress chan *proto.ProgressMetrics, signals simsignals.Signals) *proto.BulkSimResult {
	startedAt := time.Now()
	if err := validateBulkSimRequest(request); err != "" {
		return &proto.BulkSimResult{Error: &proto.ErrorOutcome{Message: err}, OptimizedCandidates: request.GetOptimizedCandidates()}
	}
	// equipBulkSimCandidate reads gem colours before a sim would load the request's database.
	if player, _ := getBulkSimPlayer(request.BaseRequest.Raid); player.GetDatabase() != nil {
		core.AddToDatabase(player.GetDatabase())
	}

	checked := bulkSimCandidates(request)
	// Stat constraints run here, after the optimizer pre-pass has gemmed the candidates and before the ranking opens, so
	// they see the same final stats a surviving gear set shows and the ranking ranks the survivors alone.
	candidates, _, constraintErr := filterBulkSimCandidatesByConstraints(request, checked, progress, signals)
	if constraintErr != nil {
		return &proto.BulkSimResult{Error: constraintErr, OptimizedCandidates: request.GetOptimizedCandidates()}
	}
	checkedByConstraints, skippedByConstraints := 0, 0
	if len(request.GetBulkSettings().GetStatConstraints()) > 0 {
		if request.GetBaselineFromCandidates() {
			checkedByConstraints, skippedByConstraints = len(checked), len(checked)-len(candidates)
		} else {
			checkedByConstraints, skippedByConstraints = bulkSimConstraintCounts(GetBulkSimBaselineGear(request), checked, candidates)
		}
	}

	baselineIndex := int32(-1)
	if request.GetBaselineFromCandidates() {
		if len(candidates) == 0 {
			return &proto.BulkSimResult{
				OptimizedCandidates:  request.GetOptimizedCandidates(),
				SkippedByConstraints: int32(skippedByConstraints),
				CheckedByConstraints: int32(checkedByConstraints),
			}
		}
		// The lowest index, not the first survivor: the gem pre-pass lists the candidates its cache restored first.
		first := 0
		for i, candidate := range candidates {
			if candidate.Index < candidates[first].Index {
				first = i
			}
		}
		baselineIndex = candidates[first].Index
		player, _ := getBulkSimPlayer(request.BaseRequest.Raid)
		player.Equipment = candidates[first].Gear
		candidates = slices.Delete(slices.Clone(candidates), first, first+1)
	}

	workers := core.SimWorkers(request.BaseRequest.SimOptions)
	result := runBulkRanking(request, candidates, bulkSimTopResults(request, len(candidates)), workers, progress, signals)
	if result.Baseline != nil {
		result.Baseline.CandidateIndex = baselineIndex
	}
	result.OptimizedCandidates = request.GetOptimizedCandidates()
	result.SkippedByConstraints = int32(skippedByConstraints)
	result.CheckedByConstraints = int32(checkedByConstraints)
	if result.Timings != nil {
		result.Timings.TotalSeconds = time.Since(startedAt).Seconds()
	}
	return result
}

// The gear sets the constraint check counts, of those it checked, and those it skipped: every one but those wearing the
// baseline's items, whatever their gems. The gem pre-pass keeps the equipped combination only when it regems it, and
// whether it can depends on the constraints, so counting it would move the count with the constraint's value. The
// baseline shows whatever the constraints, and without the gem optimizer the browser drops the equipped items before the
// check (dedupeGearSets), so the count is the same with and without it.
func bulkSimConstraintCounts(baselineGear *proto.EquipmentSpec, checked, survivors []BulkSimCandidate) (checkedCount, skipped int) {
	baselineKey := bulkSimGearIdentityKey(baselineGear)
	counted := func(candidates []BulkSimCandidate) int {
		n := 0
		for _, candidate := range candidates {
			if bulkSimGearIdentityKey(candidate.Gear) != baselineKey {
				n++
			}
		}
		return n
	}
	checkedCount = counted(checked)
	return checkedCount, checkedCount - counted(survivors)
}

// The gear's items, random suffixes and enchants, with the head's first gem (its meta) and no other: the key two gear sets
// share when they wear the same items, rings and trinkets in either slot. As getGearIdentityKey in ui/sim/proto/items.ts.
func bulkSimGearIdentityKey(gear *proto.EquipmentSpec) string {
	items := gear.GetItems()
	keys := make([]string, len(items))
	for slot, item := range items {
		if item.GetId() == 0 {
			continue
		}
		var metaGem int32
		if slot == int(proto.ItemSlot_ItemSlotHead) && len(item.Gems) > 0 {
			metaGem = item.Gems[0]
		}
		keys[slot] = fmt.Sprintf("%d:%d:%d:0:%d", item.Id, item.RandomSuffix, item.Enchant, metaGem)
	}
	for _, pair := range [][2]proto.ItemSlot{{proto.ItemSlot_ItemSlotFinger1, proto.ItemSlot_ItemSlotFinger2}, {proto.ItemSlot_ItemSlotTrinket1, proto.ItemSlot_ItemSlotTrinket2}} {
		first, second := int(pair[0]), int(pair[1])
		if second < len(keys) && keys[first] > keys[second] {
			keys[first], keys[second] = keys[second], keys[first]
		}
	}
	return strings.Join(keys, "|")
}

// The request's candidates with gear, in request order: lane i is the i-th.
func bulkSimCandidates(request *proto.BulkSimRequest) []BulkSimCandidate {
	candidates := make([]BulkSimCandidate, 0, len(request.Candidates))
	for _, candidate := range request.Candidates {
		if candidate == nil || candidate.Gear == nil {
			continue
		}
		candidates = append(candidates, BulkSimCandidate{Index: candidate.Index, Gear: candidate.Gear})
	}
	return candidates
}

// The rows a request shows: its top results, the default without them, every candidate with all results or
// rank_to_baseline, and never more than the candidates.
func bulkSimTopResults(request *proto.BulkSimRequest, candidateCount int) int {
	topResults := int(request.TopResults)
	if request.AllResults || request.RankToBaseline {
		topResults = candidateCount
	} else if topResults <= 0 {
		topResults = BulkSimDefaultTopResults
	}
	return min(topResults, candidateCount)
}

// One gear set's lane: the base request in that gear, dressed as equipBulkSimCandidate dresses it, at the run's seed. Every
// lane runs the same seeds and keeps its per-iteration values, so the ranking compares lanes by paired differences.
func bulkSimLaneRequest(request *proto.BulkSimRequest, gear *proto.EquipmentSpec, seed int64) *proto.RaidSimRequest {
	simRequest := googleProto.Clone(request.BaseRequest).(*proto.RaidSimRequest)
	simRequest.SimOptions.RandomSeed = seed
	simRequest.SimOptions.DebugFirstIteration = false
	simRequest.SimOptions.Debug = false
	simRequest.SimOptions.SaveAllValues = true
	equipBulkSimCandidate(simRequest.Raid.Parties[0].Players[0], gear)
	return simRequest
}

// The ranking of a request's candidates, under its SimOptions, rank_to_baseline and ranking_metric.
func newRequestRanking(request *proto.BulkSimRequest, candidateCount int, topResults int) *bulkRanking {
	ranking := newBulkRanking(int32(candidateCount), topResults, request.BaseRequest.SimOptions)
	ranking.toBaseline = request.RankToBaseline
	ranking.metric = request.RankingMetric
	return ranking
}

// Runs the baseline and every candidate as lanes of one run under the ranking's rule, on `workers` goroutines.
func runBulkRanking(request *proto.BulkSimRequest, candidates []BulkSimCandidate, topResults int, workers int, progress chan *proto.ProgressMetrics, signals simsignals.Signals) *proto.BulkSimResult {
	startedAt := time.Now()
	baselineGear := GetBulkSimBaselineGear(request)
	// A lane's imbues read its weapons, which a request without the item database knows only from its own.
	if database := request.BaseRequest.Raid.Parties[0].Players[0].Database; database != nil {
		core.AddToDatabase(database)
	}
	seed := request.BaseRequest.SimOptions.RandomSeed
	if seed == 0 {
		seed = time.Now().UnixNano()
	}
	// A block builds its lane's request when it runs, so a run of many candidates holds no request per candidate.
	laneRequest := func(lane int32) *proto.RaidSimRequest {
		if lane == 0 {
			return bulkSimLaneRequest(request, baselineGear, seed)
		}
		return bulkSimLaneRequest(request, candidates[lane-1].Gear, seed)
	}

	ranking := newRequestRanking(request, len(candidates), topResults)
	log.Printf("[Bulk Sim] %s", formatBulkRankingStart(ranking, workers))
	narrowLogged := false
	onProgress := func(p rounds.Progress) {
		if !narrowLogged && !ranking.narrowEndedAt.IsZero() {
			narrowLogged = true
			log.Printf("[Bulk Sim] %s", formatBulkRankingNarrow(ranking, startedAt))
		}
		if progress == nil {
			return
		}
		completed, total, projected := bulkSimProgressCounts(p.Completed, p.Total, p.Projected)
		progress <- &proto.ProgressMetrics{
			RankingStep:         ranking.step,
			CompletedSims:       p.LanesDone,
			TotalSims:           p.Lanes,
			CompletedIterations: completed,
			TotalIterations:     total,
			ProjectedIterations: projected,
			Dps:                 ranking.baselineAvg(),
			PrecisionError:      ranking.errorPct,
			PrecisionTarget:     ranking.finish.targetErrorPct,
			SettledPairs:        ranking.settledPairs,
			TotalPairs:          ranking.totalPairs,
		}
	}
	err := core.RunLanes(core.RunLanesOptions[rounds.MetricValues]{
		LaneCount:     int32(len(candidates) + 1),
		LaneRequest:   laneRequest,
		MaxIterations: ranking.maxIterations,
		Workers:       workers,
		Rule:          ranking,
		OnProgress:    onProgress,
		InitialTotal:  ranking.estimatedIterations(),
		Signals:       signals,
	})
	if err != nil {
		if err.Type == proto.ErrorOutcomeType_ErrorOutcomeAborted {
			err = bulkSimAbortedError()
		}
		return &proto.BulkSimResult{Error: err}
	}
	if signals.Abort.IsTriggered() {
		return &proto.BulkSimResult{Error: bulkSimAbortedError()}
	}

	return ranking.result(baselineGear, candidates, seed, workers, startedAt)
}

// The run's result, timed from startedAt.
func (ranking *bulkRanking) result(baselineGear *proto.EquipmentSpec, candidates []BulkSimCandidate, seed int64, workers int, startedAt time.Time) *proto.BulkSimResult {
	result := bulkRankingResult(ranking, baselineGear, candidates, seed, workers)
	endedAt := time.Now()
	narrowSeconds, sortSeconds := 0.0, endedAt.Sub(startedAt).Seconds()
	if !ranking.narrowEndedAt.IsZero() {
		narrowSeconds, sortSeconds = ranking.narrowEndedAt.Sub(startedAt).Seconds(), endedAt.Sub(ranking.narrowEndedAt).Seconds()
	}
	for _, metrics := range result.StepMetrics {
		if metrics.Step == proto.BulkRankingStep_BulkRankingStepNarrow {
			metrics.DurationSeconds = narrowSeconds
		} else {
			metrics.DurationSeconds = sortSeconds
			result.Timings.SortStepSeconds = sortSeconds
		}
	}
	result.Timings.SimmingSeconds = endedAt.Sub(startedAt).Seconds()
	log.Printf("[Bulk Sim] %s", formatBulkRankingSummary(ranking, result, candidates, narrowSeconds, sortSeconds))
	return result
}

// The baseline and the shown rows in rank order, each row's ranked metric from its values, its paired error to the
// baseline over the iterations both ran, its other metrics, and each row's tie group (BulkGearResult.tie_group). The
// step metrics hold the narrow step, when candidates outside the shown rows ran, and the sort step, when the shown rows
// ran alone, with the Target ± the rows met and the widest ± among them and the baseline, and the baseline alone with
// rank_to_baseline. Their durations are the caller's.
func bulkRankingResult(ranking *bulkRanking, baselineGear *proto.EquipmentSpec, candidates []BulkSimCandidate, seed int64, workers int) *proto.BulkSimResult {
	result := &proto.BulkSimResult{
		Baseline: &proto.BulkGearResult{
			CandidateIndex: -1,
			Gear:           baselineGear,
			DpsMetrics:     bulkSimDistributionMetrics(&ranking.lanes[0], seed),
			OtherMetrics:   ranking.otherMetricResults(0),
		},
		Timings: &proto.BulkSimTimings{},
	}
	rows := ranking.results()
	leader, tieGroup := int32(0), int32(0)
	for i, lane := range rows {
		candidate := candidates[lane-1]
		if i == 0 || pastSettleZ(ranking.paired(leader, lane)) {
			leader, tieGroup = lane, tieGroup+1
		}
		toBaseline := ranking.paired(lane, 0)
		row := &proto.BulkGearResult{
			CandidateIndex:        candidate.Index,
			Gear:                  candidate.Gear,
			DpsMetrics:            bulkSimDistributionMetrics(&ranking.lanes[lane], seed),
			PairedErrorToBaseline: pairedError(toBaseline),
			PairedDiffToBaseline:  toBaseline.Mean(),
			TieGroup:              tieGroup,
			OtherMetrics:          ranking.otherMetricResults(lane),
		}
		result.TopResults = append(result.TopResults, row)
	}

	if ranking.narrowSnapshot.iterations > 0 {
		result.StepMetrics = append(result.StepMetrics, &proto.BulkRankingStepMetrics{
			Step:                proto.BulkRankingStep_BulkRankingStepNarrow,
			InputGearSets:       ranking.candidateCount,
			Survivors:           ranking.narrowSnapshot.topResults,
			Iterations:          ranking.narrowSnapshot.iterations,
			Concurrency:         int32(workers),
			BaselineAvgDps:      ranking.narrowSnapshot.baselineAvg,
			BestCandidateAvgDps: ranking.narrowSnapshot.bestAvg,
		})
	}
	if ranking.narrowDone && len(rows) > 0 {
		result.StepMetrics = append(result.StepMetrics, &proto.BulkRankingStepMetrics{
			Step:                proto.BulkRankingStep_BulkRankingStepSort,
			InputGearSets:       int32(len(rows)),
			Survivors:           int32(len(rows)),
			Iterations:          ranking.iterations,
			Concurrency:         int32(workers),
			TargetErrorPct:      ranking.finish.targetErrorPct,
			ObservedErrorPct:    ranking.observedErrorPct(),
			BaselineAvgDps:      ranking.mean(0),
			BestCandidateAvgDps: ranking.mean(rows[0]),
		})
	}
	return result
}

func validateBulkSimRequest(request *proto.BulkSimRequest) string {
	if request == nil {
		return "[Bulk sim] Request is empty"
	}
	if request.BaseRequest == nil {
		return "[Bulk sim] Base request is empty"
	}
	if request.BaseRequest.Raid == nil {
		return "[Bulk sim] Raid is empty"
	}
	if request.BaseRequest.SimOptions == nil {
		return "[Bulk sim] Sim options are empty"
	}
	if err := validateBulkSimFinish(request.BaseRequest.SimOptions); err != "" {
		return err
	}
	player, err := getBulkSimPlayer(request.BaseRequest.Raid)
	if err != "" {
		return err
	}
	if player.GetEquipment() == nil {
		return "[Bulk sim] Baseline gear is empty"
	}
	return ""
}

func getBulkSimPlayer(raid *proto.Raid) (*proto.Player, string) {
	if raid == nil {
		return nil, "[Bulk Sim] Raid is empty"
	}
	if len(raid.Parties) == 0 || raid.Parties[0] == nil || len(raid.Parties[0].Players) == 0 {
		return nil, "[Bulk Sim] First party has no players"
	}

	player := raid.Parties[0].Players[0]
	if player == nil || player.Class == proto.Class_ClassUnknown {
		return nil, "[Bulk Sim] First player is empty"
	}

	return player, ""
}

// The raid's single bulk player's equipment, or nil.
func GetBulkSimBaselineGear(request *proto.BulkSimRequest) *proto.EquipmentSpec {
	player, _ := getBulkSimPlayer(request.GetBaseRequest().GetRaid())
	if player == nil {
		return nil
	}
	return player.GetEquipment()
}

// Dresses the bulk player in a candidate's gear the way the UI dresses the player for a sim:
// weapon stones follow the weapons, and a meta gem the candidate's final gems (after the gem
// pass) do not activate is flagged off. The candidate's own spec is left untouched.
// Mirrors bulkSimCandidateEquipment in ui/sim/wasm/bulk_sim/candidate_equipment.ts.
func equipBulkSimCandidate(player *proto.Player, gear *proto.EquipmentSpec) {
	player.Equipment = googleProto.Clone(gear).(*proto.EquipmentSpec)
	AdjustCandidateImbues(player)
	core.SetMetaGemDisabledFromGems(player.Equipment)
}

func bulkSimAbortedError() *proto.ErrorOutcome {
	return &proto.ErrorOutcome{Type: proto.ErrorOutcomeType_ErrorOutcomeAborted, Message: "Bulk Sim Aborted"}
}
