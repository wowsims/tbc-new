package core

import (
	"slices"
	"strconv"
	"time"

	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
)

type Encounter struct {
	Duration          time.Duration
	DurationVariation time.Duration
	AllTargets        []*Target
	ActiveTargets     []*Target
	AllTargetUnits    []*Unit
	ActiveTargetUnits []*Unit

	strandedSwings []strandedSwing // Raid units whose auto attacks stopped because no target was left to switch to.

	ExecuteProportion_20 float64
	ExecuteProportion_35 float64

	// Value to multiply by, for damage spells which are subject to the aoe cap.
	aoeCapMultiplier float64
}

func NewEncounter(options *proto.Encounter) Encounter {
	options.ExecuteProportion_35 = max(options.ExecuteProportion_35, options.ExecuteProportion_20)
	totalTargetCount := max(len(options.Targets), 1)

	encounter := Encounter{
		Duration:             DurationFromSeconds(options.Duration),
		DurationVariation:    DurationFromSeconds(options.DurationVariation),
		ExecuteProportion_20: max(options.ExecuteProportion_20, 0),
		ExecuteProportion_35: max(options.ExecuteProportion_35, 0),
		AllTargets:           make([]*Target, 0, totalTargetCount),
		ActiveTargets:        make([]*Target, 0, totalTargetCount),
		AllTargetUnits:       make([]*Unit, 0, totalTargetCount),
		ActiveTargetUnits:    make([]*Unit, 0, totalTargetCount),
	}

	for targetIndex, targetOptions := range options.Targets {
		target := NewTarget(targetOptions, int32(targetIndex))
		encounter.AllTargets = append(encounter.AllTargets, target)
		encounter.AllTargetUnits = append(encounter.AllTargetUnits, &target.Unit)

		if target.IsEnabled() {
			encounter.ActiveTargets = append(encounter.ActiveTargets, target)
			encounter.ActiveTargetUnits = append(encounter.ActiveTargetUnits, &target.Unit)
		}
	}

	if len(encounter.AllTargets) == 0 {
		// Add a dummy target. The only case where targets aren't specified is when
		// computing character stats, and targets won't matter there.
		target := NewTarget(&proto.Target{}, 0)
		encounter.AllTargets = append(encounter.AllTargets, target)
		encounter.ActiveTargets = append(encounter.ActiveTargets, target)
		encounter.AllTargetUnits = append(encounter.AllTargetUnits, &target.Unit)
		encounter.ActiveTargetUnits = append(encounter.ActiveTargetUnits, &target.Unit)
	}

	encounter.updateAOECapMultiplier()

	return encounter
}

// The enabled target with the lowest index, or nil.
func (encounter *Encounter) preferredActiveTarget() *Target {
	for _, target := range encounter.AllTargets {
		if target.IsEnabled() {
			return target
		}
	}
	return nil
}

func (encounter *Encounter) AOECapMultiplier() float64 {
	return encounter.aoeCapMultiplier
}
func (encounter *Encounter) updateAOECapMultiplier() {
	encounter.aoeCapMultiplier = AOECapMultiplierOf(len(encounter.ActiveTargets))
}

// The share of its damage an area spell keeps on each of that many targets.
func AOECapMultiplierOf(targets int) float64 {
	return min(20/float64(targets), 1)
}

func (encounter *Encounter) addActiveTarget(target *Target) {
	if !slices.Contains(encounter.AllTargets, target) {
		panic("Target was not defined during the construction phase of the encounter!")
	}

	if slices.Contains(encounter.ActiveTargets, target) {
		panic("Target is already present in active target list!")
	}

	encounter.ActiveTargets = append(encounter.ActiveTargets, target)
	encounter.ActiveTargetUnits = append(encounter.ActiveTargetUnits, &target.Unit)
	encounter.updateAOECapMultiplier()
}

func (encounter *Encounter) removeInactiveTarget(target *Target) {
	if idx := slices.Index(encounter.ActiveTargets, target); idx != -1 {
		encounter.ActiveTargets = removeBySwappingToBack(encounter.ActiveTargets, idx)
		encounter.ActiveTargetUnits = removeBySwappingToBack(encounter.ActiveTargetUnits, idx)
	} else {
		panic("Target is not present in active target list!")
	}

	encounter.updateAOECapMultiplier()
}

