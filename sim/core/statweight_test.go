package core

import (
	"math"
	"slices"
	"strings"
	"testing"

	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/rounds"
	"github.com/wowsims/tbc/sim/core/stats"
	googleProto "google.golang.org/protobuf/proto"
)

// A distribution over values, with the aggregate data a sim result carries.
func statWeightDistribution(values []float64) *proto.DistributionMetrics {
	var aggr aggregator
	for _, value := range values {
		aggr.add(value)
	}
	mean, stdev := aggr.meanAndStdDev()
	return &proto.DistributionMetrics{Avg: mean, Stdev: stdev, AllValues: values, AggregatorData: &proto.AggregatorData{N: int32(aggr.n), SumSq: aggr.sumSq}}
}

func statWeightMetrics(dps float64) *proto.UnitMetrics {
	distribution := func(v float64) *proto.DistributionMetrics {
		return statWeightDistribution([]float64{v, v})
	}
	return &proto.UnitMetrics{Dps: distribution(dps), Hps: distribution(0), Threat: distribution(0), Dtps: distribution(0), Tmi: distribution(0)}
}

func statWeightResult(dps float64) *proto.RaidSimResult {
	return onePlayerResult(statWeightMetrics(dps))
}

// A request for the roster tests: one player, no gear.
func rosterStatWeightsRequest() *proto.StatWeightsRequest {
	return &proto.StatWeightsRequest{
		Player:           &proto.Player{Name: "Weighted player"},
		Encounter:        MakeSingleTargetEncounter(0),
		SimOptions:       &proto.SimOptions{Iterations: 2, RandomSeed: 1, IsTest: true},
		StatsToWeigh:     []proto.Stat{proto.Stat_StatAttackPower},
		EpReferenceStat:  proto.Stat_StatAttackPower,
		HpsReferenceStat: proto.Stat_StatAttackPower.Enum(),
	}
}

func TestStatWeightsRaidPreservesTheRequestedRoster(t *testing.T) {
	request := rosterStatWeightsRequest()
	request.Raid = SinglePlayerRaidProto(request.Player, &proto.PartyBuffs{}, &proto.RaidBuffs{}, &proto.Debuffs{})
	request.Raid.TargetDummies = 9
	request.Raid.NumActiveParties = 2
	request.Raid.Parties = append(request.Raid.Parties, &proto.Party{Players: []*proto.Player{{Name: "Other party"}}})
	request.Raid.Tanks = []*proto.UnitReference{{Type: proto.UnitReference_Player, Index: 1}}
	request.Tanks = []*proto.UnitReference{{Type: proto.UnitReference_Player, Index: 0}}
	original := googleProto.Clone(request.Raid).(*proto.Raid)
	request.Player = googleProto.Clone(request.Player).(*proto.Player)
	request.Player.Name = "Weighted player"

	got := statWeightsRaidProto(request)
	want := googleProto.Clone(original).(*proto.Raid)
	want.Parties[0].Players[0] = request.Player
	want.Tanks = request.Tanks
	if !googleProto.Equal(got, want) {
		t.Errorf("stat-weight raid = %v, want the requested roster with the weighted player and tanks", got)
	}
	if !googleProto.Equal(request.Raid, original) {
		t.Fatal("building the stat-weight raid changed the request's roster")
	}
	request.Raid = nil
	want = SinglePlayerRaidProto(request.Player, request.PartyBuffs, request.RaidBuffs, request.Debuffs)
	want.Tanks = request.Tanks
	if !googleProto.Equal(statWeightsRaidProto(request), want) {
		t.Fatal("a request without a roster did not use the single-player raid")
	}
}

// A stat's runs below and above the baseline, and low is nil for a stat simulated above it only.
type statWeightStatRuns struct {
	statData  *proto.StatWeightsStatData
	low, high *proto.RaidSimResult
}

func isHitRatingRuns(runs statWeightStatRuns) bool {
	return runs.statData.UnitStat == int32(hitRatingUnitStat)
}

// A whole stat run paired with the baseline's first iterations, with the run's own chance of death.
func pairStatWeightRun(baseline rounds.MetricValues, run *proto.RaidSimResult) *proto.StatWeightsSidePairs {
	var pairs statWeightPairs
	pairs.add(baseline, rounds.MetricValuesOf(run))
	side := pairs.proto()
	side.ChanceOfDeath = run.RaidMetrics.Parties[0].Players[0].ChanceOfDeath
	return side
}

// The calc request for stat runs over the baseline's first iterations.
func pairedStatWeightCalc(requests *proto.StatWeightRequestsData, base *proto.RaidSimResult, runs []statWeightStatRuns) *proto.StatWeightsCalcRequest {
	baseline := rounds.MetricValuesOf(base)
	calc := &proto.StatWeightsCalcRequest{
		EpReferenceStat:    requests.EpReferenceStat,
		HpsReferenceStat:   requests.HpsReferenceStat,
		BaselineIterations: int32(len(baseline[0])),
		BaseChanceOfDeath:  base.RaidMetrics.Parties[0].Players[0].ChanceOfDeath,
	}
	for _, statRuns := range runs {
		pairs := &proto.StatWeightsStatPairs{StatData: statRuns.statData, High: pairStatWeightRun(baseline, statRuns.high)}
		if statRuns.low != nil {
			pairs.Low = pairStatWeightRun(baseline, statRuns.low)
		}
		if weaponHandOfSpeedRow(statRuns.statData) != nil {
			pairs.High = pairStatWeightRun(rounds.MetricValuesOf(statRuns.low), statRuns.high)
		}
		calc.StatPairs = append(calc.StatPairs, pairs)
	}
	return calc
}

const syntheticBaselineDps = 1000.0

// Builds the stat weight requests and answers each sub-sim with what run gives for its stat and modifier,
// the baseline at a modifier of 0.
func syntheticStatWeightCalc(statsToWeigh []proto.Stat, pseudoStatsToWeigh []proto.PseudoStat, run func(stats.UnitStat, float64) *proto.RaidSimResult) (*proto.StatWeightRequestsData, *proto.StatWeightsCalcRequest) {
	requests := buildStatWeightRequests(&proto.StatWeightsRequest{
		Player:             &proto.Player{},
		Encounter:          &proto.Encounter{},
		SimOptions:         &proto.SimOptions{Iterations: 10, RandomSeed: 1},
		StatsToWeigh:       statsToWeigh,
		PseudoStatsToWeigh: pseudoStatsToWeigh,
		EpReferenceStat:    proto.Stat_StatAgility,
		HpsReferenceStat:   proto.Stat_StatAgility.Enum(),
	})

	var runs []statWeightStatRuns
	for _, request := range requests.StatSimRequests {
		stat := stats.UnitStatFromIdx(int(request.StatData.UnitStat))
		statRuns := statWeightStatRuns{statData: request.StatData, high: run(stat, request.StatData.ModHigh)}
		if request.RequestLow != nil {
			statRuns.low = run(stat, request.StatData.ModLow)
		}
		runs = append(runs, statRuns)
	}

	return requests, pairedStatWeightCalc(requests, run(agilityUnitStat, 0), runs)
}

