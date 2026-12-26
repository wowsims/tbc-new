package core

import (
	"fmt"
	"math"
	"strings"
	"time"

	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
	"github.com/wowsims/tbc/sim/core/stats"
	googleProto "google.golang.org/protobuf/proto"
)

const DTPSReferenceStat = stats.Armor

type UnitStats struct {
	Stats       stats.Stats
	PseudoStats []float64
}

func NewUnitStats() UnitStats {
	return UnitStats{
		PseudoStats: make([]float64, stats.PseudoStatsLen),
	}
}
func (s *UnitStats) AddStat(stat stats.UnitStat, value float64) {
	if stat.IsStat() {
		s.Stats[stat.StatIdx()] += value
	} else {
		s.PseudoStats[stat.PseudoStatIdx()] += value
	}
}
func (s *UnitStats) Get(stat stats.UnitStat) float64 {
	if stat.IsStat() {
		return s.Stats[stat.StatIdx()]
	} else {
		return s.PseudoStats[stat.PseudoStatIdx()]
	}
}

func (s *UnitStats) ToProto() *proto.UnitStats {
	return &proto.UnitStats{
		Stats:       s.Stats.ToProtoArray(),
		PseudoStats: s.PseudoStats,
		ApiVersion:  GetCurrentProtoVersion(),
	}
}

// Infer missing stat weight values for HitRating and CritRating if school-specific components were calculated, then call ToProto(). Kept as a separate method in case we want to use the UnitStats struct for other applications
// than just stat weights.
func (s *UnitStats) ExportWeights() *proto.UnitStats {
	if s.Stats[stats.MeleeHitRating] == 0 {
		s.Stats[stats.MeleeHitRating] = (s.PseudoStats[proto.PseudoStat_PseudoStatMeleeHitPercent] + s.PseudoStats[proto.PseudoStat_PseudoStatRangedHitPercent]) / PhysicalHitRatingPerHitPercent
	}

	if s.Stats[stats.MeleeCritRating] == 0 {
		s.Stats[stats.MeleeCritRating] = (s.PseudoStats[proto.PseudoStat_PseudoStatMeleeCritPercent] + s.PseudoStats[proto.PseudoStat_PseudoStatRangedCritPercent]) / SpellCritRatingPerCritPercent
	}

	return s.ToProto()
}

type StatWeightValues struct {
	Weights       UnitStats
	WeightsStdev  UnitStats
	EpValues      UnitStats
	EpValuesStdev UnitStats
}

func NewStatWeightValues() StatWeightValues {
	return StatWeightValues{
		Weights:       NewUnitStats(),
		WeightsStdev:  NewUnitStats(),
		EpValues:      NewUnitStats(),
		EpValuesStdev: NewUnitStats(),
	}
}

func (swv *StatWeightValues) ToProto() *proto.StatWeightValues {
	return &proto.StatWeightValues{
		Weights:       swv.Weights.ExportWeights(),
		WeightsStdev:  swv.WeightsStdev.ExportWeights(),
		EpValues:      swv.EpValues.ExportWeights(),
		EpValuesStdev: swv.EpValuesStdev.ExportWeights(),
	}
}

type StatWeightsResult struct {
	Dps    StatWeightValues
	Hps    StatWeightValues
	Tps    StatWeightValues
	Dtps   StatWeightValues
	Tmi    StatWeightValues
	PDeath StatWeightValues

	SampleCounts UnitStats
	StepBelow    UnitStats
	StepAbove    UnitStats
}

func NewStatWeightsResult() *StatWeightsResult {
	return &StatWeightsResult{
		Dps:    NewStatWeightValues(),
		Hps:    NewStatWeightValues(),
		Tps:    NewStatWeightValues(),
		Dtps:   NewStatWeightValues(),
		Tmi:    NewStatWeightValues(),
		PDeath: NewStatWeightValues(),

		SampleCounts: NewUnitStats(),
		StepBelow:    NewUnitStats(),
		StepAbove:    NewUnitStats(),
	}
}

