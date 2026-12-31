package priest

import (
	"github.com/wowsims/tbc/sim/common/shared"
	"github.com/wowsims/tbc/sim/core"
)

var SmiteRankMap = spellData.Smite

func (priest *Priest) registerSmiteSpell(rank shared.SpellData) {
	priest.RegisterSpell(core.SpellConfig{
		SpellID:        rank.SpellID,
		SpellSchool:    core.SpellSchoolHoly,
		DefenseType:    core.DefenseTypeMagic,
		ProcMask:       core.ProcMaskSpellDamage,
		Flags:          core.SpellFlagAPL,
		ClassSpellMask: PriestSpellSmite,
		Rank:           rank.Rank,
		MaxRange:       rank.MaxRange,
		ManaCost: core.ManaCostOptions{
			FlatCost: rank.Cost,
		},
		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD:      rank.GCD,
				CastTime: rank.CastTime,
			},
		},

		DamageMultiplier: 1,
		BonusCoefficient: rank.Direct.BonusCoefficient(),
		ThreatMultiplier: 1,

		ApplyEffects: shared.DealDamage(rank.Direct),
	})
}
