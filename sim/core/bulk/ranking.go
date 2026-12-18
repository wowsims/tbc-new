package bulk

import (
	"cmp"
	"math"
	"slices"
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/rounds"
)

// The ranking's walk tests (ranking_test.go) hold BulkRankingLookGuard and BulkRankingSettleZ to their stated error rates at
// these block and look sizes.
const (
	BulkRankingBlockIterations       = rounds.BlockIterations
	BulkRankingMinCompareIterations  = 100                    // The first look.
	BulkRankingResultFloorIterations = rounds.FloorIterations // No shown row and no baseline stops before this, except at the cap.
	BulkRankingMaxIterations         = 40000                  // The cap per lane.
	BulkRankingTopResultIterations   = 10000                  // What the estimate counts per shown row, a typical stop, and the horizon the narrow step projects to before the result floor.
	BulkRankingLookGuard             = 0.9                    // Standard errors added to the cull multiplier, for the look after every block.
	BulkRankingSettleZ               = 3.0                    // Two shown rows are in settled order past this many paired standard errors.
	BulkRankingMaxValues             = 16000000               // The values the shown rows and the baseline may hold, through the cap; past 16,000 lanes the result floor holds the cap above it.
)

type rankingLaneState int8

const (
	rankingLaneLive rankingLaneState = iota
	rankingLaneDropped
	rankingLaneFinished
)

type rankingLane struct {
	blocks [][]float64 // Per-iteration raid DPS by block, kept while the lane runs or is shown.
	sums   rounds.Sums // Over every value, in iteration order.
	state  rankingLaneState
}

// Batch's rule. Lane 0 is the baseline and lanes 1..C the candidates, all at the same seeds, and each round folds one
// block of every live lane. The tie margin, the precision the run asks for, is the smallest difference the rule tells
// apart. After the first look a candidate that cannot reach the shown rows leaves, at a threshold that pays for the look
// after every block, and from the result floor one that cannot beat them by more than the tie margin leaves too. The
// live field is held under a ceiling. Once only shown rows run, they and the baseline run on together until every
// adjacent pair of them is in settled order or has its difference measured to the tie margin, and every one of them
// meets the single sim's precision, so every shown row ends at the same count and ranks by mean over the same
// iterations. Every decision reads the values alone, so the rule decides the same on any worker count and platform.
type bulkRanking struct {
	candidateCount                 int32
	topResults                     int
	threshold                      float64 // h(C), in paired standard errors.
	maxIterations                  int32   // Per lane.
	finish                         rankingFinish
	lanes                          []rankingLane
	iterations                     int32 // Every live lane's.
	spent                          int64 // Every decided block's iterations.
	storedValues, peakStoredValues int64 // Values kept.
	narrowDone                     bool  // No candidate outside the shown rows is live, so the shown rows are final.
	topLanes                       []int32
	step                           proto.BulkRankingStep
	thresholdDrops                 int32
	tieDrops                       int32
	duplicateDrops                 int32
	ceilingDrops                   int32
	settledAt                      int32              // The count at the first round from the result floor where the shown order was settled.
	pairs                          []rankingPair      // The shown rows' adjacent pairs as the last round left them.
	narrowSnapshot                 narrowStepSnapshot // At the round the narrow step ended, when there was one.
	errorPct                       float64            // With a Target ±, the widest ± among the shown rows and the baseline at the last round; 0 with a count.
	settledPairs, totalPairs       int32              // The order's counts at the last round (countPairs).
	narrowEndedAt                  time.Time          // When the narrow step ended, for the result's step durations; no decision reads it.
}

type narrowStepSnapshot struct {
	iterations  int32
	topResults  int32
	baselineAvg float64
	bestAvg     float64
}

// The single sim's precision rule, which the shown rows and the baseline meet before they finish: with Target ± each
// one's 95 % ± is at most the target percent of its mean, with a count each runs at least that many iterations.
type rankingFinish struct {
	targetErrorPct float64 // 0 with a count.
	iterations     int32   // Whole blocks, at most the cap; 0 with Target ±.
}

