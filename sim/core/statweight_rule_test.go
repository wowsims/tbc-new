package core

import (
	"math"
	"slices"
	"testing"

	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/rounds"
	"github.com/wowsims/tbc/sim/core/stats"
	googleProto "google.golang.org/protobuf/proto"
)

var (
	strengthUnitStat = stats.UnitStatFromStat(stats.Strength)
	staminaUnitStat  = stats.UnitStatFromStat(stats.Stamina)
)

// How a made-up stat's lanes differ from the baseline per point of their step: DPS and HPS gained, and the spread of
// noise each lane adds per iteration. A stat that repeats the baseline sims the baseline's values.
type madeUpStat struct {
	dps, hps           float64
	dpsNoise, hpsNoise float64
	repeatsBaseline    bool
}

// Each lane's noise is its own unless sharesNoiseWith names a stat whose lanes it copies. The ledger decides by decider,
// or by the rule itself when it is nil.
type madeUpRun struct {
	stats           map[stats.UnitStat]madeUpStat
	sharesNoiseWith map[stats.UnitStat]stats.UnitStat
	chanceOfDeath   func(lane, round int32) float64
	decider         rounds.Rule[statWeightBlock]
}

// The round each lane left in, and every decision in round order.
type decidedRun struct {
	leftIn    map[int32]int32
	live      [][]int32
	decisions []rounds.Decision
}

func madeUpNoise(lane int32, iteration int) float64 {
	return NewSplitMix(uint64(lane)<<32|uint64(iteration)).NextFloat64() - 0.5
}

func madeUpStatWeightRequests(statsToWeigh []proto.Stat, epReference, hpsReference proto.Stat) *proto.StatWeightRequestsData {
	return buildStatWeightRequests(&proto.StatWeightsRequest{
		Player:           &proto.Player{},
		Encounter:        &proto.Encounter{},
		SimOptions:       &proto.SimOptions{Iterations: StatWeightTargetProbeIterations, RandomSeed: 1},
		StatsToWeigh:     statsToWeigh,
		EpReferenceStat:  epReference,
		HpsReferenceStat: hpsReference.Enum(),
	})
}

// A rule over the requests' stats with the given target, floor and cap per lane.
func statWeightRuleOver(requests *proto.StatWeightRequestsData, target *proto.StatWeightsTarget, floor, maxIterations int32) *statWeightRule {
	precision := googleProto.Clone(requests.Rule.Weights).(*proto.StatWeightsRule)
	precision.Target, precision.FloorIterations = target, floor
	return newStatWeightRule(&proto.RoundRule{MaxIterations: maxIterations, Weights: precision})
}

// A rule over made-up requests with every lane at the floor of a Target ± run, capped at maxIterations per lane.
func madeUpStatWeightRule(requests *proto.StatWeightRequestsData, target *proto.StatWeightsTarget, maxIterations int32) *statWeightRule {
	return statWeightRuleOver(requests, target, StatWeightTargetProbeIterations/2, maxIterations)
}

// Runs the rule through a Ledger, block by block in lane order, until the run ends.
func decideMadeUpRun(t *testing.T, rule *statWeightRule, run madeUpRun) decidedRun {
	t.Helper()
	decider := run.decider
	if decider == nil {
		decider = rule
	}
	ledger := rounds.NewLedger(int32(len(rule.lanes)), decider)
	decided := decidedRun{leftIn: map[int32]int32{}}
	for round := int32(0); !ledger.Ended(); round++ {
		if round > 10000 {
			t.Fatal("the run never ends")
		}
		live := slices.Clone(ledger.Live())
		n := int(min(rounds.BlockIterations, rule.maxIterations-round*rounds.BlockIterations))
		for _, laneIndex := range live {
			lane := rule.lanes[laneIndex]
			dps, hps := make([]float64, n), make([]float64, n)
			for j := range n {
				i := int(round)*rounds.BlockIterations + j
				dps[j], hps[j] = 1000+20*madeUpNoise(0, i), 500+10*madeUpNoise(-1, i)
				if laneIndex == 0 {
					continue
				}
				unitStat := rule.unitStat(lane.stat)
				stat := run.stats[unitStat]
				if stat.repeatsBaseline {
					continue
				}
				data := rule.precision.Stats[lane.stat]
				mod := Ternary(lane.low, data.ModLow, data.ModHigh)
				noiseLane := laneIndex
				if lane.onLow { // The two sides of a speed row swing alike.
					noiseLane--
				}
				if other, ok := run.sharesNoiseWith[unitStat]; ok {
					noiseLane = rule.statLanes[slices.IndexFunc(rule.precision.Stats, func(data *proto.StatWeightsStatData) bool {
						return data.UnitStat == int32(other)
					})][TernaryInt(lane.low, 0, 1)]
				}
				dps[j] += stat.dps*mod + stat.dpsNoise*madeUpNoise(noiseLane, i)
				hps[j] += stat.hps*mod + stat.hpsNoise*madeUpNoise(-noiseLane-1, i)
			}
			result := statWeightRunWithHps(dps, hps)
			if run.chanceOfDeath != nil {
				setChanceOfDeath(result, run.chanceOfDeath(laneIndex, round))
			}
			decisions, err := ledger.Add(laneIndex, round, result)
			if err != nil {
				t.Fatal(err.Message)
			}
			for _, decision := range decisions {
				decided.live = append(decided.live, live)
				decided.decisions = append(decided.decisions, decision)
				for _, left := range decision.Leave {
					decided.leftIn[left] = round
				}
				if decision.End {
					for _, left := range live {
						if _, ok := decided.leftIn[left]; !ok {
							decided.leftIn[left] = round
						}
					}
				}
			}
		}
	}
	return decided
}

