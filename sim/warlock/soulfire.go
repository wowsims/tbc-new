package warlock

import (
	"github.com/wowsims/tbc/sim/common/shared"
	"github.com/wowsims/tbc/sim/core"
)

var soulfireRank = spellData.SoulFire.BySpellID(30545)
var soulfireCoeff = soulfireRank.Direct.BonusCoefficient()

func (warlock *Warlock) registerSoulfire() {
	warlock.Soulfire = warlock.RegisterSpell(core.SpellConfig{
		SpellID:        soulfireRank.SpellID,
		SpellSchool:    soulfireRank.SpellSchool,
		ProcMask:       core.ProcMaskSpellDamage,
		Flags:          core.SpellFlagAPL,
		ClassSpellMask: WarlockSpellSoulFire,
		MissileSpeed:   soulfireRank.MissileSpeed,

		ManaCost: core.ManaCostOptions{FlatCost: soulfireRank.Cost},

		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD:      soulfireRank.GCD,
				CastTime: soulfireRank.CastTime,
			},
			CD: core.Cooldown{
				Timer:    warlock.NewTimer(),
				Duration: soulfireRank.Cooldown,
			},
		},

		DamageMultiplier: 1,
		DefenseType:      soulfireRank.DefenseType,
		ThreatMultiplier: 1,
		BonusCoefficient: soulfireCoeff,

		ApplyEffects: shared.DealDamageAfterTravel(soulfireRank.Direct),
	})

}
