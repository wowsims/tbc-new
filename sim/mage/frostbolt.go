package mage

import (
	"github.com/wowsims/tbc/sim/common/shared"
	"github.com/wowsims/tbc/sim/core"
)

const frostboltCoefficient = 0.81400001049 // Per https://wago.tools/db2/SpellEffect?build=2.5.5.65295&filter%5BSpellID%5D=exact%253A38697 Field: "BonusCoefficient"

func (mage *Mage) frostBoltConfig(config core.SpellConfig) core.SpellConfig {
	return core.SpellConfig{
		ActionID:       config.ActionID,
		SpellSchool:    core.SpellSchoolFrost,
		DefenseType:    core.DefenseTypeMagic,
		ProcMask:       core.ProcMaskSpellDamage,
		Flags:          config.Flags,
		ClassSpellMask: MageSpellFrostbolt,
		MissileSpeed:   frostboltRank.MissileSpeed,

		ManaCost: config.ManaCost,
		Cast:     config.Cast,

		DamageMultiplier: config.DamageMultiplier,
		BonusCoefficient: frostboltRank.Direct.BonusCoefficient(),
		ThreatMultiplier: 1,

		ApplyEffects: config.ApplyEffects,
	}
}

var frostboltRank = spellData.Frostbolt.BySpellID(27072)

func (mage *Mage) registerFrostboltSpell() {
	actionID := core.ActionID{SpellID: frostboltRank.SpellID}

	mage.RegisterSpell(mage.frostBoltConfig(core.SpellConfig{
		ActionID: actionID,
		Flags:    core.SpellFlagAPL | core.SpellFlagBinary,

		ManaCost: core.ManaCostOptions{
			FlatCost: frostboltRank.Cost,
		},
		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD:      frostboltRank.GCD,
				CastTime: frostboltRank.CastTime,
			},
		},

		DamageMultiplier: 1,

		ApplyEffects: shared.DealDamageAfterTravel(frostboltRank.Direct),
	}))
}