// The round a stat's lanes left in. The helper fails the test when the stat's lanes left in different rounds.
func (decided decidedRun) statLeftIn(t *testing.T, rule *statWeightRule, stat stats.UnitStat) int32 {
	t.Helper()
	index := slices.IndexFunc(rule.precision.Stats, func(data *proto.StatWeightsStatData) bool { return data.UnitStat == int32(stat) })
	if index < 0 {
		t.Fatalf("stat %d has no lanes", stat)
	}
	lanes := rule.statLanes[index]
	round, ok := decided.leftIn[lanes[0]]
	if !ok {
		t.Fatalf("stat %d's lanes never left", stat)
	}
	for _, lane := range lanes[1:] {
		if decided.leftIn[lane] != round {
			t.Fatalf("stat %d's lanes left in rounds %d and %d", stat, round, decided.leftIn[lane])
		}
	}
	return round
}

const (
	madeUpFloorRound = StatWeightTargetProbeIterations/2/rounds.BlockIterations - 1
	quiet            = 0.1 // Within the target from the first round.
	noisy            = 100 // Needs about 45 rounds.
)

var madeUpTarget = &proto.StatWeightsTarget{EpCi: 0.05}

func agilityHitRequests() *proto.StatWeightRequestsData {
	return madeUpStatWeightRequests([]proto.Stat{proto.Stat_StatAgility, proto.Stat_StatMeleeHitRating}, proto.Stat_StatAgility, proto.Stat_StatAgility)
}

// No lane leaves before the floor, even with every EP within the target from the first round.
func TestStatWeightRuleRunsTheFloor(t *testing.T) {
	rule := madeUpStatWeightRule(agilityHitRequests(), madeUpTarget, math.MaxInt32)
	decided := decideMadeUpRun(t, rule, madeUpRun{stats: map[stats.UnitStat]madeUpStat{
		agilityUnitStat:   {dps: 1, dpsNoise: quiet},
		hitRatingUnitStat: {dps: 3, dpsNoise: quiet},
	}})
	if len(decided.decisions) != madeUpFloorRound+1 || !decided.decisions[madeUpFloorRound].End {
		t.Fatalf("decisions %+v, want the run to end at round %d", decided.decisions, madeUpFloorRound)
	}
	for round, decision := range decided.decisions[:madeUpFloorRound] {
		if len(decision.Leave) > 0 || decision.End {
			t.Errorf("round %d decides %+v before the floor", round, decision)
		}
	}
}

// A stat whose runs repeat the baseline weighs 0 and leaves at the floor, while the reference stat still runs.
func TestStatWeightRuleLetsAStatWithNothingToMeasureLeaveAtTheFloor(t *testing.T) {
	rule := madeUpStatWeightRule(agilityHitRequests(), madeUpTarget, math.MaxInt32)
	decided := decideMadeUpRun(t, rule, madeUpRun{stats: map[stats.UnitStat]madeUpStat{
		agilityUnitStat:   {dps: 1, dpsNoise: noisy},
		hitRatingUnitStat: {repeatsBaseline: true},
	}})
	if got := decided.statLeftIn(t, rule, hitRatingUnitStat); got != madeUpFloorRound {
		t.Errorf("hit rating left in round %d, want the floor's %d", got, madeUpFloorRound)
	}
	if got := decided.statLeftIn(t, rule, agilityUnitStat); got <= madeUpFloorRound {
		t.Errorf("noisy agility left in round %d, want after the floor", got)
	}
}

// The DPS and the HPS reference stats leave in the same round, the first in which both are within the target.
func TestStatWeightRuleLetsTheReferenceStatsLeaveTogether(t *testing.T) {
	intellect := stats.UnitStatFromStat(stats.Intellect)
	requests := madeUpStatWeightRequests([]proto.Stat{proto.Stat_StatAgility, proto.Stat_StatIntellect}, proto.Stat_StatAgility, proto.Stat_StatIntellect)
	target := &proto.StatWeightsTarget{EpCi: 0.05, Metrics: []proto.StatWeightsTargetMetric{
		proto.StatWeightsTargetMetric_StatWeightsTargetMetricDps, proto.StatWeightsTargetMetric_StatWeightsTargetMetricHps,
	}}
	rule := madeUpStatWeightRule(requests, target, math.MaxInt32)
	decided := decideMadeUpRun(t, rule, madeUpRun{stats: map[stats.UnitStat]madeUpStat{
		agilityUnitStat: {dps: 1, hps: 1, dpsNoise: quiet, hpsNoise: quiet},
		intellect:       {hps: 2, hpsNoise: 2 * noisy},
	}})
	agility, intellectLeft := decided.statLeftIn(t, rule, agilityUnitStat), decided.statLeftIn(t, rule, intellect)
	if agility != intellectLeft || agility <= madeUpFloorRound {
		t.Errorf("agility left in round %d and intellect in %d, want one round after the floor", agility, intellectLeft)
	}
	if !rule.refsDone {
		t.Error("the reference stats left and the rule does not know it")
	}
}

