package core

import (
	"fmt"
	"time"

	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
)

type OnApplyEffects func(aura *Aura, sim *Simulation, target *Unit, spell *Spell)
type ApplySpellResults func(sim *Simulation, target *Unit, spell *Spell)
type ExpectedDamageCalculator func(sim *Simulation, target *Unit, spell *Spell, useSnapshot bool) *SpellResult
type CanCastCondition func(sim *Simulation, target *Unit) bool

type SpellConfig struct {
	// See definition of Spell (below) for comments on these.
	ActionID
	SpellSchool    SpellSchool
	DefenseType    DefenseType
	ProcMask       ProcMask
	Flags          SpellFlag
	MissileSpeed   float64
	BaseCost       float64
	MetricSplits   int
	ClassSpellMask int64
	Rank           int32

	ManaCost   ManaCostOptions
	EnergyCost EnergyCostOptions
	RageCost   RageCostOptions
	FocusCost  FocusCostOptions

	Cast               CastConfig
	ExtraCastCondition CanCastCondition
	CastRequirement    CastRequirement
	MenuGroup          string // A manual APL menu group, a rotation_tab.apl.submenus key.

	// Optional range constraints. If supplied, these are used to modify the ExtraCastCondition above to additionally check for DistanceFromTarget.
	MinRange     float64
	MaxRange     float64
	Charges      int // The maximum amount of charges this spell can have
	RechargeTime time.Duration

	BonusHitPercent      float64
	BonusCritPercent     float64
	BonusSpellDamage     float64
	BonusExpertiseRating float64

	DamageMultiplier         float64
	DamageMultiplierAdditive float64
	CritMultiplierAdditive   float64 // Additive extra crit damage %

	BonusBaseDamage  float64 // Certain items can increase the base damage of a spell e.g. https://www.wowhead.com/tbc/item=28248/totem-of-the-void
	BonusCoefficient float64 // EffectBonusCoefficient in SpellEffect client DB table, "SP mod" on Wowhead (not necessarily shown there even if > 0)
	VersusBonus      *VersusBonus
	VersusProc       *VersusProc // The proc that casts the spell, where it fires only or more often against some targets.

	ThreatMultiplier float64

	FlatThreatBonus float64

	// Performs the actions of this spell.
	ApplyEffects ApplySpellResults

	// Optional field. Calculates expected average damage.
	ExpectedInitialDamage ExpectedDamageCalculator
	ExpectedTickDamage    ExpectedDamageCalculator

	Dot    DotConfig
	Hot    DotConfig
	Shield ShieldConfig

	RelatedAuraArrays LabeledAuraArrays
	RelatedDotSpell   *Spell
	RelatedSelfBuff   *Aura

	Source ActionSource // Left unset, registration fills in the phase it runs in.
}

type Spell struct {
	// ID for this spell.
	ActionID
	//Rank of the spell.
	Rank int32

	// The unit who will perform this spell.
	Unit *Unit

	// Fire, Frost, Shadow, etc.
	SpellSchool SpellSchool
	SchoolIndex stats.SchoolIndex

	// Decides the base crit multiplier (1.5 for Magic, 2.0 for Melee and Ranged) and which
	// SpellMods with a DefenseType filter apply. Taken from the SpellCategories client table.
	// A spell left at DefenseTypeNone panics if it ever tries to crit, unless it rolls OutcomeBaseSpellCrit.
	DefenseType DefenseType

	// Controls which effects can proc from this spell.
	ProcMask ProcMask

	// Flags
	Flags SpellFlag

	// The specific class spell id
	// should be a unique bit
	ClassSpellMask int64

	// Speed in yards/second. Spell missile speeds can be found in the game data.
	// Example: https://wow.tools/dbc/?dbc=spellmisc&build=3.4.0.44996
	MissileSpeed float64

	ResourceMetrics *ResourceMetrics
	healthMetrics   []*ResourceMetrics

	Cost               *SpellCost // Cost for the spell.
	DefaultCast        Cast       // Default cast parameters with all static effects applied.
	CD                 Cooldown
	SharedCD           Cooldown
	IgnoreHaste        bool
	ExtraCastCondition CanCastCondition
	MenuGroup          string // A manual APL menu group, a rotation_tab.apl.submenus key.

	CastRequirement    CastRequirement
	hasCastRequirement bool
	casterAuras        []*Aura
	excludeCasterAuras []*Aura

	// Optional range constraints. If supplied, these are used to modify the ExtraCastCondition above to additionally check for DistanceFromTarget.
	MinRange     float64
	MaxRange     float64
	MaxCharges   int // Maximum amount of charges the spell can have
	charges      int // Current amount of charges the spell has
	RechargeTime time.Duration

	rechargeTimer *PendingAction // used for the recharge timer

	castTimeFn func(spell *Spell) time.Duration // allows to override CastTime()

	// Performs a cast of this spell.
	castFn CastSuccessFunc

	SpellMetrics      []SpellMetrics
	splitSpellMetrics [][]SpellMetrics // Used to split metrics by some condition.

	hitRanges          []*hitRanges
	splitHitRanges     [][]*hitRanges
	splitActionMetrics []*ActionMetrics // Each split's entry in the unit's metrics, found on first use.
	casts              int              // Sum of casts on all targets, for efficient CPM calculation

	// Performs the actions of this spell.
	ApplyEffects ApplySpellResults

	// Optional field. Calculates expected average damage.
	expectedInitialDamageInternal ExpectedDamageCalculator
	expectedTickDamageInternal    ExpectedDamageCalculator
	expecting                     bool // While an expected-damage call runs: a partial resist takes its mean instead of rolling.

	// The current or most recent cast data.
	CurCast Cast

	BonusHitPercent          float64
	BonusCritPercent         float64
	BonusSpellDamage         float64
	BonusExpertiseRating     float64
	CastTimeMultiplier       float64
	CdMultiplier             float64
	cdFlatDeficit            time.Duration // How far the flat cooldown mods take the cooldown below 0, where CD.Duration stops.
	DamageMultiplier         float64
	DamageMultiplierAdditive float64
	CritMultiplierPct        float64 // Multiplies the base crit multiplier, 1 = unmodified. Fed by SpellMod_CritMultiplier_Pct.
	CritMultiplierAdditive   float64 // Additive critical damage bonus

	BonusBaseDamage  float64 // Certain items can increase the base damage of a spell e.g. https://www.wowhead.com/tbc/item=28248/totem-of-the-void
	BonusCoefficient float64 // EffectBonusCoefficient in SpellEffect client DB table, "SP mod" on Wowhead (not necessarily shown there even if > 0)

	VersusBonus *VersusBonus // Multiplies the base damage, before power and flat bonuses are added, against the targets it names.
	VersusProc  *VersusProc  // The proc that casts the spell, where it fires only or more often against some targets; the combat log alone reads it.
	versusRead  uint64       // A bit per stat, 1 << stat, read against the target's mob type since the spell's last hit took them (VersusStat).

	// Multiplier for all threat generated by this effect.
	ThreatMultiplier float64

	// Adds a fixed amount of threat to this spell, before multipliers.
	FlatThreatBonus float64

	resultCache SpellResultCache
	resultSlice SpellResultSlice

	dots   DotArray
	aoeDot *Dot

	shields    ShieldArray
	selfShield *Shield

	// Per-target auras that are related to this spell, usually buffs or debuffs applied by the spell.
	RelatedAuraArrays LabeledAuraArrays
	RelatedDotSpell   *Spell
	RelatedSelfBuff   *Aura

	Source ActionSource

	creditedEntryPath string // The APL entry path of the press that credited this spell's next cast, such as a next-swing queue, until a Casting line names it.
}