// Computes the weights with each sub-sim at the DPS dpsGain gives its stat and modifier over the baseline.
func runSyntheticStatWeightsWithDpsGain(statsToWeigh []proto.Stat, pseudoStatsToWeigh []proto.PseudoStat, dpsGain func(stats.UnitStat, float64) float64) (*proto.StatWeightRequestsData, *proto.StatWeightsResult) {
	requests, calc := syntheticStatWeightCalc(statsToWeigh, pseudoStatsToWeigh, func(stat stats.UnitStat, mod float64) *proto.RaidSimResult {
		return statWeightResult(syntheticBaselineDps + dpsGain(stat, mod))
	})
	return requests, computeStatWeights(calc)
}

// Computes the weights with every stat worth its dpsPerPoint for each point, however many it gains.
func runSyntheticStatWeights(t *testing.T, statsToWeigh []proto.Stat, pseudoStatsToWeigh []proto.PseudoStat, dpsPerPoint map[stats.UnitStat]float64) (*proto.StatWeightRequestsData, *proto.StatWeightsResult) {
	t.Helper()
	return runSyntheticStatWeightsWithDpsGain(statsToWeigh, pseudoStatsToWeigh, func(stat stats.UnitStat, mod float64) float64 {
		return dpsPerPoint[stat] * mod
	})
}

func protoUnitStat(unitStats *proto.UnitStats, stat stats.UnitStat) float64 {
	if stat.IsStat() {
		return unitStats.Stats[stat.StatIdx()]
	}
	return unitStats.PseudoStats[stat.PseudoStatIdx()]
}

func simulatesStat(requests *proto.StatWeightRequestsData, stat stats.UnitStat) bool {
	for _, request := range requests.StatSimRequests {
		if request.StatData.UnitStat == int32(stat) {
			return true
		}
	}
	return false
}

var (
	agilityUnitStat   = stats.UnitStatFromStat(stats.Agility)
	hitRatingUnitStat = stats.UnitStatFromStat(stats.MeleeHitRating)
	meleeHitUnitStat  = stats.UnitStatFromPseudoStat(proto.PseudoStat_PseudoStatMeleeHitPercent)
	rangedHitUnitStat = stats.UnitStatFromPseudoStat(proto.PseudoStat_PseudoStatRangedHitPercent)
	fireHitUnitStat   = stats.UnitStatFromPseudoStat(proto.PseudoStat_PseudoStatSchoolHitPercentFire)
)

// TBC weighs melee hit, spell hit and expertise rating and every hit percent above the baseline only: a run below
// would measure points the player already has toward a cap. Every other stat runs on both sides, the crit percents
// included.
func TestStatWeightsWeighHitAndExpertiseAboveTheBaselineOnly(t *testing.T) {
	aboveOnly := []stats.UnitStat{
		hitRatingUnitStat,
		stats.UnitStatFromStat(stats.SpellHitRating),
		stats.UnitStatFromStat(stats.ExpertiseRating),
		meleeHitUnitStat,
		rangedHitUnitStat,
		stats.UnitStatFromPseudoStat(proto.PseudoStat_PseudoStatSpellHitPercent),
		fireHitUnitStat,
	}
	for _, c := range []struct {
		name         string
		statsToWeigh []proto.Stat
		pseudoStats  []proto.PseudoStat
	}{
		{"ratings", []proto.Stat{
			proto.Stat_StatAgility, proto.Stat_StatMeleeHitRating, proto.Stat_StatSpellHitRating, proto.Stat_StatExpertiseRating,
			proto.Stat_StatMeleeCritRating, proto.Stat_StatSpellCritRating, proto.Stat_StatMeleeHasteRating, proto.Stat_StatArmor,
		}, nil},
		{"percents", []proto.Stat{proto.Stat_StatAgility, proto.Stat_StatExpertiseRating}, []proto.PseudoStat{
			proto.PseudoStat_PseudoStatMeleeHitPercent, proto.PseudoStat_PseudoStatRangedHitPercent, proto.PseudoStat_PseudoStatSpellHitPercent,
			proto.PseudoStat_PseudoStatSchoolHitPercentFire, proto.PseudoStat_PseudoStatMeleeCritPercent, proto.PseudoStat_PseudoStatMainHandDps,
		}},
	} {
		t.Run(c.name, func(t *testing.T) {
			requests, _ := runSyntheticStatWeights(t, c.statsToWeigh, c.pseudoStats, map[stats.UnitStat]float64{agilityUnitStat: 1})
			for _, request := range requests.StatSimRequests {
				stat := stats.UnitStatFromIdx(int(request.StatData.UnitStat))
				wantAboveOnly := slices.Contains(aboveOnly, stat)
				if got := request.RequestLow == nil; got != wantAboveOnly {
					t.Errorf("stat %d has no run below the baseline = %v, want %v", stat, got, wantAboveOnly)
				}
				if got := request.StatData.ModLow == 0; got != wantAboveOnly {
					t.Errorf("stat %d ModLow = %v, want it 0 = %v", stat, request.StatData.ModLow, wantAboveOnly)
				}
				if request.StatData.ModHigh <= 0 {
					t.Errorf("stat %d ModHigh = %v, want a run above the baseline", stat, request.StatData.ModHigh)
				}
			}
		})
	}
}

