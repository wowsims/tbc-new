package core

import (
	"slices"
	"time"
)

// The raid's debuffs on a target are the auras and reset effects the Debuffs panel registers on every target
// (applyDebuffEffects), which the target's reset puts on, at the pull for every target up from the start. An AI that
// spawns an add holds them while the add is down and schedules them at each spawn by its own settings. A player's own
// cast of one of those debuffs is untouched by the hold.

// Runs apply, which registers the raid's debuffs on the target, and marks what it registered: its auras are the
// target's raid debuffs, and its reset effects run as one, in their place, unless the target holds the debuffs.
func (target *Target) registerRaidDebuffs(apply func()) {
	auras, effects := len(target.auras), len(target.resetEffects)
	apply()

	target.raidDebuffs = slices.Clone(target.auras[auras:])
	for _, aura := range target.raidDebuffs {
		aura.isRaidDebuff = true
	}
	if len(target.resetEffects) == effects {
		return
	}
	target.raidDebuffResets = slices.Clone(target.resetEffects[effects:])
	target.resetEffects = append(target.resetEffects[:effects], func(sim *Simulation) {
		if !target.raidDebuffsHeld {
			target.runRaidDebuffResets(sim)
		}
	})
}

func (target *Target) runRaidDebuffResets(sim *Simulation) {
	for _, resetEffect := range target.raidDebuffResets {
		resetEffect(sim)
	}
}

// Schedules the raid's debuffs on an add entering the fight now, delay ± jitter later, or disables them when apply is
// off. An AI that spawns an add calls it at each spawn with its own settings.
func (encounter *Encounter) ScheduleAddRaidDebuffs(sim *Simulation, target *Target, apply bool, delay, jitter time.Duration) {
	if !apply {
		target.DisableRaidDebuffs(sim)
		return
	}
	target.ApplyRaidDebuffsAt(sim, sim.CurrentTime+rollAddDebuffDelay(sim, delay, jitter))
}

// The delay ± the jitter, never below 0. Only a jitter draws a roll, on a stream apart from the combat rolls.
func rollAddDebuffDelay(sim *Simulation, delay, jitter time.Duration) time.Duration {
	if jitter == 0 {
		return delay
	}
	offset := time.Duration((2*sim.addDebuffRand.NextFloat64() - 1) * float64(jitter))
	return max(delay+offset, 0)
}

func (aura *Aura) isHeldRaidDebuff() bool {
	return aura.isRaidDebuff && aura.Unit.raidDebuffsHeld
}

// Whether the raid's debuffs are disabled on the unit. A raid debuff on a timer of its own checks it at each tick.
func (unit *Unit) RaidDebuffsDisabled() bool {
	return unit.raidDebuffsHeld
}

// Takes the raid's debuffs off the target and keeps them off until ApplyRaidDebuffsAt lands them, through the
// target's reset when the disable comes during the sim's reset. A landing still to come is cancelled. Disable leaves a
// permanent aura on, so a target AI disables the debuffs of a target it takes away.
func (target *Target) DisableRaidDebuffs(sim *Simulation) {
	if !target.raidDebuffsLanding.consumed {
		target.raidDebuffsLanding.Cancel(sim)
	}
	target.raidDebuffsHeld = true
	for _, aura := range target.raidDebuffs {
		aura.Deactivate(sim)
	}
}

// Holds the raid's debuffs until at, then puts them on as the target's reset does: its raid debuff reset effects
// run, then each raid debuff's OnReset, so a permanent debuff comes back and Sunder Armor ramps up again. A time at or
// before now lands them at once. During the sim's reset, before the target's own reset has run, it only releases the
// hold, and that reset puts them on, so a player's Reset handler and the prepull see them.
func (target *Target) ApplyRaidDebuffsAt(sim *Simulation, at time.Duration) {
	// Nothing is on or queued yet, so there is nothing to hold or release.
	if sim.isResetting && !target.aurasReset && at <= sim.CurrentTime {
		target.raidDebuffsHeld = false
		return
	}
	target.DisableRaidDebuffs(sim)
	if at > sim.CurrentTime {
		target.raidDebuffsLanding.NextActionAt = at
		sim.AddPendingAction(&target.raidDebuffsLanding)
		return
	}
	if sim.isResetting && !target.aurasReset {
		target.raidDebuffsHeld = false
		return
	}
	target.landRaidDebuffs(sim)
}

func (target *Target) landRaidDebuffs(sim *Simulation) {
	target.raidDebuffsHeld = false
	target.runRaidDebuffResets(sim)
	for _, aura := range target.raidDebuffs {
		if aura.OnReset != nil {
			aura.OnReset(aura, sim)
		}
	}
}