func (unit *Unit) OnSpellRegistered(handler SpellRegisteredHandler) {
	for _, spell := range unit.Spellbook {
		handler(spell)
	}
	unit.spellRegistrationHandlers = append(unit.spellRegistrationHandlers, handler)
}

// Registers a new spell to the unit. Returns the newly created spell.
func (unit *Unit) RegisterSpell(config SpellConfig) *Spell {
	if len(unit.Spellbook) > 1000 {
		panic(fmt.Sprintf("Over 1000 registered spells when registering %s! There is probably a spell being registered every iteration.", config.ActionID))
	}

	// Default the other damage multiplier to 1 if only one or the other is set.
	if config.DamageMultiplier != 0 && config.DamageMultiplierAdditive == 0 {
		config.DamageMultiplierAdditive = 1
	} else if config.DamageMultiplierAdditive != 0 && config.DamageMultiplier == 0 {
		config.DamageMultiplier = 1
	}

	if (config.DamageMultiplier != 0 || config.ThreatMultiplier != 0) && config.ProcMask == ProcMaskUnknown {
		panic("ProcMask for spell " + config.ActionID.String() + " not set")
	}

	if (config.DamageMultiplier != 0 || config.ThreatMultiplier != 0) && config.SpellSchool == SpellSchoolNone {
		panic("SpellSchool for spell " + config.ActionID.String() + " not set")
	}

	if config.Cast.CD.Timer != nil && config.Cast.CD.Duration == 0 {
		panic("Cast.CD w/o Duration specified for spell " + config.ActionID.String())
	}

	if config.Cast.SharedCD.Timer != nil && config.Cast.SharedCD.Duration == 0 {
		panic("Cast.SharedCD w/o Duration specified for spell " + config.ActionID.String())
	}

	if config.Charges > 0 && config.RechargeTime == 0 {
		panic("Spell has charges but no recharge time.")
	}

	if config.Cast.CastTime == nil {
		config.Cast.CastTime = func(spell *Spell) time.Duration {
			return spell.Unit.ApplyCastSpeedForSpell(spell.DefaultCast.CastTime, spell)
		}
	}

	if config.Source == SourceUnset {
		config.Source = unit.currentSource()
	}

	spell := &Spell{
		ActionID:       config.ActionID,
		Rank:           config.Rank,
		Unit:           unit,
		SpellSchool:    config.SpellSchool,
		DefenseType:    config.DefenseType,
		ProcMask:       config.ProcMask,
		Flags:          config.Flags,
		MissileSpeed:   config.MissileSpeed,
		ClassSpellMask: config.ClassSpellMask,

		DefaultCast:        config.Cast.DefaultCast,
		CD:                 config.Cast.CD,
		SharedCD:           config.Cast.SharedCD,
		IgnoreHaste:        config.Cast.IgnoreHaste,
		ExtraCastCondition: config.ExtraCastCondition,
		MenuGroup:          config.MenuGroup,
		CastRequirement:    config.CastRequirement,
		hasCastRequirement: config.CastRequirement != CastRequirement{},

		castTimeFn: config.Cast.CastTime,

		ApplyEffects: config.ApplyEffects,

		expectedInitialDamageInternal: config.ExpectedInitialDamage,
		expectedTickDamageInternal:    config.ExpectedTickDamage,

		BonusHitPercent:          config.BonusHitPercent,
		BonusCritPercent:         config.BonusCritPercent,
		BonusSpellDamage:         config.BonusSpellDamage,
		BonusExpertiseRating:     config.BonusExpertiseRating,
		CastTimeMultiplier:       1,
		CdMultiplier:             1,
		DamageMultiplier:         config.DamageMultiplier,
		DamageMultiplierAdditive: config.DamageMultiplierAdditive,
		CritMultiplierPct:        1,
		CritMultiplierAdditive:   config.CritMultiplierAdditive,

		BonusBaseDamage:  config.BonusBaseDamage,
		BonusCoefficient: config.BonusCoefficient,
		VersusBonus:      config.VersusBonus,
		VersusProc:       config.VersusProc,

		ThreatMultiplier: config.ThreatMultiplier,
		FlatThreatBonus:  config.FlatThreatBonus,

		splitSpellMetrics: make([][]SpellMetrics, max(1, config.MetricSplits)),
		splitHitRanges:    make([][]*hitRanges, max(1, config.MetricSplits)),

		RelatedAuraArrays: config.RelatedAuraArrays,
		RelatedDotSpell:   config.RelatedDotSpell,
		RelatedSelfBuff:   config.RelatedSelfBuff,

		Source: config.Source,

		charges:      config.Charges,
		MaxCharges:   config.Charges,
		RechargeTime: config.RechargeTime,

		resultCache: make(SpellResultCache, 1),
		resultSlice: make(SpellResultSlice, 0, 1),
	}

	switch {
	case spell.SpellSchool.Matches(SpellSchoolPhysical):
		spell.SchoolIndex = stats.SchoolIndexPhysical
	case spell.SpellSchool.Matches(SpellSchoolArcane):
		spell.SchoolIndex = stats.SchoolIndexArcane
	case spell.SpellSchool.Matches(SpellSchoolFire):
		spell.SchoolIndex = stats.SchoolIndexFire
	case spell.SpellSchool.Matches(SpellSchoolFrost):
		spell.SchoolIndex = stats.SchoolIndexFrost
	case spell.SpellSchool.Matches(SpellSchoolHoly):
		spell.SchoolIndex = stats.SchoolIndexHoly
	case spell.SpellSchool.Matches(SpellSchoolNature):
		spell.SchoolIndex = stats.SchoolIndexNature
	case spell.SpellSchool.Matches(SpellSchoolShadow):
		spell.SchoolIndex = stats.SchoolIndexShadow
	}

	if config.ManaCost.BaseCostPercent != 0 || config.ManaCost.FlatCost != 0 {
		spell.Cost = newManaCost(spell, config.ManaCost)
	} else if config.EnergyCost.Cost != 0 {
		spell.Cost = newEnergyCost(spell, config.EnergyCost, &unit.energyBar)
	} else if config.RageCost.Cost != 0 {
		spell.Cost = newRageCost(spell, config.RageCost)
	} else if config.FocusCost.Cost != 0 {
		spell.Cost = newFocusCost(spell, config.FocusCost)
	}

	// Create timer to track recharge time if none given
	if spell.CD.Timer == nil && spell.RechargeTime > 0 {
		spell.CD.Timer = spell.Unit.NewTimer()
	}

	spell.createDots(config.Dot, false)
	spell.createDots(config.Hot, true)
	spell.createShields(config.Shield)

	if spell.Cost != nil {
		spell.DefaultCast.Cost = float64(spell.Cost.BaseCost)
	}

	var emptyCast Cast

	if spell.DefaultCast == emptyCast && spell.Cost != nil {
		panic("Empty DefaultCast with a cost for spell " + config.ActionID.String())
	}

	if spell.DefaultCast.GCD <= 0 && spell.DefaultCast.CastTime == 0 {
		config.Cast.IgnoreHaste = true
	}

	if spell.DefaultCast == emptyCast {
		if config.ExtraCastCondition == nil && config.Cast.CD.Timer == nil && config.Cast.SharedCD.Timer == nil && !spell.hasCastRequirement {
			spell.castFn = spell.makeCastFuncAutosOrProcs()
		} else {
			spell.castFn = spell.makeCastFuncSimple()
		}
	} else {
		spell.castFn = spell.makeCastFunc(config.Cast)
	}

	if spell.ApplyEffects == nil {
		spell.ApplyEffects = func(*Simulation, *Unit, *Spell) {}
	}

	if spell.Flags.Matches(SpellFlagCooldownOnEvent) && spell.CD.Timer != nil {
		spell.startCooldownsWhenBuffEnds()
	}

	// Apply range constraints if requested. This is done after generating the castFn
	// for performance reasons, so that auto-attacks can be managed separately during
	// movement actions rather than constantly polling range checks.
	if (config.MinRange != 0) || (config.MaxRange != 0) {
		spell.MinRange = config.MinRange
		spell.MaxRange = config.MaxRange
		oldExtraCastCondition := spell.ExtraCastCondition
		spell.ExtraCastCondition = func(sim *Simulation, target *Unit) bool {
			if !spell.InRange() {
				/*if sim.Log != nil {
					sim.Log("Cannot cast spell %s, out of range!", spell.ActionID)
				}*/

				return false
			}

			return (oldExtraCastCondition == nil) || oldExtraCastCondition(sim, target)
		}
	}

	unit.Spellbook = append(unit.Spellbook, spell)

	for _, handler := range unit.spellRegistrationHandlers {
		handler(spell)
	}

	if unit.Env != nil && unit.Env.IsFinalized() {
		spell.finalize()
	}

	return spell
}

