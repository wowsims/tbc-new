package rogue

import (
	"github.com/wowsims/tbc/sim/common/shared"
	"github.com/wowsims/tbc/sim/core"
)

const RuptureSpellID = 26867

var ruptureRank = spellData.Rupture.BySpellID(RuptureSpellID)

func (rogue *Rogue) registerRupture() {
	tick := ruptureRank.Periodic.(shared.SpellDataPeriodic)

	config := core.SpellConfig{
		SpellID:        ruptureRank.SpellID,
		SpellSchool:    core.SpellSchoolPhysical,
		DefenseType:    core.DefenseTypeMelee,
		ProcMask:       core.ProcMaskMeleeMHSpecial,
		Flags:          core.SpellFlagMeleeMetrics | SpellFlagFinisher | core.SpellFlagAPL | core.SpellFlagBleed,
		ClassSpellMask: RogueSpellRupture,

		EnergyCost: rogue.finisherCost(ruptureRank.Cost),
		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD: ruptureRank.GCD,
			},
			IgnoreHaste: true,
		},

		DamageMultiplier: 1,
		ThreatMultiplier: 1,

		Dot: core.DotConfig{
			Aura: core.Aura{
				Label: "Rupture",
				Tag:   RogueBleedTag,
			},
			NumberOfTicks: 0, // Set dynamically
			TickLength:    tick.TickLength,

			OnSnapshot: func(sim *core.Simulation, target *core.Unit, dot *core.Dot) {
				dot.SnapshotPhysical(target, rogue.ruptureDamage(target, rogue.ComboPoints(), tick.Tick, 11))
			},
			OnTick: core.DealSnapshotTick,
		},

		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			rogue.BreakStealth(sim)
			result := spell.CalcOutcome(sim, target, spell.OutcomeMeleeSpecialHit)
			if result.Landed() {
				dot := spell.Dot(target)
				dot.BaseTickCount = tick.NumberOfTicks + rogue.ComboPoints()
				dot.Apply(sim)
				rogue.ApplyFinisher(sim, spell)
				spell.DealOutcome(sim, result)
			} else {
				spell.DealOutcome(sim, result)
				spell.IssueRefund(sim)
			}

		},
	}
	rogue.finisher(&config)
	rogue.Rupture = rogue.RegisterSpell(config)
}

func (rogue *Rogue) ruptureDamage(target *core.Unit, comboPoints int32, baseDamage float64, damagePerComboPoint float64) float64 {
	return baseDamage +
		damagePerComboPoint*float64(comboPoints) +
		[]float64{0, 0.01, 0.02, 0.03, 0.03, 0.03}[comboPoints]*rogue.Rupture.MeleeAttackPower(target)
}