// Why a request's setting cannot finish the ranking: a precision whose target cannot run, or no precision and no count.
// Empty for one that can.
func validateBulkSimFinish(options *proto.SimOptions) string {
	if core.IsPrecisionRun(options) {
		if err := core.ValidateSimPrecision(options.Precision); err != nil {
			return "[Bulk sim] " + err.Message
		}
		return ""
	}
	if options.GetIterations() <= 0 {
		return "[Bulk sim] A run needs a SimOptions.precision or SimOptions.iterations above 0."
	}
	return ""
}

// The request's own setting, which validateBulkSimFinish has checked: its Target ±, else its iteration count. The ranking's
// cap, BulkRankingMaxIterations or lower, holds over the count and over the Target ±. The setting's Max and the cap a
// precision request carries in its iterations go unread.
func bulkRankingFinish(options *proto.SimOptions, maxIterations int32) rankingFinish {
	if core.IsPrecisionRun(options) {
		return rankingFinish{targetErrorPct: options.Precision.TargetErrorPct}
	}
	blocks := rounds.CeilDiv(int64(options.GetIterations()), BulkRankingBlockIterations)
	return rankingFinish{iterations: int32(min(blocks*BulkRankingBlockIterations, int64(maxIterations)))}
}

func newBulkRanking(candidateCount int32, topResults int, options *proto.SimOptions) *bulkRanking {
	ranking := &bulkRanking{
		candidateCount: candidateCount,
		topResults:     topResults,
		threshold:      bulkRankingThreshold(candidateCount),
		maxIterations:  bulkRankingMaxIterations(candidateCount, topResults),
		lanes:          make([]rankingLane, candidateCount+1),
		step:           proto.BulkRankingStep_BulkRankingStepNarrow,
	}
	ranking.finish = bulkRankingFinish(options, ranking.maxIterations)
	if int(candidateCount) <= topResults {
		ranking.step = proto.BulkRankingStep_BulkRankingStepSort
	}
	return ranking
}

// h(C) = m(C) + BulkRankingLookGuard with m(C) = 1.35 · √2 · sqrt(max(1, log10(max(C, 10)))), rounded to six decimals so
// that a last-bit difference in math.Log10 between platforms cannot reach a decision.
func bulkRankingThreshold(candidateCount int32) float64 {
	m := BulkSimCullingCoefficient * BulkSimPairedIntervalConservatism * bulkSimCombinationErrorMultiplier(int(candidateCount))
	return math.Round((m+BulkRankingLookGuard)*1e6) / 1e6
}

// The cap per lane: BulkRankingMaxIterations, lowered in whole blocks so the K lanes that can run to it hold at most
// BulkRankingMaxValues values, and never under the result floor.
func bulkRankingMaxIterations(candidateCount int32, topResults int) int32 {
	k := int64(min(int(candidateCount), topResults+max(topResults, 5))) + 1
	capped := min(int64(BulkRankingMaxIterations), BulkRankingMaxValues/k)
	return int32(max(capped/BulkRankingBlockIterations*BulkRankingBlockIterations, BulkRankingResultFloorIterations))
}

// L(n): the most candidates live at n iterations, which holds a field of near-ties to about C·100·ln(n/100) iterations.
func bulkRankingCeiling(candidateCount int64, topResults int, iterations int64) int64 {
	least := int64(topResults + max(topResults, 5))
	if iterations <= 0 {
		return max(least, candidateCount)
	}
	return max(least, rounds.CeilDiv(candidateCount*BulkRankingMinCompareIterations, iterations))
}

// The ranking reads raid DPS for every spec, whatever metric the request's precision names: its Target ± applies to raid
// DPS too.
// TODO: explore letting healers and tanks pick the metric the ranking reads (HPS, TPS, DTPS, TMI or chance of death).
func (ranking *bulkRanking) Extract(_ int32, result *proto.RaidSimResult) []float64 {
	return result.RaidMetrics.Dps.AllValues
}