// Returns the first registered spell with the given ID, or nil if there are none.
func (unit *Unit) GetSpell(actionID ActionID) *Spell {
	for _, spell := range unit.Spellbook {
		if spell.ActionID.SameAction(actionID) {
			return spell
		}
	}
	return nil
}

// Retrieves an existing spell with the same ID as the config uses, or registers it if there is none.
func (unit *Unit) GetOrRegisterSpell(config SpellConfig) *Spell {
	registered := unit.GetSpell(config.ActionID)
	if registered == nil {
		return unit.RegisterSpell(config)
	} else {
		return registered
	}
}

func (spell *Spell) Dot(target *Unit) *Dot {
	if spell.dots == nil {
		if spell.RelatedDotSpell != nil {
			return spell.RelatedDotSpell.Dot(target)
		}
		return nil
	}
	return spell.dots.Get(target)
}

// Whether the unit stands within the spell's range: no closer than MinRange and no farther than MaxRange.
// A range left at 0 does not limit.
func (spell *Spell) InRange() bool {
	distance := spell.Unit.DistanceFromTarget
	return (spell.MinRange == 0 || distance >= spell.MinRange) && (spell.MaxRange == 0 || distance <= spell.MaxRange)
}

func (spell *Spell) CurDot() *Dot {
	if spell.dots == nil {
		if spell.RelatedDotSpell != nil {
			return spell.RelatedDotSpell.CurDot()
		}
		return nil
	}
	return spell.dots.Get(spell.Unit.CurrentTarget)
}
func (spell *Spell) AOEDot() *Dot {
	return spell.aoeDot
}
func (spell *Spell) hasDot(target *Unit) bool {
	return spell.Dot(target) != nil || spell.aoeDot != nil
}
func (spell *Spell) Hot(target *Unit) *Dot {
	if spell.dots == nil {
		return nil
	}
	return spell.dots.Get(target)
}
func (spell *Spell) CurHot() *Dot {
	if spell.dots == nil {
		return nil
	}
	return spell.dots.Get(spell.Unit.CurrentTarget)
}
func (spell *Spell) AOEHot() *Dot {
	return spell.aoeDot
}
func (spell *Spell) SelfHot() *Dot {
	return spell.aoeDot
}
func (spell *Spell) Shield(target *Unit) *Shield {
	if spell.shields == nil {
		return nil
	}
	return spell.shields.Get(target)
}
func (spell *Spell) SelfShield() *Shield {
	return spell.selfShield
}

