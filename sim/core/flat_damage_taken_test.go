package core

import (
	"testing"
)

func TestFlatPhysicalDamageTakenOnPeriodicDamage(t *testing.T) {
	sim := SetupFakeSim()
	fa := sim.Raid.Parties[0].Players[0].(*FakeAgent)
	target := sim.Encounter.ActiveTargetUnits[0]
	target.PseudoStats.BonusPhysicalDamageTaken = 42

	newSpell := func(id int32, flags SpellFlag) *Spell {
		return fa.RegisterSpell(SpellConfig{
			ActionID:         ActionID{SpellID: id},
			SpellSchool:      SpellSchoolPhysical,
			ProcMask:         ProcMaskMeleeMHSpecial,
			Flags:            SpellFlagIgnoreResists | flags,
			DamageMultiplier: 1,
			ThreatMultiplier: 1,
		})
	}
	bleed := newSpell(1001, SpellFlagNone)
	deepWounds := newSpell(1002, SpellFlagIncludeTargetBonusDamage)

	tests := []struct {
		name       string
		spell      *Spell
		isPeriodic bool
		want       float64
	}{
		{"direct hit", bleed, false, 142},
		{"bleed tick", bleed, true, 100},
		{"opted-in tick", deepWounds, true, 142},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			result := test.spell.calcDamageInternal(sim, target, 100, 1, test.isPeriodic, test.spell.OutcomeAlwaysHit)
			if !WithinToleranceFloat64(test.want, result.Damage, 0.001) {
				t.Fatalf("damage %0.3f, want %0.3f", result.Damage, test.want)
			}
		})
	}
}