func (ranking *bulkRanking) Decide(_ int32, live []int32, blocks [][]float64) rounds.Decision {
	for i, lane := range live {
		ranking.fold(lane, blocks[i])
	}
	ranking.iterations = ranking.lanes[0].sums.N
	n := ranking.iterations

	var leave, outside []int32
	candidates := slices.DeleteFunc(slices.Clone(live), func(lane int32) bool { return lane == 0 })
	if !ranking.narrowDone {
		ranking.rank(candidates)
		ranking.topLanes = candidates[:min(ranking.topResults, len(candidates))]
		dropped := ranking.cull(candidates[len(ranking.topLanes):], n)
		for _, lane := range dropped {
			ranking.drop(lane)
		}
		leave = append(leave, dropped...)
		if len(dropped) == len(candidates)-len(ranking.topLanes) {
			ranking.snapshotNarrow(n)
			ranking.narrowDone = true
			ranking.step = proto.BulkRankingStep_BulkRankingStepSort
		}
		for _, lane := range candidates[len(ranking.topLanes):] {
			if ranking.lanes[lane].state == rankingLaneLive {
				outside = append(outside, lane)
			}
		}
	}
	if ranking.finish.targetErrorPct > 0 {
		ranking.errorPct = ranking.observedErrorPct()
	}
	var pairs []rankingPair
	settled := ranking.narrowDone
	if ranking.narrowDone {
		pairs = ranking.topPairs()
		for _, pair := range pairs {
			settled = settled && pair.settled()
		}
		ranking.pairs = pairs
	} else {
		// Only progress reads these, and topLanes holds this round's rank order.
		pairs = ranking.adjacentPairs(ranking.topLanes)
	}
	if settled && n >= BulkRankingResultFloorIterations && ranking.settledAt == 0 {
		ranking.settledAt = n
	}
	if n >= ranking.maxIterations || (settled && n >= BulkRankingResultFloorIterations && ranking.meetsPrecision(n)) {
		for _, lane := range live {
			if ranking.lanes[lane].state != rankingLaneLive {
				continue
			}
			if lane > 0 && !ranking.narrowDone && !slices.Contains(ranking.topLanes, lane) {
				ranking.drop(lane)
			} else {
				ranking.lanes[lane].state = rankingLaneFinished
			}
			leave = append(leave, lane)
		}
	}
	slices.Sort(leave)
	leave = slices.Compact(leave)
	end := ranking.lanes[0].state != rankingLaneLive
	if end && !ranking.narrowDone {
		ranking.snapshotNarrow(n)
	}
	if end {
		outside = nil // They left with the run.
	}
	ranking.countPairs(pairs, len(outside))
	return rounds.Decision{Leave: leave, End: end, ProjectedIterations: ranking.projected(pairs, outside)}
}

func (ranking *bulkRanking) fold(lane int32, values []float64) {
	l := &ranking.lanes[lane]
	l.blocks = append(l.blocks, values)
	for _, value := range values {
		l.sums.Add(value)
	}
	ranking.spent += int64(len(values))
	ranking.storedValues += int64(len(values))
	ranking.peakStoredValues = max(ranking.peakStoredValues, ranking.storedValues)
}

func (ranking *bulkRanking) drop(lane int32) {
	l := &ranking.lanes[lane]
	ranking.storedValues -= int64(l.sums.N)
	l.blocks = nil
	l.state = rankingLaneDropped
}

func (ranking *bulkRanking) mean(lane int32) float64 {
	return ranking.lanes[lane].sums.Mean()
}

// The baseline's mean so far, 0 before its first block.
func (ranking *bulkRanking) baselineAvg() float64 {
	if ranking.lanes[0].sums.N == 0 {
		return 0
	}
	return ranking.mean(0)
}

// Highest mean first. Equal means rank by lane index.
func (ranking *bulkRanking) rank(lanes []int32) {
	slices.SortStableFunc(lanes, func(a, b int32) int {
		if c := cmp.Compare(ranking.mean(b), ranking.mean(a)); c != 0 {
			return c
		}
		return cmp.Compare(a, b)
	})
}