func (spell *Spell) ApplyAllDots(sim *Simulation) {
	for _, target := range sim.Encounter.ActiveTargetUnits {
		spell.Dot(target).Apply(sim)
	}
}

func (spell *Spell) TickAllDotsOnce(sim *Simulation) {
	for _, target := range sim.Encounter.ActiveTargetUnits {
		spell.Dot(target).TickOnce(sim)
	}
}

func (spell *Spell) AnyDotsActive(sim *Simulation) bool {
	for _, aoeTarget := range sim.Encounter.ActiveTargetUnits {
		if spell.Dot(aoeTarget).IsActive() {
			return true
		}
	}

	return false
}

// Metrics for the current iteration
func (spell *Spell) CurDamagePerCast() float64 {
	if spell.SpellMetrics[0].Casts == 0 {
		return 0
	} else {
		casts := int32(0)
		damage := 0.0
		for _, opponent := range spell.Unit.GetAllOpponents() {
			casts += spell.SpellMetrics[opponent.UnitIndex].Casts
			damage += spell.SpellMetrics[opponent.UnitIndex].TotalDamage
		}
		return damage / float64(casts)
	}
}

// Current casts per minute
func (spell *Spell) CurCPM(sim *Simulation) float64 {
	if sim.CurrentTime <= 0 {
		return 0
	}
	casts := float64(spell.casts)
	minutes := float64(sim.CurrentTime) / float64(time.Minute)
	return casts / minutes
}

func (spell *Spell) finalize() {
	if len(spell.splitSpellMetrics) > 1 && spell.ActionID.Tag != 0 {
		panic(spell.ActionID.String() + " has split metrics and a non-zero tag, can only have one!")
	}
	for i := range spell.splitSpellMetrics {
		spell.splitSpellMetrics[i] = make([]SpellMetrics, len(spell.Unit.Env.AllUnits))
	}
	spell.SpellMetrics = spell.splitSpellMetrics[0]
	for i := range spell.splitHitRanges {
		spell.splitHitRanges[i] = make([]*hitRanges, len(spell.Unit.Env.AllUnits))
	}
	spell.hitRanges = spell.splitHitRanges[0]

	if spell.hasCastRequirement {
		spell.resolveCasterAuras()
	}

	// Set the "static" "default" cost here
	if spell.Cost != nil {
		spell.DefaultCast.Cost = spell.Cost.GetCurrentCost()
	}
}

