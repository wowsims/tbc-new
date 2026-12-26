package core

import (
	"math"
	"slices"

	"github.com/wowsims/tbc/sim/core/proto"
)

// Combines block results one at a time, in block order. A block's weight in the means (each Avg, an aura's uptime
// and procs, seconds OOM, chance of death, the iteration duration) is its share of every block's iterations, known
// only after the last block, so each block's weighted values wait in weightedValues until Result applies them.
type raidSimResultCombiner struct {
	debug    bool
	first    *proto.RaidSimResult // Held whole until a second block arrives, as one block is the result itself.
	combined *proto.RaidSimResult

	// Per-unit lookup indexes for the combined result. Without these, matching an
	// incoming action/resource against the combined unit is a linear scan that
	// renders every proto.ActionID to text, which dominates the merge cost.
	actionIndexByUnit   map[*proto.UnitMetrics]map[actionMetricsKey]*proto.ActionMetrics
	resourceIndexByUnit map[*proto.UnitMetrics]map[resourceMetricsKey]*proto.ResourceMetrics

	// The combined result's fields the weighted values add to, in the order a block's fold visits them. Every block
	// visits the same fields in the same order: its units are built from the same request, and no aura registers
	// after finalize.
	weightedFields []*float64
	weightedValues []float64 // Every block's values for weightedFields, in block order.
	iterations     []int32   // Every block's IterationsDone, in block order.
}

func newRaidSimResultCombiner(debug bool) *raidSimResultCombiner {
	return &raidSimResultCombiner{debug: debug}
}

// actionIDKey is a comparable stand-in for proto.ActionID.String(). kind
// distinguishes the oneof case so a zero-valued id in one case can never alias
// an unset id in another.
type actionIDKey struct {
	kind uint8
	id   int32
	tag  int32
}

type actionMetricsKey = actionIDKey

type resourceMetricsKey struct {
	action       actionIDKey
	resourceType proto.ResourceType
}

func newActionIDKey(id *proto.ActionID) actionIDKey {
	key := actionIDKey{tag: id.GetTag()}
	switch rawID := id.GetRawId().(type) {
	case *proto.ActionID_SpellId:
		key.kind, key.id = 1, rawID.SpellId
	case *proto.ActionID_ItemId:
		key.kind, key.id = 2, rawID.ItemId
	case *proto.ActionID_OtherId:
		key.kind, key.id = 3, int32(rawID.OtherId)
	}
	return key
}

func (rsrc *raidSimResultCombiner) newDistMetrics() *proto.DistributionMetrics {
	return &proto.DistributionMetrics{
		Min:            math.MaxFloat64,
		MinSeed:        math.MaxInt64,
		Hist:           make(map[int32]int32),
		AllValues:      make([]float64, 0),
		AggregatorData: &proto.AggregatorData{},
	}
}

func (rsrc *raidSimResultCombiner) newUnitMetrics(baseUnit *proto.UnitMetrics) *proto.UnitMetrics {
	newUm := &proto.UnitMetrics{
		Name:      baseUnit.Name,
		UnitIndex: baseUnit.UnitIndex,
		Dps:       rsrc.newDistMetrics(),
		Threat:    rsrc.newDistMetrics(),
		Dtps:      rsrc.newDistMetrics(),
		Tmi:       rsrc.newDistMetrics(),
		Hps:       rsrc.newDistMetrics(),
		Tto:       rsrc.newDistMetrics(),
		Actions:   make([]*proto.ActionMetrics, 0, len(baseUnit.Actions)),
		Auras:     make([]*proto.AuraMetrics, len(baseUnit.Auras)),
		Resources: make([]*proto.ResourceMetrics, 0, len(baseUnit.Resources)),
		Pets:      make([]*proto.UnitMetrics, len(baseUnit.Pets)),
	}

	for i, aura := range baseUnit.Auras {
		newUm.Auras[i] = &proto.AuraMetrics{
			Id:             aura.Id,
			AggregatorData: &proto.AggregatorData{},
		}
	}

	for i, pet := range baseUnit.Pets {
		newUm.Pets[i] = rsrc.newUnitMetrics(pet)
	}

	return newUm
}