// A stat within the target leaves in the round the reference stat leaves, and one that needs more runs on after it,
// each leaving with both its lanes once the reference has.
func TestStatWeightRuleWaitsForTheReferenceStats(t *testing.T) {
	requests := madeUpStatWeightRequests([]proto.Stat{proto.Stat_StatAgility, proto.Stat_StatMeleeHitRating, proto.Stat_StatStrength}, proto.Stat_StatAgility, proto.Stat_StatAgility)
	rule := madeUpStatWeightRule(requests, madeUpTarget, math.MaxInt32)
	decided := decideMadeUpRun(t, rule, madeUpRun{stats: map[stats.UnitStat]madeUpStat{
		agilityUnitStat:   {dps: 1, dpsNoise: noisy},
		hitRatingUnitStat: {dps: 3, dpsNoise: quiet},
		strengthUnitStat:  {dps: 2, dpsNoise: 2 * noisy},
	}})
	reference := decided.statLeftIn(t, rule, agilityUnitStat)
	if reference <= madeUpFloorRound {
		t.Fatalf("noisy agility left in round %d, want after the floor", reference)
	}
	if got := decided.statLeftIn(t, rule, hitRatingUnitStat); got != reference {
		t.Errorf("quiet hit rating left in round %d, want the reference's %d", got, reference)
	}
	if got := decided.statLeftIn(t, rule, strengthUnitStat); got <= reference {
		t.Errorf("noisier strength left in round %d, want after the reference's %d", got, reference)
	}
}

// A hand's speed EP comes out of its DPS row too, so the DPS row that is within the target first runs on with the speed
// row, and the speed's ± is within the target when the two leave.
func TestStatWeightRuleRunsAHandsDpsAndSpeedRowsTogether(t *testing.T) {
	rule := madeUpStatWeightRule(bowStatWeightRequests(StatWeightTargetProbeIterations), madeUpTarget, math.MaxInt32)
	decided := decideMadeUpRun(t, rule, madeUpRun{stats: map[stats.UnitStat]madeUpStat{
		agilityUnitStat:     {dps: 1, dpsNoise: quiet},
		rangedDpsUnitStat:   {dps: 3, dpsNoise: quiet},
		rangedSpeedUnitStat: {dps: 90, dpsNoise: 10 * noisy},
	}})
	speed := decided.statLeftIn(t, rule, rangedSpeedUnitStat)
	if speed <= madeUpFloorRound {
		t.Fatalf("the noisy speed row left in round %d, want after the floor", speed)
	}
	if got := decided.statLeftIn(t, rule, rangedDpsUnitStat); got != speed {
		t.Errorf("the DPS row left in round %d, want the speed row's %d", got, speed)
	}
	result := computeStatWeights(rule.calc())
	if ci := shownEpCi(result, rangedSpeedUnitStat) / statWeightPointsPerUnit(rangedSpeedUnitStat); ci > madeUpTarget.EpCi {
		t.Errorf("the speed shows ± %v per point, want at most %v", ci, madeUpTarget.EpCi)
	}
}

// Records the rule's ± after every decision, and the widest EP ± of the round's stats from that decision's weights.
type statWeightErrorRecorder struct {
	*statWeightRule
	errors, widest []float64
	progress       [][]*proto.StatWeightsStatProgress // After each round.
	targeted       [][]proto.StatWeightsTargetMetric  // After each round.
}

func (r *statWeightErrorRecorder) Decide(round int32, live []int32, blocks []statWeightBlock) rounds.Decision {
	decision := r.statWeightRule.Decide(round, live, blocks)
	r.progress = append(r.progress, r.statProgress)
	r.targeted = append(r.targeted, r.metrics)
	r.errors = append(r.errors, r.errorCi)
	widest := 0.0
	if r.target != nil {
		weights, _ := calcStatWeights(r.calc())
		for stat, lanes := range r.statLanes {
			if !slices.Contains(live, lanes[0]) {
				continue
			}
			unitStat := r.unitStat(stat)
			for _, metric := range r.metrics {
				epStdev := statWeightEpStdev(weights, r.precision.EpReferenceStat, r.precision.HpsReferenceStat, metric, unitStat)
				widest = max(widest, rounds.Z90*epStdev/math.Sqrt(weights.SampleCounts.Get(unitStat)))
			}
		}
	}
	r.widest = append(r.widest, widest)
	return decision
}

