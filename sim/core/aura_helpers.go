// Functions for creating common types of auras.
package core

import (
	"math"
	"time"

	"github.com/wowsims/tbc/sim/core/stats"
)

type AuraCallback uint16

func (c AuraCallback) Matches(other AuraCallback) bool {
	return (c & other) != 0
}

const (
	CallbackEmpty AuraCallback = 0

	CallbackOnSpellHitDealt AuraCallback = 1 << iota
	CallbackOnSpellHitTaken
	CallbackOnPeriodicDamageDealt
	CallbackOnHealDealt
	CallbackOnPeriodicHealDealt
	CallbackOnCastComplete
	CallbackOnApplyEffects
	CallbackOnPeriodicDamageTaken
	CallbackOnTargetDies // Any enemy's death. The handler and ExtraCondition get a nil spell and a result whose Target is the dying target; a deferred handler runs after the target is disabled.
	CallbackOnKill       // A death that is the kill of this unit's player (its own or its pet's). The handler and ExtraCondition get a nil spell and a result whose Target is the dying target; a deferred handler runs after the target is disabled.

	CallbackLast
)

type ProcHandler func(sim *Simulation, spell *Spell, result *SpellResult)
type ProcExtraCondition func(sim *Simulation, spell *Spell, result *SpellResult) bool

// A proc that casts the spell at the unit the hit landed on. Like the handlers below it binds what it is given, so the
// spell or aura has to exist when the trigger is built.
func CastAtTarget(spell *Spell) ProcHandler {
	return func(sim *Simulation, _ *Spell, result *SpellResult) { spell.Cast(sim, result.Target) }
}

// A proc that casts the spell on its own caster.
func CastOnSelf(spell *Spell) ProcHandler {
	return func(sim *Simulation, _ *Spell, _ *SpellResult) { spell.Cast(sim, spell.Unit) }
}

// A proc that casts the spell at the unit whose spell triggered it: the attacker, on a hit taken.
func CastAtAttacker(spell *Spell) ProcHandler {
	return func(sim *Simulation, trigger *Spell, _ *SpellResult) { spell.Cast(sim, trigger.Unit) }
}

// A proc that activates the aura.
func ActivateAura(aura *Aura) ProcHandler {
	return func(sim *Simulation, _ *Spell, _ *SpellResult) { aura.Activate(sim) }
}

// The handler that activates the aura and gives it a stack.
func ActivateAndStack(aura *Aura) ProcHandler {
	return func(sim *Simulation, _ *Spell, _ *SpellResult) {
		aura.Activate(sim)
		aura.AddStack(sim)
	}
}

// Activates the aura at its most stacks, also when it is up with fewer.
func (aura *Aura) ActivateAtMaxStacks(sim *Simulation) {
	aura.Activate(sim)
	aura.SetStacks(sim, aura.MaxStacks)
}

// The aura's activation as a spell's ApplyEffects.
func (aura *Aura) ActivateOnCast(sim *Simulation, _ *Unit, _ *Spell) { aura.Activate(sim) }

// A spell's ApplyEffects that rolls the magic hit and, once its outcome is dealt, puts the aura on a target it landed on.
func (auras AuraArray) ActivateOnMagicHit(sim *Simulation, target *Unit, spell *Spell) {
	if spell.CalcAndDealOutcome(sim, target, spell.OutcomeMagicHit).Landed() {
		auras.Get(target).Activate(sim)
	}
}

// The OnCastComplete of an aura that the next cast of a spell in the mask uses up. The mask -1 stands for every class
// spell.
func ConsumedByCast(classSpellMask int64) OnCastComplete {
	return func(aura *Aura, sim *Simulation, spell *Spell) {
		if spell.ClassSpellMask&classSpellMask != 0 {
			aura.Deactivate(sim)
		}
	}
}

type ProcTrigger struct {
	Name               string
	ActionID           ActionID
	MetricsActionID    ActionID
	Duration           time.Duration
	Callback           AuraCallback
	ProcMask           ProcMask
	ProcMaskExclude    ProcMask
	SpellFlags         SpellFlag
	SpellFlagsExclude  SpellFlag
	Outcome            HitOutcome
	RequireDamageDealt bool

	// The trigger must be a spell with a damage component: a hit that deals damage, or the landed
	// cast of a spell with a DoT, whose application deals none. A DoT counts whether or not its
	// ticks deal damage, and a hit absorbed to 0 from a spell without one does not count.
	RequireDamageComponent bool

	ProcChance         float64
	DPM                *DynamicProcManager
	ICD                time.Duration
	Handler            ProcHandler
	TriggerImmediately bool // If false (default), the handler will be called one spell batch window later for improved realism.
	ClassSpellMask     int64
	ClassSpellsOnly    bool // Corresponds to the Only Proc From Class Abilities flag, e.g. https://www.wowhead.com/tbc/spell=32106/lesser-spell-blasting
	ExtraCondition     ProcExtraCondition

	// The Can Proc From Procs attribute (Attributes[3] 0x4000000): the listener also fires on hits
	// from spells flagged SpellFlagProc. Without it a proc's hits are invisible to this listener,
	// which is how the game treats every talent, set bonus and Equip effect by default.
	CanProcFromProcs bool
	// A weapon proc: a "Chance on hit" item effect (ItemEffect.TriggerType 2) or a combat enchant
	// (SpellItemEnchantment.Effect 1, e.g. Mongoose, Crusader, poisons, imbues, Windfury Totem).
	// The game casts these off every melee or ranged hit that lacks SpellFlagSuppressWeaponProcs,
	// whether or not that hit was itself a proc, so SpellFlagProc and CanProcFromProcs are ignored.
	// Which hand's hits qualify is still the DPM's or ProcMask's job.
	IsWeaponProc bool
}

