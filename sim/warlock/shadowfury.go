package warlock

import (
	"github.com/wowsims/tbc/sim/core"
)

var shadowFuryRank = spellData.Shadowfury.BySpellID(30414)
var shadowFuryCoeff = shadowFuryRank.Direct.BonusCoefficient()

func (warlock *Warlock) registerShadowfury() {

	warlock.Shadowfury = warlock.RegisterSpell(core.SpellConfig{
		ActionID:       core.ActionID{SpellID: shadowFuryRank.SpellID},
		SpellSchool:    shadowFuryRank.SpellSchool,
		ProcMask:       core.ProcMaskSpellDamage,
		Flags:          core.SpellFlagAPL,
		ClassSpellMask: WarlockSpellShadowFury,

		ManaCost: core.ManaCostOptions{FlatCost: shadowFuryRank.Cost},
		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD: shadowFuryRank.GCD,
				// Below core's 1s floor, so it has to be named as the floor too - see GCDTime.
				GCDMin:   shadowFuryRank.GCD,
				CastTime: shadowFuryRank.CastTime,
			},
			CD: core.Cooldown{
				Timer:    warlock.NewTimer(),
				Duration: shadowFuryRank.Cooldown,
			},
		},

		DamageMultiplier: 1,
		DefenseType:      shadowFuryRank.DefenseType,
		ThreatMultiplier: 1,
		BonusCoefficient: shadowFuryCoeff,

		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			spell.CalcAndDealAoeDamage(sim, shadowFuryRank.Direct.Damage(sim), spell.OutcomeMagicHitAndCrit)
		},
	})
}