// With a target the rule carries the widest EP ± of the stats each round decided, over the target past the floor until
// the run ends. Without one, it carries none.
func TestStatWeightRuleCarriesTheWidestEpCiOfTheStatsItDecided(t *testing.T) {
	requests := madeUpStatWeightRequests([]proto.Stat{proto.Stat_StatAgility, proto.Stat_StatMeleeHitRating, proto.Stat_StatStrength}, proto.Stat_StatAgility, proto.Stat_StatAgility)
	madeUp := map[stats.UnitStat]madeUpStat{
		agilityUnitStat:   {dps: 1, dpsNoise: noisy},
		hitRatingUnitStat: {dps: 3, dpsNoise: quiet},
		strengthUnitStat:  {dps: 2, dpsNoise: 2 * noisy},
	}
	for _, target := range []*proto.StatWeightsTarget{madeUpTarget, nil} {
		rule := &statWeightErrorRecorder{statWeightRule: madeUpStatWeightRule(requests, target, math.MaxInt32)}
		if target == nil {
			rule.statWeightRule = statWeightRuleOver(requests, nil, 1250, 1250)
		}
		if rule.errorCi != 0 {
			t.Fatalf("target %v: ± %v before the first round, want none", target, rule.errorCi)
		}
		for stat, row := range rule.statProgress {
			if row.UnitStat != rule.precision.Stats[stat].UnitStat || row.Progress != 0 || row.Done {
				t.Fatalf("stat %d before the first round is %v, want its unit stat at no progress and not done", stat, row)
			}
		}
		if len(rule.statProgress) != len(rule.statLanes) {
			t.Fatalf("target %v: %d stats before the first round, want %d", target, len(rule.statProgress), len(rule.statLanes))
		}
		decided := decideMadeUpRun(t, rule.statWeightRule, madeUpRun{stats: madeUp, decider: rule})
		last := len(decided.decisions) - 1
		for round, rows := range rule.progress {
			if round > 0 && &rows[0] == &rule.progress[round-1][0] {
				t.Fatalf("round %d reuses the list of the round before", round)
			}
			if target == nil {
				// A fixed count: every stat is as far as the count is run, and done with the last round.
				ran := min(float64(round+1)*rounds.BlockIterations/float64(rule.maxIterations), 1)
				for stat, row := range rows {
					if row.Progress != ran || row.Done != (round == last) {
						t.Errorf("round %d of a fixed count: stat %d is %v, want %v of the count and done only in the last round", round, stat, row, ran)
					}
				}
				continue
			}
			// No stat is further than the reference stat while that runs, and none is past the share of the floor the
			// round has run.
			reference, ofFloor := rows[slices.Index(rule.isReference, true)], float64(round+1)*rounds.BlockIterations/float64(rule.floor)
			for stat, row := range rows {
				left, gone := decided.leftIn[rule.statLanes[stat][0]]
				done := gone && left <= int32(round)
				if row.Done != done || (done && row.Progress != 1) {
					t.Errorf("round %d: stat %d is %v, want done %v, and 1 once done", round, stat, row, done)
				}
				if !done && (row.Progress <= 0 || row.Progress > min(1, ofFloor) || (!reference.Done && row.Progress > reference.Progress)) {
					t.Errorf("round %d: stat %d at %v, want above 0, at most the floor's share %v, and at most the reference stat's %v while that runs", round, stat, row.Progress, ofFloor, reference.Progress)
				}
			}
		}
		for round, got := range rule.errors {
			if got != rule.widest[round] || (target == nil && got != 0) {
				t.Fatalf("target %v, round %d: ± %v, want the widest of the round's stats, %v", target, round, got, rule.widest[round])
			}
			if target != nil && round > madeUpFloorRound && round < last && got <= target.EpCi {
				t.Errorf("round %d: the run goes on at ± %v, within the target", round, got)
			}
		}
		if target != nil && rule.errors[last] > target.EpCi {
			t.Errorf("the run ends at ± %v, over the target %v", rule.errors[last], target.EpCi)
		}
	}
}

// A stat that left is in no later round, its sums stay as they were, and the EP ± the result shows is within the
// target, judged against the reference stat's final weight.
func TestStatWeightRuleReopensNothing(t *testing.T) {
	requests := madeUpStatWeightRequests([]proto.Stat{proto.Stat_StatAgility, proto.Stat_StatMeleeHitRating, proto.Stat_StatStrength}, proto.Stat_StatAgility, proto.Stat_StatAgility)
	rule := madeUpStatWeightRule(requests, madeUpTarget, math.MaxInt32)
	decided := decideMadeUpRun(t, rule, madeUpRun{stats: map[stats.UnitStat]madeUpStat{
		agilityUnitStat:   {dps: 1, dpsNoise: noisy},
		hitRatingUnitStat: {dps: 3, dpsNoise: noisy},
		strengthUnitStat:  {dps: 2, dpsNoise: 3 * noisy},
	}})
	for lane, left := range decided.leftIn {
		for round := left + 1; round < int32(len(decided.live)); round++ {
			if slices.Contains(decided.live[round], lane) {
				t.Errorf("lane %d left in round %d and is live in round %d", lane, left, round)
			}
		}
		if lane != 0 {
			if got, want := rule.lanes[lane].pairs[0].N, (left+1)*rounds.BlockIterations; got != want {
				t.Errorf("lane %d left in round %d with %d pairs, want %d", lane, left, got, want)
			}
		}
	}
	weights, err := calcStatWeights(rule.calc())
	if err != nil {
		t.Fatal(err.Message)
	}
	for stat := range rule.statLanes {
		if !rule.meetsTarget(weights, stat) {
			t.Errorf("stat %d ends over the target", rule.unitStat(stat))
		}
	}
}

// A reference stat with no weight has an EP ± that is not a number, which counts as within the target, so a run with
// nothing to divide by ends at the floor whatever its other stats measure.
func TestStatWeightRuleEndsAtTheFloorWithoutAReferenceWeight(t *testing.T) {
	rule := madeUpStatWeightRule(agilityHitRequests(), madeUpTarget, 3000)
	decided := decideMadeUpRun(t, rule, madeUpRun{stats: map[stats.UnitStat]madeUpStat{
		agilityUnitStat:   {repeatsBaseline: true},
		hitRatingUnitStat: {dps: 3, dpsNoise: noisy},
	}})
	if last := len(decided.decisions) - 1; last != madeUpFloorRound || !decided.decisions[last].End {
		t.Errorf("the run ends in round %d, want the floor's %d", last, madeUpFloorRound)
	}
}

