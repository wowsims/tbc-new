package mage

import (
	"github.com/wowsims/tbc/sim/common/shared"
	"github.com/wowsims/tbc/sim/core"
)

var fireBlastRank = spellData.FireBlast.BySpellID(27079)

func (mage *Mage) registerFireBlastSpell() {

	mage.FireBlast = mage.RegisterSpell(core.SpellConfig{
		SpellID:        fireBlastRank.SpellID,
		SpellSchool:    fireBlastRank.SpellSchool,
		DefenseType:    fireBlastRank.DefenseType,
		ProcMask:       core.ProcMaskSpellDamage,
		Flags:          core.SpellFlagAPL,
		ClassSpellMask: MageSpellFireBlast,

		ManaCost: core.ManaCostOptions{
			FlatCost: fireBlastRank.Cost,
		},
		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD: fireBlastRank.GCD,
			},
			CD: core.Cooldown{
				Timer:    mage.NewTimer(),
				Duration: fireBlastRank.Cooldown,
			},
		},

		DamageMultiplier: 1,
		BonusCoefficient: fireBlastRank.Direct.BonusCoefficient(),
		ThreatMultiplier: 1,

		ApplyEffects: shared.DealDamage(fireBlastRank.Direct),
	})
}