// A stat weighed above the baseline only has no lane below it, and its weight, samples and lanes come from the side
// above alone: the rule's lanes and the calc's pairs carry no low side for it.
func TestStatWeightsWeighAOneSidedStatFromItsHighSideAlone(t *testing.T) {
	requests, calc := syntheticStatWeightCalc([]proto.Stat{proto.Stat_StatAgility, proto.Stat_StatMeleeHitRating}, nil, func(stat stats.UnitStat, mod float64) *proto.RaidSimResult {
		return statWeightResult(syntheticBaselineDps + map[stats.UnitStat]float64{agilityUnitStat: 1, hitRatingUnitStat: 3}[stat]*mod)
	})
	hit := slices.IndexFunc(requests.StatSimRequests, func(r *proto.StatWeightsStatRequestData) bool { return r.StatData.UnitStat == int32(hitRatingUnitStat) })
	if hit < 0 || requests.StatSimRequests[hit].RequestLow != nil {
		t.Fatalf("melee hit rating requests %v, want a run above the baseline alone", requests.StatSimRequests)
	}
	if lanes := statWeightLaneRequests(requests); len(lanes) != 1+2+1 {
		t.Errorf("%d lanes, want the baseline, agility's two and melee hit rating's one", len(lanes))
	}
	rule := newStatWeightRule(requests.Rule)
	if got := rule.statLanes[slices.IndexFunc(rule.precision.Stats, func(d *proto.StatWeightsStatData) bool { return d.UnitStat == int32(hitRatingUnitStat) })]; len(got) != 1 || rule.lanes[got[0]].low {
		t.Errorf("melee hit rating's rule lanes %v, want one above the baseline", got)
	}
	pairs := calc.StatPairs[slices.IndexFunc(calc.StatPairs, func(p *proto.StatWeightsStatPairs) bool { return p.StatData.UnitStat == int32(hitRatingUnitStat) })]
	if pairs.Low != nil {
		t.Errorf("melee hit rating's pairs carry a low side %v", pairs.Low)
	}

	result := computeStatWeights(calc)
	perSide := float64(len(statWeightMetrics(syntheticBaselineDps).Dps.AllValues))
	if got := protoUnitStat(result.Dps.Weights, hitRatingUnitStat); math.Abs(got-3) > 1e-9 {
		t.Errorf("melee hit rating weight = %v, want 3", got)
	}
	if got := protoUnitStat(result.Dps.EpValues, hitRatingUnitStat); math.Abs(got-3) > 1e-9 {
		t.Errorf("melee hit rating EP = %v, want 3", got)
	}
	if got := protoUnitStat(result.SampleCounts, hitRatingUnitStat); got != perSide {
		t.Errorf("melee hit rating samples = %v, want the one side's %v", got, perSide)
	}
	if got := protoUnitStat(result.StepBelow, hitRatingUnitStat); got != 0 {
		t.Errorf("melee hit rating step below = %v, want 0", got)
	}
}

// Weighing a melee or spell hit or crit percent leaves its rating unsimulated, and the melee hit and crit rating
// weights are filled in from the percents' weights.
func TestStatWeightsDropTheRatingBehindAWeighedPercent(t *testing.T) {
	meleeCrit := stats.UnitStatFromPseudoStat(proto.PseudoStat_PseudoStatMeleeCritPercent)
	requests, result := runSyntheticStatWeights(t,
		[]proto.Stat{proto.Stat_StatAgility, proto.Stat_StatMeleeHitRating, proto.Stat_StatSpellHitRating, proto.Stat_StatMeleeCritRating, proto.Stat_StatSpellCritRating},
		[]proto.PseudoStat{proto.PseudoStat_PseudoStatMeleeHitPercent, proto.PseudoStat_PseudoStatRangedHitPercent, proto.PseudoStat_PseudoStatSpellHitPercent,
			proto.PseudoStat_PseudoStatMeleeCritPercent, proto.PseudoStat_PseudoStatSpellCritPercent},
		map[stats.UnitStat]float64{agilityUnitStat: 1, meleeHitUnitStat: 25, rangedHitUnitStat: 10, meleeCrit: 30})

	for _, rating := range []stats.Stat{stats.MeleeHitRating, stats.SpellHitRating, stats.MeleeCritRating, stats.SpellCritRating} {
		if simulatesStat(requests, stats.UnitStatFromStat(rating)) {
			t.Errorf("a sub-sim for %v, whose percent is weighed", rating)
		}
	}
	if got, want := result.Dps.Weights.Stats[stats.MeleeHitRating], (25.0+10.0)/PhysicalHitRatingPerHitPercent; math.Abs(got-want) > 1e-9 {
		t.Errorf("melee hit rating weight = %v, want the melee and ranged percents' %v", got, want)
	}
	if got, want := result.Dps.Weights.Stats[stats.MeleeCritRating], 30/SpellCritRatingPerCritPercent; math.Abs(got-want) > 1e-9 {
		t.Errorf("melee crit rating weight = %v, want the melee crit percent's %v", got, want)
	}
	if got := result.SampleCounts.Stats[stats.MeleeHitRating]; got != 0 {
		t.Errorf("melee hit rating samples = %v, want none: the weight is filled in, not measured", got)
	}
}

// A school's hit percent steps up by 10 spell hit rating's worth of percent and is weighed per spell hit rating point.
// Deciding a run calculates the weights every round from the same stat data, so the conversion must not pile up.
func TestStatWeightsWeighSchoolHitPerSpellHitRating(t *testing.T) {
	const perPercent = 23.2
	requests, calc := syntheticStatWeightCalc([]proto.Stat{proto.Stat_StatAgility}, []proto.PseudoStat{proto.PseudoStat_PseudoStatSchoolHitPercentFire},
		func(stat stats.UnitStat, mod float64) *proto.RaidSimResult {
			return statWeightResult(syntheticBaselineDps + map[stats.UnitStat]float64{agilityUnitStat: 1, fireHitUnitStat: perPercent}[stat]*mod)
		})
	fire := requests.StatSimRequests[slices.IndexFunc(requests.StatSimRequests, func(r *proto.StatWeightsStatRequestData) bool { return r.StatData.UnitStat == int32(fireHitUnitStat) })]
	if want := 10 / SpellHitRatingPerHitPercent; math.Abs(fire.StatData.ModHigh-want) > 1e-12 || fire.StatData.ModLow != 0 {
		t.Fatalf("fire hit steps %v and %v, want +%v percent", fire.StatData.ModLow, fire.StatData.ModHigh, want)
	}
	stepAbove := fire.StatData.ModHigh

	for pass := range 3 {
		result := computeStatWeights(calc)
		if got, want := protoUnitStat(result.Dps.Weights, fireHitUnitStat), perPercent/SpellHitRatingPerHitPercent; math.Abs(got-want) > 1e-9 {
			t.Errorf("pass %d: fire hit weight = %v, want %v per spell hit rating point", pass, got, want)
		}
		if got := protoUnitStat(result.StepAbove, fireHitUnitStat); got != stepAbove {
			t.Errorf("pass %d: fire hit step above = %v, want the percent step %v", pass, got, stepAbove)
		}
	}
	if fire.StatData.ModHigh != stepAbove {
		t.Errorf("calculating the weights changed the stat data's step to %v", fire.StatData.ModHigh)
	}
}