// Only the references of the targeted metrics are reference stats: with DPS alone targeted, the HPS reference stat is
// judged as any other stat and holds back no one.
func TestStatWeightRuleCountsTheTargetedMetricsReferencesAlone(t *testing.T) {
	intellect := stats.UnitStatFromStat(stats.Intellect)
	requests := madeUpStatWeightRequests([]proto.Stat{proto.Stat_StatAgility, proto.Stat_StatIntellect}, proto.Stat_StatAgility, proto.Stat_StatIntellect)
	rule := madeUpStatWeightRule(requests, madeUpTarget, math.MaxInt32)
	decided := decideMadeUpRun(t, rule, madeUpRun{stats: map[stats.UnitStat]madeUpStat{
		agilityUnitStat: {dps: 1, dpsNoise: quiet},
		intellect:       {dps: 2, dpsNoise: 2 * noisy},
	}})
	if got := decided.statLeftIn(t, rule, agilityUnitStat); got != madeUpFloorRound {
		t.Errorf("agility, the DPS reference, left in round %d, want the floor's %d", got, madeUpFloorRound)
	}
	if got := decided.statLeftIn(t, rule, intellect); got <= madeUpFloorRound {
		t.Errorf("noisy intellect left in round %d, want after the floor", got)
	}
}

var (
	dpsMetric       = proto.StatWeightsTargetMetric_StatWeightsTargetMetricDps
	hpsMetric       = proto.StatWeightsTargetMetric_StatWeightsTargetMetricHps
	dpsAndHpsTarget = &proto.StatWeightsTarget{EpCi: madeUpTarget.EpCi, Metrics: []proto.StatWeightsTargetMetric{dpsMetric, hpsMetric}}
)

// Agility is the DPS reference, noisy in DPS, and intellect the HPS reference. Every other weight is quiet, intellect's
// HPS weight aside.
func referenceWeightRun(intellectHps, intellectHpsNoise float64) (*proto.StatWeightRequestsData, map[stats.UnitStat]madeUpStat) {
	intellect := stats.UnitStatFromStat(stats.Intellect)
	requests := madeUpStatWeightRequests([]proto.Stat{proto.Stat_StatAgility, proto.Stat_StatIntellect, proto.Stat_StatMeleeHitRating}, proto.Stat_StatAgility, proto.Stat_StatIntellect)
	return requests, map[stats.UnitStat]madeUpStat{
		agilityUnitStat:   {dps: 1, hps: 1, dpsNoise: noisy, hpsNoise: quiet},
		intellect:         {dps: 2, hps: intellectHps, dpsNoise: quiet, hpsNoise: intellectHpsNoise},
		hitRatingUnitStat: {dps: 3, hps: 3, dpsNoise: quiet, hpsNoise: quiet},
	}
}

