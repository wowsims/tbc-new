package core

import (
	"math"
	"slices"

	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/rounds"
	"github.com/wowsims/tbc/sim/core/stats"
)

// A side's paired sums in rounds.Metrics order.
type statWeightPairs [5]rounds.Sums

// Folds a block's paired differences into the sums, per metric: each iteration's value less the baseline's at the
// same seed, in iteration order. Folded block by block, the sums keep the bits of one fold over the whole run.
func (pairs *statWeightPairs) add(baseline, values rounds.MetricValues) {
	for metric := range pairs {
		pairs[metric].AddDifferences(values[metric], baseline[metric])
	}
}

func (pairs *statWeightPairs) proto() *proto.StatWeightsSidePairs {
	side := &proto.StatWeightsSidePairs{}
	for metric, sums := range statWeightSideSums(side) {
		*sums = &proto.StatWeightsPairedSums{N: pairs[metric].N, Sum: pairs[metric].Sum, SumSq: pairs[metric].SumSq}
	}
	return side
}

// What the rule keeps of a block: the first player's per-iteration values and the iterations it died in.
type statWeightBlock struct {
	values rounds.MetricValues
	deaths int32
}

type statWeightLane struct {
	stat   int  // Index into the rule's stats; the baseline's is -1.
	low    bool // The run below the baseline.
	onLow  bool // A weapon speed row's high side, paired with the lane before it, its low side.
	pairs  statWeightPairs
	deaths int32
}

// Lane 0 is the baseline, and each stat adds a lane below the baseline where it has one, then one above. Every lane
// runs at least the floor. With a target, the reference stats of the targeted metrics leave together once each of their
// EPs is within the target, and any other stat leaves once the reference stats have and its own EP is within it. A
// hand's weapon DPS and speed rows, solved together, leave together. A stat whose weight is 0 in every targeted metric
// leaves without waiting, from the floor on, as a stat whose runs repeat the baseline does at the floor. A stat never
// comes back, so the ± it leaves at is the ± the result shows. A targeted metric whose reference stat's weight cannot
// be told from 0 leaves the target for good (dropUnmeasurableMetrics), and the run decides by the metrics left. The
// baseline leaves with the last stat, and every lane at the cap leaves. Without a target every lane runs the request's
// count.
type statWeightRule struct {
	precision       *proto.StatWeightsRule
	target          *proto.StatWeightsTarget        // Nil runs every lane to maxIterations.
	metrics         []proto.StatWeightsTargetMetric // The targeted metrics less the dropped ones.
	dropped         []proto.StatWeightsTargetMetric // The targeted metrics whose reference weight could not be told from 0.
	floor           int32                           // Per lane.
	maxIterations   int32                           // Per lane.
	lanes           []statWeightLane
	statLanes       [][]int32 // Each stat's lanes, ascending.
	otherRow        []int     // By stat: a hand's weapon DPS and speed rows name each other, any other stat is -1.
	isReference     []bool    // By stat: a reference stat of a targeted metric.
	done            []bool    // By stat: its lanes have left.
	refsDone        bool
	iterations      int32   // The baseline's.
	deathRounds     int32   // The rounds whose deaths count: the floor's with a target, every round without.
	deathIterations int32   // The iterations of the rounds whose deaths count.
	errorCi         float64 // With a target, the widest EP ± among the stats the last round decided, in the targeted metrics; 0 before the first round.
	// Every stat after the last round: a list of its own each round, as a progress message keeps the one it was sent
	// with.
	statProgress []*proto.StatWeightsStatProgress
}

