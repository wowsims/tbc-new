package mage

import (
	"github.com/wowsims/tbc/sim/core"
)

var frostNovaRank = spellData.FrostNova.BySpellID(27088)

func (mage *Mage) registerFrostNovaSpell() {

	mage.RegisterSpell(core.SpellConfig{
		ActionID:       core.ActionID{SpellID: frostNovaRank.SpellID},
		SpellSchool:    frostNovaRank.SpellSchool,
		DefenseType:    frostNovaRank.DefenseType,
		ProcMask:       core.ProcMaskSpellDamage,
		Flags:          core.SpellFlagAPL | core.SpellFlagBinary,
		ClassSpellMask: MageSpellFrostNova,

		ManaCost: core.ManaCostOptions{
			FlatCost: frostNovaRank.Cost,
		},

		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD: frostNovaRank.GCD,
			},
			CD: core.Cooldown{
				Timer:    mage.NewTimer(),
				Duration: frostNovaRank.Cooldown,
			},
		},

		DamageMultiplier: 1,
		BonusCoefficient: frostNovaRank.Direct.BonusCoefficient(),
		ThreatMultiplier: 1,

		ApplyEffects: func(sim *core.Simulation, _ *core.Unit, spell *core.Spell) {
			baseDamage := frostNovaRank.Direct.Damage(sim)
			spell.CalcAndDealAoeDamage(sim, baseDamage, spell.OutcomeMagicHitAndCrit)
		},
	})
}
