package rogue

import (
	"github.com/wowsims/tbc/sim/core"
)

var backstabRank = spellData.Backstab.BySpellID(26863)

func (rogue *Rogue) registerBackstabSpell() {
	baseDamage, _ := backstabRank.Direct.Range()
	weaponDamage := 1.5

	rogue.Backstab = rogue.RegisterSpell(core.SpellConfig{
		SpellID:        backstabRank.SpellID,
		SpellSchool:    backstabRank.SpellSchool,
		DefenseType:    backstabRank.DefenseType,
		ProcMask:       core.ProcMaskMeleeMHSpecial,
		Flags:          core.SpellFlagMeleeMetrics | SpellFlagBuilder | core.SpellFlagAPL,
		ClassSpellMask: RogueSpellBackstab,

		EnergyCost: core.EnergyCostOptions{
			Cost:   backstabRank.Cost,
			Refund: 0.8,
		},
		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD: backstabRank.GCD,
			},
			IgnoreHaste: true,
		},
		ExtraCastCondition: func(sim *core.Simulation, target *core.Unit) bool {
			return !rogue.PseudoStats.InFrontOfTarget && rogue.HasDagger(core.MainHand)
		},

		DamageMultiplier:         weaponDamage,
		DamageMultiplierAdditive: 1,
		ThreatMultiplier:         1,

		BonusCoefficient: backstabRank.Direct.BonusCoefficient(),

		ApplyEffects: rogue.weaponStrike(baseDamage),
	})
}
