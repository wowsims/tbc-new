package bulk

import (
	"math"
	"slices"
	"strings"
	"testing"

	"github.com/wowsims/tbc/sim"
	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/rounds"
	"github.com/wowsims/tbc/sim/core/simsignals"
	googleProto "google.golang.org/protobuf/proto"
)

// TBC has no class-free test agent, and constraints_test.go registers every class in this binary, so these tests run the
// DPS warrior itself: with no talents and an empty rotation it only swings its weapons.
func init() {
	sim.RegisterAll()
}

func bulkSimTestRequest(simIterations int32, candidateCount int) *proto.BulkSimRequest {
	request := &proto.BulkSimRequest{
		BaseRequest: &proto.RaidSimRequest{
			SimOptions: &proto.SimOptions{Iterations: simIterations, RandomSeed: 101, IsTest: true},
			Raid: core.SinglePlayerRaidProto(&proto.Player{
				Name:      "Warrior",
				Class:     proto.Class_ClassWarrior,
				Race:      proto.Race_RaceOrc,
				Equipment: &proto.EquipmentSpec{},
				Spec:      &proto.Player_DpsWarrior{DpsWarrior: &proto.DpsWarrior{Options: &proto.DpsWarrior_Options{ClassOptions: &proto.WarriorOptions{}}}},
				Buffs:     &proto.IndividualBuffs{},
				Rotation:  &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
				// Out of melee range, so every iteration deals no damage.
				DistanceFromTarget: 100,
			}, &proto.PartyBuffs{}, &proto.RaidBuffs{}, &proto.Debuffs{}),
			Encounter: &proto.Encounter{Duration: 10, Targets: []*proto.Target{core.NewDefaultTarget()}},
		},
	}
	for idx := range candidateCount {
		request.Candidates = append(request.Candidates, &proto.BulkGearCandidate{Index: int32(idx), Gear: &proto.EquipmentSpec{}})
	}
	return request
}

// A warrior that swings a two-hander, and candidates that each swing one with `damageStep` more damage than the last,
// from 3 steps below the baseline's up, and `speedStep` seconds faster: at a speed step of 0 candidate i deals more than
// candidate i-1 in every iteration it hits, and a faster weapon swings at other times, which spreads the paired
// differences.
func bulkSimWeaponRequest(candidateCount int, damageStep, speedStep float64) *proto.BulkSimRequest {
	request := bulkSimTestRequest(100, 0)
	player := request.BaseRequest.Raid.Parties[0].Players[0]
	player.DistanceFromTarget = 0
	player.Database = &proto.SimDatabase{}
	gear := func(id int32, low, speed float64) *proto.EquipmentSpec {
		player.Database.Items = append(player.Database.Items, &proto.SimItem{
			Id:             id,
			Type:           proto.ItemType_ItemTypeWeapon,
			WeaponType:     proto.WeaponType_WeaponTypeSword,
			HandType:       proto.HandType_HandTypeTwoHand,
			WeaponSpeed:    speed,
			ScalingOptions: map[int32]*proto.ScalingItemProperties{0: {WeaponDamageMin: low, WeaponDamageMax: low + 40}},
		})
		items := make([]*proto.ItemSpec, proto.ItemSlot_ItemSlotMainHand+1)
		items[proto.ItemSlot_ItemSlotMainHand] = &proto.ItemSpec{Id: id}
		return &proto.EquipmentSpec{Items: items}
	}
	player.Equipment = gear(920300, 200, 3)
	for idx := range candidateCount {
		speed := 3 - speedStep*float64(idx)
		gear := gear(920301+int32(idx)+int32(1000*speedStep), (200+damageStep*float64(idx-3))*speed/3, speed)
		request.Candidates = append(request.Candidates, &proto.BulkGearCandidate{Index: int32(idx), Gear: gear})
	}
	return request
}

func bulkRankingCandidates(request *proto.BulkSimRequest) []BulkSimCandidate {
	return core.MapSlice(request.Candidates, func(candidate *proto.BulkGearCandidate) BulkSimCandidate {
		return BulkSimCandidate{Index: candidate.Index, Gear: candidate.Gear}
	})
}

