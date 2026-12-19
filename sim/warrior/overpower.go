package warrior

import (
	"time"

	"github.com/wowsims/tbc/sim/core"
)

var overpowerRank = spellData.Overpower.BySpellID(11585)
var overpowerBaseDamage, _ = overpowerRank.Direct.Range()

func (war *Warrior) registerOverpower() {
	actionID := core.ActionID{SpellID: overpowerRank.SpellID}

	// Overpower needs combo points on its target in the game files: they lie on the last target that dodged. The aura shows them
	// only on the current target, as rotations change stance for it.
	var dodged *core.Unit
	aura := war.RegisterAura(core.Aura{
		ActionID: actionID,
		Label:    "Overpower Aura",
		Duration: time.Second * 5,
	})

	war.MakeProcTriggerAura(core.ProcTrigger{
		Name:               "Overpower - Trigger",
		CanProcFromProcs:   true, // As before: no log shows whether a dodged off-hand Whirlwind opens Overpower.
		TriggerImmediately: true,
		Outcome:            core.OutcomeDodge,
		Callback:           core.CallbackOnSpellHitDealt,
		Handler: func(sim *core.Simulation, spell *core.Spell, result *core.SpellResult) {
			dodged = result.Target
			if dodged == war.CurrentTarget {
				aura.Activate(sim)
			} else {
				aura.Deactivate(sim)
			}
		},
	})

	war.RegisterSpell(core.SpellConfig{
		ActionID:       actionID,
		SpellSchool:    core.SpellSchoolPhysical,
		DefenseType:    core.DefenseTypeMelee,
		ProcMask:       core.ProcMaskMeleeMHSpecial,
		Flags:          core.SpellFlagMeleeMetrics | core.SpellFlagAPL | core.SpellFlagNoActiveDefense,
		ClassSpellMask: SpellMaskOverpower,
		MaxRange:       core.MaxMeleeRange,

		RageCost: core.RageCostOptions{
			Cost:   overpowerRank.Cost,
			Refund: 0.8,
		},
		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD: overpowerRank.GCD,
			},
			CD: core.Cooldown{
				Timer:    war.NewTimer(),
				Duration: overpowerRank.Cooldown,
			},
			IgnoreHaste: true,
		},

		DamageMultiplier: 1,
		ThreatMultiplier: 0.75,

		ExtraCastCondition: func(sim *core.Simulation, target *core.Unit) bool {
			return aura.IsActive() && target == dodged && war.StanceMatches(BattleStance)
		},

		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			baseDamage := overpowerBaseDamage + spell.Unit.MHNormalizedWeaponDamage(sim, spell.MeleeAttackPower(target))
			result := spell.CalcAndDealDamage(sim, target, baseDamage, spell.OutcomeMeleeWeaponSpecialHitAndCrit)
			aura.Deactivate(sim)

			if !result.Landed() {
				spell.IssueRefund(sim)
			}
		},
	})
}