func (swr *StatWeightsResult) ToProto() *proto.StatWeightsResult {
	return &proto.StatWeightsResult{
		Dps:    swr.Dps.ToProto(),
		Hps:    swr.Hps.ToProto(),
		Tps:    swr.Tps.ToProto(),
		Dtps:   swr.Dtps.ToProto(),
		Tmi:    swr.Tmi.ToProto(),
		PDeath: swr.PDeath.ToProto(),

		// Plain ToProto: ExportWeights would fill in rating weights these counts and steps do not have.
		SampleCounts: swr.SampleCounts.ToProto(),
		StepBelow:    swr.StepBelow.ToProto(),
		StepAbove:    swr.StepAbove.ToProto(),
	}
}

func buildStatWeightRequests(swr *proto.StatWeightsRequest) *proto.StatWeightRequestsData {
	if err := validateStatWeightsTarget(swr.Target); err != nil {
		return &proto.StatWeightRequestsData{Error: err}
	}
	if swr.Player.BonusStats == nil {
		swr.Player.BonusStats = &proto.UnitStats{}
	}
	if missing := stats.ProtoStatsLen - len(swr.Player.BonusStats.Stats); missing > 0 {
		swr.Player.BonusStats.Stats = append(swr.Player.BonusStats.Stats, make([]float64, missing)...)
	}
	if missing := stats.PseudoStatsLen - len(swr.Player.BonusStats.PseudoStats); missing > 0 {
		swr.Player.BonusStats.PseudoStats = append(swr.Player.BonusStats.PseudoStats, make([]float64, missing)...)
	}

	raidProto := statWeightsRaidProto(swr)

	swr.SimOptions.SaveAllValues = true
	// The pairing needs every run at its exact count. A browser block goes through dispatchSim, which would run a request
	// that kept its precision to the target instead.
	swr.SimOptions.Precision = nil

	if isStatWeightsPrecisionRun(swr) {
		swr.SimOptions.Iterations = StatWeightTargetProbeIterations
	}

	// Cut in half since we're doing above and below separately.
	// This number needs to be the same for the baseline sim too, so that RNG lines up perfectly.
	// At least 1, since RunLanes refuses a count of 0.
	swr.SimOptions.Iterations = max(swr.SimOptions.Iterations/2, 1)

	// Make sure an RNG seed is always set because it gives more consistent results.
	// When there is no user-supplied seed it needs to be a randomly-selected seed
	// though, so that run-run differences still exist.
	if swr.SimOptions.RandomSeed == 0 {
		swr.SimOptions.RandomSeed = time.Now().UnixNano()
	}

	// Reduce variance even more by using test-level RNG controls.
	swr.SimOptions.UseLabeledRands = true

	// The HPS reference stat is optional, and an absent one is the EP reference stat.
	hpsReferenceStat := swr.EpReferenceStat
	if swr.HpsReferenceStat != nil {
		hpsReferenceStat = *swr.HpsReferenceStat
	}

	swBaseResponse := &proto.StatWeightRequestsData{
		BaseRequest: &proto.RaidSimRequest{
			Raid:       raidProto,
			Encounter:  swr.Encounter,
			SimOptions: swr.SimOptions,
		},
		EpReferenceStat:  swr.EpReferenceStat,
		HpsReferenceStat: hpsReferenceStat,
		StatSimRequests:  []*proto.StatWeightsStatRequestData{},
	}

	// Do half the iterations with a positive, and half with a negative value for better accuracy.
	// Hit and expertise keep only the positive half: they stop counting at a cap, so a run below the
	// baseline near one measures points the player already has and overstates the next ones.
	const defaultStatMod = 10.0 // match to the impact of a single gem for secondaries
	statModsLow := make([]float64, stats.UnitStatsLen)
	statModsHigh := make([]float64, stats.UnitStatsLen)

	// Make sure the reference stats are included.
	for _, referenceStat := range []proto.Stat{swr.EpReferenceStat, hpsReferenceStat} {
		statModsLow[referenceStat] = -defaultStatMod
		statModsHigh[referenceStat] = defaultStatMod
	}

	statsToWeigh := stats.ProtoArrayToStatsList(swr.StatsToWeigh)
	for _, s := range statsToWeigh {
		stat := stats.UnitStatFromStat(s)
		statMod := defaultStatMod
		if stat.EqualsStat(stats.Armor) || stat.EqualsStat(stats.BonusArmor) || stat.EqualsStat(stats.ArmorPenetration) {
			statMod = defaultStatMod * 10
		} else if stat.EqualsStat(stats.ExpertiseRating) {
			// Increment Expertise by 0.50%
			statMod = ExpertisePerQuarterPercentReduction * 2
		}
		statModsHigh[stat] = statMod
		statModsLow[stat] = -statMod

		if stat.EqualsStat(stats.MeleeHitRating) {
			statModsLow[stats.MeleeHitRating] = 0
		} else if stat.EqualsStat(stats.SpellHitRating) {
			statModsLow[stats.SpellHitRating] = 0
		} else if stat.EqualsStat(stats.ExpertiseRating) {
			statModsLow[stats.ExpertiseRating] = 0
		}
	}

	for _, s := range swr.PseudoStatsToWeigh {
		stat := stats.UnitStatFromPseudoStat(s)
		statName := proto.PseudoStat_name[int32(s)]

		// Scale down the stat increment depending on the type of PseudoStat
		statMod := defaultStatMod

		if stat.EqualsPseudoStat(proto.PseudoStat_PseudoStatMeleeHitPercent) ||
			stat.EqualsPseudoStat(proto.PseudoStat_PseudoStatRangedHitPercent) {
			statMod /= PhysicalHitRatingPerHitPercent
		} else if stat.EqualsPseudoStat(proto.PseudoStat_PseudoStatSpellHitPercent) {
			statMod /= SpellHitRatingPerHitPercent
		} else if strings.Contains(statName, "SchoolHit") {
			statMod /= SpellHitRatingPerHitPercent
		} else if strings.Contains(statName, "Crit") {
			statMod /= PhysicalCritRatingPerCritPercent // These are the same
		} else if strings.Contains(statName, "Dps") {
			statMod *= 0.5
		} else {
			panic(fmt.Sprintf("Unsupported PseudoStat in stat weights request: %s", statName))
		}

		statModsHigh[stat] = statMod
		statModsLow[stat] = -statMod
		if strings.Contains(statName, "HitPercent") {
			statModsLow[stat] = 0
		}

		// If a school-specific Hit/Crit percentage stat is being
		// weighed, then remove the base Rating stat from the request to
		// avoid unnecessary computations. The base Rating EP will be
		// reconstructed from the PseudoStat EPs when writing the final
		// results.
		if strings.Contains(statName, "MeleeHit") ||
			strings.Contains(statName, "RangedHit") {
			statModsLow[stats.MeleeHitRating] = 0
			statModsHigh[stats.MeleeHitRating] = 0
		} else if strings.Contains(statName, "SpellHit") {
			statModsLow[stats.SpellHitRating] = 0
			statModsHigh[stats.SpellHitRating] = 0
		} else if strings.Contains(statName, "MeleeCrit") {
			statModsLow[stats.MeleeCritRating] = 0
			statModsHigh[stats.MeleeCritRating] = 0
		} else if strings.Contains(statName, "Crit") {
			statModsLow[stats.SpellCritRating] = 0
			statModsHigh[stats.SpellCritRating] = 0
		}
	}

	for i := range statModsLow {
		stat := stats.UnitStatFromIdx(i)
		if statModsLow[stat] == 0 && statModsHigh[stat] == 0 {
			continue
		}

		var lowSimRequest *proto.RaidSimRequest
		if statModsLow[stat] != 0 {
			lowSimRequest = googleProto.Clone(swBaseResponse.BaseRequest).(*proto.RaidSimRequest)
			stat.AddToStatsProto(lowSimRequest.Raid.Parties[0].Players[0].BonusStats, statModsLow[stat])
		}

		highSimRequest := googleProto.Clone(swBaseResponse.BaseRequest).(*proto.RaidSimRequest)
		stat.AddToStatsProto(highSimRequest.Raid.Parties[0].Players[0].BonusStats, statModsHigh[stat])

		swBaseResponse.StatSimRequests = append(swBaseResponse.StatSimRequests, &proto.StatWeightsStatRequestData{
			StatData: &proto.StatWeightsStatData{
				UnitStat: int32(stat),
				ModLow:   statModsLow[stat],
				ModHigh:  statModsHigh[stat],
			},
			RequestLow:  lowSimRequest,
			RequestHigh: highSimRequest,
		})
	}
	swBaseResponse.Rule = statWeightRoundRule(swr.Target, swBaseResponse)

	return swBaseResponse
}

