package core

import (
	"time"
)

type QueuedSpell struct {
	spell       *Spell
	target      *Unit
	queueAction *PendingAction
	castFn      func(*Simulation)

	afterHardcast bool   // Queued under a hardcast that holds the rotation, as the cast that follows it.
	line          int    // The priority list line it was queued from; -1 for a controlling action's step.
	entryPath     string // The path of the APL entry that queued the spell, which its cast carries when it fires.

	// Stores the time at which QueueSpell() was called to ensure that only one spell can be queued up per timestep
	QueueInitiatedAt time.Duration
}

// Models the use of /cqs macros to change which spell should be cast at the last minute
func (qs *QueuedSpell) Cancel(sim *Simulation) {
	if (qs.queueAction != nil) && !qs.queueAction.consumed {
		qs.queueAction.Cancel(sim)
		qs.queueAction = nil
		qs.afterHardcast = false
	}

	qs.entryPath = ""
	qs.QueueInitiatedAt = -NeverExpires
}

func (unit *Unit) CancelQueuedSpell(sim *Simulation) {
	if unit.QueuedSpell != nil {
		unit.QueuedSpell.Cancel(sim)
	}
}

func (qs *QueuedSpell) InitiateQueue(sim *Simulation, spell *Spell, target *Unit, executeAt time.Duration) {
	qs.Cancel(sim)
	qs.spell = spell
	qs.target = target

	if qs.queueAction == nil {
		if qs.castFn == nil {
			qs.castFn = func(sim *Simulation) {
				qs.spell.Unit.setRotationCastEntryPath(qs.entryPath)
				// The rotation goes on from a queued instant at once, as it does after one it casts itself, so
				// an action off the GCD, such as a move, does not wait for the next GCD. A queued cast that fails,
				// such as one with a cast time while the unit moves, which TBC's CanQueue lets through, leaves the
				// rotation's look where it is; looking at once would queue it again a nanosecond later. A Wait the
				// rotation is parked in keeps its own wake.
				if unit := qs.spell.Unit; qs.spell.castForRotation(sim, qs.target) && unit.Hardcast.Expires <= sim.CurrentTime &&
					!unit.Rotation.HasBlockingControllingAction() {
					unit.SetRotationTimer(sim, sim.CurrentTime)
				}
			}
		}
		pa := &PendingAction{
			NextActionAt: executeAt,
			Priority:     ActionPriorityGCD,
			OnAction:     qs.castFn,
		}
		qs.queueAction = pa
	} else {
		qs.queueAction.cancelled = false
		qs.queueAction.NextActionAt = executeAt
	}

	sim.AddPendingAction(qs.queueAction)
	qs.QueueInitiatedAt = sim.CurrentTime
}

func (unit *Unit) QueueSpell(sim *Simulation, spell *Spell, target *Unit, queueAt time.Duration) {
	if unit.QueuedSpell == nil {
		qs := &QueuedSpell{}
		unit.QueuedSpell = qs
	}

	fireAt := queueAt + time.Duration(1) // 1ns artificial delay guarantees last-second cancellation if desired
	unit.QueuedSpell.InitiateQueue(sim, spell, target, fireAt)

	if sim.Log != nil {
		unit.Log(sim, "Queueing up %s to cast at %s.", spell.ActionID, fireAt)
	}
}

// Enforce only one queued spell per timestep
func (unit *Unit) CanQueueSpell(sim *Simulation) bool {
	return (unit.QueuedSpell == nil) || (unit.QueuedSpell.QueueInitiatedAt != sim.CurrentTime)
}

// Returns whether the spell could be queued by the player at the current time using the
// game's spell queueing functionality. Assumes the maximum spell queue window of 400ms
// that the game allows.
func (spell *Spell) CanQueue(sim *Simulation, target *Unit) bool {
	if spell == nil {
		return false
	}

	// Apply SQW leniency to any pending hardcasts
	if spell.Flags.Matches(SpellFlagChanneled) && spell.Unit.Hardcast.Expires > sim.CurrentTime+MaxSpellQueueWindow {
		return false
	}

	// Apply SQW leniency to GCD timer
	if spell.DefaultCast.GCD > 0 && spell.Unit.GCD.TimeToReady(sim) > MaxSpellQueueWindow {
		return false
	}

	// Spells that are within one SQW of coming off cooldown can also be queued
	if spell.rotationTimeToReady(sim) > MaxSpellQueueWindow {
		return false
	}

	if spell.waitsForCastEnd(sim) {
		return false
	}

	// These change no state, so the cheap timer checks may run first.
	if !spell.CanCompleteCast(sim, target, false) || spell.Flags.Matches(SpellFlagSwapped) {
		return false
	}

	return spell.meetsCost(sim, false)
}

