package priest

import (
	"fmt"

	"github.com/wowsims/tbc/sim/common/shared"
	"github.com/wowsims/tbc/sim/core"
)

var ShadowWordPainRankMap = spellData.ShadowWordPain

func (priest *Priest) registerShadowWordPainSpell(rank shared.SpellData) {
	tick := rank.Periodic.(shared.SpellDataPeriodic)

	priest.RegisterSpell(core.SpellConfig{
		SpellID:        rank.SpellID,
		SpellSchool:    core.SpellSchoolShadow,
		DefenseType:    core.DefenseTypeMagic,
		ProcMask:       core.ProcMaskSpellDamage,
		Flags:          core.SpellFlagAPL,
		ClassSpellMask: PriestSpellShadowWordPain,
		Rank:           rank.Rank,
		MaxRange:       rank.MaxRange,

		ManaCost: core.ManaCostOptions{
			FlatCost: rank.Cost,
		},

		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD: rank.GCD,
			},
		},

		DamageMultiplier:         1,
		DamageMultiplierAdditive: 1,
		ThreatMultiplier:         1,

		Dot: tick.DotConfig(core.Aura{Label: fmt.Sprintf("ShadowWordPain-%d", rank.Rank)}),

		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			spell.CalcAndApplyDot(sim, target, spell.OutcomeMagicHitNoHitCounter)
		},

		ExpectedTickDamage: expectedTick(tick),
	})
}