// The result without what depends on the clock or the worker count.
func withoutTimings(result *proto.BulkSimResult) *proto.BulkSimResult {
	result = googleProto.Clone(result).(*proto.BulkSimResult)
	result.Timings = nil
	for _, metrics := range result.StepMetrics {
		metrics.DurationSeconds, metrics.Concurrency = 0, 0
	}
	return result
}

func TestBulkSimRankingGivesTheSameResultOnAnyWorkerCount(t *testing.T) {
	request := bulkSimWeaponRequest(12, 1, 0.1)
	candidates := bulkRankingCandidates(request)
	want := runBulkRanking(request, candidates, 3, 1, nil, simsignals.CreateSignals())
	if want.Error != nil {
		t.Fatalf("one worker: %s", want.Error.Message)
	}
	for _, workers := range []int{3, 8} {
		got := runBulkRanking(request, candidates, 3, workers, nil, simsignals.CreateSignals())
		if !googleProto.Equal(withoutTimings(got), withoutTimings(want)) {
			t.Fatalf("%d workers: %v, want %v", workers, withoutTimings(got), withoutTimings(want))
		}
	}
}

// The shown rows come by mean with metrics from their own values, each with a paired error to the baseline, and the
// step metrics hold the narrow and the sort step.
func TestBulkSimRankingResultRanksTheShownRowsWithTheirPairedErrors(t *testing.T) {
	request := bulkSimWeaponRequest(12, 10, 0)
	result := runBulkRanking(request, bulkRankingCandidates(request), 3, 3, nil, simsignals.CreateSignals())
	if result.Error != nil {
		t.Fatalf("bulk sim failed: %s", result.Error.Message)
	}
	indices := core.MapSlice(result.TopResults, func(row *proto.BulkGearResult) int32 { return row.CandidateIndex })
	if want := []int32{11, 10, 9}; !slices.Equal(indices, want) {
		t.Fatalf("rows %v, want the three strongest weapons %v", indices, want)
	}
	baseline := result.Baseline
	if baseline.CandidateIndex != -1 || !googleProto.Equal(baseline.Gear, request.BaseRequest.Raid.Parties[0].Players[0].Equipment) {
		t.Errorf("baseline %d %v, want index -1 in the baseline gear", baseline.CandidateIndex, baseline.Gear)
	}
	for i, row := range append([]*proto.BulkGearResult{baseline}, result.TopResults...) {
		metrics := row.DpsMetrics
		n := metrics.AggregatorData.N
		if n < BulkRankingResultFloorIterations || n > baseline.DpsMetrics.AggregatorData.N || n%BulkRankingBlockIterations != 0 {
			t.Errorf("row %d ran %d iterations, want whole blocks from the result floor to the baseline's", i, n)
		}
		if !(metrics.Min <= metrics.Avg && metrics.Avg <= metrics.Max && metrics.Stdev > 0) || metrics.AllValues != nil {
			t.Errorf("row %d metrics %v", i, metrics)
		}
		for _, seed := range []int64{metrics.MinSeed, metrics.MaxSeed} {
			if seed < 101 || seed >= 101+int64(n) {
				t.Errorf("row %d names seed %d, outside its iterations", i, seed)
			}
		}
		if i == 0 {
			continue
		}
		if row.PairedErrorToBaseline <= 0 {
			t.Errorf("row %d has no paired error to the baseline", i)
		}
		// A shown row ends at the baseline's count, so its paired difference is the gap between the two means.
		if gap := metrics.Avg - baseline.DpsMetrics.Avg; n == baseline.DpsMetrics.AggregatorData.N && math.Abs(row.PairedDiffToBaseline-gap) > 1e-6 {
			t.Errorf("row %d has a paired difference of %v to the baseline, want %v", i, row.PairedDiffToBaseline, gap)
		}
		if i > 1 && row.DpsMetrics.Avg > result.TopResults[i-2].DpsMetrics.Avg {
			t.Errorf("row %d ranks above a lower mean", i)
		}
	}
	steps := core.MapSlice(result.StepMetrics, func(metrics *proto.BulkRankingStepMetrics) proto.BulkRankingStep { return metrics.Step })
	if want := []proto.BulkRankingStep{proto.BulkRankingStep_BulkRankingStepNarrow, proto.BulkRankingStep_BulkRankingStepSort}; !slices.Equal(steps, want) {
		t.Fatalf("steps %v, want %v", steps, want)
	}
	narrowStep, sortStep := result.StepMetrics[0], result.StepMetrics[1]
	if narrowStep.InputGearSets != 12 || narrowStep.Survivors != 3 || sortStep.InputGearSets != 3 || sortStep.Survivors != 3 {
		t.Errorf("gear sets in and out: narrow %d to %d, sort %d to %d", narrowStep.InputGearSets, narrowStep.Survivors, sortStep.InputGearSets, sortStep.Survivors)
	}
	if sortStep.Iterations != baseline.DpsMetrics.AggregatorData.N || narrowStep.Iterations > sortStep.Iterations {
		t.Errorf("the narrow step ran to %d iterations and the sort step to %d, where the baseline ran %d", narrowStep.Iterations, sortStep.Iterations, baseline.DpsMetrics.AggregatorData.N)
	}
	if sortStep.BestCandidateAvgDps != result.TopResults[0].DpsMetrics.Avg || sortStep.BaselineAvgDps != baseline.DpsMetrics.Avg {
		t.Errorf("the sort step's averages %v and %v", sortStep.BestCandidateAvgDps, sortStep.BaselineAvgDps)
	}
	if narrowStep.TargetErrorPct != 0 || narrowStep.ObservedErrorPct != 0 || narrowStep.Concurrency != 3 {
		t.Errorf("narrow step metrics %v", narrowStep)
	}
}