// A targeted metric leaves the target in a round from the floor on whose reference weight is within its ± of 0, and
// stays out, through Save and Load and after the weight grows clear of 0. The HPS reference then holds no stat back, so
// every stat leaves in the round it leaves when DPS alone is targeted. The result reads the dropped metric's EPs as 0
// and keeps its weights.
func TestStatWeightRuleDropsAMetricWhoseReferenceWeighsNothing(t *testing.T) {
	agility := int(proto.Stat_StatAgility)
	for _, c := range []struct {
		name         string
		intellectHps float64
		endsClear    bool // Its weight ends outside its ± of 0, where a rule that tested a drop again would let HPS back in.
	}{
		{"a weight of 0", 0, false},
		{"a small weight, unclear for a few rounds", 0.08, true},
	} {
		requests, madeUp := referenceWeightRun(c.intellectHps, noisy)
		rule := &statWeightErrorRecorder{statWeightRule: madeUpStatWeightRule(requests, dpsAndHpsTarget, 50000)}
		decided := decideMadeUpRun(t, rule.statWeightRule, madeUpRun{stats: madeUp, decider: rule})
		dpsAlone := madeUpStatWeightRule(requests, madeUpTarget, 50000)
		decidedDpsAlone := decideMadeUpRun(t, dpsAlone, madeUpRun{stats: madeUp})

		dropped := slices.IndexFunc(rule.targeted, func(metrics []proto.StatWeightsTargetMetric) bool { return !slices.Contains(metrics, hpsMetric) })
		if dropped < 0 {
			t.Fatalf("%s: HPS never left the target", c.name)
		}
		if dropped < madeUpFloorRound {
			t.Fatalf("%s: HPS left the target in round %d, want a round from the floor's %d on", c.name, dropped, madeUpFloorRound)
		}
		for round, metrics := range rule.targeted[dropped:] {
			if !slices.Equal(metrics, []proto.StatWeightsTargetMetric{dpsMetric}) {
				t.Fatalf("%s: HPS left the target in round %d, and round %d targets %v", c.name, dropped, dropped+round, metrics)
			}
		}
		result := computeStatWeights(rule.calc())
		if !slices.Equal(result.DroppedMetrics, []proto.StatWeightsTargetMetric{hpsMetric}) {
			t.Errorf("%s: the result names %v as dropped, want HPS", c.name, result.DroppedMetrics)
		}
		weight, stdev, n := result.Hps.Weights.Stats[stats.Intellect], result.Hps.WeightsStdev.Stats[stats.Intellect], result.SampleCounts.Stats[stats.Intellect]
		if ci := rounds.HalfWidth(rounds.Z50, stdev, n); c.endsClear && math.Abs(weight) < ci {
			t.Errorf("%s: intellect's HPS weight ends at %v ± %v, want it clear of 0", c.name, weight, ci)
		}
		if ep, epStdev := result.Hps.EpValues.Stats[agility], result.Hps.EpValuesStdev.Stats[agility]; ep != 0 || epStdev != 0 {
			t.Errorf("%s: agility's HPS EP is %v ± %v, want 0 ± 0", c.name, ep, epStdev)
		}
		if weight, stdev := result.Hps.Weights.Stats[agility], result.Hps.WeightsStdev.Stats[agility]; weight == 0 || stdev == 0 {
			t.Errorf("%s: agility's HPS weight is %v ± %v, want it kept", c.name, weight, stdev)
		}
		if ep := result.Dps.EpValues.Stats[agility]; ep == 0 {
			t.Errorf("%s: agility's DPS EP is 0, want it measured", c.name)
		}
		for _, data := range requests.Rule.Weights.Stats {
			stat := stats.UnitStatFromIdx(int(data.UnitStat))
			if got, want := decided.statLeftIn(t, rule.statWeightRule, stat), decidedDpsAlone.statLeftIn(t, dpsAlone, stat); got != want {
				t.Errorf("%s: stat %d left in round %d, want round %d, as with DPS alone targeted", c.name, stat, got, want)
			}
		}
		reloaded := newStatWeightRule(&proto.RoundRule{MaxIterations: rule.maxIterations, Weights: rule.precision})
		reloaded.Load(roundTrip(t, rule.Save()))
		if !slices.Equal(reloaded.metrics, rule.metrics) || !slices.Equal(reloaded.isReference, rule.isReference) {
			t.Errorf("%s: after Save and Load the rule targets %v with reference stats %v, want %v and %v", c.name, reloaded.metrics, reloaded.isReference, rule.metrics, rule.isReference)
		}
	}
	if !slices.Equal(dpsAndHpsTarget.Metrics, []proto.StatWeightsTargetMetric{dpsMetric, hpsMetric}) {
		t.Errorf("the request's target holds %v, want the metrics it was sent with", dpsAndHpsTarget.Metrics)
	}
}

// A targeted metric whose reference weight is small but clear of 0 stays targeted, its EPs hold the run past the round
// it ends in when DPS alone is targeted, and every EP in it ends within the target.
func TestStatWeightRuleKeepsAMetricWhoseReferenceWeighsLittle(t *testing.T) {
	requests, madeUp := referenceWeightRun(0.4, noisy)
	rule := &statWeightErrorRecorder{statWeightRule: madeUpStatWeightRule(requests, dpsAndHpsTarget, 50000)}
	decided := decideMadeUpRun(t, rule.statWeightRule, madeUpRun{stats: madeUp, decider: rule})
	dpsAlone := madeUpStatWeightRule(requests, madeUpTarget, 50000)
	decidedDpsAlone := decideMadeUpRun(t, dpsAlone, madeUpRun{stats: madeUp})
	for round, metrics := range rule.targeted {
		if !slices.Equal(metrics, dpsAndHpsTarget.Metrics) {
			t.Fatalf("round %d targets %v, want %v", round, metrics, dpsAndHpsTarget.Metrics)
		}
	}
	weights, err := calcStatWeights(rule.calc())
	if err != nil {
		t.Fatal(err.Message)
	}
	for stat := range rule.statLanes {
		if ci := rule.epCi(weights, stat, hpsMetric); ci > dpsAndHpsTarget.EpCi {
			t.Errorf("stat %d ends at an HPS EP ± of %v, over the target", rule.unitStat(stat), ci)
		}
	}
	if got, dpsOnly := len(decided.decisions), len(decidedDpsAlone.decisions); got <= dpsOnly {
		t.Errorf("the run ends after %d rounds, want more than the %d it runs with DPS alone targeted", got, dpsOnly)
	}
}

// With every targeted metric dropped no EP holds a lane, and the run ends at the floor.
func TestStatWeightRuleEndsAtTheFloorWhenEveryMetricDrops(t *testing.T) {
	rule := madeUpStatWeightRule(agilityHitRequests(), madeUpTarget, 3000)
	decided := decideMadeUpRun(t, rule, madeUpRun{stats: map[stats.UnitStat]madeUpStat{
		agilityUnitStat:   {dpsNoise: noisy},
		hitRatingUnitStat: {dps: 3, dpsNoise: noisy},
	}})
	if last := len(decided.decisions) - 1; last != madeUpFloorRound || !decided.decisions[last].End {
		t.Errorf("the run ends in round %d, want the floor's %d", last, madeUpFloorRound)
	}
	if len(rule.metrics) != 0 {
		t.Errorf("the rule still targets %v, want none", rule.metrics)
	}
}

