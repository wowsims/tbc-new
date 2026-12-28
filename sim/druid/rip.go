package druid

import (
	"github.com/wowsims/tbc/sim/common/shared"
	"github.com/wowsims/tbc/sim/core"
)

var ripRank = spellData.Rip.BySpellID(27008)
var ripTick = ripRank.Periodic.(shared.SpellDataPeriodic)

func (druid *Druid) registerRipSpell() {
	idolBonus := func(cp int32) float64 {
		return druid.IdolRipBonus * float64(cp)
	}

	druid.Rip = druid.RegisterSpell(Cat, core.SpellConfig{
		ActionID:       core.ActionID{SpellID: ripRank.SpellID},
		SpellSchool:    ripRank.SpellSchool,
		DefenseType:    ripRank.DefenseType,
		ProcMask:       core.ProcMaskMeleeMHSpecial,
		ClassSpellMask: DruidSpellRip,
		Flags:          core.SpellFlagMeleeMetrics | core.SpellFlagAPL,

		EnergyCost: core.EnergyCostOptions{
			Cost: ripRank.Cost,
		},
		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD: ripRank.GCD,
			},
			IgnoreHaste: true,
		},
		ExtraCastCondition: func(_ *core.Simulation, _ *core.Unit) bool {
			return druid.ComboPoints() > 0
		},

		DamageMultiplier: 1,
		ThreatMultiplier: 1,
		MaxRange:         core.MaxMeleeRange,

		Dot: core.DotConfig{
			Aura: core.Aura{
				Label: "Rip",
			},
			NumberOfTicks: ripTick.NumberOfTicks,
			TickLength:    ripTick.TickLength,

			OnSnapshot: func(sim *core.Simulation, target *core.Unit, dot *core.Dot) {
				cp := druid.ComboPoints()
				ap := dot.Spell.MeleeAttackPower(target)

				// 24 plus 47 per combo point on each tick, and 6% of the attack power per point over the
				// whole bleed, with no more of it from the 5th.
				tickDamage := 24 + 47*float64(cp) + 0.06*float64(min(cp, 4))*ap/6 + idolBonus(cp)

				dot.SnapshotPhysical(target, tickDamage)
				druid.UpdateBleedPower(druid.Rip, sim, target, true, true)
			},
			OnTick: func(sim *core.Simulation, target *core.Unit, dot *core.Dot) {
				dot.CalcAndDealPeriodicSnapshotDamage(sim, target, dot.OutcomeTick)
			},
		},

		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			result := spell.CalcOutcome(sim, target, spell.OutcomeMeleeSpecialHitNoHitCounter)
			if result.Landed() {
				spell.Dot(target).Apply(sim)
				druid.SpendComboPoints(sim, spell.ComboPointMetrics())
			}
			spell.DealOutcome(sim, result)
		},

		ExpectedTickDamage: func(sim *core.Simulation, target *core.Unit, spell *core.Spell, useSnapshot bool) *core.SpellResult {
			if useSnapshot {
				dot := spell.Dot(target)
				return dot.CalcSnapshotDamage(sim, target, dot.OutcomeTick)
			}
			// Assume 5 CP for projections.
			ap := spell.MeleeAttackPower(target)
			tickDamage := (1554+0.24*ap)/6 + idolBonus(5)
			result := spell.CalcPeriodicDamage(sim, target, tickDamage, spell.OutcomeExpectedMagicAlwaysHit)
			attackTable := spell.Unit.AttackTables[target.UnitIndex]
			critChance := spell.PhysicalCritChance(attackTable)
			result.Damage *= 1 + critChance*(spell.CritDamageMultiplier(attackTable)-1)
			return result
		},
	})

	druid.Rip.ShortName = "Rip"
}

func (druid *Druid) CurrentRipCost() float64 {
	return druid.Rip.Cost.GetCurrentCost()
}