// A run ranked by HPS reports the first player's healing in every row. The warrior heals nothing, so every row reads 0
// and, with no spread, stops at the result floor.
func TestBulkSimRanksByTheRequestsMetric(t *testing.T) {
	request := bulkSimWeaponRequest(6, 10, 0)
	request.RankingMetric = proto.PrecisionMetric_PrecisionMetricHps
	result := runBulkRanking(request, bulkRankingCandidates(request), 3, 2, nil, simsignals.CreateSignals())
	if result.Error != nil {
		t.Fatalf("error %v", result.Error)
	}
	if len(result.TopResults) != 3 {
		t.Fatalf("%d rows, want 3", len(result.TopResults))
	}
	for i, row := range append([]*proto.BulkGearResult{result.Baseline}, result.TopResults...) {
		if metrics := row.DpsMetrics; metrics.Avg != 0 || metrics.AggregatorData.N != BulkRankingResultFloorIterations {
			t.Errorf("row %d heals %v over %d iterations, want 0 over %d", i, metrics.Avg, metrics.AggregatorData.N, BulkRankingResultFloorIterations)
		}
	}
}

// A run gives each metric it does not rank on as a run ranked on it gives it: the baseline's in full, and the paired
// difference and error of every row that ran the same iterations in both.
func TestBulkSimGivesTheOtherMetricsAsARunRankedOnThem(t *testing.T) {
	run := func(metric proto.PrecisionMetric) *proto.BulkSimResult {
		request := bulkSimWeaponRequest(6, 10, 0)
		request.RankToBaseline, request.RankingMetric = true, metric
		result := runBulkRanking(request, bulkRankingCandidates(request), 6, 2, nil, simsignals.CreateSignals())
		if result.Error != nil {
			t.Fatalf("%v: %v", metric, result.Error)
		}
		return result
	}
	dps, tps := proto.PrecisionMetric_PrecisionMetricDps, proto.PrecisionMetric_PrecisionMetricTps
	results := map[proto.PrecisionMetric]*proto.BulkSimResult{dps: run(dps), tps: run(tps)}
	for ranked, other := range map[proto.PrecisionMetric]proto.PrecisionMetric{dps: tps, tps: dps} {
		otherOf := func(row *proto.BulkGearResult) *proto.BulkMetricResult {
			return row.OtherMetrics[slices.IndexFunc(row.OtherMetrics, func(result *proto.BulkMetricResult) bool { return result.Metric == other })]
		}
		got, want := otherOf(results[ranked].Baseline).Distribution, results[other].Baseline.DpsMetrics
		if got.Avg <= 0 || got.Avg != want.Avg || got.Stdev != want.Stdev || !googleProto.Equal(got.AggregatorData, want.AggregatorData) {
			t.Errorf("ranked on %v, the baseline's %v is %v, want %v", ranked, other, got, want)
		}
		compared := 0
		for _, row := range results[ranked].TopResults {
			i := slices.IndexFunc(results[other].TopResults, func(result *proto.BulkGearResult) bool { return result.CandidateIndex == row.CandidateIndex })
			got, want := otherOf(row), results[other].TopResults[i]
			if got.Distribution.AggregatorData.N != want.DpsMetrics.AggregatorData.N {
				continue
			}
			compared++
			if got.Distribution.Avg != want.DpsMetrics.Avg || got.PairedDiffToBaseline != want.PairedDiffToBaseline || got.PairedErrorToBaseline != want.PairedErrorToBaseline {
				t.Errorf("ranked on %v, candidate %d's %v is %v, want %v", ranked, row.CandidateIndex, other, got, want)
			}
		}
		if compared == 0 {
			t.Errorf("no row ran the same iterations under %v and %v, so the rows prove nothing", ranked, other)
		}
	}
}

