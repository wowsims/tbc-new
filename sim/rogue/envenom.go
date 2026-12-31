package rogue

import (
	"time"

	"github.com/wowsims/tbc/sim/core"
)

func (rogue *Rogue) registerEnvenom() {
	apScalingPerComboPoint := 0.03

	config := core.SpellConfig{
		SpellID:        32645,
		SpellSchool:    core.SpellSchoolNature,
		DefenseType:    core.DefenseTypeMelee,
		ProcMask:       core.ProcMaskMeleeMHSpecial, // not core.ProcMaskSpellDamage
		Flags:          core.SpellFlagMeleeMetrics | SpellFlagFinisher | core.SpellFlagAPL,
		ClassSpellMask: RogueSpellEnvenom,

		EnergyCost: rogue.finisherCost(35),
		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD: time.Second,
			},
			IgnoreHaste: true,
		},

		DamageMultiplier:         1,
		DamageMultiplierAdditive: 1,
		ThreatMultiplier:         1,

		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			rogue.BreakStealth(sim)
			comboPoints := rogue.ComboPoints()
			dp := rogue.DeadlyPoison.Dot(target)
			consumed := min(dp.GetStacks(), comboPoints)

			baseDamage := (180.0+rogue.DeathmantleBonus)*float64(consumed) +
				apScalingPerComboPoint*float64(consumed)*spell.MeleeAttackPower(target)

			result := spell.CalcDamage(sim, target, baseDamage, spell.OutcomeMeleeSpecialHitAndCrit)

			if result.Landed() {
				rogue.ApplyFinisher(sim, spell)
				if newStacks := dp.GetStacks() - comboPoints; newStacks > 0 {
					dp.SetStacks(sim, newStacks)
				} else {
					dp.Deactivate(sim)
				}
			} else {
				spell.IssueRefund(sim)
			}

			spell.DealDamage(sim, result)
		},
	}
	rogue.finisher(&config)
	config.ExtraCastCondition = func(sim *core.Simulation, target *core.Unit) bool {
		// Needs Deadly Poison on the target (SpellAuraRestrictions TargetAuraState 16).
		return rogue.ComboPoints() > 0 && rogue.DeadlyPoison != nil && rogue.DeadlyPoison.Dot(target).IsActive()
	}
	rogue.Envenom = rogue.RegisterSpell(config)
}
