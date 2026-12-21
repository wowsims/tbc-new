package core

import (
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
		hc.Expires = startingCDTime
		if hc.OnComplete != nil {
			hc.OnComplete(sim, hc.Target)
		}
	}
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
	unit.SetRotationTimer(sim, gcdReadyAt)
}

func (unit *Unit) SetRotationTimer(sim *Simulation, rotationReadyAt time.Duration) {
	if unit.rotationAction == nil {
		return
	}

	unit.RotationTimer.Set(rotationReadyAt)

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
// fastest would set the next look.
func (unit *Unit) drawReactionTime(sim *Simulation) {
	if unit.reactionTimeMax <= unit.reactionTimeMin || sim.CurrentTime == unit.reactionDrawnAt {
		return
	}
	unit.reactionDrawnAt = sim.CurrentTime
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
}

// Call this to stop the GCD loop for a unit.
// This is mostly used for pets that get summoned / expire.
func (unit *Unit) CancelGCDTimer(sim *Simulation) {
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