func (encounter *Encounter) doneIteration(sim *Simulation) {
	for _, target := range encounter.AllTargets {
		target.doneIteration(sim)
	}
}

func (encounter *Encounter) GetMetricsProto() *proto.EncounterMetrics {
	metrics := &proto.EncounterMetrics{
		Targets: make([]*proto.UnitMetrics, len(encounter.AllTargets)),
	}

	for idx, target := range encounter.AllTargets {
		metrics.Targets[idx] = target.GetMetricsProto()
	}

	return metrics
}

// Target is an enemy/boss that can be the target of player attacks/spells.
type Target struct {
	Unit

	AI       TargetAI
	Schedule TargetSchedule // Set by the AI that spawns and despawns the target, nil for none.

	executeAt35 time.Duration // When the target reaches 35% health in this iteration.
	executeAt20 time.Duration // When the target reaches 20% health in this iteration.

	raidDebuffsLanding PendingAction // Puts the raid's debuffs on at the time ApplyRaidDebuffsAt gave.
	raidDebuffs        []*Aura       // The auras the Debuffs panel registered on the target.
	raidDebuffResets   []ResetEffect // The reset effects the Debuffs panel registered on the target.
	aurasReset         bool          // Whether the target's reset has run in this iteration.
}

func NewTarget(options *proto.Target, targetIndex int32) *Target {
	unitStats := stats.Stats{}
	if options.Stats != nil {
		unitStats = stats.FromProtoArray(options.Stats)
	}

	target := &Target{
		Type:         EnemyUnit,
		Index:        targetIndex,
		Label:        "Target " + strconv.Itoa(int(targetIndex)+1),
		Level:        options.Level,
		MobType:      options.MobType,
		BleedImmune:  options.BleedImmune,
		CreatureMana: options.UnitClass == proto.Class_ClassPaladin,
		auraTracker:  newAuraTracker(),
		stats:        unitStats,
		PseudoStats:  stats.NewPseudoStats(),
		Metrics:      NewUnitMetrics(),

		StatDependencyManager: stats.NewStatDependencyManager(),
		ReactionTime:          BossGCD,
		enabled:               !options.DisabledAtStart,
	}
	target.raidDebuffsLanding = PendingAction{Priority: ActionPriorityDOT, OnAction: target.landRaidDebuffs, consumed: true}
	defaultRaidBossLevel := int32(CharacterLevel + 3)
	target.GCD = target.NewTimer()
	target.RotationTimer = target.NewTimer()
	if target.Level == 0 {
		target.Level = defaultRaidBossLevel
	}

	// Default Crit chance for NPCs depends only on their level relative to the level of their
	// player target. If there is a need to model a custom Crit % for a Target, this can be
	// accomplished by specifying the extra (or reduced) Crit within the CritRating field of the
	// proto stats array. Any specified CritRating will be applied as an OFFSET to the default
	// level-based values, rather than as a replacement.
	target.stats[stats.PhysicalCritPercent] += UnitLevelFloat64(target.Level, 4.6, 5.0, 5.2, 5.4, 5.6)
	target.stats[stats.BlockValue] = 54
	target.addUniversalStatDependencies()

	if target.Level == 73 && options.SuppressDodge {
		// Sunwell boss Dodge Suppression. -20% dodge and -5% miss chance.
		target.PseudoStats.DodgeReduction += 0.2
		target.PseudoStats.IncreasedMissChance -= 0.05
	}

	target.PseudoStats.CanBlock = true
	target.PseudoStats.CanParry = true
	target.PseudoStats.CanCrush = options.CanCrush
	target.PseudoStats.ParryHaste = options.ParryHaste
	target.PseudoStats.InFrontOfTarget = true
	target.PseudoStats.DamageSpread = options.DamageSpread

	preset := GetPresetTargetWithID(options.Id)
	if preset != nil && preset.AI != nil {
		target.AI = preset.AI()
	}

	return target
}

func (target *Target) Reset(sim *Simulation) {
	target.Unit.reset(sim, nil)
	target.aurasReset = true
	target.CurrentTarget = target.defaultTarget

	if !target.IsEnabled() && (target.CurrentTarget != nil) {
		target.retargetOwnTarget()
	}

	target.SetGCDTimer(sim, 0)

	if target.AI != nil {
		target.AI.Reset(sim)
	}
}