func (rsrc *raidSimResultCombiner) newPartyMetrics(baseParty *proto.PartyMetrics) *proto.PartyMetrics {
	newPm := &proto.PartyMetrics{
		Dps:     rsrc.newDistMetrics(),
		Hps:     rsrc.newDistMetrics(),
		Players: make([]*proto.UnitMetrics, len(baseParty.Players)),
	}

	for i, player := range baseParty.Players {
		newPm.Players[i] = rsrc.newUnitMetrics(player)
	}

	return newPm
}

func (rsrc *raidSimResultCombiner) combineDistMetrics(base *proto.DistributionMetrics, add *proto.DistributionMetrics) {
	rsrc.weigh(&base.Avg, add.Avg)

	if add.Max > base.Max {
		base.Max = add.Max
		base.MaxSeed = add.MaxSeed
	}

	if add.Min == 0 || add.Min < base.Min {
		base.Min = add.Min
		base.MinSeed = add.MinSeed
	} else if add.Min == base.Min {
		base.MinSeed = add.MinSeed
	}

	for idx, val := range add.Hist {
		base.Hist[idx] += val
	}

	base.AllValues = append(base.AllValues, add.AllValues...)

	base.AggregatorData.N += add.AggregatorData.N
	base.AggregatorData.SumSq += add.AggregatorData.SumSq
}

func finishDistMetrics(base *proto.DistributionMetrics) {
	base.Stdev = math.Sqrt(base.AggregatorData.SumSq/float64(base.AggregatorData.N) - base.Avg*base.Avg)
}

func valueRangeFromProto(m *proto.DistributionMetrics) *valueRange {
	n := m.GetAggregatorData().GetN()
	if n == 0 {
		return &valueRange{}
	}
	return &valueRange{n: int(n), mean: m.Avg, m2: m.Stdev * m.Stdev * float64(n), min: m.Min, max: m.Max}
}

func combineHitRanges(base, add *proto.DistributionMetrics) *proto.DistributionMetrics {
	merged := valueRangeFromProto(base)
	merged.merge(valueRangeFromProto(add))
	return merged.toProto()
}

func combineTargetHitRanges(base, add *proto.TargetedActionMetrics) {
	for kind, addRange := range add.Ranges {
		if base.Ranges == nil {
			base.Ranges = make(map[int32]*proto.DistributionMetrics, len(add.Ranges))
		}
		base.Ranges[kind] = combineHitRanges(base.Ranges[kind], addRange)
	}
	for _, addCustom := range add.CustomMetrics {
		idx := slices.IndexFunc(base.CustomMetrics, func(c *proto.CustomActionMetric) bool { return c.Key == addCustom.Key })
		if idx < 0 {
			base.CustomMetrics = append(base.CustomMetrics, &proto.CustomActionMetric{Key: addCustom.Key})
			idx = len(base.CustomMetrics) - 1
		}
		baseCustom := base.CustomMetrics[idx]
		baseCustom.Range = combineHitRanges(baseCustom.Range, addCustom.Range)
	}
}

