package priest

import (
	"fmt"

	"github.com/wowsims/tbc/sim/common/shared"
	"github.com/wowsims/tbc/sim/core"
)

// Devouring Plague - Undead Racial
// Shadow school DoT, 3 min cooldown, 24s duration

var DevouringPlagueRankMap = spellData.DevouringPlague

func (priest *Priest) registerDevouringPlagueSpell(rank shared.SpellData, cdTimer *core.Timer) {
	tick := rank.Periodic.(shared.SpellDataPeriodic)

	heal := priest.RegisterLeechHeal(core.SpellConfig{SpellID: rank.SpellID, SpellSchool: core.SpellSchoolShadow, Rank: rank.Rank})

	priest.RegisterSpell(core.SpellConfig{
		SpellID:        rank.SpellID,
		SpellSchool:    core.SpellSchoolShadow,
		DefenseType:    core.DefenseTypeMagic,
		ProcMask:       core.ProcMaskSpellDamage,
		Flags:          core.SpellFlagAPL,
		ClassSpellMask: PriestSpellDevouringPlague,
		Rank:           rank.Rank,
		MaxRange:       rank.MaxRange,

		ManaCost: core.ManaCostOptions{
			FlatCost: rank.Cost,
		},

		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD: rank.GCD,
			},
			CD: core.Cooldown{
				Timer:    cdTimer,
				Duration: rank.Cooldown,
			},
		},

		DamageMultiplier:         1,
		DamageMultiplierAdditive: 1,
		ThreatMultiplier:         1,

		Dot: tick.DotConfig(core.Aura{
			Label: fmt.Sprintf("DevouringPlague-%d", rank.Rank),
			OnInit: func(aura *core.Aura, sim *core.Simulation) {
				aura.AttachProcTrigger(core.ProcTrigger{
					Name:               "DevouringPlague-Heal",
					Callback:           core.CallbackOnPeriodicDamageTaken,
					ClassSpellMask:     PriestSpellDevouringPlague,
					RequireDamageDealt: true,
					Handler: func(sim *core.Simulation, spell *core.Spell, result *core.SpellResult) {
						heal(sim, result.Damage)
					},
				})
			},
		}),

		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			result := spell.CalcOutcome(sim, target, spell.OutcomeMagicHit)
			if result.Landed() {
				spell.Dot(target).Apply(sim)
			}
			spell.DealOutcome(sim, result)
		},

		ExpectedTickDamage: expectedTick(tick),
	})
}