const (
	StatWeightTargetProbeIterations = 1000 // With a target, the iterations every stat runs first, both sides together, and the unit of Max; the request's own count plays no part.
)

// The side's sums in rounds.Metrics order.
func statWeightSideSums(side *proto.StatWeightsSidePairs) [5]**proto.StatWeightsPairedSums {
	return [5]**proto.StatWeightsPairedSums{&side.Dps, &side.Hps, &side.Tps, &side.Dtps, &side.Tmi}
}

func statWeightAggregator(sums *proto.StatWeightsPairedSums) aggregator {
	return aggregator{n: int(sums.N), sum: sums.Sum, sumSq: sums.SumSq}
}

// Whether every paired difference of the side is 0, as for a stat whose runs repeat the baseline.
func matchesBaseline(side *proto.StatWeightsSidePairs) bool {
	for _, sums := range statWeightSideSums(side) {
		if (*sums).SumSq != 0 {
			return false
		}
	}
	return true
}

func computeStatWeights(swcr *proto.StatWeightsCalcRequest) *proto.StatWeightsResult {
	result, err := calcStatWeights(swcr)
	if err != nil {
		return &proto.StatWeightsResult{Error: err}
	}
	// A dropped metric's EPs were not measured, so they read 0. Its weights were, and stay.
	for _, metric := range swcr.DroppedMetrics {
		values, _ := statWeightTargetValues(result, swcr.EpReferenceStat, swcr.HpsReferenceStat, metric)
		values.EpValues, values.EpValuesStdev = NewUnitStats(), NewUnitStats()
	}
	weights := result.ToProto()
	weights.DroppedMetrics = swcr.DroppedMetrics
	return weights
}

