package warlock

import (
	"github.com/wowsims/tbc/sim/common/shared"
	"github.com/wowsims/tbc/sim/core"
)

var uaRank = spellData.UnstableAffliction.BySpellID(30405)
var uaTick = uaRank.Periodic.(shared.SpellDataPeriodic)
var uaCoeff = uaTick.Coef

func (warlock *Warlock) registerUnstableAffliction() {
	warlock.UnstableAffliction = warlock.RegisterSpell(core.SpellConfig{
		SpellID:        uaRank.SpellID,
		SpellSchool:    uaRank.SpellSchool,
		DefenseType:    uaRank.DefenseType,
		ProcMask:       core.ProcMaskSpellDamage,
		Flags:          core.SpellFlagAPL,
		ClassSpellMask: WarlockSpellUnstableAffliction,

		ManaCost: core.ManaCostOptions{FlatCost: uaRank.Cost},
		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD:      uaRank.GCD,
				CastTime: uaRank.CastTime,
			},
		},

		DamageMultiplierAdditive: 1,
		ThreatMultiplier:         1,
		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			result := spell.CalcAndDealOutcome(sim, target, spell.OutcomeMagicHit)
			if result.Landed() {
				spell.Dot(target).Apply(sim)
			}
		},
		BonusCoefficient: uaCoeff,

		Dot: uaTick.DotConfig(core.Aura{
			Label:    "Unstable Affliction",
			Tag:      "Affliction",
			ActionID: core.ActionID{SpellID: 30108},
		}),

		ExpectedTickDamage: expectedTickPerSecond(uaTick),
	})
}