func (spell *Spell) reset(sim *Simulation) {
	for _, splitMetrics := range spell.splitSpellMetrics {
		clear(splitMetrics)
	}
	spell.resultCache.reset()
	spell.casts = 0
	spell.creditedEntryPath = ""
	if spell.rechargeTimer != nil {
		spell.rechargeTimer.Cancel(sim)
		spell.rechargeTimer = nil
		spell.charges = spell.MaxCharges
	}
}

func (spell *Spell) SetMetricsSplit(splitIdx int32) {
	spell.SpellMetrics = spell.splitSpellMetrics[splitIdx]
	spell.hitRanges = spell.splitHitRanges[splitIdx]
	spell.ActionID.Tag = splitIdx

	// Also set the tag on any dots to have them line up in the timeline
	spell.eachDot(func(dot *Dot) {
		if dot.ActionID.SameActionIgnoreTag(spell.ActionID) {
			dot.ActionID.Tag = splitIdx
		}
	})
}

func (spell *Spell) GetMetricSplitCount() int {
	return len(spell.splitSpellMetrics)
}

func (spell *Spell) doneIteration() {
	if spell.Flags.Matches(SpellFlagNoMetrics) {
		return
	}

	if len(spell.splitSpellMetrics) == 1 {
		spell.addSplitMetrics(0, spell.ActionID, spell.SpellMetrics, spell.hitRanges)
	} else {
		for i, spellMetrics := range spell.splitSpellMetrics {
			spell.addSplitMetrics(i, spell.ActionID.WithTag(int32(i)), spellMetrics, spell.splitHitRanges[i])
		}
	}
}

func (spell *Spell) addSplitMetrics(split int, actionID ActionID, spellMetrics []SpellMetrics, ranges []*hitRanges) {
	if spell.splitActionMetrics == nil {
		spell.splitActionMetrics = make([]*ActionMetrics, len(spell.splitSpellMetrics))
	}
	am := spell.splitActionMetrics[split]
	if am == nil {
		if am = spell.Unit.Metrics.spellActionMetrics(spell, actionID, spellMetrics, ranges); am == nil {
			return
		}
		spell.splitActionMetrics[split] = am
	}
	spell.Unit.Metrics.addSpellMetrics(spell, am, spellMetrics)
}

func (spell *Spell) rangesToRecord(target *Unit, value float64) *hitRanges {
	if value <= 0 || spell.Flags.Matches(SpellFlagNoMetrics) {
		return nil
	}
	hr := spell.hitRanges[target.UnitIndex]
	if hr == nil {
		hr = &hitRanges{}
		spell.hitRanges[target.UnitIndex] = hr
	}
	return hr
}

// Called with the total each hit feeds, so a range follows its total: damage records in combat only,
// heals and shields always.
func (spell *Spell) recordHit(target *Unit, kind proto.HitKind, value float64) {
	if hr := spell.rangesToRecord(target, value); hr != nil {
		hr.kinds[kind].add(value)
	}
}

// Credits an absorbed or applied amount to the spell's shielding total and its shield range.
func (spell *Spell) RecordShielding(target *Unit, amount float64) {
	spell.SpellMetrics[target.UnitIndex].TotalShielding += amount
	spell.recordHit(target, proto.HitKind_HitKindShield, amount)
}

// Feeds the named range in this spell's details, for values the hit kinds do not cover.
func (spell *Spell) RecordCustomMetric(target *Unit, key string, value float64) {
	if hr := spell.rangesToRecord(target, value); hr != nil {
		hr.customRange(key).add(value)
	}
}

func (spell *Spell) HealthMetrics(target *Unit) *ResourceMetrics {
	if spell.healthMetrics == nil {
		spell.healthMetrics = make([]*ResourceMetrics, len(spell.Unit.AttackTables))
	}
	if spell.healthMetrics[target.UnitIndex] == nil {
		spell.healthMetrics[target.UnitIndex] = target.NewHealthMetrics(spell.ActionID)
	}
	return spell.healthMetrics[target.UnitIndex]
}

func (spell *Spell) ReadyAt() time.Duration {
	return BothTimersReadyAt(spell.CD.Timer, spell.SharedCD.Timer)
}

// The longer of the spell's own cooldown and its shared category cooldown.
func (spell *Spell) FullCooldown() time.Duration {
	return max(spell.CD.Duration, spell.SharedCD.Duration)
}

func (spell *Spell) IsReady(sim *Simulation) bool {
	if spell == nil {
		return false
	}
	return BothTimersReady(spell.CD.Timer, spell.SharedCD.Timer, sim)
}

func (spell *Spell) TimeToReady(sim *Simulation) time.Duration {
	return MaxTimeToReady(spell.CD.Timer, spell.SharedCD.Timer, sim)
}

// The time until the spell is ready as the unit's rotation reads it: during a hardcast that holds the
// rotation, the cooldowns the casting spell starts when it lands read as running from the cast end.
func (spell *Spell) rotationTimeToReady(sim *Simulation) time.Duration {
	timeToReady := spell.TimeToReady(sim)
	if spell.Unit.hardcastRuns(sim) {
		timeToReady = max(timeToReady, spell.cooldownAfterLanding(sim))
	}
	return timeToReady
}

