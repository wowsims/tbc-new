package warlock

import (
	"github.com/wowsims/tbc/sim/core"
)

func (warlock *Warlock) registerLifeTap() {
	actionID := core.ActionID{SpellID: 27222}
	manaMetrics := warlock.NewManaMetrics(actionID)
	healthCost := 582.0
	baseRestore := healthCost * spellData.ImprovedLifeTap.MultiplierAt(warlock.Talents.ImprovedLifeTap)

	petRestore := 0.3333 * float64(warlock.Talents.ManaFeed)
	var petManaMetrics []*core.ResourceMetrics
	if warlock.Talents.ManaFeed > 0 && warlock.ActivePet != nil {
		petManaMetrics = append(petManaMetrics, warlock.ActivePet.NewManaMetrics(actionID))
	}

	warlock.RegisterSpell(core.SpellConfig{
		ActionID:       actionID,
		SpellSchool:    core.SpellSchoolShadow,
		DefenseType:    core.DefenseTypeMagic,
		ProcMask:       core.ProcMaskSpellDamage,
		Flags:          core.SpellFlagAPL,
		ClassSpellMask: WarlockSpellLifeTap,

		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD: core.GCDDefault,
			},
		},

		ThreatMultiplier: 1,

		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			// Life tap adds 0.8*sp to mana restore
			restore := baseRestore + (warlock.GetSpellDamageValue(spell, nil) * 0.8)
			warlock.SpendHealth(sim, healthCost, spell.HealthMetrics(&warlock.Unit))
			warlock.AddMana(sim, restore, manaMetrics)

			if warlock.Talents.ManaFeed > 0 && warlock.ActivePet != nil {
				for _, pet := range warlock.Pets {
					if pet == &warlock.ActivePet.Pet {
						pet.AddMana(sim, restore*petRestore, petManaMetrics[0])
					}
				}
			}
		},
	})
}