func (rsrc *raidSimResultCombiner) addActionMetrics(unit *proto.UnitMetrics, add *proto.ActionMetrics) {
	actionIndex, ok := rsrc.actionIndexByUnit[unit]
	if !ok {
		actionIndex = make(map[actionMetricsKey]*proto.ActionMetrics, len(unit.Actions))
		for _, baseAction := range unit.Actions {
			actionIndex[newActionIDKey(baseAction.Id)] = baseAction
		}
		if rsrc.actionIndexByUnit == nil {
			rsrc.actionIndexByUnit = make(map[*proto.UnitMetrics]map[actionMetricsKey]*proto.ActionMetrics)
		}
		rsrc.actionIndexByUnit[unit] = actionIndex
	}

	addKey := newActionIDKey(add.Id)
	am := actionIndex[addKey]

	if am == nil {
		am = &proto.ActionMetrics{
			Id:          add.Id,
			IsMelee:     add.IsMelee,
			IsPassive:   add.IsPassive,
			Targets:     make([]*proto.TargetedActionMetrics, len(add.Targets)),
			SpellSchool: add.SpellSchool,
		}
		for i, addTgt := range add.Targets {
			am.Targets[i] = &proto.TargetedActionMetrics{
				UnitIndex: addTgt.UnitIndex,
			}
		}
		unit.Actions = append(unit.Actions, am)
		actionIndex[addKey] = am
	}

	for i, baseTgt := range am.Targets {
		addTgt := add.Targets[i]
		if baseTgt.UnitIndex != addTgt.UnitIndex {
			panic("Unitidx doesn't match?!")
		}
		baseTgt.Casts += addTgt.Casts
		baseTgt.ManualCasts += addTgt.ManualCasts
		baseTgt.Hits += addTgt.Hits
		baseTgt.ResistedHits += addTgt.ResistedHits
		baseTgt.Crits += addTgt.Crits
		baseTgt.ResistedCrits += addTgt.ResistedCrits
		baseTgt.Ticks += addTgt.Ticks
		baseTgt.ResistedTicks += addTgt.ResistedTicks
		baseTgt.CritTicks += addTgt.CritTicks
		baseTgt.ResistedCritTicks += addTgt.ResistedCritTicks
		baseTgt.Misses += addTgt.Misses
		baseTgt.TickMisses += addTgt.TickMisses
		baseTgt.Dodges += addTgt.Dodges
		baseTgt.Parries += addTgt.Parries
		baseTgt.Crushes += addTgt.Crushes
		baseTgt.Blocks += addTgt.Blocks
		baseTgt.BlockedCrits += addTgt.BlockedCrits
		baseTgt.Glances += addTgt.Glances
		baseTgt.Damage += addTgt.Damage
		baseTgt.ResistedDamage += addTgt.ResistedDamage
		baseTgt.CritDamage += addTgt.CritDamage
		baseTgt.ResistedCritDamage += addTgt.ResistedCritDamage
		baseTgt.TickDamage += addTgt.TickDamage
		baseTgt.ResistedTickDamage += addTgt.ResistedTickDamage
		baseTgt.CritTickDamage += addTgt.CritTickDamage
		baseTgt.ResistedCritTickDamage += addTgt.ResistedCritTickDamage
		baseTgt.GlanceDamage += addTgt.GlanceDamage
		baseTgt.CrushDamage += addTgt.CrushDamage
		baseTgt.BlockDamage += addTgt.BlockDamage
		baseTgt.BlockedCritDamage += addTgt.BlockedCritDamage
		baseTgt.Threat += addTgt.Threat
		baseTgt.Healing += addTgt.Healing
		baseTgt.CritHealing += addTgt.CritHealing
		baseTgt.Shielding += addTgt.Shielding
		baseTgt.CastTimeMs += addTgt.CastTimeMs
		combineTargetHitRanges(baseTgt, addTgt)
	}
}

func (rsrc *raidSimResultCombiner) combineAuraMetrics(base *proto.AuraMetrics, add *proto.AuraMetrics) {
	rsrc.weigh(&base.UptimeSecondsAvg, add.UptimeSecondsAvg)
	rsrc.weigh(&base.ProcsAvg, add.ProcsAvg)

	base.AggregatorData.N += add.AggregatorData.N
	base.AggregatorData.SumSq += add.AggregatorData.SumSq
}

func finishAuraMetrics(base *proto.AuraMetrics) {
	base.UptimeSecondsStdev = math.Sqrt(base.AggregatorData.SumSq/float64(base.AggregatorData.N) - base.UptimeSecondsAvg*base.UptimeSecondsAvg)
}