// How long the cooldown or shared cooldown the spell shares with the running cast keeps it from being ready
// once that cast lands at the cast end; zero when it shares neither or the cast does not hold the rotation.
// The cast scales them by its CdMultiplier when it lands, as here.
func (spell *Spell) cooldownAfterLanding(sim *Simulation) time.Duration {
	hc := &spell.Unit.Hardcast
	cast := hc.spell
	if cast == nil {
		return 0
	}
	var cooldown time.Duration
	if spell.CD.Timer != nil && spell.CD.Timer == cast.CD.Timer {
		cooldown = time.Duration(float64(cast.CD.Duration) * cast.CdMultiplier)
	}
	if spell.SharedCD.Timer != nil && spell.SharedCD.Timer == cast.SharedCD.Timer {
		cooldown = max(cooldown, time.Duration(float64(cast.SharedCD.Duration)*cast.CdMultiplier))
	}
	if cooldown <= 0 || !spell.Unit.hardcastHoldsRotation(sim) {
		return 0
	}
	return hc.Expires + cooldown - sim.CurrentTime
}

// Returns whether a call to Cast() would be successful, without actually
// doing a cast.
func (spell *Spell) CanCast(sim *Simulation, target *Unit) bool {
	if spell == nil {
		return false
	}

	if !spell.CanCompleteCast(sim, target, false) {
		return false
	}

	if spell.Flags.Matches(SpellFlagSwapped) {
		//if sim.Log != nil {
		//	sim.Log("Cant cast because of item swap")
		//}
		return false
	}

	// While moving only instant casts are possible
	if spell.stoppedByMoving() {
		//if sim.Log != nil {
		//	sim.Log("Cant cast because moving")
		//}
		return false
	}

	// While casting or channeling, no other action is possible
	if spell.Unit.hardcastRuns(sim) {
		//if sim.Log != nil {
		//	sim.Log("Cant cast because already casting/channeling")
		//}
		return false
	}

	if ((spell.DefaultCast.GCD > 0) || (spell.Flags.Matches(SpellFlagMCD) && spell.Unit.Rotation.inSequence)) && !spell.Unit.GCD.IsReady(sim) {
		//if sim.Log != nil {
		//	sim.Log("Cant cast because of GCD")
		//}
		return false
	}

	if !BothTimersReady(spell.CD.Timer, spell.SharedCD.Timer, sim) {
		//if sim.Log != nil {
		//	sim.Log("Cant cast because of CDs")
		//}
		return false
	}

	// Spell uses charges but has none
	if spell.MaxCharges > 0 && spell.charges == 0 {
		return false
	}

	return spell.meetsCost(sim, false)
}

// Whether the unit moves and the spell's cast time does not allow it.
func (spell *Spell) stoppedByMoving() bool {
	return spell.Flags&SpellFlagCanCastWhileMoving == 0 && spell.DefaultCast.CastTime > 0 && spell.Unit.Moving
}

// Whether a cast queued now fails for the unit's movement. TBC only: CanQueue lets a spell with a cast time through on
// the move, and one an aura makes instant, such as Presence of Mind, goes off.
func (spell *Spell) failsOnTheMove() bool {
	return spell.stoppedByMoving() && spell.CastTime() > 0
}

// The cost check runs after the other checks of its caller. A mana cost failure on a spell castable now
// marks the rotation pass as waiting on mana. A mana cost failure during the GCD, a cast or the spell's cooldown, of
// an off-GCD spell or inside the spell queue window, does not; nor does one of a spell with a cast time while the
// unit moves, which CanQueue lets through.
func (spell *Spell) meetsCost(sim *Simulation, logCastFailure bool) bool {
	if spell.Cost == nil || spell.Cost.MeetsRequirement(sim, spell) {
		return true
	}
	unit := spell.Unit
	if _, ok := spell.Cost.ResourceCostImpl.(*ManaCost); ok &&
		unit.GCD.IsReady(sim) && unit.Hardcast.Expires <= sim.CurrentTime && spell.IsReady(sim) &&
		!spell.stoppedByMoving() {
		unit.costBlocked = true
	}
	if logCastFailure {
		return spell.castFailureHelper(sim, spell.Cost.CostFailureReason(sim, spell))
	}
	return false
}

// Returns false, logging the reason where asked to.
func (spell *Spell) refuseCast(sim *Simulation, logFailure bool, reason string) bool {
	return logFailure && spell.castFailureHelper(sim, reason)
}

// Returns whether the spell being cast can be completed, its cost aside: the unit and target may no longer
// qualify by the end of the cast.
func (spell *Spell) CanCompleteCast(sim *Simulation, target *Unit, logCastFailure bool) bool {
	if !spell.Unit.IsEnabled() {
		return spell.refuseCast(sim, logCastFailure, "unit is disabled")
	}

	if spell.Unit.PseudoStats.Incapacitated && !spell.Flags.Matches(SpellFlagCastWhileIncapacitated) {
		return spell.refuseCast(sim, logCastFailure, "unit is incapacitated")
	}

	if target == nil {
		return spell.refuseCast(sim, logCastFailure, "target is not set")
	}

	if !target.IsEnabled() {
		return spell.refuseCast(sim, logCastFailure, "target is disabled")
	}

	if spell.hasCastRequirement {
		if reason, _ := spell.castRequirementFailure(); reason != "" {
			return spell.refuseCast(sim, logCastFailure, reason)
		}
	}

	if spell.ExtraCastCondition != nil && !spell.ExtraCastCondition(sim, target) {
		//if sim.Log != nil {
		//	sim.Log("Cant cast because of extra condition")
		//}
		return spell.refuseCast(sim, logCastFailure, "extra spell condition")
	}

	return true
}