// Under a hardcast that holds the rotation, a spell off the GCD and a major cooldown are not queued: they
// decide in the cast-end pass, once the cast has landed. A spell off the GCD goes there after the spell
// queued after the hardcast, a major cooldown ahead of it or, on the GCD, in its place.
func (spell *Spell) waitsForCastEnd(sim *Simulation) bool {
	return (spell.DefaultCast.EffectiveTime() == 0 || spell.Flags.Matches(SpellFlagMCD)) && spell.Unit.hardcastHoldsRotation(sim)
}

// Helper function for APL checks to prevent infinite loops
func (spell *Spell) CanCastOrQueue(sim *Simulation, target *Unit) bool {
	return !spell.heldByQueuedSpell(sim) && spell.CanQueue(sim, target)
}

// Whether a queued spell keeps the spell from being cast or queued now: once a hardcast has ended, the spell
// queued after it, which holds only spells on the GCD or with a cast time and lets a major cooldown go;
// otherwise one queued at this instant.
func (spell *Spell) heldByQueuedSpell(sim *Simulation) bool {
	if spell.Unit.pickPending(sim) {
		return spell.waitsForQueuedCast(sim)
	}
	return !spell.Unit.CanQueueSpell(sim)
}

// Whether a queued spell may hold back the unit's casts now, so that a rotation look checks for it.
func (unit *Unit) queuedSpellHoldsCasts(sim *Simulation) bool {
	return !unit.CanQueueSpell(sim) || unit.pickPending(sim)
}

// Once a hardcast ends, the spell queued after it is the rotation's next one: until it goes off, no other
// spell that starts the GCD or a hardcast is cast or queued. A major cooldown still goes, in its place.
func (spell *Spell) waitsForQueuedCast(sim *Simulation) bool {
	return spell.Unit.pickPending(sim) && spell.DefaultCast.EffectiveTime() > 0 && !spell.Flags.Matches(SpellFlagMCD)
}

// Whether a spell queued under a hardcast has yet to go off.
func (unit *Unit) spellQueuedAfterHardcast() bool {
	qs := unit.QueuedSpell
	return qs != nil && qs.afterHardcast && !qs.queueAction.IsConsumed()
}

// Whether the spell queued after a hardcast that has ended has yet to go off.
func (unit *Unit) pickPending(sim *Simulation) bool {
	return unit.spellQueuedAfterHardcast() && unit.Hardcast.Expires <= sim.CurrentTime
}

// Whether the spell queued after a hardcast went off at this instant, on its own or in the cast-end look.
// Other queued spells do not count.
func (unit *Unit) queuedSpellWentOff(sim *Simulation) bool {
	qs := unit.QueuedSpell
	return qs != nil && qs.afterHardcast && qs.queueAction.IsConsumed() && qs.queueAction != nil &&
		(qs.queueAction.NextActionAt == sim.CurrentTime || qs.queueAction.NextActionAt == sim.CurrentTime+1)
}

// Whether the spell queued after a hardcast that has ended is due to go off. Other queued spells go off
// through their own pending action.
func (unit *Unit) queuedSpellDue(sim *Simulation) bool {
	return unit.pickPending(sim) && unit.QueuedSpell.queueAction.NextActionAt <= sim.CurrentTime+1
}

// Casts the spell queued after a hardcast that has ended, as its pending action would.
func (unit *Unit) castDueQueuedSpell(sim *Simulation) {
	queueAction := unit.QueuedSpell.queueAction
	queueAction.Cancel(sim)
	queueAction.consumed = true
	queueAction.OnAction(sim)
}