func newStatWeightRule(roundRule *proto.RoundRule) *statWeightRule {
	precision := roundRule.Weights
	rule := &statWeightRule{
		precision:     precision,
		floor:         precision.FloorIterations,
		maxIterations: roundRule.MaxIterations,
		lanes:         []statWeightLane{{stat: -1}},
		deathRounds:   math.MaxInt32,
	}
	if precision.Target != nil {
		rule.target = precision.Target
		rule.deathRounds = int32(rounds.CeilDiv(int64(rule.floor), rounds.BlockIterations))
	}
	for stat, data := range precision.Stats {
		var lanes []int32
		if data.ModLow != 0 {
			lanes = append(lanes, int32(len(rule.lanes)))
			rule.lanes = append(rule.lanes, statWeightLane{stat: stat, low: true})
		}
		lanes = append(lanes, int32(len(rule.lanes)))
		rule.lanes = append(rule.lanes, statWeightLane{stat: stat, onLow: weaponHandOfSpeedRow(data) != nil})
		rule.statLanes = append(rule.statLanes, lanes)
	}
	rule.otherRow = make([]int, len(precision.Stats))
	for stat := range rule.otherRow {
		rule.otherRow[stat] = -1
	}
	for speed, data := range precision.Stats {
		if hand := weaponHandOfSpeedRow(data); hand != nil {
			dps := slices.IndexFunc(precision.Stats, func(row *proto.StatWeightsStatData) bool { return row.UnitStat == int32(hand.dps) })
			rule.otherRow[speed], rule.otherRow[dps] = dps, speed
		}
	}
	rule.setMetrics()
	rule.done = make([]bool, len(rule.statLanes))
	rule.statProgress = rule.progressOf(nil)
	return rule
}

// The target's metrics, DPS alone when it names none, less the dropped ones, and the reference stats of those. The list
// is a copy, so the request's target stays as sent.
func (rule *statWeightRule) setMetrics() {
	if rule.target != nil {
		metrics := rule.target.Metrics
		if len(metrics) == 0 {
			metrics = []proto.StatWeightsTargetMetric{proto.StatWeightsTargetMetric_StatWeightsTargetMetricDps}
		}
		rule.metrics = slices.DeleteFunc(slices.Clone(metrics), func(metric proto.StatWeightsTargetMetric) bool {
			return slices.Contains(rule.dropped, metric)
		})
	}
	rule.isReference = make([]bool, len(rule.statLanes))
	for stat, data := range rule.precision.Stats {
		rule.isReference[stat] = slices.ContainsFunc(rule.metrics, func(metric proto.StatWeightsTargetMetric) bool {
			return data.UnitStat == int32(statWeightReference(rule.precision.EpReferenceStat, rule.precision.HpsReferenceStat, metric))
		})
	}
}

// Each stat's unit stat, whether it is done and how far it is toward that. With a target: the iterations per side it
// ran over those perSide expects it to reach, 0 without weights (a nil perSide) and 1 once done. Without one every stat
// runs the count in the same rounds, so each is as far as the baseline is through it.
func (rule *statWeightRule) progressOf(perSide []float64) []*proto.StatWeightsStatProgress {
	progress := make([]*proto.StatWeightsStatProgress, len(rule.done))
	for stat, done := range rule.done {
		row := &proto.StatWeightsStatProgress{UnitStat: rule.precision.Stats[stat].UnitStat, Done: done}
		switch {
		case rule.target == nil:
			row.Progress = float64(rule.iterations) / float64(rule.maxIterations)
			row.Done = rule.iterations >= rule.maxIterations
		case done:
			row.Progress = 1
		case perSide != nil:
			row.Progress = float64(rule.lanes[rule.statLanes[stat][0]].pairs[0].N) / perSide[stat]
		}
		progress[stat] = row
	}
	return progress
}

// The rule a run of the requests decides by. With a target every lane runs at least the requests' count and at most Max
// times it, or the int32 range without a Max. Without a target every lane runs the count.
func statWeightRoundRule(target *proto.StatWeightsTarget, requests *proto.StatWeightRequestsData) *proto.RoundRule {
	iterations := requests.BaseRequest.SimOptions.Iterations
	precision := &proto.StatWeightsRule{
		EpReferenceStat:  requests.EpReferenceStat,
		HpsReferenceStat: requests.HpsReferenceStat,
		FloorIterations:  iterations,
	}
	for _, request := range requests.StatSimRequests {
		precision.Stats = append(precision.Stats, request.StatData)
	}
	maxIterations := iterations
	if target != nil {
		precision.Target = target
		maxIterations = maxIterationsOf(target.MaxIterationMultiplier, int64(iterations))
	}
	return &proto.RoundRule{MaxIterations: maxIterations, Weights: precision}
}

