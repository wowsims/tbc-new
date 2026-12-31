package hunter

import (
	"github.com/wowsims/tbc/sim/core"
)

var raptorStrikeRank = spellData.RaptorStrike.BySpellID(27014)

func (hunter *Hunter) registerRaptorStrikeSpell() {
	hunter.RaptorStrike = hunter.RegisterSpell(core.SpellConfig{
		SpellID:        raptorStrikeRank.SpellID,
		SpellSchool:    raptorStrikeRank.SpellSchool,
		DefenseType:    raptorStrikeRank.DefenseType,
		ClassSpellMask: HunterSpellRaptorStrike,
		ProcMask:       core.ProcMaskMeleeMH,
		Flags:          core.SpellFlagMeleeMetrics | core.SpellFlagNoOnCastComplete,

		MaxRange: core.MaxMeleeRange,

		ManaCost: core.ManaCostOptions{
			FlatCost: raptorStrikeRank.Cost,
		},

		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				NonEmpty: true,
			},
			CD: core.Cooldown{
				Timer:    hunter.NewTimer(),
				Duration: raptorStrikeRank.Cooldown,
			},
		},

		DamageMultiplier: 1,
		ThreatMultiplier: 1,

		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			baseDamage := hunter.MHWeaponDamage(sim, spell.MeleeAttackPower(target)) + raptorStrikeRank.Direct.Damage(sim)
			spell.CalcAndDealDamage(sim, target, baseDamage, spell.OutcomeMeleeSpecialHitAndCrit)
		},
	})

	hunter.RegisterAura(core.Aura{
		Label:    "Raptor Strike",
		ActionID: core.ActionID{SpellID: raptorStrikeRank.SpellID}.WithTag(2),
		Icd:      &hunter.RaptorStrike.CD,
	})
}

// Returns true if the regular melee swing should be used, false otherwise.
func (hunter *Hunter) TryRaptorStrike(sim *core.Simulation, mhSwingSpell *core.Spell) *core.Spell {
	if mhSwingSpell.ActionID.Tag != 1 || !hunter.RaptorStrike.CanCast(sim, hunter.CurrentTarget) {
		return mhSwingSpell
	}

	// The hunter keeps it queued by hand for every swing it is ready at, so each one is a press.
	hunter.RaptorStrike.CountManualCast(hunter.CurrentTarget)
	return hunter.RaptorStrike
}