// The game's rule for whether a hit may reach a listener at all, before the proc flags are
// matched. Weapon procs (Player::CastItemCombatSpell) skip only spells with Suppress Weapon Procs.
// Aura procs (Aura::IsProcTriggeredOnEvent) skip triggered spells that lack Not a Proc, unless the
// listener carries Can Proc From Procs. Auto attacks, extra attacks included, carry neither flag and
// so are always eligible. A dot's damage tick is no cast, so it reaches a listener that cannot proc from
// procs even when a proc laid the dot, as Deep Wounds is. SpellFlagTicksAreProcs is the exception (EV-0048).
func (config *ProcTrigger) canProcFrom(spell *Spell, tick bool) bool {
	if config.IsWeaponProc {
		return !spell.Flags.Matches(SpellFlagSuppressWeaponProcs)
	}
	proc := SpellFlagProc
	if tick {
		proc = SpellFlagTicksAreProcs
	}
	return config.CanProcFromProcs || !spell.Flags.Matches(proc)
}

// The spell-side checks every callback path applies, in one place so the paths cannot drift:
// eligibility, the flag filters, the class spell filters and the hit-kind mask. tick is whether the
// event is a damage tick dealt.
func (config *ProcTrigger) matchesSpell(spell *Spell, tick bool) bool {
	if !config.canProcFrom(spell, tick) {
		return false
	}
	if config.SpellFlags != SpellFlagNone && !spell.Flags.Matches(config.SpellFlags) {
		return false
	}
	if config.SpellFlagsExclude != SpellFlagNone && spell.Flags.Matches(config.SpellFlagsExclude) {
		return false
	}
	if config.ClassSpellMask > 0 && config.ClassSpellMask&spell.ClassSpellMask == 0 {
		return false
	}
	if config.ClassSpellsOnly && spell.ClassSpellMask == 0 {
		return false
	}
	if config.ProcMaskExclude != ProcMaskUnknown && spell.ProcMask.Matches(config.ProcMaskExclude) {
		return false
	}
	if config.ProcMask != ProcMaskUnknown && !spell.ProcMask.Matches(config.ProcMask) {
		return false
	}
	return true
}

type deferredProc struct {
	pa        PendingAction
	spell     *Spell
	result    SpellResult
	hasResult bool
	cleanUp   func(*Simulation)
}

