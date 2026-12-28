package core

import (
	"math"
	"strconv"
	"time"
)

type OnSnapshot func(sim *Simulation, target *Unit, dot *Dot)
type OnTick func(sim *Simulation, target *Unit, dot *Dot)

// The OnTick of a dot that deals what it snapshotted, with the ticks' own outcome.
func DealSnapshotTick(sim *Simulation, target *Unit, dot *Dot) {
	dot.CalcAndDealPeriodicSnapshotDamage(sim, target, dot.OutcomeTick)
}

type DotConfig struct {
	// Optional, will default to the corresponding spell.
	Spell *Spell

	OnSnapshot OnSnapshot
	OnTick     OnTick

	Aura Aura

	TickLength    time.Duration // time between each tick
	NumberOfTicks int32         // number of ticks over the whole duration

	IsAOE                bool // Set to true for AOE dots (Blizzard, Hurricane, Consecrate, etc)
	SelfOnly             bool // Set to true to only create the self-hot.
	AffectedByCastSpeed  bool // tick length are shortened based on casting speed
	AffectedByRealHaste  bool // tick length are shortened based on real haste (melee/ranged but not spell)
	HasteReducesDuration bool // does not gain additional ticks after a certain haste threshold

	BonusCoefficient float64 // EffectBonusCoefficient in SpellEffect client DB table, "SP mod" on Wowhead (not necessarily shown there even if > 0)

	PeriodicDamageMultiplier float64 // Multiplier for periodic damage on top of the spell's damage multiplier
}

type Dot struct {
	Spell *Spell

	*Aura // Embed Aura, so we can use IsActive/Refresh/etc directly.

	onSnapshot OnSnapshot
	onTick     OnTick
	tickAction *PendingAction

	tickPeriod     time.Duration // hasted time between each tick, rounded to full ms
	BaseTickLength time.Duration // time between each tick

	SnapshotBaseDamage         float64
	SnapshotAttackerMultiplier float64

	BaseTickCount          int32 // base tick count without haste applied
	remainingTicks         int32
	ticksDone              int32   // The periodic ticks since the dot was applied.
	BaseDurationMultiplier float64 // Some effects extend the BaseDuration - i.E. 50% - the DoTs will be subject to normal DoT fitting for base duration extend

	BonusCoefficient float64 // EffectBonusCoefficient in SpellEffect client DB table, "SP mod" on Wowhead (not necessarily shown there even if > 0)

	PeriodicDamageMultiplier float64 // Multiplier for periodic damage on top of the spell's damage multiplier

	affectedByCastSpeed  bool // tick length are shortened based on casting speed
	affectedByRealHaste  bool // tick length are shortened based on real haste
	hasteReducesDuration bool // does not gain additional ticks after a haste threshold, HasteAffectsDuration in dbc
	isChanneled          bool
	clipDelay            time.Duration // The channel's clip delay, drawn when it starts.
}

// Takes a new snapshot of this Dot's effects.
//
// In most cases this will be called automatically, and should only be called
// to force a new snapshot to be taken.
//
// doRollover will apply previously snapshotted crit/%dmg instead of recalculating.
func (dot *Dot) TakeSnapshot(sim *Simulation) {
	if dot.onSnapshot != nil {
		dot.onSnapshot(sim, dot.Unit, dot)
	}
}

// Snapshots and activates the Dot. Its ticks keep the spell power of the application (EV-0020).
func (dot *Dot) Apply(sim *Simulation) {
	if dot.Spell.Flags&SpellFlagSupressDoTApply > 0 || dot.isImmuneBleed() {
		return
	}

	dot.Deactivate(sim)
	dot.TakeSnapshot(sim)
	dot.recomputeAuraDuration(sim)
	dot.Activate(sim)
}

// Calculates the current tick period the dot would have based on the affects currently present
func (dot *Dot) CalcTickPeriod() time.Duration {
	if dot.affectedByCastSpeed {
		// round the tickPeriod to the nearest full ms, same as ingame. This can best be seen ingame in how haste caps
		// work. For example shadowflame should take 1009 haste rating with the 5%/3% haste buffs without rounding, but
		// because of the rounding it already applies at 1007 haste rating.
		if dot.isChanneled {
			return dot.Spell.Unit.ApplyCastSpeedForSpell(dot.BaseTickLength, dot.Spell).Round(time.Millisecond)
		}

		return dot.Spell.Unit.ApplyCastSpeed(dot.BaseTickLength).Round(time.Millisecond)
	} else if dot.affectedByRealHaste {
		return dot.Spell.Unit.ApplyRealRangedHaste(dot.BaseTickLength).Round(time.Millisecond)
	} else {
		return dot.BaseTickLength
	}
}

