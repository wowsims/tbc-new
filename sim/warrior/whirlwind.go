package warrior

import (
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/stats"
)

func (war *Warrior) registerWhirlwind() {
	actionID := core.ActionID{SpellID: 1680}

	whirlwindOH := war.RegisterSpell(core.SpellConfig{
		ActionID:       actionID.WithTag(2),
		SpellSchool:    core.SpellSchoolPhysical,
		DefenseType:    core.DefenseTypeMelee,
		ProcMask:       core.ProcMaskMeleeOHSpecial,
		ClassSpellMask: SpellMaskWhirlwindOh,
		Flags:          core.SpellFlagMeleeMetrics | core.SpellFlagPassiveSpell | core.SpellFlagNoOnCastComplete | core.SpellFlagProc, // 44949 lacks Not a Proc.

		DamageMultiplier: 1,
		ThreatMultiplier: 1.25,

		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			baseDamage := war.OHNormalizedWeaponDamage(sim, spell.MeleeAttackPower(target))
			read := core.StatRead{Stat: stats.AttackPower, PerPoint: war.OHNormalizedWeaponDamagePerAttackPower()}
			spell.CalcCleaveDamageReading(sim, target, 4, baseDamage, read, spell.OutcomeMeleeWeaponSpecialHitAndCrit)
			spell.DealBatchedAoeDamage(sim)
		},
	})

	war.RegisterSpell(core.SpellConfig{
		ActionID:       actionID.WithTag(1),
		SpellSchool:    core.SpellSchoolPhysical,
		DefenseType:    core.DefenseTypeMelee,
		ProcMask:       core.ProcMaskMeleeMHSpecial,
		ClassSpellMask: SpellMaskWhirlwind,
		Flags:          core.SpellFlagMeleeMetrics | core.SpellFlagAPL,

		RageCost: core.RageCostOptions{
			Cost: 25,
		},
		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD: core.GCDDefault,
			},
			CD: core.Cooldown{
				Timer:    war.NewTimer(),
				Duration: time.Second * 10,
			},
			IgnoreHaste: true,
		},

		DamageMultiplier: 1,
		ThreatMultiplier: 1.25,

		ExtraCastCondition: func(sim *core.Simulation, target *core.Unit) bool {
			return war.StanceMatches(BerserkerStance)
		},

		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			baseDamage := war.MHNormalizedWeaponDamage(sim, spell.MeleeAttackPower(target))
			read := core.StatRead{Stat: stats.AttackPower, PerPoint: war.MHNormalizedWeaponDamagePerAttackPower()}
			results := spell.CalcCleaveDamageReading(sim, target, 4, baseDamage, read, spell.OutcomeMeleeWeaponSpecialHitAndCrit)
			war.CastNormalizedSweepingStrikesAttack(results, sim)
			spell.DealBatchedAoeDamage(sim)

			if war.HasOHWeapon() {
				whirlwindOH.Cast(sim, target)
			}
		},
	})
}