func (procAura *Aura) AttachProcTriggerCallback(unit *Unit, config ProcTrigger) {
	var icd Cooldown
	if config.ICD != 0 {
		icd = Cooldown{
			Timer:    unit.NewTimer(),
			Duration: config.ICD,
		}
		procAura.Icd = &icd
	}

	var dpm *DynamicProcManager
	if config.DPM != nil {
		dpm = config.DPM
		procAura.Dpm = config.DPM
	}

	handler := config.Handler
	var freeDeferred []*deferredProc

	applyHandler := func(sim *Simulation, spell *Spell, result *SpellResult) {
		if config.TriggerImmediately {
			handler(sim, spell, result)
			return
		}

		// Deferred-proc records (PendingAction + result snapshot) come from a
		// per-trigger free list and return to it when they fire or are cleaned up.
		var dp *deferredProc
		if n := len(freeDeferred); n > 0 {
			dp = freeDeferred[n-1]
			freeDeferred = freeDeferred[:n-1]
		} else {
			dp = &deferredProc{}
			release := func() {
				dp.spell = nil
				freeDeferred = append(freeDeferred, dp)
			}
			dp.pa.OnAction = func(sim *Simulation) {
				res := &dp.result
				if !dp.hasResult {
					res = nil
				}
				handler(sim, dp.spell, res)
				release()
			}
			dp.cleanUp = func(sim *Simulation) { release() }
		}
		dp.spell = spell
		dp.hasResult = result != nil
		if result != nil {
			// Snapshot the result: the original may be reused before the handler runs.
			dp.result = *result
			dp.result.inUse = true
		}
		dp.pa.NextActionAt = sim.CurrentTime + SpellBatchWindow
		dp.pa.Priority = ActionPriorityDOT
		dp.pa.CleanUp = dp.cleanUp
		sim.AddPendingAction(&dp.pa)
	}

	hear := func(sim *Simulation, spell *Spell, result *SpellResult, tick bool) {
		if !config.matchesSpell(spell, tick) {
			return
		}
		if config.Outcome != OutcomeEmpty {
			matchesOutcome := result.Outcome.Matches(config.Outcome)
			// Crit procs also respond to resilience-suppressed crits. DidCrit remains
			// strict so damage and metric code can distinguish the two outcomes.
			if result.DidSuppressedCrit() && config.Outcome.Matches(OutcomeCrit) {
				matchesOutcome = config.Outcome&^OutcomeCrit == 0 || result.Outcome.Matches(config.Outcome&^OutcomeCrit)
			}
			if !matchesOutcome {
				return
			}
		}
		if config.RequireDamageDealt && result.Damage == 0 && !(spell.Flags.Matches(SpellFlagHitCountsAsDamage) && result.Landed()) {
			return
		}
		if config.RequireDamageComponent && result.Damage == 0 && !spell.hasDot(result.Target) {
			return
		}
		if icd.Duration != 0 && !icd.IsReady(sim) {
			return
		}
		if config.ExtraCondition != nil && !config.ExtraCondition(sim, spell, result) {
			return
		}
		if config.ProcChance != 1 && sim.RandomFloat(config.Name) > config.ProcChance {
			return
		} else if dpm != nil && !dpm.Proc(sim, spell.ProcMask, config.Name) {
			return
		}

		if icd.Duration != 0 {
			icd.Use(sim)
		}
		applyHandler(sim, spell, result)
	}

	if config.ProcChance == 0 {
		config.ProcChance = 1
	}

	// The caster's procs skip a spell flagged Suppress Caster Procs, its cast included, and the target's
	// skip one flagged Suppress Target Procs; the hit still reaches every other listener, rage and health
	// included.
	skipping := func(suppressed SpellFlag, tick bool) func(aura *Aura, sim *Simulation, spell *Spell, result *SpellResult) {
		return func(aura *Aura, sim *Simulation, spell *Spell, result *SpellResult) {
			if spell.Flags.Matches(suppressed) {
				return
			}
			hear(sim, spell, result, tick)
		}
	}
	dealt := skipping(SpellFlagSuppressCasterProcs, false)
	// Only the damage ticks the caster deals are measured as reaching every listener (EV-0048).
	tickDealt := skipping(SpellFlagSuppressCasterProcs, true)
	taken := skipping(SpellFlagSuppressTargetProcs, false)

	if config.Callback.Matches(CallbackOnSpellHitDealt) {
		procAura.OnSpellHitDealt = dealt
	}
	if config.Callback.Matches(CallbackOnSpellHitTaken) {
		procAura.OnSpellHitTaken = taken
	}
	if config.Callback.Matches(CallbackOnPeriodicDamageDealt) {
		procAura.OnPeriodicDamageDealt = tickDealt
	}
	if config.Callback.Matches(CallbackOnHealDealt) {
		procAura.OnHealDealt = dealt
	}
	if config.Callback.Matches(CallbackOnPeriodicHealDealt) {
		procAura.OnPeriodicHealDealt = dealt
	}
	if config.Callback.Matches(CallbackOnCastComplete) {
		procAura.OnCastComplete = func(aura *Aura, sim *Simulation, spell *Spell) {
			if spell.Flags.Matches(SpellFlagSuppressCasterProcs) || !config.matchesSpell(spell, false) {
				return
			}
			if icd.Duration != 0 && !icd.IsReady(sim) {
				return
			}
			// No result exists for a cast, so a condition here can only look at the spell.
			if config.ExtraCondition != nil && !config.ExtraCondition(sim, spell, nil) {
				return
			}
			if config.ProcChance != 1 && sim.RandomFloat(config.Name) > config.ProcChance {
				return
			}

			if icd.Duration != 0 {
				icd.Use(sim)
			}
			applyHandler(sim, spell, nil)
		}
	}
	if config.Callback.Matches(CallbackOnApplyEffects) {
		procAura.OnApplyEffects = func(aura *Aura, sim *Simulation, target *Unit, spell *Spell) {
			if !config.matchesSpell(spell, false) {
				return
			}
			if icd.Duration != 0 && !icd.IsReady(sim) {
				return
			}
			emptyResult := spell.NewResult(target)
			defer spell.DisposeResult(emptyResult)
			if config.ExtraCondition != nil && !config.ExtraCondition(sim, spell, emptyResult) {
				return
			}
			if config.ProcChance != 1 && sim.RandomFloat(config.Name) > config.ProcChance {
				return
			}

			if icd.Duration != 0 {
				icd.Use(sim)
			}
			applyHandler(sim, spell, emptyResult)
		}
	}
	if config.Callback.Matches(CallbackOnPeriodicDamageTaken) {
		procAura.OnPeriodicDamageTaken = taken
	}

	// A death has no spell and deals no damage, so only the ICD, the condition and the chance gate it.
	// The handler gets a nil spell and a result whose Target is the dead unit. The trigger reuses that one
	// result for every death; a deferred handler gets a copy of it.
	if config.Callback.Matches(CallbackOnTargetDies | CallbackOnKill) {
		deathResult := &SpellResult{}
		onDeath := func(aura *Aura, sim *Simulation, target *Unit) {
			if icd.Duration != 0 && !icd.IsReady(sim) {
				return
			}
			*deathResult = SpellResult{Target: target}
			if config.ExtraCondition != nil && !config.ExtraCondition(sim, nil, deathResult) {
				return
			}
			if config.ProcChance != 1 && sim.RandomFloat(config.Name) > config.ProcChance {
				return
			}

			if icd.Duration != 0 {
				icd.Use(sim)
			}
			applyHandler(sim, nil, deathResult)
		}
		if config.Callback.Matches(CallbackOnTargetDies) {
			procAura.OnTargetDies = onDeath
		}
		if config.Callback.Matches(CallbackOnKill) {
			procAura.OnKill = onDeath
		}
	}
}