// When the timers a cast from the rotation waits for are all ready: the hardcast, the cooldowns and the GCD.
func (spell *Spell) timersReadyAt() time.Duration {
	readyAt := max(spell.Unit.Hardcast.Expires, BothTimersReadyAt(spell.CD.Timer, spell.SharedCD.Timer))
	if (spell.DefaultCast.GCD > 0) || spell.Flags.Matches(SpellFlagMCD) {
		readyAt = max(readyAt, spell.Unit.GCD.ReadyAt())
	}
	return readyAt
}

func (spell *Spell) CastOrQueue(sim *Simulation, target *Unit) {
	if spell.CanCast(sim, target) {
		spell.CastForRotation(sim, target)
	} else if spell.CanQueue(sim, target) {
		// Schedule the cast to go off without delay
		spell.Unit.QueueSpell(sim, spell, target, spell.timersReadyAt())
		spell.Unit.QueuedSpell.entryPath = spell.Unit.currentEntryPath()
		spell.Unit.QueuedSpell.line = -1
		if rot := spell.Unit.Rotation; rot != nil {
			spell.Unit.QueuedSpell.line = rot.lookLine
		}
		spell.Unit.QueuedSpell.afterHardcast = spell.Unit.hardcastHoldsRotation(sim)
	} else {
		// Fallback to make sure there is always log output
		spell.CastForRotation(sim, target)
	}
}

// The path of the APL entry running now, kept only while the sim logs. It is empty when the sim does not log.
func (unit *Unit) currentEntryPath() string {
	if unit.Rotation == nil {
		return ""
	}
	return unit.Rotation.runningEntryPath
}

// Hands the APL entry path to the next rotation cast, which holds it until its Cast returns.
func (unit *Unit) setRotationCastEntryPath(entryPath string) {
	if entryPath != "" {
		unit.rotationCastEntryPath = entryPath
	}
}

// The suffix a Casting log line ends with: the APL entry path of the rotation cast. Only the rotation cast itself
// carries it, so a spell cast while it runs, such as one its effects cast, names no entry path. A spell a press
// credited, such as one queued for the next swing, names the press's entry path once, on its next Casting line.
func (spell *Spell) aplEntrySuffix() string {
	if unit := spell.Unit; spell == unit.rotationCast && unit.rotationCastEntryPath != "" {
		return " APL: " + unit.rotationCastEntryPath
	}
	if entryPath := spell.creditedEntryPath; entryPath != "" {
		spell.creditedEntryPath = ""
		return " APL: " + entryPath
	}
	return ""
}

// A cast the rotation or a major cooldown makes now, for the APL entry running. A class action that picks its own
// spells, such as the feral druids', casts them through this.
func (spell *Spell) CastForRotation(sim *Simulation, target *Unit) bool {
	spell.Unit.setRotationCastEntryPath(spell.Unit.currentEntryPath())
	return spell.castForRotation(sim, target)
}

// Aimed at an enemy, as a Cast Spell with no target is, a heal goes to its caster.
func (spell *Spell) rotationTarget(target *Unit) *Unit {
	if target != nil && spell.ProcMask.Matches(ProcMaskSpellHealing) && spell.Flags.Matches(SpellFlagHelpful) && spell.Unit.IsOpponent(target) {
		return spell.Unit
	}
	return target
}

// A cast by the rotation or a major cooldown. A press that starts counts one ManualCast on its target. A cast that
// calls Cast directly (a proc, a swing, a spell another spell casts) counts none.
func (spell *Spell) castForRotation(sim *Simulation, target *Unit) bool {
	unit := spell.Unit
	if target == nil {
		target = unit.CurrentTarget
	}
	target = spell.rotationTarget(target)
	unit.rotationCast = spell
	cast := spell.Cast(sim, target)
	unit.rotationCast = nil
	unit.rotationCastEntryPath = ""
	if cast {
		spell.CountManualCast(target)
	}
	return cast
}

// Counts one press the player makes by hand on this spell. A press that is not the cast of this spell itself,
// such as the one that queues it for the next swing, credits it here.
func (spell *Spell) CountManualCast(target *Unit) {
	spell.SpellMetrics[target.UnitIndex].ManualCasts++
	// The press's entry path goes with its credit. A walk picked in a nested rotation pass runs its own entry path,
	// so it takes none from the cast in flight.
	running := spell.Unit.currentEntryPath()
	if entryPath := spell.Unit.rotationCastEntryPath; entryPath != "" && (running == "" || running == entryPath) {
		spell.creditedEntryPath = entryPath
	}
}
