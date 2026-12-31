package bulk

import (
	"fmt"
	"math"
	"math/rand/v2"
	"slices"
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/rounds"
	googleProto "google.golang.org/protobuf/proto"
)

// One lane's block of BulkRankingBlockIterations values at round `round`.
type rankingValues func(lane, round int32) []float64

type decidedRound struct {
	live         []int32
	decision     rounds.Decision
	step         proto.BulkRankingStep
	ceilingDrops int32 // The ceiling's drops up to this round, this round's included.
	errorPct     float64
	settledPairs int32
	totalPairs   int32
}

// What metricBlock multiplies each metric's values by, in rounds.MetricIndex order. Powers of 2, so a sum of the products
// is the exact multiple of the values' sum.
var metricScales = [5]float64{1, 2, 4, 8, 16}

// A block with `values` in the ranked metric and their multiple by metricScales in every other.
func metricBlock(ranked proto.PrecisionMetric, values []float64) rounds.MetricValues {
	var block rounds.MetricValues
	for index, scale := range metricScales {
		block[index] = values
		if index != rounds.MetricIndex(ranked) {
			block[index] = core.MapSlice(values, func(value float64) float64 { return scale * value })
		}
	}
	return block
}

// Runs the rule over the ranked metric's values, with the others' as metricBlock gives them, and returns every round.
func runRanking(t *testing.T, ranking *bulkRanking, values rankingValues) []decidedRound {
	t.Helper()
	return runRankingBlocks(t, ranking, func(lane, round int32) rounds.MetricValues { return metricBlock(ranking.metric, values(lane, round)) })
}

// Runs the rule round by round until it ends, as the ledger would, and returns every round.
func runRankingBlocks(t *testing.T, ranking *bulkRanking, values func(lane, round int32) rounds.MetricValues) []decidedRound {
	t.Helper()
	live := make([]int32, ranking.candidateCount+1)
	for i := range live {
		live[i] = int32(i)
	}
	var decidedRounds []decidedRound
	for round := int32(0); len(live) > 0; round++ {
		if round > ranking.maxIterations/BulkRankingBlockIterations {
			t.Fatalf("the ranking ran past its cap of %d iterations", ranking.maxIterations)
		}
		blocks := make([]rounds.MetricValues, len(live))
		for i, lane := range live {
			blocks[i] = values(lane, round)
		}
		decision := ranking.Decide(round, slices.Clone(live), blocks)
		decidedRounds = append(decidedRounds, decidedRound{live: slices.Clone(live), decision: decision, step: ranking.step, ceilingDrops: ranking.ceilingDrops, errorPct: ranking.errorPct,
			settledPairs: ranking.settledPairs, totalPairs: ranking.totalPairs})
		live = slices.DeleteFunc(live, func(lane int32) bool { return slices.Contains(decision.Leave, lane) })
		if decision.End {
			break
		}
	}
	return decidedRounds
}

// The round a lane leaves in, or -1.
func leftIn(decidedRounds []decidedRound, lane int32) int {
	for round, decided := range decidedRounds {
		if slices.Contains(decided.decision.Leave, lane) {
			return round
		}
	}
	return -1
}

func block(value func(i int) float64) []float64 {
	values := make([]float64, BulkRankingBlockIterations)
	for i := range values {
		values[i] = value(i)
	}
	return values
}

// Values that trail steady(round, 0) by a paired difference of mean `gap` and standard deviation 10: alternate
// iterations sit 10 above and below the gap. Two lanes of opposite `phase` differ by twice the swing.
func trailing(round int32, gap float64, phase float64) []float64 {
	return block(func(i int) float64 {
		swing := 10 * phase
		if i%2 == 1 {
			swing = -swing
		}
		return 1000 + float64(round) - gap - swing
	})
}

func steady(round int32, offset float64) []float64 {
	return block(func(int) float64 { return 1000 + float64(round) + offset })
}

func TestBulkRankingThresholdAddsTheGuardToTheCullMultiplier(t *testing.T) {
	for _, tc := range []struct {
		candidates int32
		want       float64
	}{{2, 2.809188}, {10, 2.809188}, {100, 3.6}, {1000, 4.206811}, {5000, 4.571886}} {
		if got := bulkRankingThreshold(tc.candidates); got != tc.want {
			t.Errorf("h(%d) = %v, want %v", tc.candidates, got, tc.want)
		}
	}
}

func TestBulkRankingCapHoldsTheShownRowsUnderTheValueLimitInWholeBlocks(t *testing.T) {
	for _, tc := range []struct {
		candidates int32
		shown      int
		want       int32
	}{{1000, 5, 40000}, {1000, 1000, 15900}, {5000, 5000, 3100}, {100000, 100000, 1000}, {0, 0, 40000}} {
		if got := bulkRankingMaxIterations(tc.candidates, tc.shown); got != tc.want {
			t.Errorf("cap for %d candidates showing %d = %d, want %d", tc.candidates, tc.shown, got, tc.want)
		}
	}
}

// Options at a Target ± of 0.2 %, the target some of the tests that take them size their values for.
var targetOptions = &proto.SimOptions{Precision: &proto.SimPrecision{TargetErrorPct: 0.2}}

// Each lane's mean is the fold of all its values in order, and the shown rows rank by mean, equal means by lane.
func TestBulkRankingRanksByMeanAndEqualMeansByLane(t *testing.T) {
	ranking := newBulkRanking(4, 4, targetOptions)
	offsets := []float64{-50, 1, 3, 3, 2}
	runRanking(t, ranking, func(lane, round int32) []float64 { return steady(round, offsets[lane]) })
	if got, want := ranking.results(), []int32{2, 3, 4, 1}; !slices.Equal(got, want) {
		t.Fatalf("rows %v, want %v", got, want)
	}
	var sums rounds.Sums
	for round := range ranking.lanes[2].blocks {
		for _, value := range steady(int32(round), 3) {
			sums.Add(value)
		}
	}
	if ranking.lanes[2].sums != sums {
		t.Fatalf("lane 2 folded to %+v, want %+v", ranking.lanes[2].sums, sums)
	}
}

// From the first look a candidate outside the shown rows leaves when it trails the cutoff by more than h(C) paired
// standard errors, and stays within it.
func TestBulkRankingDropsACandidatePastTheThresholdAtTheFirstLook(t *testing.T) {
	h := bulkRankingThreshold(3)
	// At 100 iterations the paired standard error is 10 / sqrt(100) = 1, so a gap of h(C) sits on the threshold.
	gaps := map[int32]float64{2: h + 0.01, 3: h - 0.01}
	decidedRounds := runRanking(t, newBulkRanking(3, 1, targetOptions), func(lane, round int32) []float64 {
		switch lane {
		case 0:
			return steady(round, -100)
		case 1:
			return steady(round, 0)
		}
		return trailing(round, gaps[lane], 1)
	})
	if got := leftIn(decidedRounds, 2); got != 0 {
		t.Errorf("the candidate past the threshold left in round %d, want 0", got)
	}
	if got := leftIn(decidedRounds, 3); got == 0 {
		t.Errorf("the candidate within the threshold left at the first look")
	}
}