// The candidates outside the shown rows, given in rank order, that leave. From the first look one that trails the
// cutoff, the last shown row, by more than h(C) paired standard errors leaves. From the first look too, one that
// trails it by the same amount in every iteration leaves, and one that sims the same as it stays. From the result
// floor, where the cutoff's rank is no longer noise, one that sims the same as the cutoff in every iteration leaves
// too, and so does one that, given h(C) paired standard errors in its favour, beats the cutoff by no more than the
// tie margin of the lower mean. Then the lowest means leave until at most L(n) candidates are live.
func (ranking *bulkRanking) cull(outside []int32, n int32) []int32 {
	if len(outside) == 0 {
		return nil
	}
	cutoff := ranking.topLanes[len(ranking.topLanes)-1]
	var kept, dropped []int32
	for _, lane := range outside {
		if n >= BulkRankingMinCompareIterations {
			d := ranking.paired(cutoff, lane)
			se := pairedError(d)
			if d.Mean() > ranking.threshold*se {
				ranking.thresholdDrops++
				dropped = append(dropped, lane)
				continue
			}
			if n >= BulkRankingResultFloorIterations && d.SumSq == 0 {
				ranking.duplicateDrops++
				dropped = append(dropped, lane)
				continue
			}
			if lower := min(ranking.mean(cutoff), ranking.mean(lane)); n >= BulkRankingResultFloorIterations && se > 0 && lower > 0 &&
				float64(ranking.threshold*se)-d.Mean() <= ranking.tieMarginPct()*lower/100 { // The product rounds before the difference, so no platform fuses the two.
				ranking.tieDrops++
				dropped = append(dropped, lane)
				continue
			}
		}
		kept = append(kept, lane)
	}
	room := int(bulkRankingCeiling(int64(ranking.candidateCount), ranking.topResults, int64(n))) - len(ranking.topLanes)
	if len(kept) > room {
		ranking.ceilingDrops += int32(len(kept) - room)
		dropped = append(dropped, kept[room:]...)
	}
	return dropped
}

// Records the narrow step's end, the first round with no candidate outside the shown rows live or the cap.
func (ranking *bulkRanking) snapshotNarrow(n int32) {
	if ranking.step != proto.BulkRankingStep_BulkRankingStepNarrow {
		return
	}
	ranking.narrowSnapshot = narrowStepSnapshot{
		iterations:  n,
		topResults:  int32(len(ranking.topLanes)),
		baselineAvg: ranking.mean(0),
		bestAvg:     ranking.mean(ranking.topLanes[0]),
	}
	ranking.narrowEndedAt = time.Now()
}

// An adjacent pair of shown rows, upper by mean first, and how far its order is settled.
type rankingPair struct {
	upper, lower int32
	ordered      bool  // Its paired difference is past BulkRankingSettleZ paired standard errors, or has no spread.
	tie          bool  // Its difference is measured to the tie margin: BulkRankingSettleZ paired standard errors are within it.
	tieAt        int64 // Unsettled with a tie margin: the count at which its difference is projected to be measured to it, in whole blocks, at most the cap.
}

func (pair rankingPair) settled() bool {
	return pair.ordered || pair.tie
}

// The smallest difference the ranking tells apart, which a pair's difference is measured to and a candidate must be
// able to beat the cutoff by: the request's Target ±, or the single sim's default with a count.
func (ranking *bulkRanking) tieMarginPct() float64 {
	if ranking.finish.targetErrorPct > 0 {
		return ranking.finish.targetErrorPct
	}
	return rounds.DefaultTargetErrorPct
}

// The adjacent pairs of shown rows, ranked by mean.
func (ranking *bulkRanking) topPairs() []rankingPair {
	ranking.rank(ranking.topLanes)
	return ranking.adjacentPairs(ranking.topLanes)
}