// Progress names the narrow step until only shown rows run, then the sort step, counts lanes that left among every lane,
// never reads more iterations than its total, and its fraction never falls.
func TestBulkSimRankingReportsItsStepsInOrder(t *testing.T) {
	request := bulkSimWeaponRequest(12, 1, 0.1)
	progress := make(chan *proto.ProgressMetrics, 10000)
	result := runBulkRanking(request, bulkRankingCandidates(request), 3, 3, progress, simsignals.CreateSignals())
	close(progress)
	if result.Error != nil {
		t.Fatalf("bulk sim failed: %s", result.Error.Message)
	}
	var messages []*proto.ProgressMetrics
	for message := range progress {
		messages = append(messages, message)
	}
	if len(messages) == 0 {
		t.Fatalf("no progress")
	}
	sorting := false
	shown := 0.0
	for _, message := range messages {
		if fraction := float64(message.CompletedIterations) / float64(message.TotalIterations); fraction < shown {
			t.Fatalf("progress fell from %v to %v", shown, fraction)
		} else {
			shown = fraction
		}
		switch message.RankingStep {
		case proto.BulkRankingStep_BulkRankingStepNarrow:
			if sorting {
				t.Fatalf("the narrow step came back after the sort step")
			}
		case proto.BulkRankingStep_BulkRankingStepSort:
			sorting = true
		default:
			t.Fatalf("progress names step %v", message.RankingStep)
		}
		if message.CompletedIterations > message.TotalIterations || message.ProjectedIterations < message.TotalIterations || message.TotalSims != 13 || message.CompletedSims > 13 {
			t.Fatalf("progress %v", message)
		}
		if message.PrecisionError != 0 || message.PrecisionTarget != 0 || message.SettledPairs != 0 || message.TotalPairs != 0 {
			t.Fatalf("progress of a run with a count carries ± %v against %v and %d of %d pairs settled", message.PrecisionError, message.PrecisionTarget, message.SettledPairs, message.TotalPairs)
		}
	}
	if last := messages[len(messages)-1]; last.RankingStep != proto.BulkRankingStep_BulkRankingStepSort || last.CompletedSims != 13 || last.CompletedIterations != last.TotalIterations {
		t.Errorf("the last progress is %v, want every lane done in the sort step", last)
	}
}