// With no spread in the paired difference, a candidate behind the cutoff by the same amount in every iteration leaves
// at the first look, and one that sims the same as the cutoff stays until the result floor, where it leaves as a
// duplicate of a shown row.
func TestBulkRankingDropsAConstantGapAtOnceAndADuplicateAtTheResultFloor(t *testing.T) {
	offsets := []float64{-100, 0, -0.001, 0}
	decidedRounds := runRanking(t, newBulkRanking(3, 1, targetOptions), func(lane, round int32) []float64 { return steady(round, offsets[lane]) })
	if got := leftIn(decidedRounds, 2); got != 0 {
		t.Errorf("the candidate behind by a constant left in round %d, want 0", got)
	}
	if got, want := leftIn(decidedRounds, 3), BulkRankingResultFloorIterations/BulkRankingBlockIterations-1; got != want {
		t.Errorf("the duplicate of the cutoff left in round %d, want %d", got, want)
	}
}

// From the result floor a candidate leaves once it cannot beat the cutoff by more than the tie margin, h(C) paired
// standard errors in its favour, and stays while it could.
func TestBulkRankingDropsACandidateTiedWithTheCutoffFromTheResultFloor(t *testing.T) {
	// Lanes 2 and 3 trail the cutoff, lane 1, by 0.1 with a paired spread of 20 and 40: too little to ever pass h(C).
	spreads := map[int32]float64{2: 20, 3: 40}
	const gap = 0.1
	ranking := newBulkRanking(3, 1, targetOptions)
	decidedRounds := runRanking(t, ranking, func(lane, _ int32) []float64 {
		switch lane {
		case 0:
			return swinging(-100, 1, 10)
		case 1:
			return swinging(0, 1, 10)
		}
		return swinging(-gap, -1, spreads[lane]-10)
	})
	limit := ranking.tieMarginPct() * (1000 - gap) / 100
	tiedAt := func(spread float64, n int32) bool {
		return ranking.threshold*spread/math.Sqrt(float64(n))-gap <= limit
	}
	floor := int32(BulkRankingResultFloorIterations)
	if !tiedAt(spreads[2], floor-BulkRankingBlockIterations) || tiedAt(spreads[3], floor) {
		t.Fatalf("lane 2 is not tied before the result floor, or lane 3 is at it, so the values prove little")
	}
	for lane, spread := range spreads {
		want := floor
		for !tiedAt(spread, want) {
			want += BulkRankingBlockIterations
		}
		if got := leftIn(decidedRounds, lane); got != int(want/BulkRankingBlockIterations)-1 {
			t.Errorf("lane %d with a spread of %v left in round %d, want %d, the first round from the result floor where it cannot beat the cutoff by more than the tie margin", lane, spread, got, want/BulkRankingBlockIterations-1)
		}
	}
	if ranking.tieDrops != 2 || ranking.thresholdDrops != 0 || ranking.ceilingDrops != 0 {
		t.Errorf("%d tie drops, %d threshold drops, %d ceiling drops, want both candidates to leave on the tie margin", ranking.tieDrops, ranking.thresholdDrops, ranking.ceilingDrops)
	}
}

// Two lanes with the same values take the same decision in the same round.
func TestBulkRankingDecidesIdenticalLanesAlike(t *testing.T) {
	gaps := map[int32]float64{2: 4, 3: 4, 4: 0.5, 5: 0.5}
	decidedRounds := runRanking(t, newBulkRanking(5, 1, targetOptions), func(lane, round int32) []float64 {
		switch lane {
		case 0:
			return steady(round, -100)
		case 1:
			return steady(round, 0)
		}
		return trailing(round, gaps[lane], 1)
	})
	for _, pair := range [][2]int32{{2, 3}, {4, 5}} {
		if a, b := leftIn(decidedRounds, pair[0]), leftIn(decidedRounds, pair[1]); a != b {
			t.Errorf("identical lanes %d and %d left in rounds %d and %d", pair[0], pair[1], a, b)
		}
	}
}

// Past the tests the live candidates are held to L(n) = max(shown + max(shown, 5), ceil(C·100/n)), and the first look,
// where L(n) is C, drops none by the ceiling.
func TestBulkRankingHoldsTheLiveCandidatesUnderTheCeiling(t *testing.T) {
	const candidates = 1000
	rng := rand.New(rand.NewPCG(7, 11))
	noise := make([][]float64, candidates+1)
	for lane := range noise {
		noise[lane] = make([]float64, 20*BulkRankingBlockIterations)
		for i := range noise[lane] {
			noise[lane][i] = 10 * rng.NormFloat64()
		}
	}
	ranking := newBulkRanking(candidates, 5, targetOptions)
	decidedRounds := runRanking(t, ranking, func(lane, round int32) []float64 {
		if lane == 0 {
			return steady(round, -100)
		}
		return block(func(i int) float64 {
			return 1000 + float64(lane)*0.0001 + noise[lane][(int(round)*BulkRankingBlockIterations+i)%len(noise[lane])]
		})
	})
	if ranking.ceilingDrops == 0 {
		t.Fatalf("the ceiling dropped no candidate")
	}
	for round, decided := range decidedRounds[:10] {
		n := int64(round+1) * BulkRankingBlockIterations
		left := int64(len(decided.live) - 1 - len(decided.decision.Leave))
		if slices.Contains(decided.decision.Leave, 0) {
			left++
		}
		if ceiling := bulkRankingCeiling(candidates, 5, n); left > ceiling {
			t.Errorf("round %d: %d candidates live, over the ceiling of %d", round, left, ceiling)
		}
	}
	if got := decidedRounds[0].ceilingDrops; got != 0 {
		t.Errorf("the first look dropped %d candidates by the ceiling, want none", got)
	}
}

// Once only shown rows run, they and the baseline leave together in the first round from the result floor where every
// adjacent pair of shown rows is settled, or at the cap: one pair that stays unsettled holds every row.
func TestBulkRankingFinishesTheShownRowsTogether(t *testing.T) {
	// Row 1 leads row 2 by 5 ± 10 per iteration, settled at 1,000 iterations. Row 3 trails row 2 by 5 ± 20, settled
	// too, or by 2.05 ± 140: a spread measured to the tie margin of 0.2 % of 1,000, 2.0, only past 44,000 iterations,
	// and a gap that only clears past 40,000.
	for _, tc := range []struct {
		name     string
		row3     func(round int32) []float64
		wantLast int
	}{
		{"settled", func(round int32) []float64 { return trailing(round, 5, -1) }, BulkRankingResultFloorIterations/BulkRankingBlockIterations - 1},
		{"too wide to measure to the tie margin by the cap", func(int32) []float64 { return swinging(-2.05, -1, 70) }, BulkRankingMaxIterations/BulkRankingBlockIterations - 1},
	} {
		ranking := newBulkRanking(3, 3, targetOptions)
		decidedRounds := runRanking(t, ranking, func(lane, round int32) []float64 {
			switch lane {
			case 0:
				return steady(round, -100)
			case 1:
				if tc.wantLast > BulkRankingResultFloorIterations/BulkRankingBlockIterations {
					return swinging(40, 1, 10)
				}
				return steady(round, 5)
			case 2:
				if tc.wantLast > BulkRankingResultFloorIterations/BulkRankingBlockIterations {
					return swinging(0, 1, 70)
				}
				return trailing(round, 0, 1)
			}
			return tc.row3(round)
		})
		if last := len(decidedRounds) - 1; last != tc.wantLast || !decidedRounds[last].decision.End || !slices.Equal(decidedRounds[last].decision.Leave, []int32{0, 1, 2, 3}) {
			t.Errorf("%s: the run ended in round %d with %+v, want every lane to leave in round %d", tc.name, last, decidedRounds[last].decision, tc.wantLast)
		}
		for _, lane := range []int32{1, 2, 3} {
			if n := ranking.lanes[lane].sums.N; n != ranking.lanes[0].sums.N {
				t.Errorf("%s: row %d ran %d iterations, the baseline %d", tc.name, lane, n, ranking.lanes[0].sums.N)
			}
		}
	}
}