func (spell *Spell) Cast(sim *Simulation, target *Unit) bool {
	if spell.DefaultCast.EffectiveTime() > 0 {
		spell.Unit.CancelQueuedSpell(sim)
	}
	if target == nil {
		target = spell.Unit.CurrentTarget
	}
	return spell.castFn(sim, target)
}

func (spell *Spell) CastOnAllOtherTargets(sim *Simulation, mainTarget *Unit) {
	for _, target := range sim.Encounter.ActiveTargetUnits {
		if target != mainTarget {
			spell.Cast(sim, target)
		}
	}
}

// Skips the actual cast and applies spell effects immediately.
func (spell *Spell) SkipCastAndApplyEffects(sim *Simulation, target *Unit) {
	if sim.Log != nil && !spell.Flags.Matches(SpellFlagNoLogs) {
		spell.Unit.Log(sim, "Casting %s (Cost = %0.03f, Cast Time = %s)",
			spell.ActionID, spell.DefaultCast.Cost, time.Duration(0))
		spell.Unit.Log(sim, "Completed cast %s", spell.ActionID)
	}
	spell.applyEffects(sim, target)
}

func (spell *Spell) applyEffects(sim *Simulation, target *Unit) {
	spell.SpellMetrics[target.UnitIndex].Casts++
	spell.casts++

	// Not sure if we want to split this flag into its own?
	// Both are used to optimize away unneccesery calls and 99%
	// of the time are gonna be used together. For now just in one
	if !spell.Flags.Matches(SpellFlagNoOnCastComplete) {
		spell.Unit.OnApplyEffects(sim, target, spell)
	}

	// The versus stats a hit names are the ones these effects read, whatever the spell read before.
	spell.versusRead = 0
	spell.ApplyEffects(sim, target, spell)
}

func (spell *Spell) ApplyAOEThreatIgnoreMultipliers(threatAmount float64) {
	for _, target := range spell.Unit.Env.GetActiveTargetUnits() {
		spell.SpellMetrics[target.UnitIndex].TotalThreat += threatAmount
	}
}
func (spell *Spell) ApplyAOEThreat(threatAmount float64) {
	spell.ApplyAOEThreatIgnoreMultipliers(threatAmount * spell.Unit.PseudoStats.ThreatMultiplier)
}

func (spell *Spell) finalizeExpectedDamage(result *SpellResult) {
	result.inUse = false
}
func (spell *Spell) expectedDamage(sim *Simulation, target *Unit, calculator ExpectedDamageCalculator, useSnapshot bool) float64 {
	// Damage computed and never dealt keeps the versus stats it reads off the spell.
	versusRead := spell.versusRead
	spell.expecting = true
	result := calculator(sim, target, spell, useSnapshot)
	spell.expecting = false
	spell.versusRead = versusRead
	spell.finalizeExpectedDamage(result)
	return result.Damage
}
func (spell *Spell) ExpectedInitialDamage(sim *Simulation, target *Unit) float64 {
	return spell.expectedDamage(sim, target, spell.expectedInitialDamageInternal, false)
}
func (spell *Spell) ExpectedTickDamage(sim *Simulation, target *Unit) float64 {
	return spell.expectedDamage(sim, target, spell.expectedTickDamageInternal, false)
}
func (spell *Spell) ExpectedTickDamageFromCurrentSnapshot(sim *Simulation, target *Unit) float64 {
	return spell.expectedDamage(sim, target, spell.expectedTickDamageInternal, true)
}

// The damage multiplier of a critical strike. The base comes from the DefenseType: spells crit
// for 150%, melee and ranged attacks for 200%. Multiplicative modifiers (the 3% meta gems, the
// slaying talents on the attack table, SpellMod_CritMultiplier_Pct) scale that base; additive
// ones (Ruin, Impale, SpellMod_CritMultiplier_Flat) scale only the bonus part above 100%.
// https://web.archive.org/web/20081014064638/http://elitistjerks.com/f31/t12595-relentless_earthstorm_diamond_-_melee_only/p4/
func (spell *Spell) CritDamageMultiplier(at *AttackTable) float64 {
	switch spell.DefenseType {
	case DefenseTypeNone:
		panic(fmt.Sprintf("CritDamageMultiplier() called for %s which has no DefenseType", spell.ActionID))
	case DefenseTypeMagic:
		return spell.critDamageMultiplier(at, 1.5)
	}
	return spell.critDamageMultiplier(at, 2)
}

// Any base: OutcomeBaseSpellCrit passes 2 without a DefenseType.
func (spell *Spell) critDamageMultiplier(at *AttackTable, base float64) float64 {
	// Heals roll their crit without an attack table.
	tableMultiplier := 1.0
	if at != nil {
		tableMultiplier = at.CritMultiplier
	}
	return (base*spell.CritMultiplierPct*spell.Unit.PseudoStats.CritDamageMultiplier*tableMultiplier-1)*(spell.CritMultiplierAdditive+1) + 1
}