// The points in one unit of a weighed stat, which a Target ± run's EP ± is judged per.
func TestStatWeightPointsPerUnit(t *testing.T) {
	for _, c := range []struct {
		stat stats.UnitStat
		want float64
	}{
		{agilityUnitStat, 1},
		{hitRatingUnitStat, 1},
		{stats.UnitStatFromStat(stats.SpellCritRating), 1},
		{meleeHitUnitStat, PhysicalHitRatingPerHitPercent},
		{rangedHitUnitStat, PhysicalHitRatingPerHitPercent},
		{stats.UnitStatFromPseudoStat(proto.PseudoStat_PseudoStatSpellHitPercent), SpellHitRatingPerHitPercent},
		{stats.UnitStatFromPseudoStat(proto.PseudoStat_PseudoStatMeleeCritPercent), PhysicalCritRatingPerCritPercent},
		{stats.UnitStatFromPseudoStat(proto.PseudoStat_PseudoStatRangedCritPercent), PhysicalCritRatingPerCritPercent},
		{stats.UnitStatFromPseudoStat(proto.PseudoStat_PseudoStatSpellCritPercent), SpellCritRatingPerCritPercent},
		// Already per spell hit rating point.
		{fireHitUnitStat, 1},
		{stats.UnitStatFromPseudoStat(proto.PseudoStat_PseudoStatMainHandDps), 1},
		{stats.UnitStatFromPseudoStat(proto.PseudoStat_PseudoStatOffHandWeaponSpeed), 200},
		{stats.UnitStatFromPseudoStat(proto.PseudoStat_PseudoStatRangedAttacksPerSecond), 1000},
	} {
		if got := statWeightPointsPerUnit(c.stat); got != c.want {
			t.Errorf("stat %d: %v points per unit, want %v", c.stat, got, c.want)
		}
	}
}

// The result reports how far each stat's runs moved it, also for a hard-capped stat that gets no weight.
func TestStatWeightsReportEachStatsSteps(t *testing.T) {
	_, result := runSyntheticStatWeights(t,
		[]proto.Stat{proto.Stat_StatAgility, proto.Stat_StatMeleeHitRating, proto.Stat_StatArmor, proto.Stat_StatExpertiseRating},
		nil,
		map[stats.UnitStat]float64{agilityUnitStat: 1})

	for _, c := range []struct {
		name         string
		stat         stats.UnitStat
		below, above float64
	}{
		{"agility", agilityUnitStat, -10, 10},
		{"melee hit rating", hitRatingUnitStat, 0, 10},
		{"armor", stats.UnitStatFromStat(stats.Armor), -100, 100},
		{"expertise rating", stats.UnitStatFromStat(stats.ExpertiseRating), 0, 2 * ExpertisePerQuarterPercentReduction},
	} {
		if got := protoUnitStat(result.StepBelow, c.stat); got != c.below {
			t.Errorf("%s step below = %v, want %v", c.name, got, c.below)
		}
		if got := protoUnitStat(result.StepAbove, c.stat); got != c.above {
			t.Errorf("%s step above = %v, want %v", c.name, got, c.above)
		}
	}
	if got := protoUnitStat(result.Dps.Weights, hitRatingUnitStat); got != 0 {
		t.Errorf("melee hit rating weight = %v, want the hard cap's 0", got)
	}
}

// Only hit, crit and weapon DPS pseudo stats have a step to weigh them by. Anything else panics.
func TestStatWeightsRefuseAnUnsupportedPseudoStat(t *testing.T) {
	for _, pseudoStat := range []proto.PseudoStat{
		proto.PseudoStat_PseudoStatMeleeHastePercent,
		proto.PseudoStat_PseudoStatDodgePercent,
		proto.PseudoStat_PseudoStatBlockValueMultiplier,
	} {
		t.Run(pseudoStat.String(), func(t *testing.T) {
			defer func() {
				message, _ := recover().(string)
				if !strings.Contains(message, "Unsupported PseudoStat") {
					t.Errorf("panic = %q, want the unsupported pseudo stat one", message)
				}
			}()
			buildStatWeightRequests(&proto.StatWeightsRequest{
				Player:             &proto.Player{},
				Encounter:          &proto.Encounter{},
				SimOptions:         &proto.SimOptions{Iterations: 2, RandomSeed: 1},
				PseudoStatsToWeigh: []proto.PseudoStat{pseudoStat},
			})
		})
	}
}

// A stat simulated below and above its baseline pools both sides' samples, and hit rating has only the
// side above.
func TestStatWeightsReportSampleCounts(t *testing.T) {
	_, result := runSyntheticStatWeights(t,
		[]proto.Stat{proto.Stat_StatAgility, proto.Stat_StatMeleeHitRating},
		nil,
		map[stats.UnitStat]float64{agilityUnitStat: 1, hitRatingUnitStat: 3})

	perSide := float64(len(statWeightMetrics(syntheticBaselineDps).Dps.AllValues))
	if got := protoUnitStat(result.SampleCounts, agilityUnitStat); got != 2*perSide {
		t.Errorf("agility samples = %v, want %v", got, 2*perSide)
	}
	if got := protoUnitStat(result.SampleCounts, hitRatingUnitStat); got != perSide {
		t.Errorf("hit rating samples = %v, want %v", got, perSide)
	}
}

func statWeightRun(dps []float64) *proto.RaidSimResult {
	return statWeightRunWithHps(dps, make([]float64, len(dps)))
}

func statWeightRunWithHps(dps, hps []float64) *proto.RaidSimResult {
	zeros := make([]float64, len(dps))
	return onePlayerResult(&proto.UnitMetrics{
		Dps:    statWeightDistribution(dps),
		Hps:    statWeightDistribution(hps),
		Threat: statWeightDistribution(zeros),
		Dtps:   statWeightDistribution(zeros),
		Tmi:    statWeightDistribution(zeros),
	})
}

// A block pairs each of its iterations with the baseline block's at the same seed, metric by metric.
func TestStatWeightPairsFoldEachIterationWithTheBaselines(t *testing.T) {
	baseline := rounds.MetricValuesOf(statWeightRunWithHps([]float64{1000, 1010}, []float64{4, 5}))
	var pairs statWeightPairs
	pairs.add(baseline, rounds.MetricValuesOf(statWeightRunWithHps([]float64{995, 1013}, []float64{6, 3})))

	want := &proto.StatWeightsSidePairs{
		Dps:  &proto.StatWeightsPairedSums{N: 2, Sum: -5 + 3, SumSq: 5*5 + 3*3},
		Hps:  &proto.StatWeightsPairedSums{N: 2, Sum: 2 - 2, SumSq: 2*2 + 2*2},
		Tps:  &proto.StatWeightsPairedSums{N: 2},
		Dtps: &proto.StatWeightsPairedSums{N: 2},
		Tmi:  &proto.StatWeightsPairedSums{N: 2},
	}
	if got := pairs.proto(); !googleProto.Equal(got, want) {
		t.Errorf("pairs = %v, want %v", got, want)
	}
}