func (unit *Unit) MakeProcTriggerAura(config ProcTrigger) *Aura {
	aura := Aura{
		Label:           config.Name,
		ActionIDForProc: config.ActionID,
		Duration:        config.Duration,
		ActionID:        config.MetricsActionID,
	}
	if config.Duration == 0 {
		aura.Duration = NeverExpires
		aura.OnReset = func(aura *Aura, sim *Simulation) {
			aura.Activate(sim)
		}
	}

	aura.AttachProcTriggerCallback(unit, config)

	return unit.GetOrRegisterAura(aura)
}

type CustomStatBuffProcCondition func(sim *Simulation, aura *Aura) bool

// Analog to an Aura "sub-class" that additionally links the Aura to one or more
// Stats. Used within APL snapshotting wrappers.
type StatBuffAura struct {
	*Aura

	// All Stat types that are buffed (before dependencies) when this Aura
	// is activated.
	BuffedStatTypes []stats.Stat

	// Any special conditions (beyond standard ICD checks etc.) that must be
	// satisfied before this Aura can be activated.
	CustomProcCondition CustomStatBuffProcCondition

	// Whether the aura is currently swapped (in another item set) out or not.
	IsSwapped bool

	// The cooldown of the item that gives the buff, over the Aura's: two items can share one Aura.
	Icd *Cooldown
}

func (aura *StatBuffAura) BuffsMatchingStat(statTypesToMatch []stats.Stat) bool {
	if aura == nil {
		return false
	}

	return CheckSliceOverlap(aura.BuffedStatTypes, statTypesToMatch)
}

func (aura *StatBuffAura) CanProc(sim *Simulation) bool {
	return !aura.IsSwapped && ((aura.CustomProcCondition == nil) || aura.CustomProcCondition(sim, aura.Aura))
}

// The stats that make a cooldown one for survival.
var SurvivalStats = []stats.Stat{stats.Armor, stats.BlockPercent, stats.DodgeRating, stats.ParryRating, stats.Health}

func (aura *StatBuffAura) InferCDType() CooldownType {
	cdType := CooldownTypeUnknown

	if aura.BuffsMatchingStat(SurvivalStats) {
		cdType |= CooldownTypeSurvival
	} else {
		cdType |= CooldownTypeDPS
	}

	return cdType
}

type StackingStatAura struct {
	Aura          Aura
	BonusPerStack stats.Stats
}

func MakeStackingAura(character *Character, config StackingStatAura) *StatBuffAura {
	bonusPerStack := config.BonusPerStack
	config.Aura.OnStacksChange = func(aura *Aura, sim *Simulation, oldStacks int32, newStacks int32) {
		character.AddStatsDynamic(sim, bonusPerStack.Multiply(float64(newStacks-oldStacks)))
	}
	return &StatBuffAura{
		Aura:            character.GetOrRegisterAura(config.Aura),
		BuffedStatTypes: bonusPerStack.GetBuffedStatTypes(),
	}
}

