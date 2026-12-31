package core

import (
	"fmt"
	"strings"
	"time"

	"github.com/wowsims/tbc/sim/core/proto"
)

type APLActionSequence struct {
	defaultAPLActionImpl
	unit       *Unit
	name       string
	subactions []*APLAction
	curIdx     int

	subactionIdx []int // Each step's index in the config's actions.
}

// Builds the steps that parse, each with its index in the config's actions.
func (rot *APLRotation) newSequenceSteps(configs []*proto.APLAction) ([]*APLAction, []int) {
	var steps []*APLAction
	var stepIdx []int
	for i, config := range configs {
		if step := rot.newAPLAction(config); step != nil {
			steps = append(steps, step)
			stepIdx = append(stepIdx, i)
		}
	}
	return steps, stepIdx
}

func (rot *APLRotation) newActionSequence(config *proto.APLActionSequence) APLActionImpl {
	subactions, subactionIdx := rot.newSequenceSteps(config.Actions)
	if len(subactions) == 0 {
		return nil
	}

	return &APLActionSequence{
		unit:         rot.unit,
		name:         config.Name,
		subactions:   subactions,
		subactionIdx: subactionIdx,
	}
}
func (action *APLActionSequence) GetInnerActions() []*APLAction {
	return allActionsOf(action.subactions)
}
func (action *APLActionSequence) Finalize(rot *APLRotation) {
	for _, subaction := range action.subactions {
		subaction.impl.Finalize(rot)
	}
}
func (action *APLActionSequence) PostFinalize(rot *APLRotation) {
	for _, subaction := range action.subactions {
		subaction.impl.PostFinalize(rot)
	}
}
func (action *APLActionSequence) Reset(*Simulation) {
	action.curIdx = 0
}
func (action *APLActionSequence) IsReady(sim *Simulation) bool {
	action.unit.Rotation.inSequence = true
	isReady := (action.curIdx < len(action.subactions)) && action.subactions[action.curIdx].IsReady(sim)
	action.unit.Rotation.inSequence = false
	return isReady
}
func (action *APLActionSequence) Execute(sim *Simulation) {
	action.unit.Rotation.inSequence = true
	// A spell queued at this instant before the step, such as the pick after a hardcast that a major cooldown
	// step goes ahead of, is not the step's.
	queuedBefore, consumedBefore := action.queuedThisInstant(sim)
	action.subactions[action.curIdx].Execute(sim)

	if queuedAfter, consumedAfter := action.queuedThisInstant(sim); queuedAfter == nil ||
		(queuedAfter == queuedBefore && consumedAfter == consumedBefore) {
		// Only advance to the next step in the sequence if we actually cast a spell rather than simply queueing one up.
		action.curIdx++
	} else {
		// If we did queue up a spell, then modify the queue action to advance the sequence when it fires.
		queueAction := action.unit.QueuedSpell.queueAction
		oldFunc := queueAction.OnAction
		queueAction.OnAction = func(sim *Simulation) {
			oldFunc(sim)
			action.curIdx++
			queueAction.OnAction = oldFunc
		}
		// After a hardcast the rotation still looks at its end, where major cooldowns can go.
		if !action.unit.QueuedSpell.afterHardcast {
			action.unit.SetRotationTimer(sim, queueAction.NextActionAt+time.Duration(1))
		}
	}

	action.unit.Rotation.inSequence = false
}

// The action of the spell queued at this instant and whether it went off; nil when none was queued.
func (action *APLActionSequence) queuedThisInstant(sim *Simulation) (*PendingAction, bool) {
	if action.unit.CanQueueSpell(sim) {
		return nil, false
	}
	queueAction := action.unit.QueuedSpell.queueAction
	return queueAction, queueAction.IsConsumed()
}
func (action *APLActionSequence) String() string {
	return "Sequence(" + strings.Join(MapSlice(action.subactions, func(subaction *APLAction) string { return fmt.Sprintf("(%s)", subaction) }), "+") + ")"
}

// The first sequence of the rotation with the name, nil for none.
func (rot *APLRotation) findSequence(name string) *APLActionSequence {
	for _, action := range rot.allAPLActions() {
		if sequence, ok := action.impl.(*APLActionSequence); ok && sequence.name == name {
			return sequence
		}
	}
	return nil
}

type APLActionResetSequence struct {
	defaultAPLActionImpl
	name     string
	sequence *APLActionSequence
}

