package warlock

import (
	"github.com/wowsims/tbc/sim/common/shared"
	"github.com/wowsims/tbc/sim/core"
)

var siphonLifeRank = spellData.SiphonLife.BySpellID(30911)
var siphonLifeTick = siphonLifeRank.Periodic.(shared.SpellDataPeriodic)
var siphonLifeCoeff = siphonLifeTick.Coef

func (warlock *Warlock) registerSiphonLifeSpell() {
	if !warlock.Talents.SiphonLife {
		return
	}

	actionID := core.ActionID{SpellID: siphonLifeRank.SpellID}
	heal := warlock.RegisterLeechHeal(core.SpellConfig{ActionID: actionID, SpellSchool: core.SpellSchoolShadow})

	dot := siphonLifeTick.DotConfig(core.Aura{
		Label: "SiphonLife",
		Tag:   "Affliction",
	})
	dot.OnTick = func(sim *core.Simulation, target *core.Unit, dot *core.Dot) {
		result := dot.CalcAndDealPeriodicSnapshotDamage(sim, target, dot.OutcomeTick)
		heal(sim, result.Damage*warlock.PseudoStats.SelfHealingMultiplier)
	}

	warlock.SiphonLife = warlock.RegisterSpell(core.SpellConfig{
		ActionID:       actionID,
		SpellSchool:    core.SpellSchoolShadow,
		DefenseType:    core.DefenseTypeMagic,
		ClassSpellMask: WarlockSpellSiphonLife,
		ProcMask:       core.ProcMaskSpellDamage,
		Flags:          core.SpellFlagAPL,
		ManaCost:       core.ManaCostOptions{FlatCost: siphonLifeRank.Cost},
		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD: siphonLifeRank.GCD,
			},
		},
		DamageMultiplier: 1,
		ThreatMultiplier: 1,
		BonusCoefficient: siphonLifeCoeff,
		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			spell.CalcAndApplyDot(sim, target, spell.OutcomeMagicHit)
		},

		Dot: dot,

		ExpectedTickDamage: expectedTickPerSecond(siphonLifeTick),
	})
}