func (rsrc *raidSimResultCombiner) addResourceMetrics(unit *proto.UnitMetrics, add *proto.ResourceMetrics) {
	rkey := func(r *proto.ResourceMetrics) resourceMetricsKey {
		return resourceMetricsKey{action: newActionIDKey(r.Id), resourceType: r.Type}
	}

	resourceIndex, ok := rsrc.resourceIndexByUnit[unit]
	if !ok {
		resourceIndex = make(map[resourceMetricsKey]*proto.ResourceMetrics, len(unit.Resources))
		for _, baseResource := range unit.Resources {
			resourceIndex[rkey(baseResource)] = baseResource
		}
		if rsrc.resourceIndexByUnit == nil {
			rsrc.resourceIndexByUnit = make(map[*proto.UnitMetrics]map[resourceMetricsKey]*proto.ResourceMetrics)
		}
		rsrc.resourceIndexByUnit[unit] = resourceIndex
	}

	addKey := rkey(add)
	rm := resourceIndex[addKey]

	if rm == nil {
		rm = &proto.ResourceMetrics{
			Id:   add.Id,
			Type: add.Type,
		}
		unit.Resources = append(unit.Resources, rm)
		resourceIndex[addKey] = rm
	}

	rm.Events += add.Events
	rm.Gain += add.Gain
	rm.ActualGain += add.ActualGain
}

func (rsrc *raidSimResultCombiner) combineUnitMetrics(base *proto.UnitMetrics, add *proto.UnitMetrics) {
	rsrc.combineDistMetrics(base.Dps, add.Dps)
	rsrc.combineDistMetrics(base.Threat, add.Threat)
	rsrc.combineDistMetrics(base.Dtps, add.Dtps)
	rsrc.combineDistMetrics(base.Tmi, add.Tmi)
	rsrc.combineDistMetrics(base.Hps, add.Hps)
	rsrc.combineDistMetrics(base.Tto, add.Tto)

	rsrc.weigh(&base.SecondsOomAvg, add.SecondsOomAvg)
	rsrc.weigh(&base.ChanceOfDeath, add.ChanceOfDeath)

	base.DeathSeeds = append(base.DeathSeeds, add.DeathSeeds...)

	for _, addAction := range add.Actions {
		rsrc.addActionMetrics(base, addAction)
	}

	for i, addAura := range add.Auras {
		rsrc.combineAuraMetrics(base.Auras[i], addAura)
	}

	for _, addResource := range add.Resources {
		rsrc.addResourceMetrics(base, addResource)
	}

	for i, addPet := range add.Pets {
		rsrc.combineUnitMetrics(base.Pets[i], addPet)
	}
}

func finishUnitMetrics(base *proto.UnitMetrics) {
	finishDistMetrics(base.Dps)
	finishDistMetrics(base.Threat)
	finishDistMetrics(base.Dtps)
	finishDistMetrics(base.Tmi)
	finishDistMetrics(base.Hps)
	finishDistMetrics(base.Tto)

	slices.Sort(base.DeathSeeds)

	for _, aura := range base.Auras {
		finishAuraMetrics(aura)
	}

	for _, pet := range base.Pets {
		finishUnitMetrics(pet)
	}
}

func (rsrc *raidSimResultCombiner) combineResult(result *proto.RaidSimResult) {
	rsrc.iterations = append(rsrc.iterations, result.IterationsDone)

	rsrc.combineDistMetrics(rsrc.combined.RaidMetrics.Dps, result.RaidMetrics.Dps)
	rsrc.combineDistMetrics(rsrc.combined.RaidMetrics.Hps, result.RaidMetrics.Hps)

	for partyIdx, party := range result.RaidMetrics.Parties {
		baseParty := rsrc.combined.RaidMetrics.Parties[partyIdx]
		rsrc.combineDistMetrics(baseParty.Dps, party.Dps)
		rsrc.combineDistMetrics(baseParty.Hps, party.Hps)
		for playerIdx, player := range party.Players {
			rsrc.combineUnitMetrics(baseParty.Players[playerIdx], player)
		}
	}

	for i, tar := range result.EncounterMetrics.Targets {
		rsrc.combineUnitMetrics(rsrc.combined.EncounterMetrics.Targets[i], tar)
	}

	rsrc.weigh(&rsrc.combined.AvgIterationDuration, result.AvgIterationDuration)
	rsrc.combined.IterationsDone += result.IterationsDone

	if rsrc.debug {
		rsrc.combined.Logs += "-SIMSTART-\n" + result.Logs
	}
}