// Pairs folded block by block hold the bits of one fold over the whole run, the sums one unsplit run per lane gives.
func TestStatWeightPairsFoldedByBlockKeepTheBitsOfOneFold(t *testing.T) {
	const iterations = 250
	rand := NewSplitMix(7)
	values := func() []float64 {
		v := make([]float64, iterations)
		for i := range v {
			v[i] = 1000 * rand.NextFloat64()
		}
		return v
	}
	baseline, run := rounds.MetricValuesOf(statWeightRunWithHps(values(), values())), rounds.MetricValuesOf(statWeightRunWithHps(values(), values()))

	var pairs statWeightPairs
	for start := 0; start < iterations; start += 100 {
		end := min(start+100, iterations)
		var baseBlock, runBlock rounds.MetricValues
		for metric := range baseline {
			baseBlock[metric], runBlock[metric] = baseline[metric][start:end], run[metric][start:end]
		}
		pairs.add(baseBlock, runBlock)
	}
	for metric := range baseline {
		var aggr aggregator
		for i, value := range run[metric] {
			aggr.add(value - baseline[metric][i])
		}
		if got := pairs[metric]; int(got.N) != aggr.n || got.Sum != aggr.sum || got.SumSq != aggr.sumSq {
			t.Errorf("metric %d pairs by block = %+v, want one fold's %+v", metric, got, aggr)
		}
	}
}

var noisyDpsPerPoint = map[stats.UnitStat]float64{agilityUnitStat: 1, hitRatingUnitStat: 3}

// Agility, the reference, simulated below and above the baseline, and hit rating above it only.
func noisyStatWeightRequests() *proto.StatWeightRequestsData {
	return buildStatWeightRequests(&proto.StatWeightsRequest{
		Player:           &proto.Player{},
		Encounter:        &proto.Encounter{},
		SimOptions:       &proto.SimOptions{Iterations: 2, RandomSeed: 1},
		StatsToWeigh:     []proto.Stat{proto.Stat_StatAgility, proto.Stat_StatMeleeHitRating},
		EpReferenceStat:  proto.Stat_StatAgility,
		HpsReferenceStat: proto.Stat_StatAgility.Enum(),
	})
}

// The baseline and every stat's runs over iterations [from, to). Each iteration has a DPS shared by
// all runs, and each run adds its stat's worth and noise of its own, so the paired differences vary.
func noisyStatWeightResults(requests *proto.StatWeightRequestsData, from, to int) (*proto.RaidSimResult, []statWeightStatRuns) {
	values := func(run int, shift float64) []float64 {
		var dps []float64
		for i := from; i < to; i++ {
			dps = append(dps, syntheticBaselineDps+float64((i*7)%13)+shift+float64(((i+1)*(run+3)*5)%7))
		}
		return dps
	}

	var runs []statWeightStatRuns
	for j, request := range requests.StatSimRequests {
		worth := noisyDpsPerPoint[stats.UnitStatFromIdx(int(request.StatData.UnitStat))]
		statRuns := statWeightStatRuns{
			statData: request.StatData,
			high:     statWeightRun(values(2*j+2, worth*request.StatData.ModHigh)),
		}
		if request.RequestLow != nil {
			statRuns.low = statWeightRun(values(2*j+1, worth*request.StatData.ModLow))
		}
		runs = append(runs, statRuns)
	}
	return statWeightRun(values(0, 0)), runs
}

// A stat whose run above the baseline repeats it has hit a hard cap and gets no weight. One whose
// differences only cancel out is weighed, as is one that moves threat or DTPS alone.
func TestStatWeightsSkipAStatWhoseRunRepeatsTheBaseline(t *testing.T) {
	const perSide = 12
	requests := noisyStatWeightRequests()
	base, runs := noisyStatWeightResults(requests, 0, perSide)
	baseDps := base.RaidMetrics.Parties[0].Players[0].Dps.AllValues
	hit := slices.IndexFunc(runs, isHitRatingRuns)

	runs[hit].high = statWeightRun(slices.Clone(baseDps))
	capped := computeStatWeights(pairedStatWeightCalc(requests, base, runs))
	if got := protoUnitStat(capped.SampleCounts, hitRatingUnitStat); got != 0 {
		t.Errorf("hard-capped hit rating has %v samples, want none", got)
	}
	if got := protoUnitStat(capped.Dps.Weights, hitRatingUnitStat); got != 0 {
		t.Errorf("hard-capped hit rating weight = %v, want 0", got)
	}

	cancelling := slices.Clone(baseDps)
	for i := range cancelling {
		cancelling[i] += float64(1 - 2*(i%2))
	}
	runs[hit].high = statWeightRun(cancelling)
	weighed := computeStatWeights(pairedStatWeightCalc(requests, base, runs))
	if got := protoUnitStat(weighed.SampleCounts, hitRatingUnitStat); got != perSide {
		t.Errorf("hit rating whose differences cancel out has %v samples, want %d", got, perSide)
	}

	for _, metric := range []string{"threat", "DTPS"} {
		moved := make([]float64, perSide)
		for i := range moved {
			moved[i] = float64(i % 3)
		}
		runs[hit].high = statWeightRun(slices.Clone(baseDps))
		player := runs[hit].high.RaidMetrics.Parties[0].Players[0]
		if metric == "threat" {
			player.Threat = statWeightDistribution(moved)
		} else {
			player.Dtps = statWeightDistribution(moved)
		}
		weighed := computeStatWeights(pairedStatWeightCalc(requests, base, runs))
		if got := protoUnitStat(weighed.SampleCounts, hitRatingUnitStat); got != perSide {
			t.Errorf("hit rating that moves only %s has %v samples, want %d", metric, got, perSide)
		}
	}
}

// A target caps each lane at Max times the floor, or at the int32 range without a Max. No target runs every lane the
// request's count.
func TestStatWeightRoundRuleCapsATarget(t *testing.T) {
	const floor = StatWeightTargetProbeIterations / 2
	for _, c := range []struct {
		target         *proto.StatWeightsTarget
		floor          int32
		cap            int32
		isPrecisionRun bool
	}{
		{nil, 2000, 2000, false},
		{&proto.StatWeightsTarget{EpCi: 0.05, MaxIterationMultiplier: 3}, floor, 3 * floor, true},
		{&proto.StatWeightsTarget{EpCi: 0.05}, floor, math.MaxInt32, true},
		{&proto.StatWeightsTarget{EpCi: 0.05, MaxIterationMultiplier: math.MaxInt32}, floor, math.MaxInt32, true},
	} {
		requests := buildStatWeightRequests(&proto.StatWeightsRequest{
			Player:           &proto.Player{},
			Encounter:        &proto.Encounter{},
			SimOptions:       &proto.SimOptions{Iterations: 4000, RandomSeed: 1},
			StatsToWeigh:     []proto.Stat{proto.Stat_StatAgility, proto.Stat_StatMeleeHitRating},
			EpReferenceStat:  proto.Stat_StatAgility,
			HpsReferenceStat: proto.Stat_StatStrength.Enum(),
			Target:           c.target,
		})
		rule := requests.Rule
		if rule.MaxIterations != c.cap || rule.Weights.FloorIterations != c.floor || (rule.Weights.Target != nil) != c.isPrecisionRun {
			t.Errorf("target %v: cap %d, floor %d, target %v; want %d, %d, precision run %v", c.target, rule.MaxIterations, rule.Weights.FloorIterations, rule.Weights.Target, c.cap, c.floor, c.isPrecisionRun)
		}
		if rule.Weights.EpReferenceStat != proto.Stat_StatAgility || rule.Weights.HpsReferenceStat != proto.Stat_StatStrength || len(rule.Weights.Stats) != len(requests.StatSimRequests) {
			t.Fatalf("target %v: rule %v, want the requests' references and stats", c.target, rule.Weights)
		}
		for i, request := range requests.StatSimRequests {
			if !googleProto.Equal(rule.Weights.Stats[i], request.StatData) {
				t.Errorf("target %v: stat %d is %v, want %v", c.target, i, rule.Weights.Stats[i], request.StatData)
			}
		}
	}
}

