package priest

import (
	"fmt"

	"github.com/wowsims/tbc/sim/common/shared"
	"github.com/wowsims/tbc/sim/core"
)

var MindFlayRankMap = spellData.MindFlay

func (priest *Priest) registerMindFlaySpell(rank shared.SpellData) {
	tick := rank.Periodic.(shared.SpellDataPeriodic)

	dot := tick.DotConfig(core.Aura{Label: fmt.Sprintf("MindFlay-%d", rank.Rank)})
	dot.AffectedByCastSpeed = true
	dot.HasteReducesDuration = true

	priest.RegisterSpell(core.SpellConfig{
		SpellID:        rank.SpellID,
		SpellSchool:    core.SpellSchoolShadow,
		DefenseType:    core.DefenseTypeMagic,
		ProcMask:       core.ProcMaskSpellDamage,
		Flags:          core.SpellFlagChanneled | core.SpellFlagChannelPushback | core.SpellFlagAPL | core.SpellFlagBinary, // Takes no partial resists (EV-0015).
		ClassSpellMask: PriestSpellMindFlay,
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

		Dot: dot,

		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			result := spell.CalcAndDealOutcome(sim, target, spell.OutcomeMagicHitNoHitCounter)
			if result.Landed() {
				spell.Dot(target).Apply(sim)
			}
		},

		ExpectedTickDamage: expectedTick(tick),
	})
}