func (target *Target) Enable(sim *Simulation) {
	if target.defaultTarget != nil {
		target.defaultTarget.CurrentTarget = &target.Unit
		target.CurrentTarget = target.defaultTarget
	}

	target.AutoAttacks.EnableAutoSwing(sim)

	// Randomize GCD and swing timings to prevent fake APL-Haste couplings.
	target.ExtendGCDUntil(sim, sim.CurrentTime+DurationFromSeconds(sim.RandomFloat("Specials Timing")*BossGCD.Seconds()))
	target.AutoAttacks.RandomizeMeleeTiming(sim)

	if !target.IsEnabled() {
		target.enabled = true
		target.lastDamagedBy = nil
		sim.Encounter.addActiveTarget(target)
		sim.Encounter.returnStrandedRaid(sim)
	}
}

func (sim *Simulation) EnableTargetUnit(targetUnit *Unit) {
	if targetUnit.Type != EnemyUnit {
		panic("Unit is not an enemy target!")
	}

	sim.Encounter.AllTargets[targetUnit.Index].Enable(sim)
}

func (target *Target) Disable(sim *Simulation, expireAuras bool) {
	if !target.IsEnabled() {
		return
	}

	// A hardcast still running would land at its end, after the target has gone. The interrupt comes
	// before the GCD stops, since it sets the GCD again.
	target.Interrupt(sim)
	target.CancelGCDTimer(sim)
	target.AutoAttacks.CancelAutoSwing(sim)

	// A channel on the target ends with no further tick, before the expiry below could land one. A ground
	// channel lives on its caster and runs on. While the sim resets, the raid still holds the last
	// iteration's state: the target only starts the iteration disabled, and the pull moves the raid off it.
	if !sim.isResetting {
		for _, unit := range sim.Raid.AllUnits {
			if channel := unit.ChanneledDot; channel != nil && channel.Unit == &target.Unit {
				channel.stopTicking(sim)
				channel.Deactivate(sim)
			}
		}
	}

	target.enabled = false
	sim.Encounter.removeInactiveTarget(target)

	if expireAuras {
		target.auraTracker.expireAll(sim)
	}

	if target.CurrentTarget != nil {
		if sim.isResetting {
			target.retargetOwnTarget()
		} else {
			target.CurrentTarget = nil
		}
	}

	if !sim.isResetting {
		sim.Encounter.moveRaidOffTarget(sim, target)
	}
}

func (sim *Simulation) DisableTargetUnit(targetUnit *Unit, expireAuras bool) {
	if targetUnit.Type != EnemyUnit {
		panic("Unit is not an enemy target!")
	}

	sim.Encounter.AllTargets[targetUnit.Index].Disable(sim, expireAuras)
}

// Points the unit this target attacks at the next active target, or leaves it on this one when none
// is left, and clears this target's own target.
func (target *Target) retargetOwnTarget() {
	if next := target.NextActiveTarget(); next != nil {
		target.CurrentTarget.CurrentTarget = &next.Unit
	}
	target.CurrentTarget = nil
}

// A swing a raid unit had running when its last target went away.
type strandedSwing struct {
	unit   *Unit
	melee  bool
	ranged bool
}

// Moves every raid unit on the disabled target to the preferred active target and has its rotation look
// again, since what it waited on is gone. With none left, the unit keeps the disabled target, so its target
// is never nil, and its auto attacks stop until a target comes.
func (encounter *Encounter) moveRaidOffTarget(sim *Simulation, target *Target) {
	preferred := encounter.preferredActiveTarget()
	for _, unit := range sim.Raid.AllUnits {
		if unit.CurrentTarget != &target.Unit {
			continue
		}
		if preferred != nil {
			unit.CurrentTarget = &preferred.Unit
			wakeRotation(sim, unit)
			continue
		}
		aa := &unit.AutoAttacks
		swing := strandedSwing{unit: unit, melee: aa.mh.enabled || aa.oh.enabled, ranged: aa.ranged.enabled}
		if swing.melee || swing.ranged {
			encounter.strandedSwings = append(encounter.strandedSwings, swing)
			aa.CancelAutoSwing(sim)
		}
	}
}

