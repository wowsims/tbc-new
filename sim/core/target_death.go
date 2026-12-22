package core

import "time"

// How long before a target's death a raid unit's last damage on it still counts as the killing blow. Targets die
// on a scripted timeline (the Dynamic Adds add at its despawn), not when damage takes their health to zero, so no
// hit lands at the instant of death. The last damaging hit or tick before it stands in for the killing blow when
// it landed within this window: 3 s covers a DoT's tick period and a slow weapon's swing, so a unit still attacking
// the target has damaged it this recently, while one that has turned to another target has not, and in game its
// kill would have gone to someone else.
const killingBlowWindow = 3 * time.Second

// Kills the target. The kill is the killing blow's: it goes to the raid unit whose hit or tick, of any role, last
// dealt damage to the target, if that was within killingBlowWindow; with no such damage it is no raid player's.
// A disabled target does not die again.
func (target *Target) Die(sim *Simulation) {
	if !target.IsEnabled() {
		return
	}
	target.DieBy(sim, target.killingBlowBy(sim))
}

func (target *Target) killingBlowBy(sim *Simulation) *Unit {
	if target.lastDamagedBy == nil || sim.CurrentTime-target.lastDamagedAt > killingBlowWindow {
		return nil
	}
	return target.lastDamagedBy
}

// Kills the target with killer's killing blow, or with no raid player's when killer is nil; a pet's kill is its
// owner's. Every player's and pet's OnTargetDies runs first, then OnKill on the killing player and its pets, and the
// target is disabled last, so its debuffs and the channels on it are still there while the callbacks run. A
// disabled target does not die again.
func (target *Target) DieBy(sim *Simulation, killer *Unit) {
	if !target.IsEnabled() {
		return
	}

	killer = sim.Raid.ownerOf(killer)
	if sim.Log != nil {
		if killer == nil {
			target.Log(sim, "Died (kill credited: false)")
		} else {
			target.Log(sim, "Died (kill credited: true, to %s)", killer.Label)
		}
	}

	for _, unit := range sim.Raid.AllUnits {
		unit.OnTargetDies(sim, &target.Unit)
	}
	if killer != nil {
		for _, unit := range sim.Raid.AllUnits {
			if sim.Raid.ownerOf(unit) == killer {
				unit.OnKill(sim, &target.Unit)
			}
		}
	}

	target.Disable(sim, true)
}

// The player a raid unit belongs to: the unit itself, or a pet's owner.
func (raid *Raid) ownerOf(unit *Unit) *Unit {
	if unit == nil || unit.Type != PetUnit {
		return unit
	}
	for _, player := range raid.AllPlayerUnits {
		for _, petAgent := range player.PetAgents {
			if &petAgent.GetPet().Unit == unit {
				return player
			}
		}
	}
	return nil
}