// Returns the same Aura for chaining.
func MakePermanent(aura *Aura) *Aura {
	aura.Duration = NeverExpires
	if aura.OnReset == nil {
		aura.OnReset = func(aura *Aura, sim *Simulation) {
			aura.Duration = NeverExpires
			aura.Activate(sim)
		}
	} else {
		oldOnReset := aura.OnReset
		aura.OnReset = func(aura *Aura, sim *Simulation) {
			aura.Duration = NeverExpires
			oldOnReset(aura, sim)
			aura.Activate(sim)
		}
	}
	return aura
}

func BlockPrepull(aura *Aura) *Aura {
	return aura.ApplyOnEncounterStart(func(aura *Aura, sim *Simulation) {
		aura.Deactivate(sim)
	})
}

type TemporaryStatBuffWithStacksConfig struct {
	StackingAuraLabel    string
	StackingAuraActionID ActionID
	AuraLabel            string
	ActionID             ActionID
	BonusPerStack        stats.Stats
	MaxStacks            int32
	TimePerStack         time.Duration
	Duration             time.Duration
	TickImmediately      bool
	// Set when stacks come from an event rather than a timer. The window aura is still built and
	// still bounds the stacking aura, but nothing ticks - the caller adds stacks from its own
	// trigger. The stacking aura is then given no duration of its own and is dropped when the
	// window ends, which is what a child aura with no duration in the client data does.
	StacksFromEvent bool
}

func (character *Character) NewTemporaryStatBuffWithStacks(config TemporaryStatBuffWithStacksConfig) (*StatBuffAura, *Aura) {
	stackingAura := MakeStackingAura(character, StackingStatAura{
		Aura: Aura{
			Label:     Ternary(config.StackingAuraLabel != "", config.StackingAuraLabel, config.AuraLabel),
			ActionID:  Ternary(!config.StackingAuraActionID.IsEmptyAction(), config.StackingAuraActionID, config.ActionID),
			Duration:  Ternary(config.StacksFromEvent, NeverExpires, config.Duration),
			MaxStacks: config.MaxStacks,
		},
		BonusPerStack: config.BonusPerStack,
	})

	if config.TimePerStack > 0 || config.StacksFromEvent {
		aura := character.RegisterAura(Aura{
			Label:    config.AuraLabel,
			ActionID: config.ActionID,
			Duration: config.Duration,
			OnGain: func(aura *Aura, sim *Simulation) {
				stackingAura.Activate(sim)

				if config.TimePerStack <= 0 {
					return
				}

				StartPeriodicAction(sim, PeriodicActionOptions{
					Period:          config.TimePerStack,
					NumTicks:        int(config.MaxStacks),
					TickImmediately: config.TickImmediately,
					OnAction: func(sim *Simulation) {
						if stackingAura.IsActive() {
							stackingAura.AddStack(sim)
						}
					},
				})
			},
			OnExpire: func(aura *Aura, sim *Simulation) {
				// The window owns the stacking aura's lifetime in the event case, because there
				// the child has no duration of its own to expire on.
				if config.StacksFromEvent {
					stackingAura.Deactivate(sim)
				}
			},
		})
		return stackingAura, aura
	}

	return stackingAura, nil

}

// Helper for the common case of making an aura that adds stats.
func (character *Character) NewTemporaryStatsAura(auraLabel string, actionID ActionID, buffs stats.Stats, duration time.Duration) *StatBuffAura {
	// If one of the stat bonuses is a health bonus, then set up healing metrics for the associated
	// heal, since all temporary max health bonuses also instantaneously heal the player.
	var healthMetrics *ResourceMetrics
	amountHealed := buffs[stats.Health]
	includesHealthBuff := amountHealed > 0

	buffedStatTypes := buffs.GetBuffedStatTypes()

	if includesHealthBuff {
		healthMetrics = character.NewHealthMetrics(actionID)
		buffs[stats.Health] = 0
	}

	config := Aura{
		Label:    auraLabel,
		ActionID: actionID,
		Duration: duration,
		OnGain: func(aura *Aura, sim *Simulation) {
			if sim.Log != nil {
				character.Log(sim, "Gained %s from %s.", buffs.FlatString(), actionID)
			}
			character.AddStatsDynamic(sim, buffs)

			if includesHealthBuff {
				character.UpdateMaxHealth(sim, amountHealed, healthMetrics)
			}

			for i := range character.OnTemporaryStatsChanges {
				character.OnTemporaryStatsChanges[i](sim, aura, buffs)
			}
		},
		OnExpire: func(aura *Aura, sim *Simulation) {
			if sim.Log != nil {
				character.Log(sim, "Lost %s from fading %s.", buffs.FlatString(), actionID)
			}
			character.AddStatsDynamic(sim, buffs.Invert())

			if includesHealthBuff {
				character.UpdateMaxHealth(sim, -amountHealed, healthMetrics)
			}

			for i := range character.OnTemporaryStatsChanges {
				character.OnTemporaryStatsChanges[i](sim, aura, buffs.Invert())
			}
		},
	}

	return &StatBuffAura{
		Aura:            character.GetOrRegisterAura(config),
		BuffedStatTypes: buffedStatTypes,
	}
}

