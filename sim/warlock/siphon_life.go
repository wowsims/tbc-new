package warlock

import (
	"time"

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
	healthMetrics := warlock.NewHealthMetrics(actionID)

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
			result := spell.CalcOutcome(sim, target, spell.OutcomeMagicHit)

			if result.Landed() {
				spell.Dot(target).Apply(sim)
			}
			spell.DealOutcome(sim, result)
		},

		Dot: core.DotConfig{
			Aura: core.Aura{
				Label: "SiphonLife",
				Tag:   "Affliction",
			},
			NumberOfTicks:    siphonLifeTick.NumberOfTicks,
			TickLength:       siphonLifeTick.TickLength,
			BonusCoefficient: siphonLifeCoeff,

			OnSnapshot: func(sim *core.Simulation, target *core.Unit, dot *core.Dot) {
				dot.Snapshot(target, siphonLifeTick.Tick)
			},
			OnTick: func(sim *core.Simulation, target *core.Unit, dot *core.Dot) {
				result := dot.CalcAndDealPeriodicSnapshotDamage(sim, target, dot.OutcomeTick)

				// TODO: Heal the tick's damage, scaled by the warlock's healing-taken modifiers, as the game
				// does (EV-0012). BonusHealingTaken is flat bonus healing, 0 by default, so this heals 0.
				healthToRegain := result.Damage * (1 * warlock.PseudoStats.BonusHealingTaken)
				warlock.GainHealth(sim, healthToRegain, healthMetrics)
				dot.Spell.ApplyAOEThreat(healthToRegain * 0.5)
			},
		},

		ExpectedTickDamage: func(sim *core.Simulation, target *core.Unit, spell *core.Spell, useSnapshot bool) *core.SpellResult {
			dot := spell.Dot(target)
			if useSnapshot {
				result := dot.CalcSnapshotDamage(sim, target, dot.OutcomeTick)
				result.Damage /= dot.TickPeriod().Seconds()
				return result
			} else {
				result := spell.CalcPeriodicDamage(sim, target, siphonLifeTick.Tick, spell.OutcomeExpectedMagicHit)
				result.Damage /= dot.CalcTickPeriod().Round(time.Millisecond).Seconds()
				return result
			}
		},
	})
}
