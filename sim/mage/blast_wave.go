package mage

import (
	"github.com/wowsims/tbc/sim/common/shared"
	"github.com/wowsims/tbc/sim/core"
)

const blastWaveCoefficient = 0.1930000037

var blastWaveRank = spellData.BlastWave.BySpellID(33933)

func (mage *Mage) registerBlastWaveSpell() {
	if !mage.Talents.BlastWave {
		return
	}

	mage.RegisterSpell(core.SpellConfig{
		SpellID:        blastWaveRank.SpellID,
		Flags:          core.SpellFlagAPL,
		SpellSchool:    blastWaveRank.SpellSchool,
		DefenseType:    blastWaveRank.DefenseType,
		ProcMask:       core.ProcMaskSpellDamage,
		ClassSpellMask: MageSpellBlastWave,

		BonusCoefficient: blastWaveRank.Direct.BonusCoefficient(),
		DamageMultiplier: 1,
		ThreatMultiplier: 1,

		ManaCost: core.ManaCostOptions{
			FlatCost: blastWaveRank.Cost,
		},

		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD: blastWaveRank.GCD,
			},
			CD: core.Cooldown{
				Timer:    mage.NewTimer(),
				Duration: blastWaveRank.Cooldown,
			},
		},

		ApplyEffects: shared.DealAreaDamage(blastWaveRank.Direct),
	})
}
