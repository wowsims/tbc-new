package rogue

import (
	"github.com/wowsims/tbc/sim/core"
)

var eviscerateRank = spellData.Eviscerate.BySpellID(26865)

func (rogue *Rogue) registerEviscerate() {
	flatDamage, flatDamageMax := eviscerateRank.Direct.Range()
	damageVariance := flatDamageMax - flatDamage

	config := core.SpellConfig{
		SpellID:        eviscerateRank.SpellID,
		SpellSchool:    eviscerateRank.SpellSchool,
		DefenseType:    eviscerateRank.DefenseType,
		ProcMask:       core.ProcMaskMeleeMHSpecial,
		Flags:          core.SpellFlagMeleeMetrics | SpellFlagFinisher | core.SpellFlagAPL,
		ClassSpellMask: RogueSpellEviscerate,

		EnergyCost: rogue.finisherCost(eviscerateRank.Cost),
		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD: eviscerateRank.GCD,
			},
			IgnoreHaste: true,
		},

		DamageMultiplier:         1,
		DamageMultiplierAdditive: 1,
		ThreatMultiplier:         1,

		BonusCoefficient: eviscerateRank.Direct.BonusCoefficient(),

		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			rogue.BreakStealth(sim)

			comboPoints := float64(rogue.ComboPoints())
			flatBaseDamage := flatDamage + (185.0+rogue.DeathmantleBonus)*comboPoints

			baseDamage := sim.Roll(flatBaseDamage, flatBaseDamage+damageVariance) + 0.03*float64(comboPoints)*spell.MeleeAttackPower(target)

			result := spell.CalcDamage(sim, target, baseDamage, spell.OutcomeMeleeSpecialHitAndCrit)

			if result.Landed() {
				rogue.ApplyFinisher(sim, spell)
			} else {
				spell.IssueRefund(sim)
			}

			spell.DealDamage(sim, result)
		},
	}
	rogue.finisher(&config)
	rogue.Eviscerate = rogue.RegisterSpell(config)
}