// The requests in the rule's lane order: the baseline, then each stat's run below the baseline where it has one and
// its run above.
func statWeightLaneRequests(requests *proto.StatWeightRequestsData) []*proto.RaidSimRequest {
	lanes := []*proto.RaidSimRequest{requests.BaseRequest}
	for _, request := range requests.StatSimRequests {
		if request.RequestLow != nil {
			lanes = append(lanes, request.RequestLow)
		}
		lanes = append(lanes, request.RequestHigh)
	}
	return lanes
}

// What the rule needs to go on after the rounds it decided. Rounds is left for the caller to set.
func (rule *statWeightRule) Save() *proto.RoundState {
	state := &proto.RoundState{RefsDone: rule.refsDone, Iterations: rule.iterations, DeathIterations: rule.deathIterations, DroppedMetrics: rule.dropped}
	for _, lane := range rule.lanes {
		saved := &proto.StatWeightsLaneState{Deaths: lane.deaths}
		if lane.stat >= 0 {
			for _, sums := range lane.pairs {
				saved.Pairs = append(saved.Pairs, sums.Proto())
			}
		}
		state.WeightLanes = append(state.WeightLanes, saved)
	}
	for stat, done := range rule.done {
		if done {
			state.DoneStats = append(state.DoneStats, int32(stat))
		}
	}
	return state
}

func (rule *statWeightRule) Load(state *proto.RoundState) {
	rule.refsDone, rule.iterations, rule.deathIterations = state.GetRefsDone(), state.GetIterations(), state.GetDeathIterations()
	for i, saved := range state.GetWeightLanes() {
		rule.lanes[i].deaths = saved.Deaths
		for metric, sums := range saved.Pairs {
			rule.lanes[i].pairs[metric] = rounds.SumsOf(sums)
		}
	}
	for _, stat := range state.GetDoneStats() {
		rule.done[stat] = true
	}
	rule.dropped = state.GetDroppedMetrics()
	rule.setMetrics()
}

func (rule *statWeightRule) Extract(_ int32, result *proto.RaidSimResult) statWeightBlock {
	values := rounds.MetricValuesOf(result)
	chanceOfDeath := result.RaidMetrics.Parties[0].Players[0].ChanceOfDeath
	return statWeightBlock{values: values, deaths: int32(math.Round(chanceOfDeath * float64(len(values[0]))))}
}

func (rule *statWeightRule) Decide(round int32, live []int32, blocks []statWeightBlock) rounds.Decision {
	baseline := blocks[0]
	n := int32(len(baseline.values[0]))
	rule.iterations += n
	countDeaths := round < rule.deathRounds
	if countDeaths {
		rule.deathIterations += n
	}
	for i, laneIndex := range live {
		lane := &rule.lanes[laneIndex]
		if lane.onLow {
			lane.pairs.add(blocks[i-1].values, blocks[i].values)
		} else if laneIndex != 0 {
			lane.pairs.add(baseline.values, blocks[i].values)
		}
		if countDeaths {
			lane.deaths += blocks[i].deaths
		}
	}

	// The run ends by naming every lane that leaves, so the progress counts each of them done.
	if rule.target == nil {
		rule.statProgress = rule.progressOf(nil)
		if rule.iterations >= rule.maxIterations {
			return rounds.Decision{Leave: live, End: true}
		}
		return rounds.Decision{ProjectedIterations: int64(len(rule.lanes)) * int64(rule.maxIterations)}
	}
	weights, err := calcStatWeights(rule.calc())
	if err != nil {
		return rounds.Decision{Leave: live, End: true}
	}
	if rule.iterations >= rule.floor {
		rule.dropUnmeasurableMetrics(weights)
	}
	rule.errorCi = rule.widestEpCi(weights)
	if rule.iterations >= rule.maxIterations {
		rule.statProgress = rule.progressOf(rule.perSide(weights))
		return rounds.Decision{Leave: live, End: true}
	}
	var leave []int32
	if rule.iterations >= rule.floor {
		if !rule.refsDone && rule.allRefsMet(weights) {
			rule.refsDone = true
			for stat, isRef := range rule.isReference {
				if isRef {
					leave = rule.finish(stat, leave)
				}
			}
		}
		for stat, isRef := range rule.isReference {
			if isRef || rule.done[stat] {
				continue
			}
			if rule.weighsNothing(weights, stat) || (rule.refsDone && rule.meetsTarget(weights, stat) && rule.otherRowMet(weights, stat)) {
				leave = rule.finish(stat, leave)
			}
		}
	}
	// Read once this round's stats have left.
	perSide := rule.perSide(weights)
	rule.statProgress = rule.progressOf(perSide)
	if !slices.Contains(rule.done, false) {
		leave = append(leave, 0)
		slices.Sort(leave)
		return rounds.Decision{Leave: leave, End: true}
	}
	slices.Sort(leave)
	return rounds.Decision{Leave: leave, ProjectedIterations: rule.projected(perSide)}
}