// Keeps a value the block's weight multiplies. The first block also names the field it adds to.
func (rsrc *raidSimResultCombiner) weigh(field *float64, value float64) {
	if len(rsrc.iterations) == 1 {
		rsrc.weightedFields = append(rsrc.weightedFields, field)
	}
	rsrc.weightedValues = append(rsrc.weightedValues, value)
}

func (rsrc *raidSimResultCombiner) setBaseResult(baseRsr *proto.RaidSimResult) {
	newRsr := &proto.RaidSimResult{
		RaidMetrics: &proto.RaidMetrics{
			Dps:     rsrc.newDistMetrics(),
			Hps:     rsrc.newDistMetrics(),
			Parties: make([]*proto.PartyMetrics, len(baseRsr.RaidMetrics.Parties)),
		},
		EncounterMetrics: &proto.EncounterMetrics{
			Targets: make([]*proto.UnitMetrics, len(baseRsr.EncounterMetrics.Targets)),
		},
		FirstIterationDuration: baseRsr.FirstIterationDuration,
	}

	if !rsrc.debug {
		newRsr.Logs = baseRsr.Logs
	}

	for i, party := range baseRsr.RaidMetrics.Parties {
		newRsr.RaidMetrics.Parties[i] = rsrc.newPartyMetrics(party)
	}

	for i, tar := range baseRsr.EncounterMetrics.Targets {
		newRsr.EncounterMetrics.Targets[i] = rsrc.newUnitMetrics(tar)
	}

	rsrc.combined = newRsr
}

// Folds in the next block's result. The combined result shares parts of the blocks, so the caller does not change a
// block after adding it.
func (rsrc *raidSimResultCombiner) Add(result *proto.RaidSimResult) {
	switch {
	case rsrc.combined != nil:
		rsrc.combineResult(result)
	case rsrc.first == nil:
		rsrc.first = result
	default:
		rsrc.setBaseResult(rsrc.first)
		rsrc.combineResult(rsrc.first)
		rsrc.first = nil
		rsrc.combineResult(result)
	}
}

// The combined result of every block added: one block's own result, or the fold with its weighted means and stdevs.
// It ends the combining, so it is called once, after the last Add.
func (rsrc *raidSimResultCombiner) Result() *proto.RaidSimResult {
	if rsrc.combined == nil {
		if rsrc.first == nil {
			panic("Result set is empty!")
		}
		return rsrc.first
	}

	var totalIterations int32 = 0
	for _, iterations := range rsrc.iterations {
		totalIterations += iterations
	}

	// Each field adds its blocks' values in block order, the order that fixes the sum's rounding.
	values := rsrc.weightedValues
	for _, iterations := range rsrc.iterations {
		weight := float64(iterations) / float64(totalIterations)
		for i, field := range rsrc.weightedFields {
			*field += values[i] * weight
		}
		values = values[len(rsrc.weightedFields):]
	}

	finishDistMetrics(rsrc.combined.RaidMetrics.Dps)
	finishDistMetrics(rsrc.combined.RaidMetrics.Hps)
	for _, party := range rsrc.combined.RaidMetrics.Parties {
		finishDistMetrics(party.Dps)
		finishDistMetrics(party.Hps)
		for _, player := range party.Players {
			finishUnitMetrics(player)
		}
	}
	for _, target := range rsrc.combined.EncounterMetrics.Targets {
		finishUnitMetrics(target)
	}

	return rsrc.combined
}

func CombineConcurrentSimResults(results []*proto.RaidSimResult, isDebug bool) *proto.RaidSimResult {
	rsrc := newRaidSimResultCombiner(isDebug)
	for _, result := range results {
		rsrc.Add(result)
	}
	return rsrc.Result()
}