// While the reference stat runs, a stat already within the target is projected to run as far as the reference: one
// more lane at the reference's count, so 4 lanes' worth against the 3 of the reference and the baseline alone.
func TestStatWeightRuleProjectsTheWaitForTheReferenceStats(t *testing.T) {
	agility := madeUpStat{dps: 1, dpsNoise: noisy}
	withHit := madeUpStatWeightRule(agilityHitRequests(), madeUpTarget, math.MaxInt32)
	decidedWithHit := decideMadeUpRun(t, withHit, madeUpRun{stats: map[stats.UnitStat]madeUpStat{
		agilityUnitStat:   agility,
		hitRatingUnitStat: {dps: 3, dpsNoise: quiet},
	}})
	alone := madeUpStatWeightRule(madeUpStatWeightRequests([]proto.Stat{proto.Stat_StatAgility}, proto.Stat_StatAgility, proto.Stat_StatAgility), madeUpTarget, math.MaxInt32)
	decidedAlone := decideMadeUpRun(t, alone, madeUpRun{stats: map[stats.UnitStat]madeUpStat{agilityUnitStat: agility}})

	reference := decidedAlone.statLeftIn(t, alone, agilityUnitStat)
	if got := decidedWithHit.statLeftIn(t, withHit, agilityUnitStat); got != reference || reference <= madeUpFloorRound {
		t.Fatalf("agility left in rounds %d and %d, want the same round after the floor", got, reference)
	}
	for round := range reference {
		if got, want := decidedWithHit.decisions[round].ProjectedIterations, decidedAlone.decisions[round].ProjectedIterations; got*3 != want*4 {
			t.Errorf("round %d projects %d with hit rating and %d without, want 4 lanes' worth against 3", round, got, want)
		}
	}
}

// The baseline stays in every round until the last stat leaves, and leaves with it in the round that ends the run.
func TestStatWeightRuleLetsTheBaselineLeaveLast(t *testing.T) {
	rule := madeUpStatWeightRule(agilityHitRequests(), madeUpTarget, math.MaxInt32)
	decided := decideMadeUpRun(t, rule, madeUpRun{stats: map[stats.UnitStat]madeUpStat{
		agilityUnitStat:   {dps: 1, dpsNoise: quiet},
		hitRatingUnitStat: {dps: 3, dpsNoise: 2 * noisy},
	}})
	last := len(decided.decisions) - 1
	for round, decision := range decided.decisions {
		if ends := round == last; decision.End != ends || slices.Contains(decision.Leave, 0) != ends {
			t.Errorf("round %d ends %v and lets the baseline leave %v, want both only in the last round", round, decision.End, slices.Contains(decision.Leave, 0))
		}
	}
	if got := decided.statLeftIn(t, rule, hitRatingUnitStat); got != int32(last) {
		t.Errorf("the last stat left in round %d, the run ends in %d", got, last)
	}
	if got, want := decided.decisions[last].Leave, decided.live[last]; !slices.Equal(got, want) {
		t.Errorf("the last round lets %v leave, want every lane live in it, %v", got, want)
	}
}

// At the cap every lane leaves, the reference stats included, whatever the target asks.
func TestStatWeightRuleStopsAtTheCap(t *testing.T) {
	const maxIterations = 700
	rule := madeUpStatWeightRule(agilityHitRequests(), madeUpTarget, maxIterations)
	decided := decideMadeUpRun(t, rule, madeUpRun{stats: map[stats.UnitStat]madeUpStat{
		agilityUnitStat:   {dps: 1, dpsNoise: noisy},
		hitRatingUnitStat: {dps: 3, dpsNoise: noisy},
	}})
	capRound := int32(maxIterations/rounds.BlockIterations - 1)
	if got := int32(len(decided.decisions) - 1); got != capRound || !decided.decisions[capRound].End {
		t.Fatalf("the run ends in round %d, want the cap's %d", got, capRound)
	}
	for round, decision := range decided.decisions {
		if decision.End {
			continue
		}
		if len(decision.Leave) > 0 {
			t.Errorf("round %d lets %v leave before the cap", round, decision.Leave)
		}
		if lanes := int64(len(rule.lanes)); decision.ProjectedIterations < lanes*int64(rule.floor) || decision.ProjectedIterations > lanes*maxIterations {
			t.Errorf("round %d projects %d iterations, want between the floor's %d and the cap's %d", round, decision.ProjectedIterations, lanes*int64(rule.floor), lanes*maxIterations)
		}
	}
}

// Two stats whose lanes sim the same values leave in the same round.
func TestStatWeightRuleDecidesIdenticalLanesAlike(t *testing.T) {
	requests := madeUpStatWeightRequests([]proto.Stat{proto.Stat_StatAgility, proto.Stat_StatStrength, proto.Stat_StatStamina}, proto.Stat_StatAgility, proto.Stat_StatAgility)
	rule := madeUpStatWeightRule(requests, madeUpTarget, math.MaxInt32)
	decided := decideMadeUpRun(t, rule, madeUpRun{
		stats: map[stats.UnitStat]madeUpStat{
			agilityUnitStat:  {dps: 1, dpsNoise: quiet},
			strengthUnitStat: {dps: 2, dpsNoise: 2 * noisy},
			staminaUnitStat:  {dps: 2, dpsNoise: 2 * noisy},
		},
		sharesNoiseWith: map[stats.UnitStat]stats.UnitStat{staminaUnitStat: strengthUnitStat},
	})
	strength, stamina := decided.statLeftIn(t, rule, strengthUnitStat), decided.statLeftIn(t, rule, staminaUnitStat)
	if strength != stamina || strength <= madeUpFloorRound {
		t.Errorf("strength left in round %d and stamina in %d, want the same round after the floor", strength, stamina)
	}
}

