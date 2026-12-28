package rogue

import (
	"github.com/wowsims/tbc/sim/core"
)

var exposeArmorRank = spellData.ExposeArmor.BySpellID(26866)

func (rogue *Rogue) registerExposeArmorSpell() {
	rogue.ExposeArmorAuras = rogue.NewEnemyAuraArray(func(target *core.Unit) *core.Aura {
		return core.ExposeArmorAura(target, rogue.ComboPoints, rogue.Talents.ImprovedExposeArmor)
	})

	config := core.SpellConfig{
		SpellID:        exposeArmorRank.SpellID,
		SpellSchool:    exposeArmorRank.SpellSchool,
		DefenseType:    exposeArmorRank.DefenseType,
		ProcMask:       core.ProcMaskMeleeMHSpecial,
		Flags:          core.SpellFlagMeleeMetrics | SpellFlagFinisher | core.SpellFlagAPL,
		ClassSpellMask: RogueSpellExposeArmor,

		EnergyCost: rogue.finisherCost(exposeArmorRank.Cost),
		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD: exposeArmorRank.GCD,
			},
			IgnoreHaste: true,
		},

		ThreatMultiplier: 1,

		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			if rogue.CanApplyExposeArmorAura(target) {
				rogue.BreakStealth(sim)
				result := spell.CalcOutcome(sim, target, spell.OutcomeMeleeSpecialHit)
				if result.Landed() {
					rogue.ExposeArmorAuras.Get(target).Activate(sim)
					rogue.ApplyFinisher(sim, spell)
				} else {
					spell.IssueRefund(sim)
				}
				spell.DealOutcome(sim, result)
			}
		},

		RelatedAuraArrays: rogue.ExposeArmorAuras.ToMap(),
	}
	rogue.finisher(&config)
	rogue.ExposeArmor = rogue.RegisterSpell(config)
}

func (rogue *Rogue) GetExposeArmorValue() float64 {
	return 410.0 * float64(rogue.ComboPoints()) * spellData.ImprovedExposeArmor.MultiplierAt(rogue.Talents.ImprovedExposeArmor)
}

func (rogue *Rogue) CanApplyExposeArmorAura(target *core.Unit) bool {
	return !rogue.ExposeArmorAuras.Get(target).IsActive() || rogue.ExposeArmorAuras.Get(target).ExclusiveEffects[0].Priority <= rogue.GetExposeArmorValue()
}