// With a Target ±, progress in either step carries the widest ± among the shown rows and the baseline with its target,
// from the first decision on, the last report at the result's. It counts the order's pairs only while that ± meets the
// target, never more settled than in all, and the last report counts every pair of the shown rows settled.
func TestBulkSimRankingProgressCarriesTheWidestErrorInBothSteps(t *testing.T) {
	const target = 1
	request := bulkSimWeaponRequest(12, 10, 0)
	request.BaseRequest.SimOptions.Precision = &proto.SimPrecision{TargetErrorPct: target}
	progress := make(chan *proto.ProgressMetrics, 10000)
	result := runBulkRanking(request, bulkRankingCandidates(request), 3, 3, progress, simsignals.CreateSignals())
	close(progress)
	if result.Error != nil {
		t.Fatalf("bulk sim failed: %s", result.Error.Message)
	}
	var narrowing, sorting []*proto.ProgressMetrics
	decided := false
	for message := range progress {
		if message.PrecisionTarget != target || message.PrecisionError < 0 || (decided && message.PrecisionError == 0) {
			t.Fatalf("progress in step %v carries ± %v against %v, want a target of %v and a ± once the rule decided", message.RankingStep, message.PrecisionError, message.PrecisionTarget, target)
		}
		decided = decided || message.PrecisionError > 0
		if met := decided && message.PrecisionError <= target; (message.TotalPairs > 0 && !met) || message.SettledPairs > message.TotalPairs {
			t.Fatalf("progress at ± %v against %v counts %d of %d pairs settled, want counts only while the target is met", message.PrecisionError, target, message.SettledPairs, message.TotalPairs)
		}
		if message.RankingStep == proto.BulkRankingStep_BulkRankingStepNarrow {
			narrowing = append(narrowing, message)
			continue
		}
		sorting = append(sorting, message)
		if message.PrecisionError <= 0 {
			t.Fatalf("progress in the sort step carries ± %v, want one", message.PrecisionError)
		}
	}
	if len(narrowing) == 0 || len(sorting) == 0 {
		t.Fatalf("%d reports in the narrow step and %d in the sort step, want both", len(narrowing), len(sorting))
	}
	last := sorting[len(sorting)-1]
	if observed := result.StepMetrics[len(result.StepMetrics)-1].ObservedErrorPct; last.PrecisionError != observed {
		t.Errorf("the last report carries ± %v, the result's widest ± is %v", last.PrecisionError, observed)
	}
	if pairs := int32(len(result.TopResults) - 1); last.SettledPairs != pairs || last.TotalPairs != pairs {
		t.Errorf("the last report counts %d of %d pairs settled, want all %d", last.SettledPairs, last.TotalPairs, pairs)
	}
}

// The runner's last report reads the iterations the ranking keeps: every lane's decided blocks, the shown rows and the
// baseline at their count and each dropped candidate up to the round it left, and none of the blocks a lane ran ahead
// of its drop. The fraction shown never falls on the way.
func TestBulkSimRankingProgressEndsOnTheKeptIterations(t *testing.T) {
	request := bulkSimWeaponRequest(12, 1, 0.1)
	candidates := bulkRankingCandidates(request)
	baselineGear := GetBulkSimBaselineGear(request)
	ranking := newBulkRanking(int32(len(candidates)), 3, request.BaseRequest.SimOptions)
	var reports []rounds.Progress
	failed := core.RunLanes(core.RunLanesOptions[rounds.MetricValues]{
		MaxIterations: ranking.maxIterations,
		Workers:       8,
		Rule:          ranking,
		OnProgress:    func(p rounds.Progress) { reports = append(reports, p) },
		InitialTotal:  estimateBulkSimIterations(len(candidates), 3),
		Signals:       simsignals.CreateSignals(),
		LaneCount:     int32(len(candidates) + 1),
		LaneRequest: func(lane int32) *proto.RaidSimRequest {
			if lane == 0 {
				return bulkSimLaneRequest(request, baselineGear, 101)
			}
			return bulkSimLaneRequest(request, candidates[lane-1].Gear, 101)
		},
	})
	if failed != nil {
		t.Fatalf("run failed: %s", failed.Message)
	}
	kept := int64(0)
	for _, lane := range ranking.lanes {
		kept += int64(lane.sums.N)
	}
	if ranking.thresholdDrops == 0 || kept != ranking.spent {
		t.Fatalf("%d threshold drops, %d iterations kept against %d decided, want drops and the two equal", ranking.thresholdDrops, kept, ranking.spent)
	}
	shown := 0.0
	for i, report := range reports {
		fraction := float64(report.Completed) / float64(report.Total)
		if fraction < shown {
			t.Fatalf("report %d: the fraction fell from %v to %v", i, shown, fraction)
		}
		shown = fraction
		if report.Projected < report.Total {
			t.Fatalf("report %d: projects %d below the total %d it shows", i, report.Projected, report.Total)
		}
	}
	last := reports[len(reports)-1]
	if last.Completed != kept || last.Total != kept || last.Projected != kept || last.LanesDone != last.Lanes {
		t.Fatalf("the last report is %+v, want %d of %d with every lane done", last, kept, kept)
	}
	t.Logf("last reports: %+v", reports[max(0, len(reports)-5):])
}

