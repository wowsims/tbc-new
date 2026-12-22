package core

import (
	"fmt"
	"slices"
	"time"
)

// Note that this is only used when the hardcast and GCD actions happen at different times.
func (unit *Unit) newHardcastAction(sim *Simulation) {
	if unit.Metrics.isTanking {
		// While casting, the players dodge, parry and block gets reduced to 0
		unit.HardcastAvoidanceAura.Activate(sim)
	}

	if (unit.hardcastAction != nil) && !unit.hardcastAction.consumed {
		unit.hardcastAction.Cancel(sim)
	}

	if unit.hardcastAction == nil {
		pa := &PendingAction{
			NextActionAt: unit.Hardcast.Expires,
			Priority:     ActionPriorityGCD,
			OnAction:     unit.completeDueHardcast,
		}
		unit.hardcastAction = pa
	} else {
		unit.hardcastAction.cancelled = false
		unit.hardcastAction.NextActionAt = unit.Hardcast.Expires
	}

	sim.AddPendingAction(unit.hardcastAction)
}

// Completes the unit's hardcast if it ends now or has ended. An event at a cast's last instant that wakes
// the rotation, such as a rage tick, or a pre-pull action at that instant runs before the cast's own
// completion; they complete it first.
func (unit *Unit) completeDueHardcast(sim *Simulation) {
	if hc := &unit.Hardcast; hc.Expires != startingCDTime && hc.Expires <= sim.CurrentTime {
		unit.pickAtCastEnd(sim)
		hc.Expires = startingCDTime
		if hc.OnComplete != nil {
			hc.OnComplete(sim, hc.Target)
		}
	}
}

// Whether the unit's hardcast is still running: until its end and, at the end, while the rotation picks
// what follows it.
func (unit *Unit) hardcastRuns(sim *Simulation) bool {
	return unit.Hardcast.Expires > sim.CurrentTime || unit.pickingAtCastEnd
}

// At the end of a hardcast that holds the rotation, the rotation due now picks its next cast before the
// cast lands, so without its outcome, and queues it for after the cast, dropping any cast queued after
// the hardcast earlier. The pick goes off in the rotation's pass at the cast end, a major cooldown ahead
// of it; what the rotation would do after it waits for that pass. So does an action ahead of the cast that
// does anything but cast, such as a Change Target or a Wait, which ends the pick with nothing queued, so it
// runs once the cast has landed. An interactive sim asks for input instead.
func (unit *Unit) pickAtCastEnd(sim *Simulation) {
	rot := unit.Rotation
	if rot == nil || rot.inLoop || unit.rotationAction == nil || sim.Options.Interactive ||
		sim.CurrentTime < 0 || !unit.RotationTimer.IsReady(sim) {
		return
	}
	unit.pickingAtCastEnd = true
	if unit.hardcastHoldsRotation(sim) {
		if unit.spellQueuedAfterHardcast() {
			unit.CancelQueuedSpell(sim)
		}
		// A rotation look an action sets off here, such as on a rage gain, would complete the cast inside
		// the pick.
		rot.inLoop = true
		unit.UpdatePosition(sim, false)
		// The pick checks the costs with the GCD ready; its mana marks decide OOM in the pass that fires it.
		unit.costBlocked = false
		for i := 0; !unit.spellQueuedAfterHardcast(); i++ {
			action := rot.getNextAction(sim)
			if action == nil {
				break
			}
			if !action.onlyCasts(sim) {
				// A Strict Sequence asked whether it is ready marks the rotation as in a sequence. One the pick
				// stops at has not started, so the mark is put back to that of a Strict Sequence in control.
				rot.inSequence = slices.ContainsFunc(rot.controllingActions, func(ca APLActionImpl) bool {
					_, ok := ca.(*APLActionStrictSequence)
					return ok
				})
				break
			}
			if i > 1000 {
				panic(fmt.Sprintf("[USER_ERROR] Infinite loop detected, current action:\n%s", action))
			}
			action.Execute(sim)
		}
		rot.inLoop = false
	}
	unit.pickingAtCastEnd = false
}

func (unit *Unit) NextGCDAt() time.Duration {
	return unit.GCD.ReadyAt()
}

func (unit *Unit) NextRotationActionAt() time.Duration {
	return unit.RotationTimer.ReadyAt()
}

func (unit *Unit) SetGCDTimer(sim *Simulation, gcdReadyAt time.Duration) {
	if unit.rotationAction == nil {
		return
	}

	unit.GCD.Set(gcdReadyAt)

	// A queued spell that lands during a Wait keeps the Wait's earlier wake, so the rotation can
	// still act off the GCD, such as a weaver walking out of melee.
	if waitEnd := unit.NextRotationActionAt(); waitEnd > sim.CurrentTime && waitEnd < gcdReadyAt &&
		unit.Rotation.HasBlockingControllingAction() {
		return
	}
	unit.SetRotationTimer(sim, gcdReadyAt)
}

// Whether a player's hardcast holds the rotation, the GCD ending with it, so that the rotation picks what
// follows it at the cast end. After a cast the GCD outlasts, the rotation looks when the GCD ends; after a
// channel, or a pet's or an enemy's cast, it looks once the cast has landed.
func (unit *Unit) hardcastHoldsRotation(sim *Simulation) bool {
	hc := &unit.Hardcast
	return unit.Type == PlayerUnit && unit.hardcastRuns(sim) && !hc.IsChanneled && unit.GCD.ReadyAt() <= hc.Expires
}