func (rot *APLRotation) newActionResetSequence(config *proto.APLActionResetSequence) APLActionImpl {
	if config.SequenceName == "" {
		rot.ValidationMessage(proto.LogLevel_Warning, "Reset Sequence must provide a sequence name")
		return nil
	}
	return &APLActionResetSequence{
		name: config.SequenceName,
	}
}
func (action *APLActionResetSequence) Finalize(rot *APLRotation) {
	action.sequence = rot.findSequence(action.name)
	if action.sequence == nil {
		rot.ValidationMessage(proto.LogLevel_Warning, "No sequence with name: '%s'", action.name)
	}
}
func (action *APLActionResetSequence) IsReady(sim *Simulation) bool {
	return action.sequence != nil && action.sequence.curIdx != 0
}
func (action *APLActionResetSequence) Execute(sim *Simulation) {
	action.sequence.curIdx = 0
}
func (action *APLActionResetSequence) String() string {
	return fmt.Sprintf("Reset Sequence(name = '%s')", action.name)
}

type APLActionStrictSequence struct {
	defaultAPLActionImpl
	unit       *Unit
	subactions []*APLAction
	curIdx     int

	subactionIdx    []int // Each step's index in the config's actions.
	subactionSpells []*Spell

	// The queue action currently hooked to advance this sequence, and the callback it replaced.
	hookedQueueAction *PendingAction
	hookedOnAction    func(*Simulation)

	gate APLValue // A Strict Multidot's conditions. The sequence ends when it is false as its next cast can go out.
}

func (rot *APLRotation) newActionStrictSequence(config *proto.APLActionStrictSequence) APLActionImpl {
	subactions, subactionIdx := rot.newSequenceSteps(config.Actions)
	if len(subactions) == 0 {
		return nil
	}

	return &APLActionStrictSequence{
		unit:         rot.unit,
		subactions:   subactions,
		subactionIdx: subactionIdx,
	}
}
func (action *APLActionStrictSequence) GetInnerActions() []*APLAction {
	return allActionsOf(action.subactions)
}
func (action *APLActionStrictSequence) Finalize(rot *APLRotation) {
	for _, subaction := range action.subactions {
		subaction.impl.Finalize(rot)
		action.subactionSpells = append(action.subactionSpells, subaction.GetAllSpells()...)
	}
}
func (action *APLActionStrictSequence) PostFinalize(rot *APLRotation) {
	for _, subaction := range action.subactions {
		subaction.impl.PostFinalize(rot)
	}
}
func (action *APLActionStrictSequence) Reset(*Simulation) {
	action.curIdx = 0
	action.unhookQueueAction()
	action.unit.Rotation.inSequence = false
}
func (action *APLActionStrictSequence) IsReady(sim *Simulation) bool {
	action.unit.Rotation.inSequence = true

	if (action.unit.GCD.TimeToReady(sim) > MaxSpellQueueWindow) && (len(action.subactionSpells) > 0) {
		action.unit.Rotation.inSequence = false
		return false
	}
	if !action.stepReady(sim, action.subactions[0]) || action.belowQueuedPick(sim) {
		action.unit.Rotation.inSequence = false
		return false
	}

	return true
}

// Whether the step is ready. A step whose cast would fail on the move is ready only once the unit stands.
func (action *APLActionStrictSequence) stepReady(sim *Simulation, step *APLAction) bool {
	if !step.IsReady(sim) {
		return false
	}
	if !action.unit.Moving {
		return true
	}
	spell := castSpellOf(step.resolve(sim).impl)
	return spell == nil || !spell.failsOnTheMove()
}

// Whether a spell the pick queued after a hardcast is still to go off from the sequence's line or one above it,
// or from a controlling action's step. The sequence then waits for it, so its steps never cut in ahead of a line
// the priority list ranks as high or higher.
// A sequence asked as another's step has no line and does not wait: the one it is a step of has asked already.
func (action *APLActionStrictSequence) belowQueuedPick(sim *Simulation) bool {
	unit := action.unit
	if !unit.pickPending(sim) {
		return false
	}
	return unit.QueuedSpell.line < 0 || unit.Rotation.lookLine >= unit.QueuedSpell.line
}
func (action *APLActionStrictSequence) Execute(sim *Simulation) {
	action.unit.Rotation.inSequence = true
	action.unit.Rotation.pushControllingAction(action)
}
func (action *APLActionStrictSequence) relinquishControl() {
	action.curIdx = 0
	action.unhookQueueAction()
	action.unit.Rotation.inSequence = false
	action.unit.Rotation.popControllingAction(action)
}
func (action *APLActionStrictSequence) advanceSequence() {
	action.curIdx++
	if action.curIdx == len(action.subactions) {
		action.relinquishControl()
	}
}

