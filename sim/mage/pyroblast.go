package mage

import (
	"github.com/wowsims/tbc/sim/common/shared"
	"github.com/wowsims/tbc/sim/core"
)

var pyroblastRank = spellData.Pyroblast.BySpellID(33938)

func (mage *Mage) registerPyroblastSpell() {
	actionID := core.ActionID{SpellID: pyroblastRank.SpellID}

	pyroblastDot := pyroblastRank.Periodic.(shared.SpellDataPeriodic).DotConfig(core.Aura{Label: "PyroblastDoT"})
	pyroblastDot.BonusCoefficient = 0.05000000075

	mage.Pyroblast = mage.RegisterSpell(core.SpellConfig{
		ActionID:       actionID,
		SpellSchool:    core.SpellSchoolFire,
		DefenseType:    core.DefenseTypeMagic,
		ProcMask:       core.ProcMaskSpellDamage,
		Flags:          core.SpellFlagAPL,
		ClassSpellMask: MageSpellPyroblast,
		MissileSpeed:   pyroblastRank.MissileSpeed,

		ManaCost: core.ManaCostOptions{
			FlatCost: pyroblastRank.Cost,
		},
		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD:      pyroblastRank.GCD,
				CastTime: pyroblastRank.CastTime,
			},
		},

		DamageMultiplier: 1,
		BonusCoefficient: pyroblastRank.Direct.BonusCoefficient(),
		ThreatMultiplier: 1,

		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			baseDamage := pyroblastRank.Direct.Damage(sim)
			result := spell.CalcDamage(sim, target, baseDamage, spell.OutcomeMagicHitAndCrit)

			spell.WaitTravelTime(sim, func(s *core.Simulation) {
				spell.DealDamage(sim, result)
				if result.Landed() {
					spell.RelatedDotSpell.Cast(sim, target)
				}
			})
		},
	})

	mage.Pyroblast.RelatedDotSpell = mage.RegisterSpell(core.SpellConfig{
		ActionID:       actionID.WithTag(1),
		SpellSchool:    core.SpellSchoolFire,
		DefenseType:    core.DefenseTypeMagic,
		ProcMask:       core.ProcMaskSpellDamage,
		ClassSpellMask: MageSpellPyroblastDot,
		Flags:          core.SpellFlagNoOnCastComplete | core.SpellFlagPassiveSpell,

		DamageMultiplier: 1,
		ThreatMultiplier: 1,

		Dot: pyroblastDot,

		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			spell.Dot(target).Apply(sim)
		},
	})
}