// Shown rows and the baseline run at least the result floor, and the request's own precision is not read.
func TestBulkSimRankingFinishesAtThePrecisionOfTheBaseRequest(t *testing.T) {
	for _, target := range []float64{1, 0.5} {
		request := bulkSimWeaponRequest(12, 10, 0)
		request.BaseRequest.SimOptions.Precision = &proto.SimPrecision{TargetErrorPct: target}
		result := runBulkRanking(request, bulkRankingCandidates(request), 3, 3, nil, simsignals.CreateSignals())
		if result.Error != nil {
			t.Fatalf("bulk sim failed: %s", result.Error.Message)
		}
		sortStep := result.StepMetrics[len(result.StepMetrics)-1]
		n := result.Baseline.DpsMetrics.AggregatorData.N
		if sortStep.TargetErrorPct != target || sortStep.ObservedErrorPct > target || sortStep.ObservedErrorPct == 0 {
			t.Errorf("target %v: the sort step met %v with a widest ± of %v", target, sortStep.TargetErrorPct, sortStep.ObservedErrorPct)
		}
		for _, row := range append([]*proto.BulkGearResult{result.Baseline}, result.TopResults...) {
			metrics := row.DpsMetrics
			if errPct := rounds.Z95 * metrics.Stdev / math.Sqrt(float64(metrics.AggregatorData.N)) / metrics.Avg * 100; metrics.AggregatorData.N != n || errPct > target {
				t.Errorf("target %v: a row ran %d iterations to a ± of %v %%, want %d within the target", target, metrics.AggregatorData.N, errPct, n)
			}
		}
		t.Logf("target %v: the rows finished at %d iterations", target, n)
	}

	request := bulkSimWeaponRequest(12, 10, 0)
	request.BaseRequest.SimOptions.Iterations = 2450
	result := runBulkRanking(request, bulkRankingCandidates(request), 3, 3, nil, simsignals.CreateSignals())
	for _, row := range append([]*proto.BulkGearResult{result.Baseline}, result.TopResults...) {
		if got := row.DpsMetrics.AggregatorData.N; got != 2500 {
			t.Errorf("with a count of 2,450 a row ran %d iterations, want 2,500", got)
		}
	}
}

// A precision whose target is 0 or below, or not a number, and a request with neither a precision nor a count end the
// run with an error that names the field, natively, in a browser session and before the candidates are generated.
func TestBulkSimRefusesASettingThatCannotFinish(t *testing.T) {
	for name, c := range map[string]struct {
		options *proto.SimOptions
		field   string
	}{
		"a target of 0":          {&proto.SimOptions{Iterations: 100, Precision: &proto.SimPrecision{}}, "target_error_pct"},
		"a target below 0":       {&proto.SimOptions{Precision: &proto.SimPrecision{TargetErrorPct: -1}}, "target_error_pct"},
		"a target that is NaN":   {&proto.SimOptions{Precision: &proto.SimPrecision{TargetErrorPct: math.NaN()}}, "target_error_pct"},
		"no precision, no count": {&proto.SimOptions{}, "SimOptions.iterations"},
	} {
		request := bulkSimTestRequest(100, 2)
		c.options.RandomSeed, c.options.IsTest = 101, true
		request.BaseRequest.SimOptions = c.options
		if result := runBulkSim(request, nil, simsignals.CreateSignals()); !strings.Contains(result.Error.GetMessage(), c.field) {
			t.Errorf("%s: the run ended with %v, want an error naming %s", name, result.Error, c.field)
		}
		opened := BulkRankingOpen(&proto.BulkRankingOpenRequest{Session: "finish " + name, Request: request, Workers: 1})
		if !strings.Contains(opened.Error.GetMessage(), c.field) {
			t.Errorf("%s: the session opened with %v, want an error naming %s", name, opened.Error, c.field)
		}
		ungenerated := bulkSimTestRequest(100, 0)
		ungenerated.BaseRequest.SimOptions = c.options
		ungenerated.BulkSettings = &proto.BulkSettings{}
		if err := EnsureBulkSimCandidatesGenerated(ungenerated); err == nil || !strings.Contains(err.Error(), c.field) {
			t.Errorf("%s: generating the candidates answered %v, want an error naming %s", name, err, c.field)
		}
	}
}

