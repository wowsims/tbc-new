package core

// Kills the target. The kill is one raid player's at most: each player gets it at killShare, capped at an even
// split of the raid, and one roll on the death rand picks which (a player's share holds its pets' kills). A single
// player with a share of 0 or 1, or any raid with a share of 0, settles it without a draw. A disabled target does
// not die again.
func (target *Target) Die(sim *Simulation, killShare float64) {
	if !target.IsEnabled() {
		return
	}
	target.DieBy(sim, sim.Raid.rollKiller(sim, killShare))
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

// The player a death is the kill of, or nil when it is no raid player's. Each player's chance is killShare, capped
// at an even split of the raid when the shares would add up to more than the whole kill.
func (raid *Raid) rollKiller(sim *Simulation, killShare float64) *Unit {
	players := raid.AllPlayerUnits
	n := len(players)
	if killShare <= 0 || n == 0 {
		return nil
	}
	if killShare*float64(n) >= 1 {
		if n == 1 {
			return players[0]
		}
		return players[min(int(sim.deathRand.NextFloat64()*float64(n)), n-1)]
	}
	roll := sim.deathRand.NextFloat64()
	for i, player := range players {
		if roll < float64(i+1)*killShare {
			return player
		}
	}
	return nil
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