func (unit *Unit) SetRotationTimer(sim *Simulation, rotationReadyAt time.Duration) {
	if unit.rotationAction == nil {
		return
	}

	unit.RotationTimer.Set(rotationReadyAt)
	unit.eventLookAt = NeverExpires

	if !unit.rotationAction.consumed {
		unit.rotationAction.Cancel(sim)
	}

	unit.rotationAction.cancelled = false
	unit.rotationAction.NextActionAt = rotationReadyAt
	sim.AddPendingAction(unit.rotationAction)
}

// A person reacts a little faster or slower each time, so with a range set each instant the rotation looks at draws
// its own reaction from it. Every reaction read until the next draw (input_delay, the next look, a swing's reaction)
// is this one. The events of one instant share a draw, as an Auto Shot's damage and its swing do: with one each, the
// fastest would set the next look. The look an event set a reaction after it reads that reaction and draws none, so
// the event reads as seen there, a reaction after it.
func (unit *Unit) drawReactionTime(sim *Simulation) {
	if unit.reactionTimeMax <= unit.reactionTimeMin || sim.CurrentTime == unit.reactionDrawnAt {
		return
	}
	unit.reactionDrawnAt = sim.CurrentTime
	if sim.CurrentTime == unit.eventLookAt {
		unit.ReactionTime = unit.eventReaction
		return
	}
	unit.ReactionTime = time.Duration(sim.RollWithLabel(float64(unit.reactionTimeMin), float64(unit.reactionTimeMax), "Reaction Time"))
}

// Call this when reacting to events that occur before the next scheduled rotation action
func (unit *Unit) ReactToEvent(sim *Simulation, randomizeReactionTime bool, addReactionTime bool) {
	// If the next rotation action was already scheduled for this timestep then execute it now
	unit.Rotation.DoNextAction(sim)

	// A blocking controlling action (Wait / WaitUntil) has set the rotation timer
	// to when it wants to wake; don't shrink it based on reaction time.
	if unit.Rotation.HasBlockingControllingAction() {
		return
	}

	// Otherwise schedule an evaluation based on reaction time
	newEvaluationTime := sim.CurrentTime
	if addReactionTime {
		newEvaluationTime += unit.ReactionTime
	}

	if randomizeReactionTime {
		newEvaluationTime = sim.CurrentTime + DurationFromSeconds(sim.RandomFloat("Reaction Time")*2*unit.ReactionTime.Seconds())
	}

	if unit.NextRotationActionAt() > newEvaluationTime {
		unit.SetRotationTimer(sim, newEvaluationTime)
	}
	// The look a reaction after the event reads that reaction, also when the pass the event ran at its instant set it
	// there, as an idle rotation does after a pass at the swing that a Heroic Strike would replace.
	if addReactionTime && !randomizeReactionTime && unit.NextRotationActionAt() == newEvaluationTime {
		unit.eventLookAt, unit.eventReaction = newEvaluationTime, unit.ReactionTime
	}
}

// Call this to stop the GCD loop for a unit.
// This is mostly used for pets that get summoned / expire.
func (unit *Unit) CancelGCDTimer(sim *Simulation) {
	if unit.rotationAction == nil {
		return
	}

	unit.rotationAction.Cancel(sim)
}

// Interrupt cancels any cast, channel or queued spell in progress, e.g. when the
// unit gets crowd controlled. Does not touch the GCD; callers that also want to
// lock the rotation should call ExtendGCDUntil afterwards.
func (unit *Unit) Interrupt(sim *Simulation) {
	if unit.IsChanneling() {
		dot := unit.ChanneledDot
		dot.tickAction.NextActionAt = NeverExpires // don't tick again in ApplyOnExpire
		dot.Deactivate(sim)
	}

	if unit.Hardcast.Expires > sim.CurrentTime {
		unit.CancelHardcast(sim)
	}

	unit.CancelQueuedSpell(sim)
}

func (unit *Unit) CancelHardcast(sim *Simulation) {
	unit.HardcastAvoidanceAura.Deactivate(sim)
	unit.Hardcast.Expires = startingCDTime
	unit.SetGCDTimer(sim, sim.CurrentTime+unit.ReactionTime)
}

func (unit *Unit) WaitUntil(sim *Simulation, readyTime time.Duration) {
	if readyTime < sim.CurrentTime {
		panic(unit.Label + ": cannot wait negative time")
	}
	unit.SetRotationTimer(sim, readyTime)
	if sim.Log != nil && readyTime > sim.CurrentTime {
		unit.Log(sim, "Pausing rotation for %s due to resources / CDs.", readyTime-sim.CurrentTime)
	}
}

func (unit *Unit) ExtendGCDUntil(sim *Simulation, readyTime time.Duration) {
	if readyTime < sim.CurrentTime {
		panic(unit.Label + ": cannot wait negative time")
	}
	unit.SetGCDTimer(sim, readyTime)
	if sim.Log != nil && readyTime > sim.CurrentTime {
		unit.Log(sim, "Extending GCD for %s due to rotation / CDs.", readyTime-sim.CurrentTime)
	}
}
