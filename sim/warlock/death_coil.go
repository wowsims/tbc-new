package warlock

import (
	"github.com/wowsims/tbc/sim/core"
)

var deathCoilRank = spellData.DeathCoil.BySpellID(27223)

func (warlock *Warlock) registerDeathCoil() {
	// The damage effect is a health leech of amplitude 1: the warlock heals for all the damage dealt.
	heal := warlock.RegisterLeechHeal(core.SpellConfig{SpellID: deathCoilRank.SpellID, SpellSchool: deathCoilRank.SpellSchool})

	warlock.RegisterSpell(core.SpellConfig{
		SpellID:        deathCoilRank.SpellID,
		SpellSchool:    deathCoilRank.SpellSchool,
		DefenseType:    deathCoilRank.DefenseType,
		ProcMask:       core.ProcMaskSpellDamage,
		Flags:          core.SpellFlagAPL | core.SpellFlagBinary, // Takes no partial resists (EV-0015).
		ClassSpellMask: WarlockSpellDeathCoil,
		MissileSpeed:   deathCoilRank.MissileSpeed,
		MaxRange:       deathCoilRank.MaxRange,

		ManaCost: core.ManaCostOptions{FlatCost: deathCoilRank.Cost},
		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD: deathCoilRank.GCD,
			},
			CD: core.Cooldown{
				Timer:    warlock.NewTimer(),
				Duration: deathCoilRank.Cooldown,
			},
		},

		DamageMultiplier: 1,
		ThreatMultiplier: 1,
		BonusCoefficient: 0.214,

		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			result := spell.CalcAndDealDamage(sim, target, 526, spell.OutcomeMagicHit)
			heal(sim, result.Damage*warlock.PseudoStats.SelfHealingMultiplier)
		},
	})
}
