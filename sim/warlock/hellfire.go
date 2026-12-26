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
				tickDamage := hellfireTick.Damage(sim)

				// In logs the burn gains the channel's share of spell damage and never crits.
				burn := tickDamage + hellfireTick.Coef*warlock.GetSpellDamageValue(dot.Spell, nil)
				burn *= dot.Spell.AttackerDamageMultiplier(warlock.AttackTables[warlock.UnitIndex], true)

				dot.Spell.CalcPeriodicAoeDamage(sim, tickDamage, dot.Spell.OutcomeTickMagicHitNoHitCounter)
				if burn > warlock.CurrentHealth() {
					dot.Deactivate(sim)
				}

				dot.Spell.DealBatchedPeriodicDamage(sim)
				warlock.SpendHealth(sim, burn, dot.Spell.HealthMetrics(&warlock.Unit))
			},
		},

		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			spell.AOEDot().Apply(sim)
		},
	})

	return warlock.Hellfire
}