func (dot *Dot) recomputeAuraDuration(_ *Simulation) {
	dot.tickPeriod = dot.CalcTickPeriod()
	dot.remainingTicks = dot.calculateTickCount(dot.BaseDuration(), dot.BaseTickLength)
	if (dot.affectedByCastSpeed || dot.affectedByRealHaste) && !dot.hasteReducesDuration {
		dot.remainingTicks = dot.HastedTickCount()
	}

	dot.ticksDone = 0
	dot.Duration = dot.tickPeriod * time.Duration(dot.remainingTicks)
}

// TickPeriod is how fast the snapshotted dot ticks.
func (dot *Dot) TickPeriod() time.Duration {
	return dot.tickPeriod
}

func (dot *Dot) NextTickAt() time.Duration {
	if !dot.IsActive() {
		return 0
	}
	return dot.tickAction.NextActionAt
}

func (dot *Dot) TimeUntilNextTick(sim *Simulation) time.Duration {
	return dot.NextTickAt() - sim.CurrentTime
}

func (dot *Dot) calculateTickCount(baseDuration time.Duration, tickPeriod time.Duration) int32 {
	return int32(math.RoundToEven(float64(baseDuration) / float64(tickPeriod)))
}

// Returns the total amount of ticks with the snapshotted haste
func (dot *Dot) HastedTickCount() int32 {
	return dot.calculateTickCount(dot.BaseDuration(), dot.tickPeriod)
}

// The duration an application now would give the dot.
func (dot *Dot) freshDuration() time.Duration {
	return dot.CalcTickPeriod() * time.Duration(dot.ExpectedTickCount())
}

func (dot *Dot) ExpectedTickCount() int32 {
	tickCount := dot.calculateTickCount(dot.BaseDuration(), dot.BaseTickLength)
	if (dot.affectedByCastSpeed || dot.affectedByRealHaste) && !dot.hasteReducesDuration {
		tickCount = dot.calculateTickCount(dot.BaseDuration(), dot.CalcTickPeriod())
	}
	return tickCount
}

func (dot *Dot) RemainingTicks() int32 {
	return dot.remainingTicks
}

// The ticks done since the dot was applied. A tick length or duration mod that changes while the dot
// runs, an extension or an added tick does not move it.
func (dot *Dot) TickCount() int32 {
	return dot.ticksDone
}

func (dot *Dot) OutstandingDmg() float64 {
	return TernaryFloat64(dot.IsActive(), dot.SnapshotBaseDamage*float64(dot.remainingTicks), 0)
}

func (dot *Dot) BaseDuration() time.Duration {
	return time.Duration(float64(dot.BaseTickCount) * float64(dot.BaseTickLength) * dot.BaseDurationMultiplier)
}

// Adds a tick to the current active dot and extends it's duration
func (dot *Dot) AddTick() {
	if !dot.active {
		return
	}

	dot.remainingTicks++
	dot.UpdateExpires(dot.expires + dot.TickPeriod())
}

func (dot *Dot) isImmuneBleed() bool {
	return dot.Unit.BleedImmune && dot.Spell.Flags.Matches(SpellFlagBleed|SpellFlagBleedDot)
}

// Copy's the original DoT's period and duration to the current DoT.
// This is only currently used for Mage's Impact DoT spreading and Enhancement's ImprovedLava Lash.
func (dot *Dot) CopyDotAndApply(sim *Simulation, originaldot *Dot) {
	if dot.isImmuneBleed() {
		return
	}
	dot.TakeSnapshot(sim)
	dot.SnapshotBaseDamage = originaldot.SnapshotBaseDamage

	dot.tickPeriod = originaldot.tickPeriod
	dot.remainingTicks = originaldot.remainingTicks
	dot.ticksDone = originaldot.ticksDone

	// must be set before Activate
	dot.Duration = originaldot.ExpiresAt() - sim.CurrentTime // originaldot.Duration
	dot.UpdateExpires(originaldot.ExpiresAt())

	dot.Activate(sim)

	// recreate with new period, resetting the next tick.
	if dot.tickAction != nil {
		dot.tickAction.Cancel(sim)
	}
	pa := &PendingAction{
		NextActionAt: originaldot.tickAction.NextActionAt,
		OnAction:     dot.periodicTick,
	}
	dot.tickAction = pa
	sim.AddPendingAction(dot.tickAction)
}

