package bulk

import (
	"encoding/binary"
	"fmt"
	"math"
	"math/rand/v2"
	"slices"
	"testing"

	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/rounds"
	googleProto "google.golang.org/protobuf/proto"
)

// Per-iteration DPS of 21 lanes that share most of their noise, with candidates spread around the baseline so the ranking
// drops some at once, some later and settles the rest.
func sessionTestValues() rankingValues {
	rng := rand.New(rand.NewPCG(3, 5))
	const iterations = 4000
	shared := make([]float64, iterations)
	for i := range shared {
		shared[i] = 1000 + 40*rng.NormFloat64()
	}
	own := make([][]float64, 21)
	for lane := range own {
		own[lane] = make([]float64, iterations)
		for i := range own[lane] {
			own[lane][i] = 8 * rng.NormFloat64()
		}
	}
	return func(lane, round int32) []float64 {
		return block(func(i int) float64 {
			j := (int(round)*BulkRankingBlockIterations + i) % iterations
			return shared[j] + own[lane][j] + 0.4*float64(lane%7)*float64(lane%3)
		})
	}
}

// metricBlock as the page sends it.
func sessionBlock(ranked proto.PrecisionMetric, lane int32, values []float64) *proto.BulkRankingBlock {
	block := &proto.BulkRankingBlock{Lane: lane}
	for index, metric := range metricBlock(ranked, values) {
		if index == rounds.MetricIndex(ranked) {
			block.Values = metric
			continue
		}
		for _, value := range metric {
			block.OtherValues = binary.LittleEndian.AppendUint64(block.OtherValues, math.Float64bits(value))
		}
	}
	return block
}

// A message through its wire form, as it crosses to the worker and back.
func overTheWire[M googleProto.Message](t *testing.T, message M) M {
	t.Helper()
	bytes, err := googleProto.Marshal(message)
	if err != nil {
		t.Fatal(err)
	}
	decoded := message.ProtoReflect().New().Interface().(M)
	if err := googleProto.Unmarshal(bytes, decoded); err != nil {
		t.Fatal(err)
	}
	return decoded
}

// Runs the session round by round on the values and returns each round's answer and the result. Fails when the session
// opens with another target than the rule's.
func runSession(t *testing.T, id string, request *proto.BulkSimRequest, values rankingValues) ([]*proto.BulkRankingDecideResult, *proto.BulkSimResult) {
	t.Helper()
	opened := BulkRankingOpen(overTheWire(t, &proto.BulkRankingOpenRequest{Session: id, Request: request, Workers: 4}))
	if opened.Error != nil {
		t.Fatalf("open: %s", opened.Error.Message)
	}
	if want := bulkRankingFinish(request.BaseRequest.SimOptions, opened.MaxIterations).targetErrorPct; opened.TargetErrorPct != want {
		t.Fatalf("the session opens with a target of %v, want the rule's %v", opened.TargetErrorPct, want)
	}
	live := make([]int32, opened.Lanes)
	for i := range live {
		live[i] = int32(i)
	}
	var answers []*proto.BulkRankingDecideResult
	for round := int32(0); ; round++ {
		decide := &proto.BulkRankingDecideRequest{Session: id, Round: round}
		for _, lane := range live {
			decide.Blocks = append(decide.Blocks, sessionBlock(request.RankingMetric, lane, values(lane, round)))
		}
		result := overTheWire(t, BulkRankingDecide(overTheWire(t, decide)))
		if result.Error != nil {
			t.Fatalf("round %d: %s", round, result.Error.Message)
		}
		answers = append(answers, result)
		live = slices.DeleteFunc(live, func(lane int32) bool { return slices.Contains(result.Leave, lane) })
		if result.End {
			return answers, result.Result
		}
	}
}

// Fails unless the session answered every round as the rule decided it: the lanes that leave, the end, the projection,
// the ± to the bit and the order's counts.
func matchSessionToRule(t *testing.T, label string, answers []*proto.BulkRankingDecideResult, decidedRounds []decidedRound) {
	t.Helper()
	if len(answers) != len(decidedRounds) {
		t.Fatalf("%s: the session ran %d rounds, the rule %d", label, len(answers), len(decidedRounds))
	}
	for round, decided := range decidedRounds {
		answer, want := answers[round], decided.decision
		if !slices.Equal(answer.Leave, want.Leave) || answer.End != want.End || answer.ProjectedIterations != want.ProjectedIterations ||
			math.Float64bits(answer.ErrorPct) != math.Float64bits(decided.errorPct) || answer.SettledPairs != decided.settledPairs || answer.TotalPairs != decided.totalPairs {
			t.Fatalf("%s, round %d: the session left %v, ended %v and projected %d at ± %v with %d of %d pairs settled; the rule decided %+v at ± %v with %d of %d",
				label, round, answer.Leave, answer.End, answer.ProjectedIterations, answer.ErrorPct, answer.SettledPairs, answer.TotalPairs,
				want, decided.errorPct, decided.settledPairs, decided.totalPairs)
		}
	}
}

