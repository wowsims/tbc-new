package shaman

import (
	"math"
	"time"

	"github.com/wowsims/tbc/sim/core"
)

func searingTickCount(offset float64) int32 {
	return int32(math.Ceil(24*(1.0+offset))) - 1
}

func (shaman *Shaman) newFireTotemSpellConfig(flatCost int32, spellID int32, spellMask int64) core.SpellConfig {
	config := shaman.newTotemSpellConfig(flatCost, spellID, spellMask, time.Second)
	config.SpellSchool = core.SpellSchoolFire
	config.ProcMask = core.ProcMaskEmpty
	config.Flags |= core.SpellFlagTicksAreProcs | SpellFlagShamanSpell
	config.DamageMultiplier = 1
	return config
}

func (shaman *Shaman) registerSearingTotemSpell() {
	config := shaman.newFireTotemSpellConfig(205, 25530, SpellMaskSearingTotem)
	config.MissileSpeed = 19
	config.Dot = core.DotConfig{
		Aura: core.Aura{
			Label: "Searing Totem",
		},
		NumberOfTicks: searingTickCount(0),
		// Derived from analysing 100 logs - 1200+ events
		// | Min ms | Avg ms | Median ms | Max ms | Total Delays |
		// | 2001.0 | 2435.6 | 2430.0    | 2954.0 | 1223         |
		TickLength:       time.Millisecond * (2400 + 30),
		BonusCoefficient: 0.16699999571,
		OnTick: func(sim *core.Simulation, target *core.Unit, dot *core.Dot) {
			baseDamage := shaman.CalcAndRollDamageRange(sim, 50, 66)
			result := dot.Spell.CalcPeriodicDamage(sim, target, baseDamage, dot.Spell.OutcomeTickMagicHitAndCrit)
			dot.Spell.WaitTravelTime(sim, func(_ *core.Simulation) {
				dot.Spell.DealPeriodicDamage(sim, result)
			})
		},
	}

	config.ApplyEffects = func(sim *core.Simulation, _ *core.Unit, spell *core.Spell) {
		shaman.cancelFireTotems(sim)

		if sim.CurrentTime < 0 {
			dropTime := sim.CurrentTime
			shaman.SearingReplaced = false
			sim.RunAt(0, core.ActionPriorityGCD, func(sim *core.Simulation) {
				if shaman.SearingReplaced {
					return
				}
				spell.Dot(sim.Encounter.ActiveTargetUnits[0]).BaseTickCount = searingTickCount(dropTime.Minutes())
				spell.Dot(sim.Encounter.ActiveTargetUnits[0]).Apply(sim)
			})
		} else {
			spell.Dot(sim.Encounter.ActiveTargetUnits[0]).BaseTickCount = searingTickCount(0)
			spell.Dot(sim.Encounter.ActiveTargetUnits[0]).Apply(sim)
		}
		duration := time.Second * 60
		shaman.TotemExpirations[FireTotem] = sim.CurrentTime + duration
	}
	shaman.SearingTotem = shaman.RegisterSpell(config)
}

func (shaman *Shaman) registerMagmaTotemSpell() {
	config := shaman.newFireTotemSpellConfig(800, 25550, SpellMaskMagmaTotem)
	config.Dot = core.DotConfig{
		IsAOE: true,
		Aura: core.Aura{
			Label: "Magma Totem",
		},
		NumberOfTicks:    10,
		TickLength:       time.Second * 2,
		BonusCoefficient: 0.06700000167,

		OnTick: func(sim *core.Simulation, _ *core.Unit, dot *core.Dot) {
			baseDamage := 97.0
			dot.Spell.CalcPeriodicAoeDamage(sim, baseDamage, dot.Spell.OutcomeTickMagicHitAndCrit)
			dot.Spell.DealBatchedPeriodicDamage(sim)
		},
	}

	config.ApplyEffects = func(sim *core.Simulation, _ *core.Unit, spell *core.Spell) {
		shaman.cancelFireTotems(sim)
		spell.AOEDot().Apply(sim)

		duration := time.Second * 20
		shaman.TotemExpirations[FireTotem] = sim.CurrentTime + duration
	}
	shaman.MagmaTotem = shaman.RegisterSpell(config)
}

func (shaman *Shaman) registerFireNovaTotemSpell() {
	shaman.FireNovaTotemPA = &core.PendingAction{}
	duration := time.Duration(4-shaman.Talents.ImprovedFireTotems) * time.Second

	config := shaman.newFireTotemSpellConfig(765, 25537, SpellMaskFireNovaTotem)
	config.Cast.CD = core.Cooldown{
		Timer:    shaman.NewTimer(),
		Duration: time.Second * 15,
	}
	config.BonusCoefficient = 0.21400000155

	config.ApplyEffects = func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
		shaman.cancelFireTotems(sim)

		baseDamage := shaman.CalcAndRollDamageRange(sim, 654, 730)
		spell.CalcAoeDamage(sim, baseDamage, spell.OutcomeMagicHitAndCrit)

		shaman.FireNovaTotemPA.OnAction = func(sim *core.Simulation) {
			spell.DealBatchedAoeDamage(sim)
		}
		shaman.FireNovaTotemPA.NextActionAt = sim.CurrentTime + duration
		sim.AddPendingAction(shaman.FireNovaTotemPA)

		shaman.TotemExpirations[FireTotem] = sim.CurrentTime + duration
	}
	shaman.RegisterSpell(config)
}

func (shaman *Shaman) cancelFireTotems(sim *core.Simulation) {
	shaman.MagmaTotem.AOEDot().Deactivate(sim)
	shaman.FireNovaTotemPA.Cancel(sim)
	searingTotemDot := shaman.SearingTotem.Dot(shaman.CurrentTarget)
	if searingTotemDot != nil {
		searingTotemDot.Deactivate(sim)
	}
	shaman.SearingReplaced = true
	if shaman.TotemOfWrath != nil {
		shaman.TotemOfWrath.RelatedSelfBuff.Deactivate(sim)
	}
	if shaman.FireElementalTotem != nil {
		shaman.FireElementalTotem.RelatedSelfBuff.Deactivate(sim)
	}
}