// This is the incredibly cursed way of extending DoT durations (for Moonfire / Sunfire / SWP (T15 2P) / VT (T15 2P))
// Don't use unless you know what you're doing
// It extends the duration, immediately recalculates the next tick and then fits as many ticks into the rest of
// the aura duration as it can. This will cause aura duration and dot ticks to desync ingame, so the aura will fall off
// prematurely to what is shown.
//
// Sometimes the game also decides to tick one last time anyway, even though the time since the last tick is absurdly
// low, though this isn't implemented until someone figures out the conditions.
func (dot *Dot) DurationExtend(sim *Simulation, extendBy time.Duration) {
	dot.durationExtendInternal(sim, extendBy, false)
}
func (dot *Dot) DurationExtendSnapshot(sim *Simulation, extendBy time.Duration) {
	dot.durationExtendInternal(sim, extendBy, true)
}

func (dot *Dot) durationExtendInternal(sim *Simulation, extendBy time.Duration, useSnapshot bool) {
	if !dot.IsActive() {
		panic("Can't extend a non-active dot")
	}
	if useSnapshot {
		dot.TakeSnapshot(sim)
	}

	previousTick := dot.tickAction.NextActionAt - dot.tickPeriod
	dot.tickPeriod = dot.CalcTickPeriod()

	// ensure the tick is at least scheduled for the future ..
	nextTick := max(previousTick+dot.tickPeriod, sim.CurrentTime+1*time.Millisecond)

	dot.tickAction.Cancel(sim)
	dot.tickAction = &PendingAction{
		NextActionAt: nextTick,
		// Priority:     ActionPriorityDOT,
		OnAction: dot.periodicTick,
	}

	// cap the total duration to the amount of hasted ticks a new dot would have
	extendDuration := min(dot.RemainingDuration(sim)+extendBy,
		dot.tickPeriod*time.Duration(dot.HastedTickCount()-1)+(nextTick-sim.CurrentTime))
	dot.remainingTicks = dot.calculateTickCount(extendDuration-(nextTick-sim.CurrentTime), dot.tickPeriod) + 1

	dot.Duration = nextTick - sim.CurrentTime + time.Duration(dot.remainingTicks-1)*dot.tickPeriod
	sim.AddPendingAction(dot.tickAction)
	dot.Refresh(sim)
}

// Forces an instant tick. Does not reset the tick timer or aura duration,
// the tick is simply an extra tick.
func (dot *Dot) TickOnce(sim *Simulation) {
	if dot.onTick != nil {
		dot.Spell.versusRead = 0 // A tick names the versus stats it reads itself.
		dot.onTick(sim, dot.Unit, dot)
	}
}

func (dot *Dot) periodicTick(sim *Simulation) {
	dot.remainingTicks--
	dot.ticksDone++
	dot.TickOnce(sim)
	if dot.isChanneled {
		channelDelay := dot.getChannelClipDelay()
		// Note: even if the clip delay is 0ms, need a WaitUntil so that APL is called after the channel aura fades.
		// A channel pushback cut short runs on past its last tick to its new end, whose expiry wakes the rotation.
		if dot.remainingTicks == 0 && dot.Spell.Unit.GCD.IsReady(sim) {
			if dot.ExpiresAt() <= sim.CurrentTime {
				dot.Spell.Unit.WaitUntil(sim, sim.CurrentTime+channelDelay)
			}
		} else {
			// Increment evalGeneration so variable refs re-evaluate with current game state,
			// not the cached values from the last DoNextAction loop iteration.
			dot.Spell.Unit.Rotation.evalGeneration++
			if dot.Spell.Unit.Rotation.shouldInterruptChannel(sim) &&
				// Skip interrupts that are purely SQW-triggered (GCD within queue window but not
				// actually ready). Those are handled by the rotation action at actual GCD time.
				// Only interrupt when GCD is ready OR the condition is unrelated to GCD queuing.
				(dot.Spell.Unit.GCD.IsReady(sim) || dot.Spell.Unit.GCD.TimeToReady(sim) > MaxSpellQueueWindow) {
				// Skip interrupts that are purely SQW-triggered (GCD within queue window but not
				// actually ready). Those are handled by the rotation action at actual GCD time.
				dot.tickAction.NextActionAt = NeverExpires // don't tick again in ApplyOnExpire
				dot.Deactivate(sim)
				if dot.Spell.Unit.GCD.IsReady(sim) {
					dot.Spell.Unit.WaitUntil(sim, sim.CurrentTime+channelDelay)
				}

				return // don't schedule another tick
			}
		}
	}

	// Dot might have been disabled in tick. For channeled spells, don't reschedule
	// once all ticks are consumed — the aura may still be alive filling the GCD.
	if dot.IsActive() && (!dot.isChanneled || dot.remainingTicks > 0) {
		dot.tickAction.NextActionAt = sim.CurrentTime + dot.tickPeriod
		sim.AddPendingAction(dot.tickAction)
	}
}