// Two rows whose paired difference is measured to the precision the run asks for, BulkRankingSettleZ paired standard
// errors within the tie margin, are equal at that precision: the pair ties and the rows leave, with a Target ± or, with
// a count, at the UI's default target, however near half the margin its gap sits. Until it ties, the projection is the
// count its tie is projected at, from the pair's spread. The session decides the same.
func TestBulkRankingTiesAPairWithinThePrecision(t *testing.T) {
	// Row 1 leads row 2 by half the margin, ± 19 margins per iteration.
	const limit = rounds.DefaultTargetErrorPct * 1000 / 100
	const gap, spread = limit / 2, 19 * limit
	values := func(lane, _ int32) []float64 {
		return [][]float64{swinging(-100, 1, 10), swinging(gap, 1, spread/2), swinging(0, -1, spread/2)}[lane]
	}
	tieAt := int32(rounds.WholeBlocks(math.Ceil(math.Pow(BulkRankingSettleZ*spread/limit, 2))))
	if orderAt := math.Pow(BulkRankingSettleZ*spread/gap, 2); tieAt <= BulkRankingResultFloorIterations || float64(tieAt) >= orderAt/2 {
		t.Fatalf("the tie at %d is not past the result floor and well before the order clears at %v, so the values prove little", tieAt, orderAt)
	}
	for _, options := range []*proto.SimOptions{{Iterations: 1000}, {Precision: &proto.SimPrecision{TargetErrorPct: rounds.DefaultTargetErrorPct}}} {
		ranking := newBulkRanking(2, 2, options)
		decidedRounds := runRanking(t, ranking, values)
		if got := int32(len(decidedRounds)) * BulkRankingBlockIterations; got != tieAt {
			t.Errorf("%v: the rows finished at %d iterations, want the tie at %d", options, got, tieAt)
		}
		if pair := ranking.pairs[0]; !pair.tie || pair.ordered {
			t.Errorf("%v: the pair ended %+v, want a tie with its order unclear", options, pair)
		}
		for round, decided := range decidedRounds[:len(decidedRounds)-1] {
			if decided.decision.ProjectedIterations != 3*int64(tieAt) {
				t.Errorf("%v: round %d projects %d, want every lane to the tie, %d", options, round, decided.decision.ProjectedIterations, 3*tieAt)
			}
		}
	}

	request := bulkSimTestRequest(100, 2)
	answers, _ := runSession(t, "tie", request, values)
	matchSessionToRule(t, "tie", answers, runRanking(t, newBulkRanking(2, 2, request.BaseRequest.SimOptions), values))
}

// A field of near-ties ends on the tie margin, far before the cap: the candidates outside the shown rows leave once h(C)
// paired standard errors are within the margin, and the shown rows once BulkRankingSettleZ are. The session decides the
// same, round for round.
func TestBulkRankingEndsAFieldOfNearTiesOnTheTieMargin(t *testing.T) {
	// Eight candidates 0.0001 apart with a paired spread of 19 margins to each shown neighbour and the cutoff, lane 3.
	const limit = rounds.DefaultTargetErrorPct * 1000 / 100
	const spread = 19 * limit
	values := func(lane, _ int32) []float64 {
		if lane == 0 {
			return swinging(-100, 1, 10)
		}
		phase := -1.0
		if lane == 1 || lane == 3 {
			phase = 1
		}
		return swinging(-0.0001*float64(lane), phase, spread/2)
	}
	firstBlockPast := func(z float64) int32 {
		return int32(rounds.WholeBlocks(math.Ceil(math.Pow(z*spread/limit, 2))))
	}
	culledAt, settledAt := firstBlockPast(bulkRankingThreshold(8)), firstBlockPast(BulkRankingSettleZ)
	if culledAt <= BulkRankingResultFloorIterations || settledAt <= culledAt {
		t.Fatalf("the narrow step ends at %d and the rows tie at %d, so the values prove little", culledAt, settledAt)
	}
	for _, target := range []float64{0, rounds.DefaultTargetErrorPct} {
		request := bulkSimTestRequest(100, 8)
		request.TopResults = 3
		if target > 0 {
			request.BaseRequest.SimOptions.Precision = &proto.SimPrecision{TargetErrorPct: target}
		}
		ranking := newBulkRanking(8, 3, request.BaseRequest.SimOptions)
		decidedRounds := runRanking(t, ranking, values)
		if ranking.narrowSnapshot.iterations != culledAt || ranking.tieDrops != 5 || ranking.thresholdDrops != 0 || ranking.ceilingDrops != 0 {
			t.Errorf("target %v: the narrow step ended at %d iterations with %d tie, %d threshold and %d ceiling drops, want %d with every candidate outside the shown rows a tie drop",
				target, ranking.narrowSnapshot.iterations, ranking.tieDrops, ranking.thresholdDrops, ranking.ceilingDrops, culledAt)
		}
		if got := int32(len(decidedRounds)) * BulkRankingBlockIterations; got != settledAt || got >= ranking.maxIterations/10 {
			t.Errorf("target %v: the rows finished at %d iterations, want the tie at %d, far before the cap of %d", target, got, settledAt, ranking.maxIterations)
		}
		for _, pair := range ranking.pairs {
			if !pair.tie || pair.ordered {
				t.Errorf("target %v: pair %d-%d ended %+v, want a tie with its order unclear", target, pair.upper, pair.lower, pair)
			}
		}

		answers, _ := runSession(t, fmt.Sprintf("near-ties %v", target), request, values)
		matchSessionToRule(t, fmt.Sprintf("target %v", target), answers, decidedRounds)
	}
}