func sessionTestRequest() *proto.BulkSimRequest {
	request := bulkSimTestRequest(100, 20)
	request.TopResults = 3
	return request
}

// The session fed over the wire round by round decides as the rule held in memory, round for round, at the same ±, and
// returns the same result, with a count and with a Target ±.
func TestBulkRankingSessionMatchesTheRuleInMemory(t *testing.T) {
	for metric, target := range map[proto.PrecisionMetric]float64{proto.PrecisionMetric_PrecisionMetricDps: 0, proto.PrecisionMetric_PrecisionMetricTps: 0.2} {
		request := sessionTestRequest()
		request.RankingMetric = metric
		if target > 0 {
			request.BaseRequest.SimOptions.Precision = &proto.SimPrecision{TargetErrorPct: target}
		}
		values := sessionTestValues()
		ranking := newRequestRanking(request, 20, 3)
		decidedRounds := runRanking(t, ranking, values)
		want := bulkRankingResult(ranking, GetBulkSimBaselineGear(request), bulkSimCandidates(request), 101, 4)
		if ranking.thresholdDrops == 0 || ranking.tieDrops == 0 || ranking.narrowSnapshot.iterations == 0 || !ranking.narrowDone {
			t.Fatalf("target %v: the values drop nothing by the threshold or the tie margin, or never settle, so they prove little", target)
		}

		id := fmt.Sprintf("match %v", target)
		answers, got := runSession(t, id, request, values)
		matchSessionToRule(t, fmt.Sprintf("target %v", target), answers, decidedRounds)
		if last := answers[len(answers)-1]; (last.ErrorPct > 0) != (target > 0) || (last.TotalPairs > 0) != (target > 0) {
			t.Errorf("target %v: the session ends at ± %v with %d of %d pairs settled", target, last.ErrorPct, last.SettledPairs, last.TotalPairs)
		}
		if !googleProto.Equal(withoutTimings(got), withoutTimings(want)) {
			t.Fatalf("target %v: session result %v, want %v", target, withoutTimings(got), withoutTimings(want))
		}
		if bulkRankingSessions.byID[id] != nil {
			t.Errorf("target %v: the session is still open after the ranking ended", target)
		}

		// One value off in a shown row's first block moves the result, so the comparison above can fail.
		topLane := want.TopResults[0].CandidateIndex + 1
		mutated := func(lane, round int32) []float64 {
			block := values(lane, round)
			if lane == topLane && round == 0 {
				block[17] += 500
			}
			return block
		}
		if _, moved := runSession(t, "mutated", request, mutated); googleProto.Equal(withoutTimings(moved), withoutTimings(want)) {
			t.Errorf("target %v: a changed value left the result as it was", target)
		}
	}
}

// The same with rank_to_baseline and with a metric whose lowest mean ranks first, which the session takes from the
// request it opens with.
func TestBulkRankingSessionRanksToTheBaselineAndByTheRequestsMetric(t *testing.T) {
	values := sessionTestValues()
	var results []*proto.BulkSimResult
	for _, row := range []struct {
		name       string
		toBaseline bool
		metric     proto.PrecisionMetric
	}{
		{"as asked for DPS", false, proto.PrecisionMetric_PrecisionMetricDps},
		{"to the baseline", true, proto.PrecisionMetric_PrecisionMetricDps},
		{"by DTPS", false, proto.PrecisionMetric_PrecisionMetricDtps},
		{"by DTPS to the baseline", true, proto.PrecisionMetric_PrecisionMetricDtps},
	} {
		request := sessionTestRequest()
		request.BaseRequest.SimOptions.Precision = &proto.SimPrecision{TargetErrorPct: 0.2, Metric: row.metric}
		request.RankToBaseline = row.toBaseline
		request.RankingMetric = row.metric
		candidates := bulkRankingCandidates(request)
		ranking := newRequestRanking(request, len(candidates), bulkSimTopResults(request, len(candidates)))
		decidedRounds := runRanking(t, ranking, values)
		want := bulkRankingResult(ranking, GetBulkSimBaselineGear(request), candidates, 101, 4)

		answers, got := runSession(t, row.name, request, values)
		matchSessionToRule(t, row.name, answers, decidedRounds)
		if !googleProto.Equal(withoutTimings(got), withoutTimings(want)) {
			t.Fatalf("%s: session result %v, want %v", row.name, withoutTimings(got), withoutTimings(want))
		}
		for _, other := range results {
			if googleProto.Equal(withoutTimings(got), withoutTimings(other)) {
				t.Errorf("%s: the result is that of another rule, so the session did not read the request", row.name)
			}
		}
		results = append(results, got)
	}
}