// Stops the dot ticking: the aura's expiry then applies no last tick.
func (dot *Dot) stopTicking(sim *Simulation) {
	dot.tickAction.Cancel(sim)
	dot.tickAction.NextActionAt = NeverExpires
}

// Cuts a third of the channel's full (hasted) duration off its end, with the ticks past the new end, and ends
// it at once when no tick is left before the new end (EV-0002). Each cut takes a third of the full duration,
// not of what an earlier cut left. Returns how much it cut.
func (dot *Dot) pushBackChannel(sim *Simulation) time.Duration {
	cut := min(dot.Duration/3, dot.ExpiresAt()-sim.CurrentTime)
	end := dot.ExpiresAt() - cut
	next := dot.tickAction.NextActionAt
	if dot.remainingTicks == 0 || next > end {
		dot.stopTicking(sim)
		dot.Deactivate(sim)
		return cut
	}
	dot.remainingTicks = int32((end-next)/dot.tickPeriod) + 1
	dot.UpdateExpires(end)
	// An aura's end is checked at its unit's earliest one, which a shorter end has to move. The aura then
	// expires at the new end, which can fall between the channel's ticks.
	if end < dot.Aura.Unit.minExpires {
		dot.Aura.Unit.minExpires = end
		sim.rescheduleTracker(end)
	}
	return cut
}

func (dot *Dot) getChannelClipDelay() time.Duration {
	return dot.clipDelay
}

// A person moves on after a channel a little sooner or later each time, so with a range set each channel draws its
// clip delay from it when it starts, and every clip check of that channel reads the draw.
func (dot *Dot) drawChannelClipDelay(sim *Simulation) {
	unit := dot.Spell.Unit
	dot.clipDelay = unit.ChannelClipDelay
	if unit.channelClipDelayMax > unit.ChannelClipDelay {
		dot.clipDelay = time.Duration(sim.RollWithLabel(float64(unit.ChannelClipDelay), float64(unit.channelClipDelayMax), "Channel Clip Delay"))
	}
}
func (dot *Dot) ChannelCanBeInterrupted(sim *Simulation) bool {
	if !dot.isChanneled {
		return false
	}

	// Channel has ended, but dot.Spell.Unit.ChanneledDot hasn't been cleared yet, meaning the Aura is still active.
	if dot.remainingTicks == 0 {
		return false
	}

	// APL specifies that the channel should be continued.
	apl := dot.Spell.Unit.Rotation
	if (apl.interruptChannelIf == nil) || !apl.interruptChannelIf.GetBool(sim) {
		return false
	}

	return true
}

func newDot(config Dot) *Dot {
	dot := &config

	dot.tickPeriod = dot.BaseTickLength
	dot.Duration = dot.tickPeriod * time.Duration(dot.BaseTickCount)

	dot.ApplyOnGain(func(aura *Aura, sim *Simulation) {
		dot.tickAction = &PendingAction{
			NextActionAt: sim.CurrentTime + dot.tickPeriod,
			// Priority:     ActionPriorityDOT,
			OnAction: dot.periodicTick,
		}
		sim.AddPendingAction(dot.tickAction)
		if dot.isChanneled {
			// Starting a channel ends the unit's running one with no further tick. That end clears the
			// channel state and the rotation's interrupt condition, so it runs before this channel takes them.
			if running := dot.Spell.Unit.ChanneledDot; running != nil {
				running.stopTicking(sim)
				running.Deactivate(sim)
			}
			dot.drawChannelClipDelay(sim)
			dot.Spell.Unit.ChanneledDot = dot
		}
	})
	dot.ApplyOnExpire(func(aura *Aura, sim *Simulation) {
		// the core scheduling fails to process ticks first so we need to apply the last tick
		// A channel whose last tick has run keeps its tick action at that time, as one cut short does.
		if dot.tickAction.NextActionAt == sim.CurrentTime && !(dot.isChanneled && dot.remainingTicks == 0) {
			dot.remainingTicks--
			dot.ticksDone++
			dot.TickOnce(sim)
		}

		dot.tickAction.Cancel(sim)
		dot.tickAction = nil
		if dot.isChanneled {
			channelDelay := dot.getChannelClipDelay()
			dot.Spell.Unit.ChanneledDot = nil
			if rotation := dot.Spell.Unit.Rotation; rotation != nil {
				rotation.interruptChannelIf = nil
				rotation.allowChannelRecastOnInterrupt = false
			}
			// Note: even if clip delay is 0ms, always schedule rotation here so APL fires
			// after ChanneledDot is cleared.
			if dot.Spell.Unit.GCD.IsReady(sim) {
				dot.Spell.Unit.WaitUntil(sim, sim.CurrentTime+channelDelay)
			}
			// track time metrics for channels
			dot.Spell.SpellMetrics[aura.Unit.UnitIndex].TotalCastTime += dot.fadeTime - dot.StartedAt()
		}

		dot.SnapshotAttackerMultiplier = 0
		dot.SnapshotBaseDamage = 0
	})

	return dot
}