// Creates a new ProcTriggerAura that is dependent on a parent Aura being active
// This should only be used if the dependent Aura is:
// 1. On the a different Unit than parent Aura is registered to (usually the Character)
// 2. You need to register multiple dependent Aura's for the same Unit
func (parentAura *Aura) MakeDependentProcTriggerAura(unit *Unit, config ProcTrigger) *Aura {
	oldExtraCondition := config.ExtraCondition
	config.ExtraCondition = func(sim *Simulation, spell *Spell, result *SpellResult) bool {
		return parentAura.IsActive() && ((oldExtraCondition == nil) || oldExtraCondition(sim, spell, result))
	}

	aura := unit.MakeProcTriggerAura(config)

	return aura
}

// Attaches a ProcTrigger to a parent Aura
// Preffered use-case.
// For non standard use-cases see: MakeDependentProcTriggerAura
// Returns parent aura for chaining
func (parentAura *Aura) AttachProcTrigger(config ProcTrigger) *Aura {
	parentAura.AttachProcTriggerCallback(parentAura.Unit, config)

	return parentAura
}

// Attaches a SpellMod to a parent Aura
// Returns parent aura for chaining
func (parentAura *Aura) AttachSpellMod(spellModConfig SpellModConfig) *Aura {
	parentAuraDep := parentAura.Unit.AddDynamicMod(spellModConfig)

	parentAura.ApplyOnGain(func(_ *Aura, _ *Simulation) {
		parentAuraDep.Activate()
	})

	parentAura.ApplyOnExpire(func(_ *Aura, _ *Simulation) {
		parentAuraDep.Deactivate()
	})

	return parentAura
}

// Attaches a StatDependency to a parent Aura
// Returns parent aura for chaining
func (parentAura *Aura) AttachStatDependency(statDep *stats.StatDependency) *Aura {
	parentAura.ApplyOnGain(func(_ *Aura, sim *Simulation) {
		parentAura.Unit.EnableBuildPhaseStatDep(sim, statDep)
	})

	parentAura.ApplyOnExpire(func(_ *Aura, sim *Simulation) {
		parentAura.Unit.DisableBuildPhaseStatDep(sim, statDep)
	})

	if parentAura.IsActive() {
		parentAura.Unit.StatDependencyManager.EnableDynamicStatDep(statDep)
	}

	return parentAura
}

// Adds Stats to a parent Aura
// Returns parent aura for chaining
func (parentAura *Aura) AttachStatsBuff(stats stats.Stats) *Aura {
	parentAura.ApplyOnGain(func(aura *Aura, sim *Simulation) {
		aura.Unit.AddStatsDynamic(sim, stats)
	})

	parentAura.ApplyOnExpire(func(aura *Aura, sim *Simulation) {
		aura.Unit.AddStatsDynamic(sim, stats.Invert())
	})

	if parentAura.IsActive() {
		parentAura.Unit.AddStats(stats)
	}

	return parentAura
}

// Adds a Stat to a parent Aura
// Returns parent aura for chaining
func (parentAura *Aura) AttachStatBuff(stat stats.Stat, value float64) *Aura {
	statsToAdd := stats.Stats{}
	statsToAdd[stat] = value
	parentAura.AttachStatsBuff(statsToAdd)

	return parentAura
}

// Applies a change to the unit while the aura is up, at once on an aura that already is.
func (parentAura *Aura) attachChange(apply, undo func(unit *Unit)) *Aura {
	parentAura.ApplyOnGain(func(aura *Aura, _ *Simulation) { apply(aura.Unit) })
	parentAura.ApplyOnExpire(func(aura *Aura, _ *Simulation) { undo(aura.Unit) })
	if parentAura.IsActive() {
		apply(parentAura.Unit)
	}
	return parentAura
}

// Attaches a multiplicative PseudoStat buff to a parent Aura
// Returns parent aura for chaining
func (parentAura *Aura) AttachMultiplicativePseudoStatBuff(fieldPointer *float64, multiplier float64) *Aura {
	return parentAura.attachChange(func(*Unit) { *fieldPointer *= multiplier }, func(*Unit) { *fieldPointer /= multiplier })
}

// Attaches an additive PseudoStat buff to a parent Aura
// Returns parent aura for chaining
func (parentAura *Aura) AttachAdditivePseudoStatBuff(fieldPointer *float64, bonus float64) *Aura {
	return parentAura.attachChange(func(*Unit) { *fieldPointer += bonus }, func(*Unit) { *fieldPointer -= bonus })
}