// The table the spell's outcome rolls, as a DefenseType. Auto shots roll the ranged weapon table whatever their
// DefenseType, which for a wand's shots is Magic, and a spell without a DefenseType goes by its proc mask.
func (spell *Spell) rolledDefenseType() DefenseType {
	switch {
	case spell.ProcMask.Matches(ProcMaskRangedAuto):
		return DefenseTypeRanged
	case spell.DefenseType != DefenseTypeNone:
		return spell.DefenseType
	case spell.ProcMask.Matches(ProcMaskRanged):
		return DefenseTypeRanged
	case spell.ProcMask.Matches(ProcMaskMelee):
		return DefenseTypeMelee
	}
	return DefenseTypeMagic
}

// Time until either the cast is finished or GCD is ready again, whichever is longer
func (spell *Spell) EffectiveCastTime() time.Duration {
	// TODO: this is wrong for spells like shadowfury, that have a GCD of less than 1s
	return max(spell.Unit.SpellGCD(),
		spell.Unit.ApplyCastSpeedForSpell(spell.DefaultCast.EffectiveTime(), spell))
}

// Time until the cast is finished (ignoring GCD)
func (spell *Spell) CastTime() time.Duration {
	return spell.castTimeFn(spell)
}

func (spell *Spell) TravelTime() time.Duration {
	if spell.MissileSpeed == 0 {
		return 0
	} else {
		return time.Duration(float64(time.Second) * spell.Unit.DistanceFromTarget / spell.MissileSpeed)
	}
}

// Returns true if the given mask matches the spell mask
func (spell *Spell) Matches(mask int64) bool {
	return spell.ClassSpellMask&mask > 0
}

// Handles computing the cost of spells and checking whether the Unit
// meets them.
type ResourceCostImpl interface {
	// Whether the Unit associated with the spell meets the resource cost
	// requirements to cast the spell.
	MeetsRequirement(*Simulation, *Spell) bool

	// Returns a message for when the cast fails due to lack of resources.
	CostFailureReason(*Simulation, *Spell) string

	// Subtracts the resources used from a cast from the Unit.
	SpendCost(*Simulation, *Spell)

	// Space for handling refund mechanics. Not all spells provide refunds.
	IssueRefund(*Simulation, *Spell)
}

type SpellCost struct {
	BaseCost                int32   // The base power cost before all modifiers.
	FlatModifier            int32   // Flat value added to base cost before pct mods
	PercentModifier         float64 // Multiplier for cost, as of MoP a float
	AdditivePercentModifier float64 // Additive pct cost bucket: defaults to 1, additive pct mods sum into it
	spell                   *Spell
	ResourceCostImpl
}

func (sc *SpellCost) ApplyCostModifiers(cost int32) float64 {
	spell := sc.spell
	cost = max(0, cost+sc.FlatModifier)
	cost = max(0, cost*spell.Unit.PseudoStats.SpellCostPercentModifier/100)
	return max(0, float64(cost)*sc.PercentModifier*sc.AdditivePercentModifier)
}

// Get power cost after all modifiers.
func (sc *SpellCost) GetCurrentCost() float64 {
	return sc.ApplyCostModifiers(sc.BaseCost)
}

func (spell *Spell) IssueRefund(sim *Simulation) {
	spell.Cost.IssueRefund(sim, spell)
}

// Returns the refunded share of the cost where the hit did not land.
func (spell *Spell) RefundOnMiss(sim *Simulation, result *SpellResult) {
	if !result.Landed() {
		spell.IssueRefund(sim)
	}
}

func (spell *Spell) ConsumeCharge(sim *Simulation) {
	if spell.MaxCharges == 0 {
		return
	}

	if spell.charges == 0 {
		panic("Trying to consume charge, but spell has no charges left.")
	}

	spell.charges--

	// No recharge in progress yet, start timer
	if spell.rechargeTimer == nil {
		spell.scheduleRechargeAction(sim)
	}
}

func (spell *Spell) scheduleRechargeAction(sim *Simulation) {
	spell.rechargeTimer = &PendingAction{
		NextActionAt: sim.CurrentTime + spell.RechargeTime,
		Priority:     ActionPriorityAuto,
		OnAction: func(sim *Simulation) {
			spell.RefreshCharge(sim)
			spell.rechargeTimer = nil
			if spell.charges < spell.MaxCharges {
				spell.scheduleRechargeAction(sim)
			}
		},
	}

	sim.AddPendingAction(spell.rechargeTimer)
}

func (spell *Spell) GetNumCharges() int {
	return spell.charges
}

// Calculates the time until the next charge is available.
// Will return 0 if no recharge is in progress
func (spell *Spell) NextChargeIn(sim *Simulation) time.Duration {
	if spell.rechargeTimer == nil {
		return 0
	}

	return spell.rechargeTimer.NextActionAt - sim.CurrentTime
}

// Refreshes a charge of the spell
// Can be called if the spell has max charges
func (spell *Spell) RefreshCharge(sim *Simulation) {
	if spell.charges == spell.MaxCharges {
		return
	}

	spell.charges++
}