// Runs at the pull, once the auto attacks have started: a raid unit on a target that starts disabled leaves
// it as from a Disable at 0, since a target that is never enabled is never disabled either.
func (encounter *Encounter) moveRaidOffDisabledTargets(sim *Simulation) {
	for _, target := range encounter.AllTargets {
		if !target.IsEnabled() {
			encounter.moveRaidOffTarget(sim, target)
		}
	}
}

// Brings back the raid units a disabled target stranded once a target is active again: a unit on a
// disabled enemy moves to the preferred active target, the auto attacks moveRaidOffTarget stopped start
// again, and each of these units looks at its rotation again.
func (encounter *Encounter) returnStrandedRaid(sim *Simulation) {
	preferred := encounter.preferredActiveTarget()
	for _, unit := range sim.Raid.AllUnits {
		if unit.CurrentTarget == nil || unit.CurrentTarget.Type != EnemyUnit || unit.CurrentTarget.IsEnabled() {
			continue
		}
		unit.CurrentTarget = &preferred.Unit
		if !slices.ContainsFunc(encounter.strandedSwings, func(swing strandedSwing) bool { return swing.unit == unit }) {
			wakeRotation(sim, unit)
		}
	}
	for _, swing := range encounter.strandedSwings {
		if !swing.unit.IsEnabled() {
			continue
		}
		if swing.melee {
			swing.unit.AutoAttacks.EnableMeleeSwing(sim)
		}
		if swing.ranged {
			swing.unit.AutoAttacks.EnableRangedSwing(sim)
		}
		wakeRotation(sim, swing.unit)
	}
	encounter.strandedSwings = encounter.strandedSwings[:0]
}

func wakeRotation(sim *Simulation, unit *Unit) {
	if unit.IsEnabled() && unit.Rotation != nil && !sim.Options.Interactive {
		unit.ReactToEvent(sim, false, true)
	}
}

// The first enabled target after this one in index order, wrapping around and ending on this one, or nil
// when no target is enabled.
func (target *Target) NextActiveTarget() *Target {
	count := target.Env.TotalTargetCount()
	for step := int32(1); step <= count; step++ {
		if next := target.Env.GetTargetByIndex((target.Index + step) % count); next.IsEnabled() {
			return next
		}
	}
	return nil
}

// The first enabled target before this one in index order, wrapping around and ending on this one, or nil
// when no target is enabled.
func (target *Target) PreviousActiveTarget() *Target {
	count := target.Env.TotalTargetCount()
	for step := int32(1); step <= count; step++ {
		if prev := target.Env.GetTargetByIndex((target.Index - step + count) % count); prev.IsEnabled() {
			return prev
		}
	}
	return nil
}

func (target *Target) GetMetricsProto() *proto.UnitMetrics {
	metrics := target.Metrics.ToProto()
	metrics.Name = target.Label
	metrics.UnitIndex = target.UnitIndex
	metrics.Auras = target.auraTracker.GetMetricsProto()
	return metrics
}

type DynamicDamageDoneByCaster func(sim *Simulation, spell *Spell, attackTable *AttackTable) float64
type DynamicThreatDoneByCaster DynamicDamageDoneByCaster