// The step the sequence casts next.
func (action *APLActionStrictSequence) current() *APLAction {
	return action.subactions[action.curIdx]
}
func (action *APLActionStrictSequence) GetNextAction(sim *Simulation) *APLAction {
	nextAction := action.current()
	action.unit.Rotation.inSequence = true // A sequence that ran as a step of this one has cleared it.
	// Started after a hardcast ahead of the spell the pick queued from a line below it (a spell queued while the
	// sequence holds the rotation has no line), a major cooldown first, the sequence casts the step that spell
	// holds back in its place. A step that is not a major cooldown drops that spell too while it is due, as the
	// cast-end pass would cast it ahead of the step.
	if unit := action.unit; unit.spellQueuedAfterHardcast() && unit.QueuedSpell.line >= 0 &&
		(nextAction.heldByQueuedSpell(sim) || (unit.queuedSpellDue(sim) && !unit.Rotation.isMajorCooldown(sim, nextAction))) {
		unit.CancelQueuedSpell(sim)
	}
	if action.stepReady(sim, nextAction) {
		if action.unit.pickingAtCastEnd && !nextAction.onlyCasts(sim) {
			// A step that does anything but cast waits for the cast-end pass, once the hardcast has landed.
			return nil
		}
		castReady := action.unit.GCD.IsReady(sim)
		step := nextAction.resolve(sim)
		action.unit.Rotation.inSequence = true // A Sequence asked whether it is ready has cleared it.
		switch cast := step.impl.(type) {
		case *APLActionCastSpell:
			castReady = cast.spell.CanCast(sim, cast.target.Get())
		case *APLActionCastFriendlySpell:
			castReady = cast.spell.CanCast(sim, cast.target.Get())
		case *APLActionChannelSpell:
			castReady = cast.spell.CanCast(sim, cast.target.Get())
		case *APLActionMultidot:
			castReady = cast.spell.CanCast(sim, cast.nextTarget)
		case *APLActionMultishield:
			castReady = cast.spell.CanCast(sim, cast.nextTarget)
		case *APLActionCastAllStatBuffCooldowns:
			// Only one spell can be queued, so the buffs wait for the last one and go together. A spell another line
			// queued would go off first and hold them back.
			if readyAt := cast.readyAt(); readyAt > sim.CurrentTime {
				if action.castQueued(sim) {
					return action.advanceOnQueuedCast(sim) // The step's group has queued another cast.
				}
				action.unit.CancelQueuedSpell(sim)
				action.unit.SetRotationTimer(sim, readyAt)
				return nil
			}
			castReady = true
		case interface{ GetSpellFromAction(*Simulation) *Spell }: // A class's own cast.
			castReady = cast.GetSpellFromAction(sim).CanCast(sim, action.unit.CurrentTarget)
		case *APLActionWait, *APLActionWaitUntil, *APLActionItemSwap, *APLActionMove, *APLActionMoveDuration,
			*APLActionChangeTarget, *APLActionCancelAura, *APLActionActivateAura, *APLActionActivateAuraWithStacks,
			*APLActionActivateAllStatBuffProcAuras, *APLActionTriggerICD, *APLActionResetSequence,
			*APLActionStrictSequence, *APLActionStrictMultidot:
			castReady = true // Casts nothing itself, so it goes at once, whatever the GCD.
		}
		if castReady && step != nextAction && action.castQueued(sim) {
			// The step's group has queued its cast and has another action ready by now. It runs only one.
			return action.advanceOnQueuedCast(sim)
		}
		if action.curIdx > 0 && action.gate != nil {
			// A queued cast fires without the gate read again, so a gated cast waits until it can go out.
			if !castReady {
				return nil
			}
			if !action.gate.GetBool(sim) {
				action.relinquishControl()
				return action.unit.Rotation.getNextAction(sim)
			}
		}
		if castReady {
			action.advanceSequence()
		} else {
			// Do not advance the sequence; the action will be queued if it can be
		}

		return nextAction
	} else if !action.unit.CanQueueSpell(sim) && action.unit.QueuedSpell.line >= 0 && !action.unit.QueuedSpell.afterHardcast {
		// A line above queued its cast at this look, before the sequence started. The step is asked again after it.
		action.unit.SetRotationTimer(sim, action.unit.QueuedSpell.queueAction.NextActionAt+time.Duration(1))
		return nil
	} else if !action.unit.CanQueueSpell(sim) && action.unit.QueuedSpell.line < 0 {
		// The spell was already queued at this timestep.
		return action.advanceOnQueuedCast(sim)
	} else if action.hookedQueueAction != nil && action.unit.spellQueuedAfterHardcast() {
		return action.cooldownAheadOfStep(sim)
	} else if nextAction.waitsForCastEnd(sim) {
		return nil
	} else if action.unit.GCD.TimeToReady(sim) <= MaxSpellQueueWindow {
		// If the GCD is ready when the next subaction isn't, it means the sequence is bad
		// so reset and exit the sequence.
		action.relinquishControl()
		return action.unit.Rotation.getNextAction(sim)
	} else {
		// Return nil to wait for the GCD to become ready.
		return nil
	}
}