// The adjacent pairs of lanes given in rank order. A pair is settled when its order is clear, or when its difference
// is measured to the precision the run asks for: BulkRankingSettleZ paired standard errors are within the tie margin of
// the lower row's mean. The lower mean gives the larger percentage of the two, so the measure holds for both rows. A
// pair so measured whose order is not clear differs by at most the margin.
func (ranking *bulkRanking) adjacentPairs(lanes []int32) []rankingPair {
	margin := ranking.tieMarginPct()
	var pairs []rankingPair
	for i := 1; i < len(lanes); i++ {
		pair := rankingPair{upper: lanes[i-1], lower: lanes[i]}
		d := ranking.paired(pair.upper, pair.lower)
		se := pairedError(d)
		pair.ordered = se == 0 || pastSettleZ(d)
		if lower := min(ranking.mean(pair.upper), ranking.mean(pair.lower)); lower > 0 {
			limit := margin * lower / 100
			pair.tie = BulkRankingSettleZ*se <= limit
			if !pair.settled() {
				needed := math.Ceil(math.Pow(BulkRankingSettleZ*d.Stdev()/limit, 2))
				pair.tieAt = int64(math.Min(rounds.WholeBlocks(needed), float64(ranking.maxIterations)))
			}
		}
		pairs = append(pairs, pair)
	}
	return pairs
}

// The baseline and every shown row meet the single sim's precision rule at n iterations. With Target ± it reads
// errorPct, which Decide sets in the same round once the shown rows are known.
func (ranking *bulkRanking) meetsPrecision(n int32) bool {
	if ranking.finish.targetErrorPct == 0 {
		return n >= ranking.finish.iterations
	}
	return ranking.errorPct <= ranking.finish.targetErrorPct
}

// With a Target ± that the shown rows and the baseline meet, how far their order is: the adjacent pairs settled, of the
// adjacent pairs and one comparison against the cutoff for each of the `outside` candidates still live outside them,
// none in the round the run ends. Both 0 while a row is above the target, before the result floor, where no run ends,
// and with a count.
func (ranking *bulkRanking) countPairs(pairs []rankingPair, outside int) {
	ranking.settledPairs, ranking.totalPairs = 0, 0
	if ranking.finish.targetErrorPct == 0 || ranking.iterations < BulkRankingResultFloorIterations || !ranking.meetsPrecision(ranking.iterations) {
		return
	}
	ranking.totalPairs = int32(len(pairs) + outside)
	for _, pair := range pairs {
		if pair.settled() {
			ranking.settledPairs++
		}
	}
}

// The widest 95 % ± among the baseline and the shown rows, in percent of each one's mean.
func (ranking *bulkRanking) observedErrorPct() float64 {
	widest := 0.0
	for _, lane := range ranking.finishingLanes() {
		widest = max(widest, rounds.ErrorPct(ranking.lanes[lane].sums))
	}
	return widest
}

func (ranking *bulkRanking) finishingLanes() []int32 {
	return append([]int32{0}, ranking.topLanes...)
}

// The sums of a[i] - b[i] over the iterations both lanes ran, folded from iteration 0 in order.
func (ranking *bulkRanking) paired(a, b int32) rounds.Sums {
	var d rounds.Sums
	blocksA, blocksB := ranking.lanes[a].blocks, ranking.lanes[b].blocks
	for k := range min(len(blocksA), len(blocksB)) {
		d.AddDifferences(blocksA[k][:min(len(blocksA[k]), len(blocksB[k]))], blocksB[k])
	}
	return d
}

// Whether a paired difference's mean is past BulkRankingSettleZ paired standard errors: with no spread, whether it is
// not 0.
func pastSettleZ(d rounds.Sums) bool {
	return math.Abs(d.Mean()) > BulkRankingSettleZ*pairedError(d)
}

func pairedError(d rounds.Sums) float64 {
	if d.N == 0 {
		return 0
	}
	return d.HalfWidth(1)
}