// A row shares the tie group of the group's first row while their order is not clear, however far its gap is past Z95
// paired standard errors: a tied row trails the row above by 0.8 ± 10 per iteration, which at the result floor is 2.5
// paired standard errors, inside 3.0 with its difference measured to the margin of 1.0. Two such ties in a row trail
// the first row by 1.6 ± 14.1, 3.6 paired standard errors, so the third row leads the next group. Two rows with the
// same values tie. The rule's result and the session's carry the same groups.
func TestBulkRankingResultGroupsTheRowsTiedWithEachGroupsFirstRow(t *testing.T) {
	baseline := swinging(-100, 1, 10)
	// Two patterns of ±1 with no correlation over a block, so a difference that carries both spreads by √2 of either.
	x := func(i int) float64 { return float64(1 - 2*(i%2)) }
	y := func(i int) float64 { return float64(1 - 2*(i/2%2)) }
	chain := [][]float64{
		baseline,
		block(func(i int) float64 { return 1001.6 + 10*x(i) }),
		block(func(int) float64 { return 1000.8 }),
		block(func(i int) float64 { return 1000 - 10*y(i) }),
		block(func(i int) float64 { return 999.2 - 10*y(i) + 10*x(i) }),
		block(func(int) float64 { return 970 }),
	}
	for _, tc := range []struct {
		name   string
		lanes  [][]float64
		groups []int32
	}{
		{"tied past Z95", [][]float64{baseline, swinging(0.8, 1, 5), swinging(0, -1, 5)}, []int32{1, 1}},
		{"clear", [][]float64{baseline, swinging(5, 1, 5), swinging(0, -1, 5)}, []int32{1, 2}},
		{"tied below the first row", [][]float64{baseline, swinging(20, 1, 5), swinging(0.8, 1, 5), swinging(0, -1, 5)}, []int32{1, 2, 2}},
		{"the same values", [][]float64{baseline, swinging(5, 1, 5), swinging(5, 1, 5), swinging(0, -1, 5)}, []int32{1, 1, 2}},
		{"a chain of ties", chain, []int32{1, 1, 2, 2, 3}},
	} {
		values := func(lane, _ int32) []float64 { return tc.lanes[lane] }
		candidates := len(tc.lanes) - 1
		request := bulkSimTestRequest(100, candidates)
		ranking := newBulkRanking(int32(candidates), candidates, request.BaseRequest.SimOptions)
		runRanking(t, ranking, values)
		want := bulkRankingResult(ranking, GetBulkSimBaselineGear(request), bulkSimCandidates(request), 101, 1)
		_, got := runSession(t, tc.name, request, values)
		for source, result := range map[string]*proto.BulkSimResult{"rule": want, "session": got} {
			if len(result.TopResults) != len(tc.groups) {
				t.Fatalf("%s, %s: %d rows, want %d", tc.name, source, len(result.TopResults), len(tc.groups))
			}
			for i, row := range result.TopResults {
				if row.TieGroup != tc.groups[i] {
					t.Errorf("%s, %s: row %d in tie group %d, want %d", tc.name, source, i, row.TieGroup, tc.groups[i])
				}
				if i == 0 || tc.groups[i] != tc.groups[i-1] {
					continue
				}
				above := result.TopResults[i-1]
				paired := pairedError(ranking.paired(above.CandidateIndex+1, row.CandidateIndex+1))
				if paired == 0 {
					continue
				}
				gap := above.DpsMetrics.Avg - row.DpsMetrics.Avg
				if z := gap / paired; z <= rounds.Z95 || z >= BulkRankingSettleZ {
					t.Errorf("%s, %s: the gap is %v paired standard errors, want it between Z95 and the settle z", tc.name, source, z)
				}
			}
		}
	}
}

// Shown rows that share most of their noise rank by mean over the same iterations, so the order the rule settled is the
// order they are shown in, whatever the noise of a row's own mean.
func TestBulkRankingShowsTheRowsInTheirSettledOrder(t *testing.T) {
	const runs = 100
	offsets := []float64{-10, 0.8, 0, -0.8}
	for seed := range uint64(runs) {
		rng := rand.New(rand.NewPCG(seed, 99))
		shared := make([]float64, BulkRankingMaxIterations)
		own := make([][]float64, len(offsets))
		for i := range shared {
			shared[i] = 1000 + 50*rng.NormFloat64()
		}
		for lane := range own {
			own[lane] = make([]float64, BulkRankingMaxIterations)
			for i := range own[lane] {
				own[lane][i] = 5 * rng.NormFloat64()
			}
		}
		ranking := newBulkRanking(3, 3, targetOptions)
		runRanking(t, ranking, func(lane, round int32) []float64 {
			return block(func(i int) float64 {
				j := int(round)*BulkRankingBlockIterations + i
				return shared[j] + offsets[lane] + own[lane][j]
			})
		})
		rows := ranking.results()
		for i := 1; i < len(rows); i++ {
			d := ranking.paired(rows[i-1], rows[i])
			if ranking.lanes[rows[i]].sums.N != ranking.lanes[rows[i-1]].sums.N || d.Mean() <= 0 {
				t.Fatalf("seed %d: row %d shows above row %d, which leads it by %v over the iterations both ran", seed, rows[i-1], rows[i], d.Mean())
			}
			if pair := ranking.pairs[i-1]; ranking.iterations < ranking.maxIterations && !pair.settled() {
				t.Fatalf("seed %d: rows %d and %d left with their order neither clear nor tied", seed, rows[i-1], rows[i])
			}
		}
	}
}

// The step is Narrow while a candidate outside the shown rows runs, Sort after.
func TestBulkRankingReportsTheNarrowStepUntilOnlyShownRowsRun(t *testing.T) {
	gaps := map[int32]float64{2: 2, 3: 0.3}
	ranking := newBulkRanking(3, 1, targetOptions)
	decidedRounds := runRanking(t, ranking, func(lane, round int32) []float64 {
		switch lane {
		case 0:
			return steady(round, -100)
		case 1:
			return steady(round, 0)
		}
		return trailing(round, gaps[lane], 1)
	})
	ended := max(leftIn(decidedRounds, 2), leftIn(decidedRounds, 3))
	for round, decided := range decidedRounds {
		want := proto.BulkRankingStep_BulkRankingStepNarrow
		if round >= ended {
			want = proto.BulkRankingStep_BulkRankingStepSort
		}
		if decided.step != want {
			t.Fatalf("round %d reports %v, want %v", round, decided.step, want)
		}
	}
	if ranking.narrowSnapshot.iterations != int32(ended+1)*BulkRankingBlockIterations {
		t.Errorf("the narrow step ended at %d iterations, want %d", ranking.narrowSnapshot.iterations, (ended+1)*BulkRankingBlockIterations)
	}
}

// At the cap every live lane leaves and the run ends, the shown rows as they stand.
func TestBulkRankingEndsEveryLaneAtTheCap(t *testing.T) {
	ranking := newBulkRanking(2, 2, targetOptions)
	decidedRounds := runRanking(t, ranking, func(lane, round int32) []float64 {
		if lane == 0 {
			return steady(round, -100)
		}
		// A gap of 2.05 ± 140: measured to the tie margin only past 44,000 iterations, and clear only past 40,000.
		return swinging(-2.05*float64(lane-1), float64(3-2*lane), 70)
	})
	last := decidedRounds[len(decidedRounds)-1]
	if !last.decision.End || !slices.Equal(last.decision.Leave, []int32{0, 1, 2}) {
		t.Fatalf("the last round decided %+v, want every lane to leave and the run to end", last.decision)
	}
	if got := int32(len(decidedRounds)) * BulkRankingBlockIterations; got != ranking.maxIterations {
		t.Errorf("the run ended at %d iterations, want the cap %d", got, ranking.maxIterations)
	}
	if got := ranking.results(); len(got) != 2 {
		t.Errorf("rows %v, want both candidates", got)
	}
}

