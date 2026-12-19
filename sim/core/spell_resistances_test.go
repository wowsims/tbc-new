package core

import (
	"math"
	"testing"

	"github.com/wowsims/tbc/sim/core/stats"
)

// An expected-damage call takes the partial resist roll's mean, the average of what the roll gives, and
// draws nothing.
func TestExpectedDamageTakesTheMeanPartialResist(t *testing.T) {
	sim := SetupFakeSim()
	fa := sim.Raid.Parties[0].Players[0].(*FakeAgent)
	target := sim.Encounter.AllTargetUnits[0]
	table := fa.AttackTables[target.UnitIndex]
	spell := &Spell{Unit: &fa.Unit, SpellSchool: SpellSchoolShadow, SchoolIndex: stats.SchoolIndexShadow}
	defer func(resistance float64) { target.stats[stats.ShadowResistance] = resistance }(target.stats[stats.ShadowResistance])

	// From no resistance, through each piece of the threshold table, to past the cap, where thresholds
	// run over 1.
	for _, resistance := range []float64{0, 60, 150, 250, 350, 600} {
		target.stats[stats.ShadowResistance] = resistance

		spell.expecting = true
		mean, outcome := spell.ResistanceMultiplier(sim, false, table)
		spell.expecting = false
		if outcome != OutcomeEmpty {
			t.Errorf("resistance %v: the expected call's outcome is %v, want none", resistance, outcome)
		}
		if _, drew := sim.testRands["Partial Resist"]; drew {
			t.Fatalf("resistance %v: the expected call drew a partial resist roll", resistance)
		}

		const n = 200000
		total := 0.0
		for range n {
			multiplier, _ := spell.ResistanceMultiplier(sim, false, table)
			total += multiplier
		}
		if average := total / n; math.Abs(average-mean) > 0.003 {
			t.Errorf("resistance %v: expected multiplier %.4f, rolled average %.4f", resistance, mean, average)
		}
		delete(sim.testRands, "Partial Resist")
	}
}
