package warlock

import (
	"github.com/wowsims/tbc/sim/common/shared"
	"github.com/wowsims/tbc/sim/core"
)

var hellfireRank = spellData.Hellfire.BySpellID(27213)
var hellfireTick = hellfireRank.Periodic.(shared.SpellDataPeriodic)

// The channel's own coefficient (27213) is for the burn on the warlock. The enemies take Hellfire Effect.
var hellFireCoeff = spellData.HellfireEffect.BySpellID(27214).Direct.BonusCoefficient()

func (warlock *Warlock) registerHellfire() *core.Spell {
	hellfireActionID := core.ActionID{SpellID: hellfireRank.SpellID}

	manaCost := hellfireRank.Cost
	warlock.Hellfire = warlock.RegisterSpell(core.SpellConfig{
		ActionID:         hellfireActionID,
		SpellSchool:      core.SpellSchoolFire,
		DefenseType:      core.DefenseTypeMagic,
		Flags:            core.SpellFlagChanneled | core.SpellFlagChannelPushback | core.SpellFlagAPL,
		ProcMask:         core.ProcMaskSpellDamage,
		ClassSpellMask:   WarlockSpellHellfire,
		ThreatMultiplier: 1,
		DamageMultiplier: 1,

		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD: hellfireRank.GCD,
			},
		},
		ManaCost: core.ManaCostOptions{FlatCost: manaCost},

		Dot: core.DotConfig{
			Aura: core.Aura{
				Label: "Hellfire",
			},

			IsAOE:                true,
			TickLength:           hellfireTick.TickLength,
			NumberOfTicks:        hellfireTick.NumberOfTicks,
			HasteReducesDuration: true,
			AffectedByCastSpeed:  true,
			BonusCoefficient:     hellFireCoeff,

			OnTick: func(sim *core.Simulation, _ *core.Unit, dot *core.Dot) {
				// Rolled once: the warlock burns exactly what it deals.
				tickDamage := hellfireTick.Damage(sim)

				resultSlice := dot.Spell.CalcPeriodicAoeDamage(sim, tickDamage, dot.Spell.OutcomeTickMagicHitNoHitCounter)
				if resultSlice[0].Damage > warlock.CurrentHealth() {
					dot.Deactivate(sim)
				}

				dot.Spell.DealBatchedPeriodicDamage(sim)
				warlock.RemoveHealth(sim, tickDamage)

			},
		},

		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			spell.AOEDot().Apply(sim)
		},
	})

	return warlock.Hellfire
}