// Drops each targeted metric whose reference stat's weight is within its own 50 % ± of 0, as every EP in that metric
// divides by it. The test runs every round and a drop is for good, so the band is narrow: a weight of 0 lands inside it
// about every other round and drops within a few, and a real weight's signal grows each round. A weight of 0 with no
// spread, or one with no samples, does not drop: its EPs count as within the target.
func (rule *statWeightRule) dropUnmeasurableMetrics(weights *StatWeightsResult) {
	for _, metric := range rule.metrics {
		values, refStat := statWeightTargetValues(weights, rule.precision.EpReferenceStat, rule.precision.HpsReferenceStat, metric)
		ci := rounds.HalfWidth(rounds.Z50, values.WeightsStdev.Stats[refStat], weights.SampleCounts.Get(stats.UnitStatFromStat(refStat)))
		if math.Abs(values.Weights.Stats[refStat]) < ci {
			rule.dropped = append(rule.dropped, metric)
		}
	}
	rule.setMetrics()
}

func (rule *statWeightRule) finish(stat int, leave []int32) []int32 {
	rule.done[stat] = true
	return append(leave, rule.statLanes[stat]...)
}

func (rule *statWeightRule) allRefsMet(weights *StatWeightsResult) bool {
	for stat, isRef := range rule.isReference {
		if isRef && !rule.meetsTarget(weights, stat) {
			return false
		}
	}
	return true
}

// Whether the stat's EP ± is within the target in every targeted metric. A ± that is not a number counts as within.
func (rule *statWeightRule) meetsTarget(weights *StatWeightsResult, stat int) bool {
	for _, metric := range rule.metrics {
		if rule.epCi(weights, stat, metric) > rule.target.EpCi {
			return false
		}
	}
	return true
}

// Whether the row solved together with the stat's lets it leave. The ± of a hand's speed takes the DPS row's spread too,
// so a speed row that ran on alone might never reach the target.
func (rule *statWeightRule) otherRowMet(weights *StatWeightsResult, stat int) bool {
	other := rule.otherRow[stat]
	return other < 0 || rule.done[other] || rule.meetsTarget(weights, other)
}

// The 90 % ± of the stat's EP in one metric, per point.
func (rule *statWeightRule) epCi(weights *StatWeightsResult, stat int, metric proto.StatWeightsTargetMetric) float64 {
	unitStat := rule.unitStat(stat)
	epStdev := statWeightEpStdev(weights, rule.precision.EpReferenceStat, rule.precision.HpsReferenceStat, metric, unitStat)
	return rounds.HalfWidth(rounds.Z90, epStdev, weights.SampleCounts.Get(unitStat))
}

// The widest EP ± among the stats not done, in every targeted metric, leaving out a ± that is not a number, which meetsTarget
// counts as within the target.
func (rule *statWeightRule) widestEpCi(weights *StatWeightsResult) float64 {
	widest := 0.0
	for stat, done := range rule.done {
		if done {
			continue
		}
		for _, metric := range rule.metrics {
			if ci := rule.epCi(weights, stat, metric); !math.IsNaN(ci) {
				widest = max(widest, ci)
			}
		}
	}
	return widest
}

