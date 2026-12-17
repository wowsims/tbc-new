package core

import (
	"testing"

	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
)

func TestFlatDamageTaken(t *testing.T) {
	sim := SetupFakeSim()
	fa := sim.Raid.Parties[0].Players[0].(*FakeAgent)
	target := sim.Encounter.ActiveTargetUnits[0]
	target.AddStatDynamic(sim, stats.Armor, 5000)

	newSpell := func(id int32, school SpellSchool, flags SpellFlag) *Spell {
		return fa.RegisterSpell(SpellConfig{
			ActionID:         ActionID{SpellID: id},
			SpellSchool:      school,
			ProcMask:         ProcMaskMeleeMHSpecial,
			Flags:            SpellFlagBinary | flags,
			DamageMultiplier: 1,
			ThreatMultiplier: 1,
		})
	}
	melee := newSpell(1001, SpellSchoolPhysical, SpellFlagNone)
	bleed := newSpell(1002, SpellSchoolPhysical, SpellFlagIgnoreResists)
	deepWounds := newSpell(1003, SpellSchoolPhysical, SpellFlagIgnoreResists|SpellFlagIncludeTargetBonusDamage)
	shadow := newSpell(1004, SpellSchoolShadow, SpellFlagNone)

	armorFactor := melee.Unit.AttackTables[target.UnitIndex].GetArmorDamageModifier(melee)
	if armorFactor >= 1 {
		t.Fatalf("armor factor %0.3f, want armor to reduce damage", armorFactor)
	}

	tests := []struct {
		name       string
		spell      *Spell
		bonus      float64
		baseDamage float64
		isPeriodic bool
		want       float64
	}{
		{"flat applies before armor", melee, 42, 100, false, 142 * armorFactor},
		{"bleed tick", bleed, 42, 100, true, 100},
		{"opted-in tick", deepWounds, 42, 100, true, 142},
		{"negative flat floors at 0", melee, -80, 50, false, 0},
		{"spell hit", shadow, -80, 100, false, 20},
		{"spell tick", shadow, -80, 100, true, 100},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			target.PseudoStats.BonusPhysicalDamageTaken = test.bonus
			target.PseudoStats.BonusSpellDamageTaken = test.bonus
			result := test.spell.calcDamageInternal(sim, target, test.baseDamage, 1, test.isPeriodic, test.spell.OutcomeAlwaysHit)
			if !WithinToleranceFloat64(test.want, result.Damage, 0.001) {
				t.Fatalf("damage %0.3f, want %0.3f", result.Damage, test.want)
			}
		})
	}
}

func TestBlessingOfSanctuaryIsFlat80(t *testing.T) {
	request := fakeSimRequest()
	request.Raid.Parties[0].Players[0].Buffs = &proto.IndividualBuffs{BlessingOfSanctuary: true}
	sim := setupFakeSimFrom(request)
	fa := sim.Raid.Parties[0].Players[0].(*FakeAgent)

	if got := fa.PseudoStats.BonusPhysicalDamageTaken; got != -80 {
		t.Errorf("BonusPhysicalDamageTaken %0.1f, want -80", got)
	}
	if got := fa.PseudoStats.BonusSpellDamageTaken; got != -80 {
		t.Errorf("BonusSpellDamageTaken %0.1f, want -80", got)
	}
}