// The iterations the run is expected to reach, every lane together: those decided, then what the live lanes are still
// expected to run. Before the result floor, while the ceiling still shapes the field, it is the guess the estimate
// makes: per later round the baseline and the candidates the ceiling lets run to the result floor, and the shown rows
// to BulkRankingTopResultIterations, within the cap. From the result floor it reads the values: each candidate still
// live outside the shown rows runs to the count at which it is expected to leave (leaveAt), and the shown rows and the
// baseline to the count at which they are expected to finish (finishAt), not before the last of those candidates
// leaves. Once only the shown rows and the baseline run, it is finishAt alone.
func (ranking *bulkRanking) projected(pairs []rankingPair, outside []int32) int64 {
	live := int64(0)
	for _, lane := range ranking.lanes[1:] {
		if lane.state == rankingLaneLive {
			live++
		}
	}
	if ranking.lanes[0].state != rankingLaneLive {
		return ranking.spent
	}
	n := int64(ranking.iterations)
	if ranking.narrowDone {
		return ranking.spent + (live+1)*max(0, ranking.finishAt(pairs, 0)-n)
	}
	if n >= BulkRankingResultFloorIterations {
		projected, lastLeave := ranking.spent, int64(0)
		for index, lane := range outside {
			at := ranking.leaveAt(lane, index)
			projected += at - n
			lastLeave = max(lastLeave, at)
		}
		return projected + int64(len(ranking.topLanes)+1)*(ranking.finishAt(pairs, lastLeave)-n)
	}
	horizon := min(int64(BulkRankingTopResultIterations), int64(ranking.maxIterations))
	projected := ranking.spent
	for next := n + BulkRankingBlockIterations; next <= horizon; next += BulkRankingBlockIterations {
		lanes := min(live, int64(ranking.topResults))
		if next <= BulkRankingResultFloorIterations {
			lanes = min(live, bulkRankingCeiling(int64(ranking.candidateCount), ranking.topResults, next))
		}
		projected += (lanes + 1) * BulkRankingBlockIterations
	}
	return projected
}

// The count at which the shown rows and the baseline are expected to finish, at least `after`, within the cap: the
// result floor or the request's count, the count the single sim's rule projects for the one that needs longest and the
// count at which every unsettled pair's difference is projected to be measured to the tie margin, the cap for one with
// no margin.
func (ranking *bulkRanking) finishAt(pairs []rankingPair, after int64) int64 {
	target := max(int64(BulkRankingResultFloorIterations), int64(ranking.finish.iterations), after)
	if ranking.finish.targetErrorPct > 0 {
		for _, lane := range ranking.finishingLanes() {
			target = max(target, rounds.ProjectedIterations(ranking.lanes[lane].sums, ranking.finish.targetErrorPct, ranking.maxIterations))
		}
	}
	for _, pair := range pairs {
		if !pair.settled() {
			target = max(target, cmp.Or(pair.tieAt, int64(ranking.maxIterations)))
		}
	}
	return min(target, int64(ranking.maxIterations))
}

// The count at which a live candidate outside the shown rows, `index` in their rank order, is expected to leave by
// cull's rules as its paired difference d to the cutoff stands, in whole blocks from the next round to the cap: when
// h(C) · d's stdev / √n falls to its gap d̄ plus the tie margin of the lower mean, at (h(C) · stdev / (d̄ + margin))²
// (to d̄ alone with no lower mean above 0), or when the ceiling L(n) leaves it no room. Near the cutoff d̄ is about its
// own standard error early on, so the count moves between rounds until the values settle.
func (ranking *bulkRanking) leaveAt(lane int32, index int) int64 {
	cutoff := ranking.topLanes[len(ranking.topLanes)-1]
	d := ranking.paired(cutoff, lane)
	at := int64(ranking.maxIterations)
	reach := d.Mean()
	if lower := min(ranking.mean(cutoff), ranking.mean(lane)); lower > 0 {
		reach += ranking.tieMarginPct() * lower / 100
	}
	if reach > 0 {
		at = int64(math.Min(rounds.WholeBlocks(math.Ceil(math.Pow(ranking.threshold*d.Stdev()/reach, 2))), float64(at)))
	}
	// Room for `index` runs out once L(n) ≤ shown + index, which its least allows from that size on.
	if room := int64(len(ranking.topLanes) + index); room >= int64(ranking.topResults+max(ranking.topResults, 5)) {
		ceilingAt := rounds.CeilDiv(int64(ranking.candidateCount)*BulkRankingMinCompareIterations, room)
		at = min(at, rounds.CeilDiv(ceilingAt, BulkRankingBlockIterations)*BulkRankingBlockIterations)
	}
	return max(int64(ranking.iterations)+BulkRankingBlockIterations, at)
}

// The shown rows, ranked by mean, each over its own iterations.
func (ranking *bulkRanking) results() []int32 {
	rows := slices.Clone(ranking.topLanes)
	ranking.rank(rows)
	return rows
}