// With rank_to_baseline every candidate is a row, ranked by mean. A candidate leaves at the result floor once its pair
// with the baseline is settled, one in the baseline's gear at once, and its row reads its own values. The baseline runs
// on to the request's count.
func TestBulkSimRankToBaselineGivesEveryCandidateItsOwnCount(t *testing.T) {
	request := bulkSimWeaponRequest(8, 10, 0)
	request.BaseRequest.SimOptions.Iterations = 3000
	request.RankToBaseline = true
	request.Candidates = append(request.Candidates, &proto.BulkGearCandidate{Index: 8, Gear: request.BaseRequest.Raid.Parties[0].Players[0].Equipment})
	candidates := bulkRankingCandidates(request)
	result := runBulkRanking(request, candidates, bulkSimTopResults(request, len(candidates)), 3, nil, simsignals.CreateSignals())
	if result.Error != nil {
		t.Fatalf("bulk sim failed: %s", result.Error.Message)
	}
	if got := result.Baseline.DpsMetrics.AggregatorData.N; got != 3000 {
		t.Errorf("baseline ran %d iterations, want the request's 3,000", got)
	}
	if len(result.TopResults) != 9 {
		t.Fatalf("%d rows, want all 9 candidates", len(result.TopResults))
	}
	for i, row := range result.TopResults {
		if n := row.DpsMetrics.AggregatorData.N; n != BulkRankingResultFloorIterations {
			t.Errorf("candidate %d ran %d iterations, want the result floor", row.CandidateIndex, n)
		}
		if i > 0 && row.DpsMetrics.Avg > result.TopResults[i-1].DpsMetrics.Avg {
			t.Errorf("row %d ranks above a lower mean", i)
		}
		if row.CandidateIndex == 8 && (row.PairedDiffToBaseline != 0 || row.PairedErrorToBaseline != 0) {
			t.Errorf("the baseline's gear has a paired difference of %v ± %v", row.PairedDiffToBaseline, row.PairedErrorToBaseline)
		}
	}
	steps := core.MapSlice(result.StepMetrics, func(metrics *proto.BulkRankingStepMetrics) proto.BulkRankingStep { return metrics.Step })
	if want := []proto.BulkRankingStep{proto.BulkRankingStep_BulkRankingStepSort}; !slices.Equal(steps, want) {
		t.Fatalf("steps %v, want the sort step alone", steps)
	}
	for _, workers := range []int{1, 8} {
		got := runBulkRanking(request, candidates, len(candidates), workers, nil, simsignals.CreateSignals())
		if !googleProto.Equal(withoutTimings(got), withoutTimings(result)) {
			t.Fatalf("%d workers give another result", workers)
		}
	}
}

func TestBulkSimWithoutCandidatesRunsTheBaselineToTheSingleSimsRule(t *testing.T) {
	request := bulkSimTestRequest(2450, 0)
	result := runBulkSim(request, nil, simsignals.CreateSignals())
	if result.Error != nil {
		t.Fatalf("bulk sim failed: %s", result.Error.Message)
	}
	if got := result.Baseline.DpsMetrics.AggregatorData.N; got != 2500 || len(result.TopResults) != 0 || len(result.StepMetrics) != 0 {
		t.Fatalf("baseline ran %d iterations with %d rows and %d steps, want 2,500 alone", got, len(result.TopResults), len(result.StepMetrics))
	}
}

func TestBulkSimReportsAnAbortedRun(t *testing.T) {
	signals := simsignals.CreateSignals()
	signals.Abort.Trigger()
	result := runBulkSim(bulkSimWeaponRequest(3, 10, 0), nil, signals)
	if result.Error == nil || result.Error.Type != proto.ErrorOutcomeType_ErrorOutcomeAborted || result.Error.Message != bulkSimAbortedError().Message {
		t.Fatalf("aborted run returned %v", result.Error)
	}
}