// A percent stat meets the target per rating point: crit percent, whose runs move the sim as far as crit rating's
// percent worth of rating does, leaves in crit rating's round.
func TestStatWeightRuleJudgesAPercentStatPerRatingPoint(t *testing.T) {
	critRating := stats.UnitStatFromStat(stats.MeleeCritRating)
	critPercent := stats.UnitStatFromPseudoStat(proto.PseudoStat_PseudoStatRangedCritPercent)
	requests := buildStatWeightRequests(&proto.StatWeightsRequest{
		Player:             &proto.Player{},
		Encounter:          &proto.Encounter{},
		SimOptions:         &proto.SimOptions{Iterations: StatWeightTargetProbeIterations, RandomSeed: 1},
		StatsToWeigh:       []proto.Stat{proto.Stat_StatAgility, proto.Stat_StatMeleeCritRating},
		PseudoStatsToWeigh: []proto.PseudoStat{proto.PseudoStat_PseudoStatRangedCritPercent},
		EpReferenceStat:    proto.Stat_StatAgility,
		HpsReferenceStat:   proto.Stat_StatAgility.Enum(),
	})
	rule := madeUpStatWeightRule(requests, madeUpTarget, math.MaxInt32)
	decided := decideMadeUpRun(t, rule, madeUpRun{
		stats: map[stats.UnitStat]madeUpStat{
			agilityUnitStat: {dps: 1, dpsNoise: quiet},
			critRating:      {dps: 3, dpsNoise: noisy},
			critPercent:     {dps: 3 * PhysicalCritRatingPerCritPercent, dpsNoise: noisy},
		},
		sharesNoiseWith: map[stats.UnitStat]stats.UnitStat{critPercent: critRating},
	})
	rating, percent := decided.statLeftIn(t, rule, critRating), decided.statLeftIn(t, rule, critPercent)
	if rating != percent || rating <= madeUpFloorRound {
		t.Errorf("crit rating left in round %d and crit percent in %d, want the same round after the floor", rating, percent)
	}
}

// Without a target every lane runs the count and leaves in the last round, and every round projects that count.
func TestStatWeightRuleRunsAFixedCount(t *testing.T) {
	const iterations = 250
	rule := statWeightRuleOver(agilityHitRequests(), nil, iterations, iterations)
	decided := decideMadeUpRun(t, rule, madeUpRun{stats: map[stats.UnitStat]madeUpStat{
		agilityUnitStat:   {dps: 1, dpsNoise: noisy},
		hitRatingUnitStat: {dps: 3, dpsNoise: noisy},
	}})
	if len(decided.decisions) != 3 || !decided.decisions[2].End {
		t.Fatalf("decisions %+v, want 3 rounds, the last one ending the run", decided.decisions)
	}
	for round, decision := range decided.decisions[:2] {
		if len(decision.Leave) > 0 || decision.End || decision.ProjectedIterations != int64(len(rule.lanes))*iterations {
			t.Errorf("round %d decides %+v, want every lane on at %d iterations each", round, decision, iterations)
		}
	}
}

// Each lane's deaths count as whole iterations: over the floor's rounds with a target, which every lane runs, and over
// every round without one.
func TestStatWeightRuleCountsDeathsOverTheSharedRounds(t *testing.T) {
	// Lane 0 dies in 10 of every block's 100 iterations, every other lane in 30, and 90 of 100 after the floor.
	chance := func(lane, round int32) float64 {
		if round > madeUpFloorRound {
			return 0.9
		}
		return Ternary(lane == 0, 0.1, 0.3)
	}
	madeUp := map[stats.UnitStat]madeUpStat{agilityUnitStat: {dps: 1, dpsNoise: noisy}, hitRatingUnitStat: {dps: 3, dpsNoise: noisy}}

	targeted := madeUpStatWeightRule(agilityHitRequests(), madeUpTarget, 1000)
	decideMadeUpRun(t, targeted, madeUpRun{stats: madeUp, chanceOfDeath: chance})
	calc := targeted.calc()
	if calc.BaseChanceOfDeath != 0.1 || calc.StatPairs[0].High.ChanceOfDeath != 0.3 {
		t.Errorf("Target ±: chances of death %v and %v past the floor, want the floor's 0.1 and 0.3", calc.BaseChanceOfDeath, calc.StatPairs[0].High.ChanceOfDeath)
	}

	fixed := statWeightRuleOver(agilityHitRequests(), nil, 1000, 1000)
	decideMadeUpRun(t, fixed, madeUpRun{stats: madeUp, chanceOfDeath: chance})
	calc = fixed.calc()
	if calc.BaseChanceOfDeath != 0.5 || calc.StatPairs[0].High.ChanceOfDeath != 0.6 {
		t.Errorf("fixed: chances of death %v and %v, want every round's 0.5 and 0.6", calc.BaseChanceOfDeath, calc.StatPairs[0].High.ChanceOfDeath)
	}
}