// Whether a cast the step queued, at this look or an earlier one that hooked it, has yet to go off.
func (action *APLActionStrictSequence) castQueued(sim *Simulation) bool {
	queued := action.unit.QueuedSpell
	return queued != nil && queued.line < 0 && !queued.queueAction.IsConsumed() &&
		(!action.unit.CanQueueSpell(sim) || action.hookedQueueAction == queued.queueAction)
}

// Moves the sequence on when the cast its step queued goes off. The rotation looks again after it.
func (action *APLActionStrictSequence) advanceOnQueuedCast(sim *Simulation) *APLAction {
	queueAction := action.unit.QueuedSpell.queueAction
	action.hookQueueAction(queueAction)
	if !action.unit.QueuedSpell.afterHardcast {
		action.unit.SetRotationTimer(sim, queueAction.NextActionAt+time.Duration(1))
	} else if !action.unit.hardcastRuns(sim) {
		// The cast-end pass, after the pick at this instant queued the step and the hardcast landed.
		return action.cooldownAheadOfStep(sim)
	}
	return nil
}

// A step queued at the pick, after the hardcast, goes off in the cast-end pass; a major cooldown, the
// rotation's first ready action, goes ahead of it. A Strict Sequence asked whether it is ready marks the
// rotation as in a sequence or out of one, so the mark of the sequence in control is put back, with the
// look line.
func (action *APLActionStrictSequence) cooldownAheadOfStep(sim *Simulation) *APLAction {
	rot := action.unit.Rotation
	if !rot.majorCooldownMayGo(sim) {
		return nil
	}
	defer func(inSequence bool, lookLine int) { rot.inSequence, rot.lookLine = inSequence, lookLine }(rot.inSequence, rot.lookLine)
	for i, priorityAction := range rot.priorityList {
		rot.lookLine = i
		if priorityAction.IsReady(sim) {
			return Ternary(rot.isMajorCooldown(sim, priorityAction), priorityAction, nil)
		}
	}
	return nil
}

// hookQueueAction makes the queued spell's action advance this sequence when it fires.
// Must stay idempotent: the rotation can be re-evaluated within a timestep, and a second
// wrapper would advance twice and strand a stale hook on the queue action, which is reused
// for later unrelated spells. The wrapper unhooks itself first, so any callback that manages
// OnAction gets the last word; the guard keeps it off another action's hook.
func (action *APLActionStrictSequence) hookQueueAction(queueAction *PendingAction) {
	if action.hookedQueueAction == queueAction {
		return
	}
	action.unhookQueueAction()

	oldFunc := queueAction.OnAction
	action.hookedQueueAction = queueAction
	action.hookedOnAction = oldFunc
	queueAction.OnAction = func(sim *Simulation) {
		if action.hookedQueueAction == queueAction {
			action.unhookQueueAction()
		}
		oldFunc(sim)
		action.advanceSequence()
	}
}
func (action *APLActionStrictSequence) unhookQueueAction() {
	if action.hookedQueueAction == nil {
		return
	}
	action.hookedQueueAction.OnAction = action.hookedOnAction
	action.hookedQueueAction = nil
	action.hookedOnAction = nil
}
func (action *APLActionStrictSequence) String() string {
	return "Strict Sequence(" + strings.Join(MapSlice(action.subactions, func(subaction *APLAction) string { return fmt.Sprintf("(%s)", subaction) }), "+") + ")"
}
