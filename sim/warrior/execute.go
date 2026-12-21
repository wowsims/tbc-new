package warrior

import (
	"github.com/wowsims/tbc/sim/core"
)

var executeRank = spellData.Execute.BySpellID(25236)

func (war *Warrior) registerExecute() {

	var rageMetrics *core.ResourceMetrics

	// The cast makes an attack of its own that always lands and deals no damage, then the damage rolls the table.
	// Both roll the main hand's weapon procs and the equip procs: twice on a landed Execute, once on an avoided one (EV-0036).
	castAttack := war.RegisterSpell(core.SpellConfig{
		ActionID:    core.ActionID{SpellID: executeRank.SpellID, Tag: 1},
		SpellSchool: core.SpellSchoolPhysical,
		DefenseType: core.DefenseTypeMelee,
		ProcMask:    core.ProcMaskMeleeMHSpecial,
		Flags:       core.SpellFlagNoMetrics | core.SpellFlagPassiveSpell | core.SpellFlagHitCountsAsDamage,

		DamageMultiplier: 1,
		ThreatMultiplier: 1,
	})

	spell := war.RegisterSpell(core.SpellConfig{
		ActionID:       core.ActionID{SpellID: executeRank.SpellID},
		SpellSchool:    executeRank.SpellSchool,
		DefenseType:    executeRank.DefenseType,
		ProcMask:       core.ProcMaskMeleeMHSpecial,
		Flags:          core.SpellFlagMeleeMetrics | core.SpellFlagAPL,
		ClassSpellMask: SpellMaskExecute,
		MaxRange:       core.MaxMeleeRange,

		RageCost: core.RageCostOptions{
			Cost:   executeRank.Cost,
			Refund: 0.8,
		},
		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD: executeRank.GCD,
			},
			IgnoreHaste: true,
		},

		DamageMultiplier: 1,
		ThreatMultiplier: 1.25,

		ExtraCastCondition: func(sim *core.Simulation, target *core.Unit) bool {
			return war.StanceMatches(BerserkerStance|BattleStance) && sim.IsExecutePhase20()
		},

		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			extraRage := spell.Unit.CurrentRage()
			maxRage := war.MaximumRage()
			if extraRage > maxRage-spell.Cost.GetCurrentCost() {
				extraRage = maxRage - spell.Cost.GetCurrentCost()
			}
			war.SpendRage(sim, extraRage, rageMetrics)
			rageMetrics.Events--

			castAttack.CalcAndDealOutcome(sim, target, castAttack.OutcomeAlwaysHit)

			baseDamage := 925 + 21*extraRage
			result := spell.CalcAndDealDamage(sim, target, baseDamage, spell.OutcomeMeleeSpecialHitAndCrit)

			if !result.Landed() {
				spell.IssueRefund(sim)
			}
		},
	})

	rageMetrics = spell.Cost.ResourceCostImpl.(*core.RageCost).ResourceMetrics

}