// A target of 0 or below, or one that is not a number, ends the run with an error that names ep_ci: from the requests
// the browser runs, from the native run, and from a round decision of a rule that carries one.
func TestStatWeightsTargetOfZeroIsAnError(t *testing.T) {
	for _, epCi := range []float64{0, -0.01, math.NaN()} {
		request := func() *proto.StatWeightsRequest {
			return &proto.StatWeightsRequest{
				Player:          &proto.Player{},
				Encounter:       &proto.Encounter{},
				SimOptions:      &proto.SimOptions{Iterations: 4000, RandomSeed: 1, IsTest: true},
				StatsToWeigh:    []proto.Stat{proto.Stat_StatAgility},
				EpReferenceStat: proto.Stat_StatAgility,
				Target:          &proto.StatWeightsTarget{EpCi: epCi, MaxIterationMultiplier: 4},
			}
		}
		if data := StatWeightRequests(request()); !strings.Contains(data.Error.GetMessage(), "ep_ci") || data.Rule != nil {
			t.Errorf("ep_ci %v: the requests are %v, want only an error naming ep_ci", epCi, data)
		}
		if result := StatWeights(request()); !strings.Contains(result.Error.GetMessage(), "ep_ci") {
			t.Errorf("ep_ci %v: the run ended with %v, want an error naming ep_ci", epCi, result.Error)
		}
		decided := RoundDecide(&proto.RoundDecideRequest{
			Rule: &proto.RoundRule{MaxIterations: 1000, Weights: &proto.StatWeightsRule{
				Target: &proto.StatWeightsTarget{EpCi: epCi},
				Stats:  []*proto.StatWeightsStatData{{UnitStat: int32(stats.Agility), ModHigh: 10}},
			}},
			Live:   []int32{0, 1},
			Blocks: []*proto.RoundBlock{{Lane: 0, Player: &proto.UnitMetrics{}}, {Lane: 1, Player: &proto.UnitMetrics{}}},
		})
		if !strings.Contains(decided.Error.GetMessage(), "ep_ci") {
			t.Errorf("ep_ci %v: deciding the round gave %v, want a refusal naming ep_ci", epCi, decided)
		}
	}
}

func shownEpCi(result *proto.StatWeightsResult, stat stats.UnitStat) float64 {
	return rounds.Z90 * protoUnitStat(result.Dps.EpValuesStdev, stat) / math.Sqrt(protoUnitStat(result.SampleCounts, stat))
}

// A stat that stopped early pairs with the baseline's first iterations, so it weighs as if every run
// had stopped where it did.
func TestStatWeightsPairAStatThatStoppedEarlyWithTheBaselinePrefix(t *testing.T) {
	const perSide = 12
	requests := noisyStatWeightRequests()
	firstBase, firstRuns := noisyStatWeightResults(requests, 0, perSide)
	longBase, longRuns := noisyStatWeightResults(requests, 0, 2*perSide)

	// Hit rating keeps only its first iterations. Agility and the baseline run on.
	longRuns[slices.IndexFunc(longRuns, isHitRatingRuns)] = firstRuns[slices.IndexFunc(firstRuns, isHitRatingRuns)]
	early := computeStatWeights(pairedStatWeightCalc(requests, longBase, longRuns))
	trimmed := computeStatWeights(pairedStatWeightCalc(requests, firstBase, firstRuns))

	if protoUnitStat(early.SampleCounts, hitRatingUnitStat) != perSide {
		t.Fatalf("hit rating samples = %v, want its own iterations", protoUnitStat(early.SampleCounts, hitRatingUnitStat))
	}
	for field, pair := range map[string][2]*proto.UnitStats{
		"weight":  {early.Dps.Weights, trimmed.Dps.Weights},
		"stdev":   {early.Dps.WeightsStdev, trimmed.Dps.WeightsStdev},
		"samples": {early.SampleCounts, trimmed.SampleCounts},
	} {
		if g, w := protoUnitStat(pair[0], hitRatingUnitStat), protoUnitStat(pair[1], hitRatingUnitStat); math.Abs(g-w) > 1e-9 {
			t.Errorf("stopped early hit rating %s = %v, want %v", field, g, w)
		}
	}
}

func TestStatWeightsRunEveryRequestAtAFixedCount(t *testing.T) {
	requests := buildStatWeightRequests(&proto.StatWeightsRequest{
		Player:          &proto.Player{},
		Encounter:       &proto.Encounter{},
		SimOptions:      &proto.SimOptions{Iterations: 1000, RandomSeed: 1, Precision: &proto.SimPrecision{TargetErrorPct: 0.2}},
		StatsToWeigh:    []proto.Stat{proto.Stat_StatStrength, proto.Stat_StatMeleeHitRating},
		EpReferenceStat: proto.Stat_StatStrength,
	})
	sims := []*proto.RaidSimRequest{requests.BaseRequest}
	for _, request := range requests.StatSimRequests {
		sims = append(sims, request.RequestHigh)
		if request.RequestLow != nil {
			sims = append(sims, request.RequestLow)
		}
	}
	for _, sim := range sims {
		if sim.SimOptions.Precision != nil {
			t.Fatalf("a stat weight request carries precision %v, want none", sim.SimOptions.Precision)
		}
	}
}

var (
	intellectUnitStat  = stats.UnitStatFromStat(stats.Intellect)
	healingDpsPerPoint = map[stats.UnitStat]float64{agilityUnitStat: 1, hitRatingUnitStat: 3}
	healingHpsPerPoint = map[stats.UnitStat]float64{agilityUnitStat: 0.5, hitRatingUnitStat: 0.2, intellectUnitStat: 2}
)