// Holds cached values for outcome/damage calculations, for a specific attacker+defender pair.
// These are updated dynamically when attacker or defender stats change.
type AttackTable struct {
	Attacker *Unit
	Defender *Unit

	BaseMissChance      float64
	BaseSpellMissChance float64
	BaseBlockChance     float64
	BaseDodgeChance     float64
	BaseParryChance     float64
	BaseGlanceChance    float64
	BaseCrushChance     float64

	GlanceMultiplier     float64
	MeleeCritSuppression float64
	SpellCritSuppression float64
	HitSuppression       float64

	// All "Apply Aura: Mod All Damage Done Against Creature" effects in Vanilla and TBC also increase the CritMultiplier.
	// Explicitly for hunters' "Monster Slaying" and "Humanoid Slaying", but likewise for rogues' "Murder", or trolls' "Beastslaying".
	CritMultiplier float64

	DamageDealtMultiplier       float64 // attacker buff, applied in applyAttackerModifiers()
	DamageTakenMultiplier       float64 // defender debuff, applied in applyTargetModifiers()
	HealingDealtMultiplier      float64
	IgnoreArmor                 bool    // Ignore defender's armor for specifically this attacker's attacks
	ArmorIgnoreFactor           float64 // Percentage of armor to ignore for this attacker's attacks
	BonusSpellCritPercent       float64 // Analagous to Defender.PseudoStats.BonusSpellCritPercentTaken, but only for this attacker specifically
	RangedDamageTakenMultiplier float64
	// This is for "Apply Aura: Mod Damage Done By Caster" effects.
	// If set, the damage taken multiplier is multiplied by the callbacks result.
	DamageDoneByCasterMultiplier DynamicDamageDoneByCaster

	VersusStats stats.Stats // The attacker's stats against the defender's mob type.

	// When you need more then 1 active, default to using the above one
	// Used with EnableDamageDoneByCaster/DisableDamageDoneByCaster
	DamageDoneByCasterExtraMultiplier []DynamicDamageDoneByCaster
}

func NewAttackTable(attacker *Unit, defender *Unit) *AttackTable {
	table := &AttackTable{
		Attacker: attacker,
		Defender: defender,

		CritMultiplier:              1,
		DamageDealtMultiplier:       1,
		DamageTakenMultiplier:       1,
		RangedDamageTakenMultiplier: 1,
		HealingDealtMultiplier:      1,
	}

	if defender.Type == EnemyUnit {
		// Assumes attacker (the Player) is level 70.
		table.BaseSpellMissChance = UnitLevelFloat64(defender.Level, 0.02, 0.04, 0.05, 0.06, 0.17)
		table.BaseMissChance = UnitLevelFloat64(defender.Level, 0.04, 0.05, 0.055, 0.06, 0.08)
		table.BaseBlockChance = 0.05
		table.BaseDodgeChance = UnitLevelFloat64(defender.Level, 0.04, 0.05, 0.055, 0.06, 0.065)
		table.BaseParryChance = UnitLevelFloat64(defender.Level, 0.04, 0.05, 0.055, 0.06, 0.14)
		table.BaseGlanceChance = UnitLevelFloat64(defender.Level, 0, 0.06, 0.12, 0.18, 0.24)

		table.GlanceMultiplier = UnitLevelFloat64(defender.Level, 0.95, 0.95, 0.95, 0.85, 0.75)
		table.HitSuppression = UnitLevelFloat64(defender.Level, 0, 0, 0, 0, 0.01)
		table.MeleeCritSuppression = UnitLevelFloat64(defender.Level, 0, 0, 0.01, 0.02, 0.048)
		table.SpellCritSuppression = UnitLevelFloat64(defender.Level, 0, 0, 0, 0.003, 0.021)
	} else {
		// Assumes defender (the Player) is level 70.
		table.BaseSpellMissChance = 0.05
		table.BaseMissChance = UnitLevelFloat64(attacker.Level, 0.054, 0.05, 0.048, 0.046, 0.044)
		table.BaseBlockChance = UnitLevelFloat64(attacker.Level, 0.054, 0.05, 0.048, 0.046, 0.044)
		table.BaseDodgeChance = UnitLevelFloat64(attacker.Level, 0.004, 0, -0.002, -0.004, -0.006)
		table.BaseParryChance = UnitLevelFloat64(attacker.Level, 0.054, 0.05, 0.048, 0.046, 0.044)
		table.BaseCrushChance = UnitLevelFloat64(attacker.Level, 0.0, 0.0, 0.0, 0.0, 0.15)
	}

	return table
}

func EnableDamageDoneByCaster(index int, maxIndex int, attackTable *AttackTable, handler DynamicDamageDoneByCaster) {
	if attackTable.DamageDoneByCasterExtraMultiplier == nil {
		attackTable.DamageDoneByCasterExtraMultiplier = make([]DynamicDamageDoneByCaster, maxIndex)
	}
	attackTable.DamageDoneByCasterExtraMultiplier[index] = handler
}

func DisableDamageDoneByCaster(index int, attackTable *AttackTable) {
	attackTable.DamageDoneByCasterExtraMultiplier[index] = nil
}
