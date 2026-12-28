package shared

import "github.com/wowsims/tbc/sim/core"

// The effects of a cast that deals one roll of the damage on the magic hit table.
func DealDamage(damage SpellDataValue) core.ApplySpellResults {
	return func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
		spell.CalcAndDealDamage(sim, target, damage.Damage(sim), spell.OutcomeMagicHitAndCrit)
	}
}

// The same for a missile: rolled at the cast, dealt when it lands.
func DealDamageAfterTravel(damage SpellDataValue) core.ApplySpellResults {
	return func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
		spell.DealDamageAfterTravel(sim, spell.CalcDamage(sim, target, damage.Damage(sim), spell.OutcomeMagicHitAndCrit))
	}
}

// The same on every enemy in the area, one roll for all of them.
func DealAreaDamage(damage SpellDataValue) core.ApplySpellResults {
	return func(sim *core.Simulation, _ *core.Unit, spell *core.Spell) {
		spell.CalcAndDealAoeDamage(sim, damage.Damage(sim), spell.OutcomeMagicHitAndCrit)
	}
}

// A dot that snapshots the row's tick where it lands and deals that on each tick.
func (v SpellDataPeriodic) DotConfig(aura core.Aura) core.DotConfig {
	return core.DotConfig{
		Aura:             aura,
		NumberOfTicks:    v.NumberOfTicks,
		TickLength:       v.TickLength,
		BonusCoefficient: v.Coef,
		OnSnapshot: func(_ *core.Simulation, target *core.Unit, dot *core.Dot) {
			dot.Snapshot(target, v.Tick)
		},
		OnTick: core.DealSnapshotTick,
	}
}