type DotArray []*Dot

func (dots DotArray) Get(target *Unit) *Dot {
	return dots[target.UnitIndex]
}

// Calls do for each target's dot in unit order, then for the area's.
func (spell *Spell) eachDot(do func(dot *Dot)) {
	for _, dot := range spell.dots {
		if dot != nil {
			do(dot)
		}
	}
	if spell.aoeDot != nil {
		do(spell.aoeDot)
	}
}

func (spell *Spell) createDots(config DotConfig, isHot bool) {
	if config.NumberOfTicks == 0 && config.TickLength == 0 {
		return
	}

	if config.PeriodicDamageMultiplier == 0 {
		config.PeriodicDamageMultiplier = 1
	}

	if config.Spell == nil {
		config.Spell = spell
	}
	dot := Dot{
		Spell: config.Spell,

		remainingTicks:       config.NumberOfTicks,
		BaseTickCount:        config.NumberOfTicks,
		BaseTickLength:       config.TickLength,
		onSnapshot:           config.OnSnapshot,
		onTick:               config.OnTick,
		affectedByCastSpeed:  config.AffectedByCastSpeed,
		affectedByRealHaste:  config.AffectedByRealHaste,
		hasteReducesDuration: config.HasteReducesDuration,
		isChanneled:          config.Spell.Flags.Matches(SpellFlagChanneled),

		BonusCoefficient:         config.BonusCoefficient,
		BaseDurationMultiplier:   1,
		PeriodicDamageMultiplier: config.PeriodicDamageMultiplier,
	}

	auraConfig := config.Aura
	if auraConfig.ActionID.IsEmptyAction() {
		auraConfig.ActionID = dot.Spell.ActionID
	}

	caster := dot.Spell.Unit
	if config.IsAOE || config.SelfOnly {
		dot.Aura = caster.GetOrRegisterAura(auraConfig)
		spell.aoeDot = newDot(dot)
	} else {
		auraConfig.Label += "-" + strconv.Itoa(int(caster.UnitIndex))
		if spell.dots == nil {
			spell.dots = make([]*Dot, len(caster.Env.AllUnits))
		}
		for _, target := range caster.Env.AllUnits {
			if isHot != caster.IsOpponent(target) {
				dot.Aura = target.GetOrRegisterAura(auraConfig)
				spell.dots[target.UnitIndex] = newDot(dot)
			}
		}
	}
}

type DotState struct {
	AuraState

	SnapshotBaseDamage         float64
	SnapshotAttackerMultiplier float64
	TicksRemaining             int32
	TicksDone                  int32
	TickPeriod                 time.Duration
	NextTickIn                 time.Duration
}

func (dot *Dot) SaveState(sim *Simulation) DotState {
	aura := dot.Aura.SaveState(sim)
	return DotState{
		AuraState:                  aura,
		SnapshotBaseDamage:         dot.SnapshotBaseDamage,
		SnapshotAttackerMultiplier: dot.SnapshotAttackerMultiplier,
		TicksRemaining:             dot.remainingTicks,
		TicksDone:                  dot.ticksDone,
		TickPeriod:                 dot.tickPeriod,
		NextTickIn:                 dot.NextTickAt() - sim.CurrentTime,
	}
}

func (dot *Dot) RestoreState(state DotState, sim *Simulation) {
	dot.tickPeriod = state.TickPeriod
	dot.remainingTicks = state.TicksRemaining
	dot.ticksDone = state.TicksDone
	dot.SnapshotBaseDamage = state.SnapshotBaseDamage
	dot.SnapshotAttackerMultiplier = state.SnapshotAttackerMultiplier
	dot.Aura.RestoreState(state.AuraState, sim)

	// recreate with new period, resetting the next tick.
	if dot.tickAction != nil {
		dot.tickAction.Cancel(sim)
	}
	pa := &PendingAction{
		NextActionAt: sim.CurrentTime + state.NextTickIn,
		OnAction:     dot.periodicTick,
	}
	dot.tickAction = pa
	sim.AddPendingAction(dot.tickAction)
}
