package hunter

import (
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/stats"
)

var multiShotRank = spellData.MultiShot.BySpellID(27021)

func (hunter *Hunter) registerMultiShotSpell() {
	hunter.MultiShot = hunter.RegisterRangedSpell(core.SpellConfig{
		SpellID:        multiShotRank.SpellID,
		SpellSchool:    multiShotRank.SpellSchool,
		DefenseType:    multiShotRank.DefenseType,
		ProcMask:       core.ProcMaskRangedSpecial,
		ClassSpellMask: HunterSpellMultiShot,
		Flags:          core.SpellFlagMeleeMetrics | core.SpellFlagAPL,

		MissileSpeed: multiShotRank.MissileSpeed,

		ManaCost: core.ManaCostOptions{
			FlatCost: multiShotRank.Cost,
		},

		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				CastTime: time.Millisecond * 500,
			},
			CD: core.Cooldown{
				Timer:    hunter.NewTimer(),
				Duration: multiShotRank.Cooldown,
			},
		},

		BonusCoefficient: multiShotRank.Direct.BonusCoefficient(),

		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			baseDamage := spell.RangedAttackPower(target)*0.2 +
				hunter.AutoAttacks.Ranged().BaseDamage(sim) +
				hunter.talonOfAlarBonus() +
				multiShotRank.Direct.Damage(sim)

			read := core.StatRead{Stat: stats.RangedAttackPower, PerPoint: 0.2}
			spell.CalcCleaveDamageReading(sim, target, 3, baseDamage, read, spell.OutcomeRangedHitAndCrit)

			spell.WaitTravelTime(sim, func(sim *core.Simulation) {
				spell.DealBatchedAoeDamage(sim)
			})
		},
	})
}