// Agility and hit rating weighed with agility as the DPS reference and hpsReferenceStat as the HPS one.
func healingStatWeightsRequest(hpsReferenceStat proto.Stat) *proto.StatWeightsRequest {
	return &proto.StatWeightsRequest{
		Player:           &proto.Player{},
		Encounter:        &proto.Encounter{},
		SimOptions:       &proto.SimOptions{Iterations: 2, RandomSeed: 1},
		StatsToWeigh:     []proto.Stat{proto.Stat_StatAgility, proto.Stat_StatMeleeHitRating},
		EpReferenceStat:  proto.Stat_StatAgility,
		HpsReferenceStat: hpsReferenceStat.Enum(),
	}
}

// The runs over perSide iterations with intellect as the HPS reference. Every run's DPS differs from
// the baseline's by its stat's worth alone, so each DPS ± is 0, and each run's HPS carries noise of
// its own.
func healingStatWeightCalc(perSide int) *proto.StatWeightsCalcRequest {
	requests := buildStatWeightRequests(healingStatWeightsRequest(proto.Stat_StatIntellect))
	run := func(index int, stat stats.UnitStat, mod float64) *proto.RaidSimResult {
		var dps, hps []float64
		for i := range perSide {
			dps = append(dps, syntheticBaselineDps+float64((i*7)%13)+healingDpsPerPoint[stat]*mod)
			hps = append(hps, syntheticBaselineDps+float64((i*5)%11)+healingHpsPerPoint[stat]*mod+float64(((i+1)*(index+3)*5)%7))
		}
		return statWeightRunWithHps(dps, hps)
	}

	var runs []statWeightStatRuns
	for j, request := range requests.StatSimRequests {
		stat := stats.UnitStatFromIdx(int(request.StatData.UnitStat))
		statRuns := statWeightStatRuns{statData: request.StatData, high: run(2*j+2, stat, request.StatData.ModHigh)}
		if request.RequestLow != nil {
			statRuns.low = run(2*j+1, stat, request.StatData.ModLow)
		}
		runs = append(runs, statRuns)
	}
	return pairedStatWeightCalc(requests, run(0, 0, 0), runs)
}

// The HPS reference stat is simulated, below and above its baseline like the DPS one, and one equal to
// the DPS reference stat adds no runs.
func TestStatWeightsSimulateTheHpsReferenceStat(t *testing.T) {
	set := buildStatWeightRequests(healingStatWeightsRequest(proto.Stat_StatIntellect))
	index := slices.IndexFunc(set.StatSimRequests, func(request *proto.StatWeightsStatRequestData) bool {
		return request.StatData.UnitStat == int32(intellectUnitStat)
	})
	if index < 0 {
		t.Fatal("no sub-sim for intellect, the HPS reference stat")
	}
	if statData := set.StatSimRequests[index].StatData; statData.ModLow >= 0 || statData.ModHigh <= 0 {
		t.Errorf("intellect modifiers %v and %v, want one below and one above", statData.ModLow, statData.ModHigh)
	}

	same := buildStatWeightRequests(healingStatWeightsRequest(proto.Stat_StatAgility))
	if len(same.StatSimRequests) != len(set.StatSimRequests)-1 || simulatesStat(same, intellectUnitStat) {
		t.Errorf("HPS reference equal to the DPS one simulates %d stats, want the weighed ones alone", len(same.StatSimRequests))
	}
	if same.HpsReferenceStat != proto.Stat_StatAgility {
		t.Errorf("HPS reference = %v, want agility", same.HpsReferenceStat)
	}
}

// A request without an HPS reference stat gets the EP reference stat, so the requests match one that names it.
func TestStatWeightsDefaultTheHpsReferenceToTheEpReference(t *testing.T) {
	absent := healingStatWeightsRequest(proto.Stat_StatIntellect)
	absent.HpsReferenceStat = nil
	named := healingStatWeightsRequest(absent.EpReferenceStat)

	got, want := buildStatWeightRequests(absent), buildStatWeightRequests(named)
	if got.HpsReferenceStat != absent.EpReferenceStat {
		t.Errorf("absent HPS reference = %v, want the EP reference %v", got.HpsReferenceStat, absent.EpReferenceStat)
	}
	if got.HpsReferenceStat != want.HpsReferenceStat || len(got.StatSimRequests) != len(want.StatSimRequests) {
		t.Errorf("absent HPS reference gives %v with %d sub-sims, naming the EP reference %v with %d", got.HpsReferenceStat, len(got.StatSimRequests), want.HpsReferenceStat, len(want.StatSimRequests))
	}
}

// HPS EP divides by the HPS reference stat's HPS weight.
func TestStatWeightsDivideHpsEpByTheHpsReference(t *testing.T) {
	calc := healingStatWeightCalc(20)
	for _, ref := range []stats.UnitStat{intellectUnitStat, agilityUnitStat} {
		calc.HpsReferenceStat = proto.Stat(ref)
		result := computeStatWeights(calc)
		want := math.Abs(protoUnitStat(result.Hps.Weights, hitRatingUnitStat) / protoUnitStat(result.Hps.Weights, ref))
		if got := protoUnitStat(result.Hps.EpValues, hitRatingUnitStat); want == 0 || math.Abs(got-want) > 1e-12 {
			t.Errorf("hit rating HPS EP against stat %d = %v, want %v", ref, got, want)
		}
	}
}

func setChanceOfDeath(run *proto.RaidSimResult, chance float64) {
	if run != nil {
		run.RaidMetrics.Parties[0].Players[0].ChanceOfDeath = chance
	}
}

// A chance of death weight is the side's chance of death less the baseline's, per point of the side's step.
func TestStatWeightsWeighTheChanceOfDeathPerPoint(t *testing.T) {
	const perSide = 12
	requests := noisyStatWeightRequests()
	base, runs := noisyStatWeightResults(requests, 0, perSide)
	setChanceOfDeath(base, 0.1)
	for _, statRuns := range runs {
		setChanceOfDeath(statRuns.high, 0.3)
		setChanceOfDeath(statRuns.low, 0.05)
	}
	result := computeStatWeights(pairedStatWeightCalc(requests, base, runs))
	hitModHigh := runs[slices.IndexFunc(runs, isHitRatingRuns)].statData.ModHigh
	if got, want := protoUnitStat(result.PDeath.Weights, hitRatingUnitStat), (0.3-0.1)/hitModHigh; math.Abs(got-want) > 1e-12 {
		t.Errorf("hit rating chance of death weight = %v, want %v", got, want)
	}
}