// Attaches a ReducedCritTakenPercent buff that updates the base and recalculates totals.
// Returns parent aura for chaining.
func (parentAura *Aura) AttachReducedCritTakenPercentBuff(bonus float64) *Aura {
	return parentAura.attachChange(func(unit *Unit) {
		unit.AddReducedCritTakenPercent(bonus)
	}, func(unit *Unit) {
		unit.AddReducedCritTakenPercent(-bonus)
	})
}

// Applies a speed multiplier while the aura is up. An aura already up takes it at its next gain, as the change needs a
// Simulation.
func (parentAura *Aura) attachSpeed(multiply func(*Unit, *Simulation, float64), multiplier float64) *Aura {
	return parentAura.ApplyOnGain(func(aura *Aura, sim *Simulation) {
		multiply(aura.Unit, sim, multiplier)
	}).ApplyOnExpire(func(aura *Aura, sim *Simulation) {
		multiply(aura.Unit, sim, 1/multiplier)
	})
}

func (parentAura *Aura) AttachMultiplyCastSpeed(multiplier float64) *Aura {
	return parentAura.attachSpeed((*Unit).MultiplyCastSpeed, multiplier)
}

func (parentAura *Aura) AttachMultiplyMeleeSpeed(multiplier float64) *Aura {
	return parentAura.attachSpeed((*Unit).MultiplyMeleeSpeed, multiplier)
}

func (parentAura *Aura) AttachMultiplyAttackSpeed(multiplier float64) *Aura {
	return parentAura.attachSpeed((*Unit).MultiplyAttackSpeed, multiplier)
}

func (parentAura *Aura) AttachMultiplyRangedHaste(multiplier float64) *Aura {
	return parentAura.attachSpeed((*Unit).MultiplyRangedHaste, multiplier)
}

// Attaches a Damage Done By Caster buff to a parent Aura
// Returns parent aura for chaining
func (parentAura *Aura) AttachDDBC(index int, maxIndex int, attackTables *[]*AttackTable, handler DynamicDamageDoneByCaster) *Aura {
	return parentAura.attachChange(func(unit *Unit) {
		EnableDamageDoneByCaster(index, maxIndex, (*attackTables)[unit.UnitIndex], handler)
	}, func(unit *Unit) {
		DisableDamageDoneByCaster(index, (*attackTables)[unit.UnitIndex])
	})
}

func (parentAura *Aura) AttachPeriodicAction(config PeriodicActionOptions) *Aura {
	var pa *PendingAction
	tickImmediately := config.TickImmediately
	config.TickImmediately = false
	parentAura.ApplyOnGain(func(_ *Aura, sim *Simulation) {
		if pa == nil {
			pa = NewPeriodicAction(sim, config)
		}
		pa.cancelled = false
		pa.NextActionAt = sim.CurrentTime + TernaryDuration(tickImmediately, 0, config.Period)
		sim.AddPendingAction(pa)
	})
	parentAura.ApplyOnExpire(func(_ *Aura, sim *Simulation) {
		pa.Cancel(sim)
	})
	if parentAura.IsActive() {
		panic("Can't attach a periodic action to an active aura.")
	}
	return parentAura
}

type ShieldStrengthCalculator func(unit *Unit) float64
type OnDamageAbsorbedCallback func(sim *Simulation, aura *DamageAbsorptionAura, result *SpellResult, absorbedDamage float64)
type ShieldShouldApplyCondition func(sim *Simulation, spell *Spell, result *SpellResult, isPeriodic bool) bool

type AbsorptionAuraConfig struct {
	Aura                     Aura
	DamageMultiplier         float64
	MaxAbsorbPerHit          float64
	ShieldStrengthCalculator ShieldStrengthCalculator
	OnDamageAbsorbed         OnDamageAbsorbedCallback
	ShouldApplyToResult      ShieldShouldApplyCondition
}

type DamageAbsorptionAura struct {
	*Aura
	freshShieldStrengthCalculator ShieldStrengthCalculator

	ShieldStrength   float64
	OnDamageAbsorbed []OnDamageAbsorbedCallback
}

func (aura *DamageAbsorptionAura) Activate(sim *Simulation) {
	aura.Aura.Activate(sim)
	aura.ShieldStrength = aura.freshShieldStrengthCalculator(aura.Unit)
	stacks := max(1, int32(aura.ShieldStrength))
	aura.Aura.MaxStacks = stacks
	aura.Aura.SetStacks(sim, stacks)
}