// With no candidate the baseline runs alone to the single sim's rule: a Target ± from the result floor, a count when
// the request sets one.
func TestBulkRankingRunsALoneBaselineToTheSingleSimsRule(t *testing.T) {
	for _, tc := range []struct {
		options *proto.SimOptions
		want    int32
	}{{targetOptions, BulkRankingResultFloorIterations}, {&proto.SimOptions{Iterations: 2450}, 2500}} {
		ranking := newBulkRanking(0, 0, tc.options)
		decidedRounds := runRanking(t, ranking, func(_, round int32) []float64 { return steady(round, 0) })
		if got := int32(len(decidedRounds)) * BulkRankingBlockIterations; got != tc.want {
			t.Errorf("%v: the baseline ran %d iterations, want %d", tc.options, got, tc.want)
		}
		if got := decidedRounds[0].decision.ProjectedIterations; got != int64(tc.want) {
			t.Errorf("%v: the first projection is %d, want %d", tc.options, got, tc.want)
		}
	}
}

// Values around 1000 + offset that swing `amplitude` either way on alternate iterations, with no drift from round to
// round, so a lane's ± falls as the single sim's does with the iterations alone.
func swinging(offset, phase, amplitude float64) []float64 {
	return block(func(i int) float64 {
		swing := amplitude * phase
		if i%2 == 1 {
			swing = -swing
		}
		return 1000 + offset + swing
	})
}

// With a Target ± both steps carry the widest ± of the shown rows and the baseline with its target, narrowing to the
// result's. A run with a count carries neither.
func TestBulkRankingCarriesTheWidestErrorInBothSteps(t *testing.T) {
	values := func(lane, _ int32) []float64 {
		// Lane 3 trails lane 1 by 1 ± 20 and leaves on the tie margin from the result floor. Lane 2 trails by 55 and leaves
		// at once.
		return [][]float64{swinging(-100, 1, 10), swinging(5, 1, 10), swinging(-50, 1, 10), swinging(4, -1, 10)}[lane]
	}
	const target = 0.03
	request := bulkSimTestRequest(100, 3)
	for _, options := range []*proto.SimOptions{{Precision: &proto.SimPrecision{TargetErrorPct: target}}, {Iterations: 2000}} {
		ranking := newBulkRanking(3, 1, options)
		if got := ranking.finish.targetErrorPct; got != options.GetPrecision().GetTargetErrorPct() {
			t.Fatalf("%v: target %v, want the request's", options, got)
		}
		decidedRounds := runRanking(t, ranking, values)
		last := len(decidedRounds) - 1
		narrowRounds, previous := 0, math.Inf(1)
		for round, decided := range decidedRounds {
			if decided.step == proto.BulkRankingStep_BulkRankingStepNarrow {
				narrowRounds++
			}
			if options.Precision == nil {
				if decided.errorPct != 0 {
					t.Fatalf("%v, round %d in step %v: ± %v, want none", options, round, decided.step, decided.errorPct)
				}
				continue
			}
			if decided.errorPct <= 0 || decided.errorPct > previous || (round < last && (round+1)*BulkRankingBlockIterations >= BulkRankingResultFloorIterations && decided.errorPct <= target) {
				t.Fatalf("%v, round %d: ± %v after %v, want one that narrows and stays over the target %v until the end", options, round, decided.errorPct, previous, target)
			}
			previous = decided.errorPct
		}
		if narrowRounds == 0 {
			t.Fatalf("%v: no round in the narrow step, so the check above proves little", options)
		}
		if options.Precision == nil {
			continue
		}
		result := bulkRankingResult(ranking, GetBulkSimBaselineGear(request), bulkSimCandidates(request), 101, 1)
		if observed := result.StepMetrics[len(result.StepMetrics)-1].ObservedErrorPct; decidedRounds[last].errorPct != observed {
			t.Errorf("%v: the run ends at ± %v, the result's widest ± is %v", options, decidedRounds[last].errorPct, observed)
		}
	}
}

// Settled rows go on with the baseline until every one of them meets the request's Target ±, and leave in the first
// round that holds it. A request with a count runs them to it. While a pair is unsettled the projection is every lane
// to the count its difference is measured to the tie margin at, (3 · 20 / 0.3)², the cap here.
func TestBulkRankingFinishesTheShownRowsAtTheSingleSimsPrecision(t *testing.T) {
	values := func(lane, _ int32) []float64 {
		return [][]float64{swinging(-100, 1, 10), swinging(5, 1, 10), swinging(0, -1, 10)}[lane]
	}
	const target = 0.03
	ranking := newBulkRanking(2, 2, &proto.SimOptions{Precision: &proto.SimPrecision{TargetErrorPct: target}})
	decidedRounds := runRanking(t, ranking, values)
	end := int32(len(decidedRounds)) * BulkRankingBlockIterations
	// The first round from the result floor where every lane's own ± is within the target, by the single sim's sums.
	want := int32(0)
	for n := int32(BulkRankingResultFloorIterations); want == 0; n += BulkRankingBlockIterations {
		met := true
		for lane := range int32(3) {
			var sums rounds.Sums
			for round := range n / BulkRankingBlockIterations {
				for _, value := range values(lane, round) {
					sums.Add(value)
				}
			}
			met = met && rounds.ErrorPct(sums) <= target
		}
		if met {
			want = n
		}
	}
	if want <= BulkRankingResultFloorIterations || end != want {
		t.Fatalf("the rows finished at %d iterations, want %d, past the result floor", end, want)
	}
	if got := decidedRounds[0].decision.ProjectedIterations; got != 3*int64(ranking.maxIterations) {
		t.Errorf("the projection while the rows are unsettled is %d, want every lane to the pair's tie, the cap, %d", got, 3*ranking.maxIterations)
	}
	if got := decidedRounds[len(decidedRounds)-2].decision.ProjectedIterations; got >= 3*int64(ranking.maxIterations) || got < ranking.spent-3*BulkRankingBlockIterations {
		t.Errorf("the projection once the rows settled is %d, want the single sim's, under the cap", got)
	}

	counted := newBulkRanking(2, 2, &proto.SimOptions{Iterations: 3333})
	if got := int32(len(runRanking(t, counted, values))) * BulkRankingBlockIterations; got != 3400 {
		t.Errorf("with a count of 3,333 the rows finished at %d iterations, want 3,400", got)
	}
}

