package rogue

import (
	"github.com/wowsims/tbc/sim/core"
)

var sinisterStrikeRank = spellData.SinisterStrike.BySpellID(26862)

func (rogue *Rogue) registerSinisterStrikeSpell() {
	baseDamage, _ := sinisterStrikeRank.Direct.Range()

	rogue.SinisterStrike = rogue.RegisterSpell(core.SpellConfig{
		SpellID:        sinisterStrikeRank.SpellID,
		SpellSchool:    sinisterStrikeRank.SpellSchool,
		DefenseType:    sinisterStrikeRank.DefenseType,
		ProcMask:       core.ProcMaskMeleeMHSpecial,
		Flags:          core.SpellFlagMeleeMetrics | SpellFlagBuilder | core.SpellFlagAPL,
		ClassSpellMask: RogueSpellSinisterStrike,

		EnergyCost: core.EnergyCostOptions{
			Cost:   sinisterStrikeRank.Cost,
			Refund: 0.8,
		},
		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD: sinisterStrikeRank.GCD,
			},
			IgnoreHaste: true,
		},

		DamageMultiplier:         1,
		DamageMultiplierAdditive: 1,
		ThreatMultiplier:         1,

		BonusCoefficient: sinisterStrikeRank.Direct.BonusCoefficient(),

		ApplyEffects: rogue.weaponStrike(baseDamage),
	})
}
