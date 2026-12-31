package mage

import (
	"github.com/wowsims/tbc/sim/common/shared"
	"github.com/wowsims/tbc/sim/core"
)

var fireballRank = spellData.Fireball.BySpellID(27070)

func (mage *Mage) registerFireballSpell() {
	fireballTick := fireballRank.Periodic.(shared.SpellDataPeriodic)

	mage.RegisterSpell(core.SpellConfig{
		SpellID:        fireballRank.SpellID,
		SpellSchool:    fireballRank.SpellSchool,
		DefenseType:    fireballRank.DefenseType,
		ProcMask:       core.ProcMaskSpellDamage,
		Flags:          core.SpellFlagAPL,
		ClassSpellMask: MageSpellFireball,
		MissileSpeed:   fireballRank.MissileSpeed,

		ManaCost: core.ManaCostOptions{
			FlatCost: fireballRank.Cost,
		},

		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD:      fireballRank.GCD,
				CastTime: fireballRank.CastTime,
			},
		},

		Dot: fireballTick.DotConfig(core.Aura{Label: "FireballDoT"}),

		DamageMultiplier: 1,
		BonusCoefficient: fireballRank.Direct.BonusCoefficient(),
		ThreatMultiplier: 1,

		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			baseDamage := fireballRank.Direct.Damage(sim)
			result := spell.CalcDamage(sim, target, baseDamage, spell.OutcomeMagicHitAndCrit)

			spell.WaitTravelTime(sim, func(s *core.Simulation) {
				spell.DealDamage(sim, result)
				if result.Landed() {
					spell.Dot(target).Apply(sim)
				}
			})

		},
	})
}