func TestStatWeightRequestsRunAtLeastOneIterationPerSide(t *testing.T) {
	requests := buildStatWeightRequests(&proto.StatWeightsRequest{
		Player:           &proto.Player{},
		Encounter:        &proto.Encounter{},
		SimOptions:       &proto.SimOptions{Iterations: 1, RandomSeed: 1},
		StatsToWeigh:     []proto.Stat{proto.Stat_StatAgility, proto.Stat_StatMeleeHitRating},
		EpReferenceStat:  proto.Stat_StatAgility,
		HpsReferenceStat: proto.Stat_StatAgility.Enum(),
	})
	if got := requests.BaseRequest.SimOptions.Iterations; got != 1 {
		t.Errorf("baseline runs %d iterations, want 1", got)
	}
	for _, request := range requests.StatSimRequests {
		for _, simRequest := range []*proto.RaidSimRequest{request.RequestLow, request.RequestHigh} {
			if simRequest != nil && simRequest.SimOptions.Iterations != 1 {
				t.Errorf("stat %d runs %d iterations, want 1", request.StatData.UnitStat, simRequest.SimOptions.Iterations)
			}
		}
	}
}

// A request with a target probes at a fixed count whatever its iteration count, and one without runs
// its count.
func TestStatWeightRequestsProbeATargetAtAFixedCount(t *testing.T) {
	for _, target := range []*proto.StatWeightsTarget{nil, {EpCi: 0.01}} {
		for _, iterations := range []int32{10, 100 * StatWeightTargetProbeIterations} {
			requests := buildStatWeightRequests(&proto.StatWeightsRequest{
				Player:           &proto.Player{},
				Encounter:        &proto.Encounter{},
				SimOptions:       &proto.SimOptions{Iterations: iterations, RandomSeed: 1},
				StatsToWeigh:     []proto.Stat{proto.Stat_StatAgility, proto.Stat_StatMeleeHitRating},
				EpReferenceStat:  proto.Stat_StatAgility,
				HpsReferenceStat: proto.Stat_StatAgility.Enum(),
				Target:           target,
			})
			want := iterations / 2
			if target != nil {
				want = StatWeightTargetProbeIterations / 2
			}
			if got := requests.BaseRequest.SimOptions.Iterations; got != want {
				t.Errorf("target %v, %d requested: baseline runs %d iterations, want %d", target, iterations, got, want)
			}
			for _, request := range requests.StatSimRequests {
				for _, simRequest := range []*proto.RaidSimRequest{request.RequestLow, request.RequestHigh} {
					if simRequest != nil && simRequest.SimOptions.Iterations != want {
						t.Errorf("target %v, %d requested: stat %d runs %d iterations, want %d", target, iterations, request.StatData.UnitStat, simRequest.SimOptions.Iterations, want)
					}
				}
			}
		}
	}
}

// Pairs over more iterations than the baseline holds have nothing to pair with, so the weights are
// refused.
func TestStatWeightsRefuseAStatRunLongerThanTheBaseline(t *testing.T) {
	const perSide = 12
	requests := noisyStatWeightRequests()
	longBase, longRuns := noisyStatWeightResults(requests, 0, 2*perSide)
	calc := pairedStatWeightCalc(requests, longBase, longRuns)
	calc.BaselineIterations = perSide

	if result := computeStatWeights(calc); result.Error == nil {
		t.Error("weights computed for stat runs longer than the baseline, want an error")
	}
}

var (
	rangedDpsUnitStat        = stats.UnitStatFromPseudoStat(proto.PseudoStat_PseudoStatRangedDps)
	rangedAverageHitUnitStat = stats.UnitStatFromPseudoStat(proto.PseudoStat_PseudoStatRangedAverageHit)
	rangedSpeedUnitStat      = stats.UnitStatFromPseudoStat(proto.PseudoStat_PseudoStatRangedAttacksPerSecond)
)

// The requests that weigh Agility and a bow of 30 DPS and speed 3.
func bowStatWeightRequests(iterations int32) *proto.StatWeightRequestsData {
	const bow = 900011
	items := make([]*proto.ItemSpec, len(proto.ItemSlot_name))
	for slot := range items {
		items[slot] = &proto.ItemSpec{}
	}
	items[proto.ItemSlot_ItemSlotRanged].Id = bow
	return buildStatWeightRequests(&proto.StatWeightsRequest{
		Player: &proto.Player{
			Equipment: &proto.EquipmentSpec{Items: items},
			Database: &proto.SimDatabase{Items: []*proto.SimItem{{
				Id: bow, Type: proto.ItemType_ItemTypeRanged, RangedWeaponType: proto.RangedWeaponType_RangedWeaponTypeBow, WeaponSpeed: 3,
				ScalingOptions: map[int32]*proto.ScalingItemProperties{0: {WeaponDamageMin: 80, WeaponDamageMax: 100}},
			}}},
		},
		Encounter:          &proto.Encounter{},
		SimOptions:         &proto.SimOptions{Iterations: iterations, RandomSeed: 1},
		StatsToWeigh:       []proto.Stat{proto.Stat_StatAgility},
		PseudoStatsToWeigh: []proto.PseudoStat{proto.PseudoStat_PseudoStatRangedDps, proto.PseudoStat_PseudoStatRangedAverageHit, proto.PseudoStat_PseudoStatRangedAttacksPerSecond},
		EpReferenceStat:    proto.Stat_StatAgility,
		HpsReferenceStat:   proto.Stat_StatAgility.Enum(),
	})
}

func TestStatWeightsSolveARangedWeaponsSpeedTerms(t *testing.T) {
	const speed0, dps0 = 3.0, 30.0
	const a, b, k = 2.0, 0.15, 90.0
	requests := bowStatWeightRequests(10)

	// The bow is worth a·DPS + b·DPS·S + k/S, and a point of Agility 1 DPS.
	worth := func(request *proto.RaidSimRequest) *proto.RaidSimResult {
		bonus := request.Raid.Parties[0].Players[0].BonusStats
		speed := 1 / (1/speed0 + protoUnitStat(bonus, rangedSpeedUnitStat))
		dps := dps0 + protoUnitStat(bonus, rangedDpsUnitStat)
		return statWeightResult(syntheticBaselineDps + protoUnitStat(bonus, agilityUnitStat) + a*(dps-dps0) + b*(dps*speed-dps0*speed0) + k*(1/speed-1/speed0))
	}
	var runs []statWeightStatRuns
	for _, request := range requests.StatSimRequests {
		statRuns := statWeightStatRuns{statData: request.StatData, high: worth(request.RequestHigh)}
		if request.RequestLow != nil {
			statRuns.low = worth(request.RequestLow)
		}
		runs = append(runs, statRuns)
	}
	result := computeStatWeights(pairedStatWeightCalc(requests, statWeightResult(syntheticBaselineDps), runs))
	for _, c := range []struct {
		name string
		stat stats.UnitStat
		want float64
	}{{"DPS", rangedDpsUnitStat, a}, {"average hit", rangedAverageHitUnitStat, b}, {"attacks per second", rangedSpeedUnitStat, k}} {
		if got := protoUnitStat(result.Dps.EpValues, c.stat); math.Abs(got-c.want) > 1e-6 {
			t.Errorf("ranged %s EP = %v, want %v", c.name, got, c.want)
		}
	}
}
