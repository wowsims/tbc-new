package druid

import (
	"github.com/wowsims/tbc/sim/common/shared"
	"github.com/wowsims/tbc/sim/core"
)

var StarfireRankMap = spellData.Starfire.Ranks(6, 8)

func (druid *Druid) registerStarfireSpell(rankConfig shared.SpellData) {
	spell := druid.RegisterSpell(Humanoid|Moonkin, core.SpellConfig{
		SpellID:        rankConfig.SpellID,
		SpellSchool:    core.SpellSchoolArcane,
		DefenseType:    core.DefenseTypeMagic,
		ProcMask:       core.ProcMaskSpellDamage,
		ClassSpellMask: DruidSpellStarfire,
		Flags:          core.SpellFlagAPL,
		Rank:           rankConfig.Rank,
		MaxRange:       rankConfig.MaxRange,

		ManaCost: core.ManaCostOptions{
			FlatCost: rankConfig.Cost,
		},

		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD:      rankConfig.GCD,
				CastTime: rankConfig.CastTime,
			},
		},

		BonusCoefficient: rankConfig.Direct.BonusCoefficient(),
		DamageMultiplier: 1,
		ThreatMultiplier: 1,

		ApplyEffects: shared.DealDamage(rankConfig.Direct),
	})

	druid.Starfire = append(druid.Starfire, spell)
}
