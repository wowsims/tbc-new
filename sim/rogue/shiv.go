package rogue

import (
	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
)

var shivRank = spellData.Shiv.BySpellID(5938)

func (rogue *Rogue) registerShivSpell() {
	shivCostMod := rogue.AddDynamicMod(core.SpellModConfig{
		Kind:      core.SpellMod_PowerCost_Flat,
		ClassMask: RogueSpellShiv,
		IntValue:  rogue.getShivCostModifier(),
	})
	shivCostMod.Activate()

	rogue.Shiv = rogue.RegisterSpell(core.SpellConfig{
		SpellID:        shivRank.SpellID,
		SpellSchool:    shivRank.SpellSchool,
		DefenseType:    shivRank.DefenseType,
		ProcMask:       core.ProcMaskMeleeOHSpecial,
		Flags:          core.SpellFlagCannotBeDodged | core.SpellFlagMeleeMetrics | SpellFlagBuilder | core.SpellFlagAPL,
		ClassSpellMask: RogueSpellShiv,

		EnergyCost: core.EnergyCostOptions{
			Cost:   shivRank.Cost,
			Refund: 0.8,
		},
		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD: shivRank.GCD,
			},
			IgnoreHaste: true,
		},

		DamageMultiplier:         1,
		DamageMultiplierAdditive: 1,
		ThreatMultiplier:         1,

		BonusCoefficient: 1,

		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			rogue.BreakStealth(sim)
			baseDamage := spell.Unit.OHNormalizedWeaponDamage(sim, spell.MeleeAttackPower(target))
			result := spell.CalcAndDealDamage(sim, target, baseDamage, spell.OutcomeMeleeWeaponSpecialNoParry)

			if result.Landed() {
				rogue.AddComboPoints(sim, 1, spell.ComboPointMetrics())

				switch rogue.OffHand().TempEnchant {
				case core.DeadlyPoisonEnchantID:
					rogue.ShivDeadlyPoison.Cast(sim, target)
				case core.InstantPoisonEnchantID:
					rogue.ShivInstantPoison.Cast(sim, target)
				case core.WoundPoisonEnchantID:
					rogue.ShivWoundPoison.Cast(sim, target)
				}
			} else {
				spell.IssueRefund(sim)
			}
		},
	})

	rogue.RegisterItemSwapCallback(core.AllMeleeWeaponSlots(), func(s *core.Simulation, is proto.ItemSlot) {
		shivCostMod.UpdateIntValue(rogue.getShivCostModifier())
		shivCostMod.Activate()
	})
}

func (rogue *Rogue) getShivCostModifier() int32 {
	if ohWeapon := rogue.GetOHWeapon(); ohWeapon != nil {
		return int32(10 * ohWeapon.SwingSpeed)
	}

	return 0
}