// Lane 1 leads the cutoff, lane 2, by 20 in every iteration, and lane 4 trails it by 50 and leaves at once. Lane 3
// trails it by 0.05 ± 84 per iteration, which keeps it live past BulkRankingTopResultIterations, until h(C) paired
// standard errors are within the tie margin.
func lingeringValues(lane, _ int32) []float64 {
	return [][]float64{swinging(-100, 1, 10), swinging(20, 1, 10), swinging(0, 1, 10), swinging(-0.05, -1, 74), swinging(-50, 1, 10)}[lane]
}

// From the result floor the narrow step forecasts from the values: a candidate that lingers near the cutoff past
// BulkRankingTopResultIterations is expected to leave about where it does, so every forecast names the run's end, never
// below it by more than a block of each lane and never more than 10 % above it, and none passes the cap. The candidate
// leaves on the tie margin, and the rows end with it.
func TestBulkRankingForecastsTheNarrowStepFromTheValues(t *testing.T) {
	ranking := newBulkRanking(4, 2, targetOptions)
	decidedRounds := runRanking(t, ranking, lingeringValues)

	leaves := leftIn(decidedRounds, 3)
	if (leaves+1)*BulkRankingBlockIterations <= BulkRankingTopResultIterations {
		t.Fatalf("lane 3 leaves at %d iterations, not past %d, so the values prove little", (leaves+1)*BulkRankingBlockIterations, BulkRankingTopResultIterations)
	}
	if leftIn(decidedRounds, 4) != 0 || ranking.tieDrops != 1 || len(decidedRounds) != leaves+1 || !decidedRounds[leaves].decision.End {
		t.Fatalf("lane 4 left in round %d, lane 3 in round %d with %d tie drops, and the run ended after %d rounds, want lane 4 in round 0 and lane 3 as a tie drop with the run ending in its round",
			leftIn(decidedRounds, 4), leaves, ranking.tieDrops, len(decidedRounds))
	}

	spent := int64(0)
	for round, decided := range decidedRounds[:leaves] {
		spent += int64(len(decided.live)) * BulkRankingBlockIterations
		n := int64(round+1) * BulkRankingBlockIterations
		live := int64(len(decided.live) - len(decided.decision.Leave))
		projected := decided.decision.ProjectedIterations
		if projected > spent+live*(int64(ranking.maxIterations)-n) {
			t.Errorf("round %d forecasts %d iterations, past every live lane at the cap", round, projected)
		}
		if n >= BulkRankingResultFloorIterations && (projected < ranking.spent-live*BulkRankingBlockIterations || float64(projected) > 1.1*float64(ranking.spent)) {
			t.Errorf("round %d forecasts %d iterations, want the run's end, %d, from a block of each live lane below it to 10 %% above it", round, projected, ranking.spent)
		}
	}
}

// With a Target ±, the order's counts are 0 while a shown row or the baseline is above it and before the result floor.
// Once they meet it from the floor on, the counts are the adjacent pairs of shown rows settled, over those pairs plus
// one for each candidate still live outside them, so they read all of them only as the run ends, at the cap in the
// narrow step too. A run with a count carries none.
func TestBulkRankingCountsTheOrderOnceTheRowsMeetTheTarget(t *testing.T) {
	// Lane 3 trails the cutoff by 0.05 ± 150, too wide to leave on the tie margin by the cap.
	toTheCap := func(lane, round int32) []float64 {
		if lane == 3 {
			return swinging(-0.05, -1, 140)
		}
		return lingeringValues(lane, round)
	}
	for name, values := range map[string]rankingValues{"lingering": lingeringValues, "to the cap": toTheCap} {
		ranking := newBulkRanking(4, 2, targetOptions)
		target := ranking.finish.targetErrorPct
		decidedRounds := runRanking(t, ranking, values)
		if decidedRounds[0].errorPct <= target || len(decidedRounds) < 3 {
			t.Fatalf("%s: the rows meet the target from the first round, or the run ends by the third, so the values prove little", name)
		}
		last := len(decidedRounds) - 1
		wantCap := name == "to the cap"
		if atCap, narrowing := int32(len(decidedRounds))*BulkRankingBlockIterations == ranking.maxIterations, decidedRounds[last].step == proto.BulkRankingStep_BulkRankingStepNarrow; atCap != wantCap || narrowing != wantCap {
			t.Fatalf("%s: the run ended at %d iterations in step %v, want the cap in the narrow step only for the values that reach it", name, len(decidedRounds)*BulkRankingBlockIterations, decidedRounds[last].step)
		}
		for round, decided := range decidedRounds {
			settled, total := int32(1), int32(2)
			switch {
			case decided.errorPct > target || (round+1)*BulkRankingBlockIterations < BulkRankingResultFloorIterations:
				settled, total = 0, 0
			case round == last:
				total = 1
			}
			if decided.settledPairs != settled || decided.totalPairs != total {
				t.Errorf("%s, round %d at ± %v: %d of %d pairs settled, want %d of %d", name, round, decided.errorPct, decided.settledPairs, decided.totalPairs, settled, total)
			}
		}
	}

	for round, decided := range runRanking(t, newBulkRanking(4, 2, &proto.SimOptions{Iterations: 1000}), lingeringValues) {
		if decided.settledPairs != 0 || decided.totalPairs != 0 {
			t.Fatalf("with a count, round %d counts %d of %d pairs settled, want neither", round, decided.settledPairs, decided.totalPairs)
		}
	}
}

// With rank_to_baseline each candidate leaves on its own pair with the baseline. Lane 1, a constant 5 above it, leaves
// at the result floor. Lane 2, 1.0 ± 38 above it, leaves once that pair ties past the floor. Lane 3, 2.05 ± 140 below
// it, neither ties nor clears by the cap and leaves at the cap with the baseline. The order's counts take each
// candidate whose pair settled, lane 3 never, and every projection counts each live candidate to the round it leaves
// in and the baseline to the cap.
func TestBulkRankingRankToBaselineLeavesEachCandidateOnItsPair(t *testing.T) {
	values := func(lane, _ int32) []float64 {
		return [][]float64{swinging(0, -1, 19), swinging(5, -1, 19), swinging(1, 1, 19), swinging(-2.05, 1, 121)}[lane]
	}
	ranking := newBulkRanking(3, 3, targetOptions)
	ranking.toBaseline = true
	decidedRounds := runRanking(t, ranking, values)

	tieAt := int32(rounds.WholeBlocks(math.Ceil(math.Pow(BulkRankingSettleZ*38/2.0, 2))))
	if tieAt <= BulkRankingResultFloorIterations {
		t.Fatalf("lane 2 ties at %d, not past the result floor, so the values prove little", tieAt)
	}
	leaves := map[int32]int32{0: ranking.maxIterations, 1: BulkRankingResultFloorIterations, 2: tieAt, 3: ranking.maxIterations}
	for lane, want := range leaves {
		if got := int32(leftIn(decidedRounds, lane)+1) * BulkRankingBlockIterations; got != want || ranking.lanes[lane].sums.N != want {
			t.Errorf("lane %d left at %d iterations with %d values, want %d", lane, got, ranking.lanes[lane].sums.N, want)
		}
	}
	if last := decidedRounds[len(decidedRounds)-1]; !last.decision.End || last.settledPairs != 2 || last.totalPairs != 3 {
		t.Errorf("the cap round decided %+v with %d of %d pairs settled, want the end with lane 3 unsettled", last.decision, last.settledPairs, last.totalPairs)
	}

	spent := int64(0)
	for round, decided := range decidedRounds {
		spent += int64(len(decided.live)) * BulkRankingBlockIterations
		n := int32(round+1) * BulkRankingBlockIterations
		want := spent
		if !decided.decision.End {
			want += int64(ranking.maxIterations - n)
			for lane := int32(1); lane <= 3; lane++ {
				want += int64(max(0, leaves[lane]-n))
			}
		}
		if decided.decision.ProjectedIterations != want {
			t.Errorf("round %d projects %d, want every live lane to the round it leaves in, %d", round, decided.decision.ProjectedIterations, want)
		}
		settled := int32(0)
		for lane := int32(1); lane <= 2; lane++ {
			if n >= leaves[lane] {
				settled++
			}
		}
		if n < BulkRankingResultFloorIterations {
			settled = 0
		}
		if decided.settledPairs != settled {
			t.Errorf("round %d counts %d pairs settled, want %d", round, decided.settledPairs, settled)
		}
	}
}