func (unit *Unit) NewDamageAbsorptionAura(config AbsorptionAuraConfig) *DamageAbsorptionAura {
	if config.Aura.Duration == 0 {
		config.Aura.Duration = NeverExpires
	}

	aura := &DamageAbsorptionAura{
		Aura:                          unit.RegisterAura(config.Aura),
		freshShieldStrengthCalculator: config.ShieldStrengthCalculator,
	}

	if config.OnDamageAbsorbed != nil {
		aura.OnDamageAbsorbed = append(aura.OnDamageAbsorbed, config.OnDamageAbsorbed)
	}

	if config.DamageMultiplier == 0 {
		config.DamageMultiplier = 1
	}

	aura.ApplyOnExpire(func(_ *Aura, _ *Simulation) {
		aura.ShieldStrength = 0
	})

	extraSpellCheck := func(sim *Simulation, spell *Spell, result *SpellResult, isPeriodic bool) bool {
		return ((config.ShouldApplyToResult == nil) || config.ShouldApplyToResult(sim, spell, result, isPeriodic))
	}

	unit.AddDynamicDamageTakenModifier(func(sim *Simulation, spell *Spell, result *SpellResult, isPeriodic bool) {
		if aura.Aura.IsActive() && (result.Damage > 0) && extraSpellCheck(sim, spell, result, isPeriodic) {
			absorbedDamage := min(aura.ShieldStrength, result.Damage*config.DamageMultiplier)
			if config.MaxAbsorbPerHit > 0 {
				absorbedDamage = min(config.MaxAbsorbPerHit, absorbedDamage)
			}

			result.Damage -= absorbedDamage
			aura.ShieldStrength -= absorbedDamage

			if sim.Log != nil {
				unit.Log(sim, "%s absorbed %.1f damage, new shield strength: %.1f", aura.Label, absorbedDamage, aura.ShieldStrength)
			}

			for _, callback := range aura.OnDamageAbsorbed {
				callback(sim, aura, result, absorbedDamage)
			}

			if aura.ShieldStrength <= 0 {
				aura.Deactivate(sim)
				return
			}

			aura.Aura.SetStacks(sim, int32(aura.ShieldStrength))
		}
	})

	return aura
}

func (aura *DamageAbsorptionAura) AttachOnDamageAbsorbed(callback OnDamageAbsorbedCallback) *DamageAbsorptionAura {
	aura.OnDamageAbsorbed = append(aura.OnDamageAbsorbed, callback)

	return aura
}

type DamageAbsorptionAuraArray []*DamageAbsorptionAura

func (auras DamageAbsorptionAuraArray) Get(target *Unit) *DamageAbsorptionAura {
	if auras == nil {
		return nil
	}
	return auras[target.UnitIndex]
}

func (auras DamageAbsorptionAuraArray) IsEmpty() bool {
	for _, aura := range auras {
		if aura != nil {
			return false
		}
	}

	return true
}

func (auras DamageAbsorptionAuraArray) FindLabel() string {
	for _, aura := range auras {
		if aura != nil {
			return aura.Label
		}
	}

	panic("No valid damage absorption auras in array!")
}

func (caster *Unit) NewAllyDamageAbsorptionAuraArray(makeAura func(*Unit) *DamageAbsorptionAura) DamageAbsorptionAuraArray {
	return newUnitArray(caster, false, makeAura)
}

func ApplyFixedUptimeAura(aura *Aura, uptime float64, tickLength time.Duration, startTime time.Duration) {
	auraDuration := aura.Duration
	ticksPerAura := float64(auraDuration) / float64(tickLength)
	chancePerTick := TernaryFloat64(uptime == 1, 1, 1.0-math.Pow(1-uptime, 1/ticksPerAura))

	// A landing of the raid's debuffs (Target.ApplyRaidDebuffsAt) runs the reset effect again, and the schedules it
	// starts replace the ones still running. A tick on a target with the raid's debuffs disabled does nothing.
	var ticks, first *PendingAction
	aura.Unit.RegisterResetEffect(func(sim *Simulation) {
		if ticks != nil {
			ticks.Cancel(sim)
			first.Cancel(sim)
		}
		ticks = StartPeriodicAction(sim, PeriodicActionOptions{
			Period: tickLength,
			OnAction: func(sim *Simulation) {
				if aura.Unit.RaidDebuffsDisabled() {
					return
				}
				if sim.RandomFloat("FixedAura") < chancePerTick {
					aura.Activate(sim)
					if aura.MaxStacks > 0 {
						aura.AddStack(sim)
					}
				}
			},
		})

		// Also try once at the start.
		first = StartPeriodicAction(sim, PeriodicActionOptions{
			Period:   startTime,
			NumTicks: 1,
			OnAction: func(sim *Simulation) {
				if aura.Unit.RaidDebuffsDisabled() {
					return
				}
				if sim.RandomFloat("FixedAura") < uptime {
					// Use random duration to compensate for increased chance collapsed into single tick.
					randomDur := tickLength + time.Duration(float64(auraDuration-tickLength)*sim.RandomFloat("FixedAuraDur"))

					aura.Duration = randomDur
					aura.Activate(sim)
					aura.Duration = auraDuration
				}
			},
		})
	})
}
