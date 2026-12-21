package core

import (
	"testing"

	"github.com/wowsims/tbc/sim/core/stats"
)

func TestTenthResistanceTicks(t *testing.T) {
	// Level 73 target with 250 fire resistance against a level 70 caster (EV-0041).
	attacker := &Unit{Type: PlayerUnit, Level: 70}
	target := &Unit{Type: EnemyUnit, Level: 73, PseudoStats: stats.NewPseudoStats()}
	target.stats[stats.FireResistance] = 250

	newSpell := func(flags SpellFlag) *Spell {
		return &Spell{SpellSchool: SpellSchoolFire, SchoolIndex: stats.SchoolIndexFire, Flags: flags}
	}
	levelPart := 0.06 / 0.75
	whole := 250.0/350 + levelPart
	tenth := 250.0/350/10 + levelPart

	check := func(name string, spell *Spell, isPeriodic bool, want float64) {
		t.Helper()
		if got := target.resistCoeff(spell, attacker, false, isPeriodic); !WithinToleranceFloat64(want, got, 1e-9) {
			t.Errorf("%s: want resistCoeff %f, got %f", name, want, got)
		}
	}

	check("flagged tick", newSpell(SpellFlagTenthResistanceTicks), true, tenth)
	check("flagged direct hit", newSpell(SpellFlagTenthResistanceTicks), false, whole)
	check("unflagged tick", newSpell(0), true, whole)
	check("unflagged direct hit", newSpell(0), false, whole)
}