// Each school's hit percent is weighed per spell hit rating point: its step, in percent, divides the paired
// differences as that many rating points.
func isSchoolHitStat(stat stats.UnitStat) bool {
	return stat.IsPseudoStat() && strings.Contains(proto.PseudoStat_name[int32(stat.PseudoStatIdx())], "SchoolHit")
}

func calcStatWeights(swcr *proto.StatWeightsCalcRequest) (*StatWeightsResult, *proto.ErrorOutcome) {
	haveRefStat := false
	for _, statPairs := range swcr.StatPairs {
		if statPairs.StatData.UnitStat == int32(swcr.EpReferenceStat) {
			haveRefStat = true
			break
		}
	}
	if !haveRefStat {
		return nil, &proto.ErrorOutcome{Message: "No result for reference stat exists!"}
	}

	result := NewStatWeightsResult()

	for _, statPairs := range swcr.StatPairs {
		stat := stats.UnitStatFromIdx(int(statPairs.StatData.UnitStat))

		low, high := statPairs.Low, statPairs.High
		hasLowMeasurement := low != nil
		if high.Dps.N > swcr.BaselineIterations || low.GetDps().GetN() > swcr.BaselineIterations {
			return nil, &proto.ErrorOutcome{Message: "A stat run has more iterations than the baseline!"}
		}

		modLow, modHigh := statPairs.StatData.ModLow, statPairs.StatData.ModHigh
		result.StepBelow.AddStat(stat, modLow)
		result.StepAbove.AddStat(stat, modHigh)
		// Local copies: the rule calls this every round on the same StatData.
		if isSchoolHitStat(stat) {
			modLow *= SpellHitRatingPerHitPercent
			modHigh *= SpellHitRatingPerHitPercent
		}

		// Check for hard caps. Hard caps will have results identical to the baseline because RNG is fixed.
		if matchesBaseline(high) {
			continue
		}

		calcWeightResults := func(lowSums *proto.StatWeightsPairedSums, highSums *proto.StatWeightsPairedSums, weightResults *StatWeightValues) int {
			var lo aggregator
			if hasLowMeasurement {
				lo = statWeightAggregator(lowSums)
				lo.scale(1 / modLow)
			}

			hi := statWeightAggregator(highSums)
			hi.scale(1 / modHigh)

			var aggr = &hi
			if hasLowMeasurement {
				aggr = aggr.merge(&lo)
			}

			mean, stdev := aggr.meanAndStdDev()

			weightResults.Weights.AddStat(stat, mean)
			weightResults.WeightsStdev.AddStat(stat, stdev)
			return aggr.n
		}

		samples := calcWeightResults(low.GetDps(), high.Dps, &result.Dps)
		result.SampleCounts.AddStat(stat, float64(samples))
		calcWeightResults(low.GetHps(), high.Hps, &result.Hps)
		calcWeightResults(low.GetTps(), high.Tps, &result.Tps)
		calcWeightResults(low.GetDtps(), high.Dtps, &result.Dtps)
		calcWeightResults(low.GetTmi(), high.Tmi, &result.Tmi)

		meanLow := (low.GetChanceOfDeath() - swcr.BaseChanceOfDeath) / modLow
		meanHigh := (high.ChanceOfDeath - swcr.BaseChanceOfDeath) / modHigh

		pDeathAvg := meanHigh
		if hasLowMeasurement {
			pDeathAvg += meanLow
			pDeathAvg /= 2
		}

		result.PDeath.Weights.AddStat(stat, pDeathAvg)
		result.PDeath.WeightsStdev.AddStat(stat, 0)
	}

	referenceStat := stats.Stat(swcr.EpReferenceStat)

	// Compute EP results.
	for _, statData := range swcr.StatPairs {
		stat := stats.UnitStatFromIdx(int(statData.StatData.UnitStat))

		calcEpResults := func(weightResults *StatWeightValues, refStat stats.Stat) {
			if weightResults.Weights.Stats[refStat] == 0 {
				return
			}
			mean := weightResults.Weights.Get(stat) / weightResults.Weights.Stats[refStat]
			stdev := weightResults.WeightsStdev.Get(stat) / math.Abs(weightResults.Weights.Stats[refStat])
			weightResults.EpValues.AddStat(stat, math.Abs(mean))
			weightResults.EpValuesStdev.AddStat(stat, math.Abs(stdev))
		}

		calcEpResults(&result.Dps, referenceStat)
		calcEpResults(&result.Hps, stats.Stat(swcr.HpsReferenceStat))
		calcEpResults(&result.Tps, referenceStat)
		calcEpResults(&result.Dtps, DTPSReferenceStat)
		calcEpResults(&result.Tmi, DTPSReferenceStat)
		calcEpResults(&result.PDeath, DTPSReferenceStat)
	}

	return result, nil
}