// A Batch Builds request with no candidate opens one lane, the baseline's, and ends with its result and no rows.
func TestBulkRankingSessionRunsABaselineWithoutCandidates(t *testing.T) {
	request := bulkSimTestRequest(100, 0)
	request.AllResults = true
	answers, got := runSession(t, "no candidates", request, sessionTestValues())
	if len(answers) == 0 || got == nil || got.Baseline == nil || len(got.TopResults) != 0 {
		t.Fatalf("the session should end with the baseline alone, got %v after %d rounds", got, len(answers))
	}
}

// A session that is not open, a round out of order, a block missing or a block's error ends the run with a plain error
// and closes the session.
func TestBulkRankingSessionEndsTheRunOnARoundItCannotDecide(t *testing.T) {
	request := sessionTestRequest()
	values := sessionTestValues()
	blocks := func(round int32, lanes ...int32) []*proto.BulkRankingBlock {
		var out []*proto.BulkRankingBlock
		for _, lane := range lanes {
			out = append(out, sessionBlock(request.RankingMetric, lane, values(lane, round)))
		}
		return out
	}
	every := make([]int32, 21)
	for i := range every {
		every[i] = int32(i)
	}
	for name, decide := range map[string]func(id string) *proto.BulkRankingDecideRequest{
		"not open": func(string) *proto.BulkRankingDecideRequest {
			return &proto.BulkRankingDecideRequest{Session: "never-opened", Blocks: blocks(0, every...)}
		},
		"round 1 first": func(id string) *proto.BulkRankingDecideRequest {
			return &proto.BulkRankingDecideRequest{Session: id, Round: 1, Blocks: blocks(1, every...)}
		},
		"lane missing": func(id string) *proto.BulkRankingDecideRequest {
			return &proto.BulkRankingDecideRequest{Session: id, Blocks: blocks(0, every[:20]...)}
		},
		"value missing": func(id string) *proto.BulkRankingDecideRequest {
			decide := &proto.BulkRankingDecideRequest{Session: id, Blocks: blocks(0, every...)}
			decide.Blocks[3].Values = decide.Blocks[3].Values[1:]
			return decide
		},
		"other metric's value missing": func(id string) *proto.BulkRankingDecideRequest {
			decide := &proto.BulkRankingDecideRequest{Session: id, Blocks: blocks(0, every...)}
			decide.Blocks[3].OtherValues = decide.Blocks[3].OtherValues[8:]
			return decide
		},
		"block's error": func(id string) *proto.BulkRankingDecideRequest {
			decide := &proto.BulkRankingDecideRequest{Session: id, Blocks: blocks(0, every...)}
			decide.Blocks[3] = &proto.BulkRankingBlock{Lane: 3, Error: &proto.ErrorOutcome{Message: "the block failed"}}
			return decide
		},
	} {
		id := fmt.Sprintf("fails-%s", name)
		if opened := BulkRankingOpen(&proto.BulkRankingOpenRequest{Session: id, Request: request}); opened.Error != nil {
			t.Fatalf("%s: open: %s", name, opened.Error.Message)
		}
		result := BulkRankingDecide(decide(id))
		if result.Error == nil || result.Error.Message == "" || result.End || result.Result != nil {
			t.Errorf("%s: the round gave %v, want a plain error", name, result)
		}
		if bulkRankingSessions.byID[id] != nil && name != "not open" {
			t.Errorf("%s: the session is still open", name)
		}
		BulkRankingClose(&proto.BulkRankingCloseRequest{Session: id})
		if again := BulkRankingDecide(decide(id)); again.Error == nil {
			t.Errorf("%s: a closed session decided", name)
		}
	}
	if opened := BulkRankingOpen(&proto.BulkRankingOpenRequest{Session: "no-seed", Request: func() *proto.BulkSimRequest {
		request := sessionTestRequest()
		request.BaseRequest.SimOptions.RandomSeed = 0
		return request
	}()}); opened.Error == nil {
		t.Errorf("a session opened without the run's seed")
	}
}
