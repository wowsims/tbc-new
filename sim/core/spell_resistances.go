package core

import (
	"github.com/wowsims/tbc/sim/core/stats"
)

func (result *SpellResult) applyResistances(sim *Simulation, spell *Spell, isPeriodic bool, attackTable *AttackTable) {
	resistanceMultiplier, outcome := spell.ResistanceMultiplier(sim, isPeriodic, attackTable)

	result.Damage *= resistanceMultiplier
	result.Outcome |= outcome

	result.ArmorAndResistanceMultiplier = resistanceMultiplier
	result.PostArmorAndResistanceMultiplier = result.Damage
}

// Modifies damage based on Armor or Magic resistances, depending on the damage type.
func (spell *Spell) ResistanceMultiplier(sim *Simulation, isPeriodic bool, attackTable *AttackTable) (float64, HitOutcome) {
	if spell.Flags.Matches(SpellFlagIgnoreResists) {
		return 1, OutcomeEmpty
	}

	if spell.SpellSchool.Matches(SpellSchoolPhysical) {
		// All physical dots (Bleeds) ignore armor (EV-0019).
		if isPeriodic && !spell.Flags.Matches(SpellFlagApplyArmorReduction) {
			return 1, OutcomeEmpty
		}

		// Physical resistance (armor).
		return attackTable.GetArmorDamageModifier(spell), OutcomeEmpty
	}

	// Magical resistance.
	if spell.Flags.Matches(SpellFlagBinary) {
		return 1, OutcomeEmpty
	}

	threshold00, threshold25, threshold50 := attackTable.GetPartialResistThresholds(spell, isPeriodic)

	// An expected-damage call takes the roll's mean instead of drawing it. The roll lands in the bucket of the
	// first threshold it is above, so each bucket's chance is the gap between its thresholds, and a threshold
	// past 1 is never rolled above.
	if spell.expecting {
		return 1 - 0.25*(min(threshold00, 1)+min(threshold25, 1)+min(threshold50, 1)), OutcomeEmpty
	}

	resistanceRoll := sim.RandomFloat("Partial Resist")
	//if sim.Log != nil {
	//	sim.Log("Resist thresholds: %0.04f, %0.04f, %0.04f", threshold00, threshold25, threshold50)
	//}

	if resistanceRoll > threshold00 {
		// No partial resist.
		return 1, OutcomeEmpty
	} else if resistanceRoll > threshold25 {
		return 0.75, OutcomePartial1_4
	} else if resistanceRoll > threshold50 {
		return 0.5, OutcomePartial2_4
	} else {
		return 0.25, OutcomePartial3_4
	}
}

func (at *AttackTable) GetPartialResistThresholds(spell *Spell, isPeriodic bool) (float64, float64, float64) {
	return at.Defender.partialResistRollThresholds(spell, at.Attacker, isPeriodic)
}

func (at *AttackTable) GetBinaryHitChance(spell *Spell) float64 {
	return at.Defender.binaryHitChance(spell, at.Attacker)
}

// All of the following calculations are based on this guide:
// https://royalgiraffe.github.io/resist-guide

func (unit *Unit) resistCoeff(spell *Spell, attacker *Unit, binary bool, isPeriodic bool) float64 {
	if spell.SchoolIndex <= stats.SchoolIndexPhysical {
		return 0
	}

	resistance := max(0, unit.GetStat(spell.SpellSchool.ResistanceStat())-attacker.stats[stats.SpellPenetration])
	resistanceCoef := resistance / float64(attacker.Level*5)
	// TODO: Spell penetration is assumed to come off before the tenth; the logs cannot measure it.
	if isPeriodic && spell.Flags.Matches(SpellFlagTenthResistanceTicks) {
		// These ticks meet a tenth of the target's resistance, the level part whole (EV-0041).
		resistanceCoef /= 10
	}

	// Level-based resistance does not apply to binary spells.
	if !binary {
		// 2% average mitigation per level above the caster, on top of resistance (EV-0039).
		// coef is scaled 0 to 1, not 0 to 0.75
		resistanceCoef += unit.levelBasedResist(attacker) / 0.75
	}

	return min(1, resistanceCoef)
}

// Average mitigation (0 to 0.75 scale) from the target being a higher level than the attacker.
func (unit *Unit) levelBasedResist(attacker *Unit) float64 {
	if unit.Type == EnemyUnit && unit.Level > attacker.Level {
		// 2% average mitigation per level difference (EV-0039)
		return 0.02 * float64(unit.Level-attacker.Level)
	}
	return 0
}

func (unit *Unit) binaryHitChance(spell *Spell, attacker *Unit) float64 {
	resistCoeff := unit.resistCoeff(spell, attacker, true, false)
	return 1 - 0.75*resistCoeff
}

// Roll threshold for each type of partial resist.
func (unit *Unit) partialResistRollThresholds(spell *Spell, attacker *Unit, isPeriodic bool) (float64, float64, float64) {
	resistCoeff := unit.resistCoeff(spell, attacker, false, isPeriodic)

	// Based on the piecewise linear regression estimates at https://royalgiraffe.github.io/partial-resist-table.
	if val := resistCoeff * 3; val <= 1 {
		return 0.76 * val, 0.21 * val, 0.03 * val
	} else if val <= 2 {
		val -= 1
		return 0.76 + 0.24*val, 0.21 + 0.57*val, 0.03 + 0.19*val
	} else {
		val -= 2
		return 1, 0.78 + 0.18*val, 0.22 + 0.58*val
	}
}

// https://web.archive.org/web/20130208043756/http://elitistjerks.com/f15/t29453-combat_ratings_level_85_cataclysm/
// https://web.archive.org/web/20110309163709/http://elitistjerks.com/f78/t105429-cataclysm_mechanics_testing/
func (at *AttackTable) GetArmorDamageModifier(spell *Spell) float64 {
	if at.IgnoreArmor {
		return 1.0
	}

	ignoreArmorFactor := Clamp(at.ArmorIgnoreFactor, 0.0, 1.0)

	// Assume target > 80
	armorConstant := float64(at.Attacker.Level)*467.5 - 22167.5
	defenderArmor := at.Defender.Armor() - (at.Defender.Armor() * ignoreArmorFactor)
	// TBC ANNI: Apply flat ArP
	defenderArmor = max(defenderArmor-at.Attacker.stats[stats.ArmorPenetration], 0)
	// Damage reduction from armor is capped at 75%.
	return max(1-defenderArmor/(defenderArmor+armorConstant), 0.25)
}