var lowerFirstMetrics = []proto.PrecisionMetric{proto.PrecisionMetric_PrecisionMetricDtps, proto.PrecisionMetric_PrecisionMetricTmi}

func metricRankingRequest(metric proto.PrecisionMetric, toBaseline bool) *proto.BulkSimRequest {
	return &proto.BulkSimRequest{BaseRequest: &proto.RaidSimRequest{SimOptions: targetOptions}, RankingMetric: metric, RankToBaseline: toBaseline}
}

// With DTPS or TMI the lowest mean ranks first. A candidate above the cutoff by more than h(C) paired standard errors
// leaves at the first look, one within it stays, and the shown row keeps its mean and its paired difference to the
// baseline in the metric's unit, negative for the lower row.
func TestBulkRankingRanksALowerFirstMetricByTheLowestMean(t *testing.T) {
	h := bulkRankingThreshold(3)
	// At 100 iterations the paired standard error is 10 / sqrt(100) = 1, so a gap of h(C) sits on the threshold.
	gaps := map[int32]float64{2: h + 0.01, 3: h - 0.01}
	for _, metric := range lowerFirstMetrics {
		ranking := newRequestRanking(metricRankingRequest(metric, false), 3, 1)
		decidedRounds := runRanking(t, ranking, func(lane, round int32) []float64 {
			switch lane {
			case 0:
				return steady(round, 100)
			case 1:
				return steady(round, 0)
			}
			return trailing(round, -gaps[lane], 1)
		})
		if got := leftIn(decidedRounds, 2); got != 0 {
			t.Errorf("%v: the candidate past the threshold left in round %d, want 0", metric, got)
		}
		if got := leftIn(decidedRounds, 3); got == 0 {
			t.Errorf("%v: the candidate within the threshold left at the first look", metric)
		}
		if got := ranking.results(); !slices.Equal(got, []int32{1}) {
			t.Fatalf("%v: rows %v, want the lowest mean, lane 1", metric, got)
		}
		result := bulkRankingResult(ranking, nil, make([]BulkSimCandidate, 3), 1, 1)
		row := result.TopResults[0]
		if row.PairedDiffToBaseline != -100 || row.DpsMetrics.Avg <= 0 || row.DpsMetrics.Avg >= result.Baseline.DpsMetrics.Avg {
			t.Errorf("%v: the row's mean %v against the baseline's %v with a paired difference of %v, want its own lower mean and -100",
				metric, row.DpsMetrics.Avg, result.Baseline.DpsMetrics.Avg, row.PairedDiffToBaseline)
		}
	}
}

// With rank_to_baseline and DTPS or TMI the rows rank lowest mean first, each with its paired difference to the baseline
// in the metric's unit.
func TestBulkRankingRankToBaselineRanksALowerFirstMetricByTheLowestMean(t *testing.T) {
	offsets := []float64{0, 5, -5, -1}
	candidates := []BulkSimCandidate{{Index: 0}, {Index: 1}, {Index: 2}}
	for _, metric := range lowerFirstMetrics {
		ranking := newRequestRanking(metricRankingRequest(metric, true), 3, 3)
		runRanking(t, ranking, func(lane, round int32) []float64 { return steady(round, offsets[lane]) })
		var indices []int32
		var diffs []float64
		for _, row := range bulkRankingResult(ranking, nil, candidates, 1, 1).TopResults {
			indices, diffs = append(indices, row.CandidateIndex), append(diffs, row.PairedDiffToBaseline)
		}
		if !slices.Equal(indices, []int32{1, 2, 0}) || !slices.Equal(diffs, []float64{-5, -1, 5}) {
			t.Errorf("%v: rows %v with paired differences %v, want [1 2 0] with [-5 -1 5]", metric, indices, diffs)
		}
	}
}

// With DTPS or TMI a candidate a little above the cutoff, within h(C) paired standard errors of it and unable to beat
// it by more than the tie margin, leaves as a tie drop at the result floor, and leaveAt expects it to leave before the
// cap. Both read how far the cutoff leads it, which the raw paired difference reads the other way round.
func TestBulkRankingLowerFirstMetricLeavesOnTheCutoffsLead(t *testing.T) {
	const gap, spread = 3.0, 45.0
	for _, metric := range lowerFirstMetrics {
		ranking := newRequestRanking(metricRankingRequest(metric, false), 2, 1)
		for range BulkRankingResultFloorIterations / BulkRankingBlockIterations {
			ranking.fold(0, swinging(0, 1, 0))
			ranking.fold(1, swinging(0, 1, 0))
			ranking.fold(2, swinging(gap, 1, spread))
		}
		ranking.iterations = BulkRankingResultFloorIterations
		ranking.topLanes = []int32{1}
		reach := ranking.threshold * pairedError(ranking.paired(1, 2))
		margin, _ := ranking.tieMargin(1, 2)
		if gap >= reach || reach-gap > margin || reach+gap <= margin || gap < margin {
			t.Fatalf("%v: h(C) paired standard errors of %v against a gap of %v and a tie margin of %v prove little", metric, reach, gap, margin)
		}
		if at := ranking.leaveAt(2, 0); at >= int64(ranking.maxIterations) {
			t.Errorf("%v: the candidate is expected to leave at %d iterations, want before the cap of %d", metric, at, ranking.maxIterations)
		}
		if dropped := ranking.cull([]int32{2}, ranking.iterations); !slices.Equal(dropped, []int32{2}) || ranking.tieDrops != 1 {
			t.Errorf("%v: dropped %v with %d tie drops, want lane 2 as one tie drop", metric, dropped, ranking.tieDrops)
		}
	}
}