// Each lane's weapon stone is fitted from the base character's, never from another lane's: the rule drops a stone for a
// hand without a sharp or blunt weapon and has nothing to restore it from. As laneRequestOf in
// ui/sim/wasm/bulk_sim/index.ts.
func TestBulkSimLaneRequestFitsEachLanesWeaponStoneFromTheBaseCharacter(t *testing.T) {
	const sword, shield int32 = 920900, 920901
	core.AddToDatabase(&proto.SimDatabase{Items: []*proto.SimItem{
		{Id: sword, Type: proto.ItemType_ItemTypeWeapon, WeaponType: proto.WeaponType_WeaponTypeSword, HandType: proto.HandType_HandTypeOneHand},
		{Id: shield, Type: proto.ItemType_ItemTypeWeapon, WeaponType: proto.WeaponType_WeaponTypeShield, HandType: proto.HandType_HandTypeOffHand},
	}})
	request := bulkSimTestRequest(100, 0)
	request.BaseRequest.Raid.Parties[0].Players[0].Consumables = &proto.ConsumesSpec{OhImbueId: core.AdamantiteSharpeningStoneID}
	gearWithOffHand := func(id int32) *proto.EquipmentSpec {
		items := make([]*proto.ItemSpec, proto.ItemSlot_ItemSlotOffHand+1)
		items[proto.ItemSlot_ItemSlotOffHand] = &proto.ItemSpec{Id: id}
		return &proto.EquipmentSpec{Items: items}
	}
	ohImbue := func(request *proto.RaidSimRequest) int32 {
		return request.Raid.Parties[0].Players[0].Consumables.OhImbueId
	}

	// The shield lane first: it drops the stone, which the sword lane after it must still get.
	shieldLane := bulkSimLaneRequest(request, gearWithOffHand(shield), 1)
	swordLane := bulkSimLaneRequest(request, gearWithOffHand(sword), 1)
	if got := ohImbue(shieldLane); got != 0 {
		t.Errorf("the shield lane keeps off-hand imbue %d, want none", got)
	}
	if got := ohImbue(swordLane); got != core.AdamantiteSharpeningStoneID {
		t.Errorf("the sword lane after the shield lane has off-hand imbue %d, want the sharpening stone %d", got, core.AdamantiteSharpeningStoneID)
	}
	if got := ohImbue(request.BaseRequest); got != core.AdamantiteSharpeningStoneID {
		t.Errorf("the base request's off-hand imbue became %d, want the sharpening stone %d", got, core.AdamantiteSharpeningStoneID)
	}
}

func TestEstimateBulkSimIterationsCountsTheCeilingThenTheShownRows(t *testing.T) {
	for _, tc := range []struct {
		candidates, shown int
		want              int64
	}{{1000, 5, 438100}, {60, 60, 610000}, {100, 5, 93600}} {
		if got := estimateBulkSimIterations(tc.candidates, tc.shown); got != tc.want {
			t.Errorf("estimate for %d candidates showing %d = %d, want %d", tc.candidates, tc.shown, got, tc.want)
		}
	}
}

func TestEstimateRankToBaselineIterationsCountsTheFloorThenTheBaseline(t *testing.T) {
	if got := estimateRankToBaselineIterations(60); got != 70000 {
		t.Errorf("estimate for 60 candidates = %d, want 70,000", got)
	}
}

// Iteration i is at seed `seed + i`. The first maximum and the last minimum keep their seeds.
func TestBulkSimDistributionMetricsFromValues(t *testing.T) {
	lane := rankingLane{blocks: [][]float64{{8, 12, 24}, {8, 24}}}
	for _, values := range lane.blocks {
		for _, value := range values {
			lane.sums.Add(value)
		}
	}
	metrics := bulkSimDistributionMetrics(&lane, 500)
	if metrics.Avg != 15.2 || metrics.AggregatorData.N != 5 || metrics.AggregatorData.SumSq != 1424 {
		t.Errorf("avg %v n %d sumSq %v", metrics.Avg, metrics.AggregatorData.N, metrics.AggregatorData.SumSq)
	}
	if math.Abs(metrics.Stdev-math.Sqrt(1424.0/5-15.2*15.2)) > 1e-12 {
		t.Errorf("stdev %v", metrics.Stdev)
	}
	if metrics.Max != 24 || metrics.MaxSeed != 502 || metrics.Min != 8 || metrics.MinSeed != 503 {
		t.Errorf("max %v at %d, min %v at %d", metrics.Max, metrics.MaxSeed, metrics.Min, metrics.MinSeed)
	}
}

func TestEnsureBulkSimCandidatesGeneratedLeavesARequestWithoutBulkSettingsAlone(t *testing.T) {
	request := bulkSimTestRequest(100, 0)
	if err := EnsureBulkSimCandidatesGenerated(request); err != nil {
		t.Fatalf("candidate generation failed: %s", err)
	}
	if len(request.Candidates) != 0 {
		t.Fatalf("generated %d candidates for a request without bulk settings, want none", len(request.Candidates))
	}
}