func (rule *statWeightRule) weighsNothing(weights *StatWeightsResult, stat int) bool {
	unitStat := rule.unitStat(stat)
	for _, metric := range rule.metrics {
		values, _ := statWeightTargetValues(weights, rule.precision.EpReferenceStat, rule.precision.HpsReferenceStat, metric)
		if values.Weights.Get(unitStat) != 0 {
			return false
		}
	}
	return true
}

func (rule *statWeightRule) unitStat(stat int) stats.UnitStat {
	return stats.UnitStatFromIdx(int(rule.precision.Stats[stat].UnitStat))
}

// The iterations every lane together is expected to reach: per stat, its sides times its iterations per side, and the
// baseline as far as the furthest stat.
func (rule *statWeightRule) projected(perSide []float64) int64 {
	var total, furthest int64
	for stat, lanes := range rule.statLanes {
		total += int64(len(lanes)) * int64(perSide[stat])
		furthest = max(furthest, int64(perSide[stat]))
	}
	return total + furthest
}

// By stat, the iterations per side it is expected to reach: what its EP ± asks for, at least what it ran, at least
// what the reference stats ask for while they run, and held between the floor and the cap. A stat that is done keeps
// what it ran.
func (rule *statWeightRule) perSide(weights *StatWeightsResult) []float64 {
	perSide := make([]float64, len(rule.statLanes))
	refsNeed := 0.0
	for stat, lanes := range rule.statLanes {
		ran := float64(rule.lanes[lanes[0]].pairs[0].N)
		perSide[stat] = ran
		if rule.done[stat] {
			continue
		}
		unitStat := rule.unitStat(stat)
		samplesPerIteration := float64(len(lanes))
		if rule.lanes[lanes[len(lanes)-1]].onLow {
			samplesPerIteration = 1
		}
		for _, metric := range rule.metrics {
			epStdev := statWeightEpStdev(weights, rule.precision.EpReferenceStat, rule.precision.HpsReferenceStat, metric, unitStat)
			if need := math.Ceil(math.Pow(rounds.Z90*epStdev/rule.target.EpCi, 2) / samplesPerIteration); need > perSide[stat] {
				perSide[stat] = need
			}
		}
		perSide[stat] = math.Min(math.Max(perSide[stat], float64(rule.floor)), float64(rule.maxIterations))
		if rule.isReference[stat] {
			refsNeed = max(refsNeed, perSide[stat])
		}
	}
	for stat := range rule.statLanes {
		if !rule.done[stat] && !rule.isReference[stat] && !rule.refsDone {
			perSide[stat] = max(perSide[stat], refsNeed)
		}
	}
	for stat, other := range rule.otherRow {
		if other >= 0 && !rule.done[stat] && !rule.done[other] {
			perSide[stat] = max(perSide[stat], perSide[other])
		}
	}
	return perSide
}

// The weights' inputs from the rounds decided so far. Each side's chance of death is its deaths over the counted
// rounds, which every lane ran.
func (rule *statWeightRule) calc() *proto.StatWeightsCalcRequest {
	chanceOfDeath := func(lane statWeightLane) float64 {
		if rule.deathIterations == 0 {
			return 0
		}
		return float64(lane.deaths) / float64(rule.deathIterations)
	}
	calc := &proto.StatWeightsCalcRequest{
		EpReferenceStat:    rule.precision.EpReferenceStat,
		HpsReferenceStat:   rule.precision.HpsReferenceStat,
		BaselineIterations: rule.iterations,
		BaseChanceOfDeath:  chanceOfDeath(rule.lanes[0]),
		DroppedMetrics:     rule.dropped,
	}
	for stat, lanes := range rule.statLanes {
		pairs := &proto.StatWeightsStatPairs{StatData: rule.precision.Stats[stat]}
		for _, laneIndex := range lanes {
			lane := rule.lanes[laneIndex]
			side := lane.pairs.proto()
			side.ChanceOfDeath = chanceOfDeath(lane)
			if lane.low {
				pairs.Low = side
			} else {
				pairs.High = side
			}
		}
		calc.StatPairs = append(calc.StatPairs, pairs)
	}
	return calc
}