// The stat a targeted metric's EP divides by.
func statWeightReference(epReferenceStat, hpsReferenceStat proto.Stat, metric proto.StatWeightsTargetMetric) stats.Stat {
	if metric == proto.StatWeightsTargetMetric_StatWeightsTargetMetricHps {
		return stats.Stat(hpsReferenceStat)
	}
	return stats.Stat(epReferenceStat)
}

func statWeightTargetValues(result *StatWeightsResult, epReferenceStat, hpsReferenceStat proto.Stat, metric proto.StatWeightsTargetMetric) (*StatWeightValues, stats.Stat) {
	refStat := statWeightReference(epReferenceStat, hpsReferenceStat, metric)
	switch metric {
	case proto.StatWeightsTargetMetric_StatWeightsTargetMetricHps:
		return &result.Hps, refStat
	case proto.StatWeightsTargetMetric_StatWeightsTargetMetricTps:
		return &result.Tps, refStat
	default:
		return &result.Dps, refStat
	}
}

// The rating points one unit of a weighed stat stands for: 1 for a stat, which is its own rating or no rating at all,
// and for a school's hit percent, which calcStatWeights already weighs per spell hit rating point. A melee or ranged
// hit percent is physical hit rating, the spell hit percent spell hit rating, and a crit percent its crit rating. Any
// other pseudo stat counts as 1.
func statWeightRatingPerUnit(stat stats.UnitStat) float64 {
	if stat.IsStat() {
		return 1
	}
	switch proto.PseudoStat(stat.PseudoStatIdx()) {
	case proto.PseudoStat_PseudoStatMeleeHitPercent, proto.PseudoStat_PseudoStatRangedHitPercent:
		return PhysicalHitRatingPerHitPercent
	case proto.PseudoStat_PseudoStatSpellHitPercent:
		return SpellHitRatingPerHitPercent
	case proto.PseudoStat_PseudoStatMeleeCritPercent, proto.PseudoStat_PseudoStatRangedCritPercent:
		return PhysicalCritRatingPerCritPercent
	case proto.PseudoStat_PseudoStatSpellCritPercent:
		return SpellCritRatingPerCritPercent
	}
	return 1
}

