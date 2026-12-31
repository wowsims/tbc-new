package rogue

import (
	"github.com/wowsims/tbc/sim/core"
)

var ambushRank = spellData.Ambush.BySpellID(27441)

func (rogue *Rogue) registerAmbushSpell() {
	baseDamage, _ := ambushRank.Direct.Range()
	weaponDamage := 2.75

	rogue.Ambush = rogue.RegisterSpell(core.SpellConfig{
		SpellID:        ambushRank.SpellID,
		SpellSchool:    ambushRank.SpellSchool,
		DefenseType:    ambushRank.DefenseType,
		ProcMask:       core.ProcMaskMeleeMHSpecial,
		Flags:          core.SpellFlagMeleeMetrics | SpellFlagBuilder | core.SpellFlagAPL | core.SpellFlagNoActiveDefense,
		ClassSpellMask: RogueSpellAmbush,
		MaxRange:       core.MaxMeleeRange,

		EnergyCost: core.EnergyCostOptions{
			Cost:   ambushRank.Cost,
			Refund: 0.8,
		},
		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD: ambushRank.GCD,
			},
			IgnoreHaste: true,
		},
		ExtraCastCondition: func(sim *core.Simulation, target *core.Unit) bool {
			return !rogue.PseudoStats.InFrontOfTarget && rogue.IsStealthed()
		},

		DamageMultiplier:         weaponDamage,
		DamageMultiplierAdditive: 1,
		ThreatMultiplier:         1,

		BonusCoefficient: ambushRank.Direct.BonusCoefficient(),

		ApplyEffects: rogue.weaponStrike(baseDamage),
	})
}