// The ranking reads the raid's DPS, or the first player's HPS, TPS, DTPS or TMI as the request names, and with TPS ranks
// the highest threat first whatever the DPS.
func TestBulkRankingReadsTheRankedMetric(t *testing.T) {
	tpsOffsets := []float64{0, 3, 1, 2}
	laneResult := func(lane, round int32) *proto.RaidSimResult {
		tps := tpsOffsets[lane]
		values := func(offset float64) *proto.DistributionMetrics {
			return &proto.DistributionMetrics{AllValues: steady(round, offset)}
		}
		return &proto.RaidSimResult{RaidMetrics: &proto.RaidMetrics{
			Dps: values(-tps),
			Parties: []*proto.PartyMetrics{{Players: []*proto.UnitMetrics{{
				Dps: values(50 - tps), Hps: values(10), Threat: values(tps), Dtps: values(20), Tmi: values(30),
			}}}},
		}}
	}
	for metric, offset := range map[proto.PrecisionMetric]float64{
		proto.PrecisionMetric_PrecisionMetricDps:  -3,
		proto.PrecisionMetric_PrecisionMetricHps:  10,
		proto.PrecisionMetric_PrecisionMetricTps:  3,
		proto.PrecisionMetric_PrecisionMetricDtps: 20,
		proto.PrecisionMetric_PrecisionMetricTmi:  30,
	} {
		ranking := newRequestRanking(metricRankingRequest(metric, false), 3, 3)
		if got, want := ranking.Extract(1, laneResult(1, 0))[rounds.MetricIndex(metric)], steady(0, offset); !slices.Equal(got, want) {
			t.Errorf("%v: read %v, want %v", metric, got[:2], want[:2])
		}
	}

	ranking := newRequestRanking(metricRankingRequest(proto.PrecisionMetric_PrecisionMetricTps, false), 3, 3)
	runRankingBlocks(t, ranking, func(lane, round int32) rounds.MetricValues { return ranking.Extract(lane, laneResult(lane, round)) })
	if got, want := ranking.results(), []int32{1, 3, 2}; !slices.Equal(got, want) {
		t.Errorf("rows %v, want %v, the highest threat first", got, want)
	}
}

// Every row and the baseline carry the four metrics the run does not rank on, each with its own mean, spread, paired
// difference and paired error over the row's iterations, whichever metric ranks. The values are metricBlock's multiples of
// the ranked ones, so each number is the same multiple of the row's own.
func TestBulkRankingResultCarriesTheOtherMetrics(t *testing.T) {
	for _, toBaseline := range []bool{false, true} {
		for metric := proto.PrecisionMetric_PrecisionMetricDps; metric <= proto.PrecisionMetric_PrecisionMetricTmi; metric++ {
			request := sessionTestRequest()
			request.RankingMetric, request.RankToBaseline = metric, toBaseline
			candidates := bulkSimCandidates(request)
			ranking := newRequestRanking(request, len(candidates), bulkSimTopResults(request, len(candidates)))
			runRanking(t, ranking, sessionTestValues())
			result := bulkRankingResult(ranking, GetBulkSimBaselineGear(request), candidates, 101, 4)
			for i, row := range append([]*proto.BulkGearResult{result.Baseline}, result.TopResults...) {
				if len(row.OtherMetrics) != 4 {
					t.Fatalf("%v, row %d: %d other metrics, want 4", metric, i, len(row.OtherMetrics))
				}
				for _, other := range row.OtherMetrics {
					scale := metricScales[rounds.MetricIndex(other.Metric)]
					want := &proto.BulkMetricResult{
						Metric: other.Metric,
						Distribution: &proto.DistributionMetrics{
							Avg:            scale * row.DpsMetrics.Avg,
							Stdev:          scale * row.DpsMetrics.Stdev,
							AggregatorData: &proto.AggregatorData{N: row.DpsMetrics.AggregatorData.N, SumSq: scale * scale * row.DpsMetrics.AggregatorData.SumSq},
						},
						PairedErrorToBaseline: scale * row.PairedErrorToBaseline,
						PairedDiffToBaseline:  scale * row.PairedDiffToBaseline,
					}
					if other.Metric == metric || !googleProto.Equal(other, want) {
						t.Errorf("ranked on %v, row %d: %v, want %v", metric, i, other, want)
					}
				}
			}
		}
	}
}

// The chance that a seeded Gaussian walk, one standard normal draw per look, crosses a boundary of `z` standard errors
// at any look from `first` to `last`, by its largest standardized sum, one-sided and two-sided.
func walkCrossingRates(walks int, first, last int, bounds []float64) (oneSided, twoSided []int) {
	rng := rand.New(rand.NewPCG(2026, 1130))
	oneSided, twoSided = make([]int, len(bounds)), make([]int, len(bounds))
	for range walks {
		var sum, highest, widest float64
		for look := 1; look <= last; look++ {
			sum += rng.NormFloat64()
			if look < first {
				continue
			}
			z := sum / math.Sqrt(float64(look))
			highest = max(highest, z)
			widest = max(widest, math.Abs(z))
		}
		for i, bound := range bounds {
			if highest > bound {
				oneSided[i]++
			}
			if widest > bound {
				twoSided[i]++
			}
		}
	}
	return oneSided, twoSided
}

// Watched after every block from the first look to BulkRankingMaxIterations, h(C) drops a candidate against a rival that
// is no better at most α(C) = 2·(1 − Φ(m(C))) of the time.
func TestBulkRankingLookGuardHoldsTheCullErrorOverEveryLook(t *testing.T) {
	const walks = 200000
	sizes := []int32{10, 100, 1000}
	bounds := make([]float64, len(sizes))
	for i, size := range sizes {
		bounds[i] = bulkRankingThreshold(size)
	}
	looks := BulkRankingMaxIterations / BulkRankingBlockIterations
	crossed, _ := walkCrossingRates(walks, BulkRankingMinCompareIterations/BulkRankingBlockIterations, looks, bounds)
	for i, size := range sizes {
		m := bounds[i] - BulkRankingLookGuard
		alpha := math.Erfc(m / math.Sqrt2)
		rate := float64(crossed[i]) / walks
		t.Logf("C %d: h %.6f, crossing rate %.5f, allowed %.5f", size, bounds[i], rate, alpha)
		if rate > alpha {
			t.Errorf("C %d: h %.6f is crossed in %.5f of walks, over the %.5f allowed", size, bounds[i], rate, alpha)
		}
	}
}

// Watched after every block from the result floor to BulkRankingMaxIterations, a pair of shown rows with no true gap is
// called settled at most 5 % of the time.
func TestBulkRankingSettleZHoldsTheOrderErrorOverEveryLook(t *testing.T) {
	const walks = 200000
	_, crossed := walkCrossingRates(walks, BulkRankingResultFloorIterations/BulkRankingBlockIterations, BulkRankingMaxIterations/BulkRankingBlockIterations, []float64{BulkRankingSettleZ})
	rate := float64(crossed[0]) / walks
	t.Logf("settle z %.2f: two-sided crossing rate %.5f", BulkRankingSettleZ, rate)
	if rate > 0.05 {
		t.Errorf("a settle z of %.2f is crossed in %.5f of walks, over 0.05", BulkRankingSettleZ, rate)
	}
}