// The stdev of a stat's EP in a targeted metric, per rating point, or 0 when the stat's or the reference's weight in it
// is 0. Every stat meets the target per rating point, a percent pseudo stat included, so the ± per 1% is the target
// times the stat's rating per percent.
func statWeightEpStdev(result *StatWeightsResult, epReferenceStat, hpsReferenceStat proto.Stat, metric proto.StatWeightsTargetMetric, stat stats.UnitStat) float64 {
	values, refStat := statWeightTargetValues(result, epReferenceStat, hpsReferenceStat, metric)
	refWeight := values.Weights.Stats[refStat]
	if values.Weights.Get(stat) == 0 || refWeight == 0 {
		return 0
	}
	return values.WeightsStdev.Get(stat) / math.Abs(refWeight) / statWeightRatingPerUnit(stat)
}

// Runs the baseline and every stat's runs as lanes of one run and computes the weights. With a target each stat runs
// until its EP ± reaches it (statWeightRule). Without one every lane runs the count buildStatWeightRequests sets.
func runStatWeights(request *proto.StatWeightsRequest, progress chan *proto.ProgressMetrics, signals simsignals.Signals) *proto.StatWeightsResult {
	requestData := buildStatWeightRequests(request)
	if requestData.Error != nil {
		return &proto.StatWeightsResult{Error: requestData.Error}
	}
	rule := newStatWeightRule(requestData.Rule)
	err := runRequestsAsLanes(statWeightLaneRequests(requestData), requestData.Rule.MaxIterations, request.SimOptions, rule, isStatWeightsPrecisionRun(request), progress, func(message *proto.ProgressMetrics) {
		message.PrecisionError, message.PrecisionTarget, message.WeightStats = rule.errorCi, rule.target.GetEpCi(), rule.statProgress
	}, signals)
	if err != nil {
		return &proto.StatWeightsResult{Error: err}
	}
	return computeStatWeights(rule.calc())
}
