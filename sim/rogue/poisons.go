package rogue

import (
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
)

func (rogue *Rogue) applyPoisons() {
	rogue.applyDeadlyPoison()
	rogue.applyWoundPoison()
	rogue.applyInstantPoison()
}

func (rogue *Rogue) registerDeadlyPoisonSpell() {
	if !rogue.carriesPoison(core.DeadlyPoisonEnchantID) {
		return
	}
	rogue.DeadlyPoison = rogue.GetOrRegisterSpell(core.SpellConfig{
		SpellID:        27187,
		SpellSchool:    core.SpellSchoolNature,
		DefenseType:    core.DefenseTypeMagic,
		ProcMask:       core.ProcMaskSpellDamageProc,
		ClassSpellMask: RogueSpellDeadlyPoison,
		Flags:          core.SpellFlagPoison | core.SpellFlagPassiveSpell | core.SpellFlagProc | core.SpellFlagTenthResistanceTicks,

		DamageMultiplier:         1,
		DamageMultiplierAdditive: 1,
		ThreatMultiplier:         1,

		Dot: core.DotConfig{
			Aura: core.Aura{
				Label:     "Deadly Poison",
				MaxStacks: 5,
				Duration:  time.Second * 12,
			},
			NumberOfTicks: 4,
			TickLength:    time.Second * 3,

			OnSnapshot: func(sim *core.Simulation, target *core.Unit, dot *core.Dot) {
				dot.Snapshot(target, 45.0*float64(dot.GetStacks()))
			},

			OnTick: func(sim *core.Simulation, target *core.Unit, dot *core.Dot) {
				dot.CalcAndDealPeriodicSnapshotDamage(sim, target, dot.OutcomeTick)
			},
		},

		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			result := spell.CalcAndDealOutcome(sim, target, spell.OutcomeMagicHit)
			if !result.Landed() {
				return
			}

			dot := spell.Dot(target)
			if dot.IsActive() {
				dot.Refresh(sim)
				dot.AddStack(sim)
				dot.TakeSnapshot(sim)
			} else {
				dot.Apply(sim)
				dot.SetStacks(sim, 1)
				dot.TakeSnapshot(sim)
			}
		},
	})

	rogue.ShivDeadlyPoison = rogue.RegisterSpell(core.SpellConfig{
		SpellID: 27187, Tag: 1,
		SpellSchool:    core.SpellSchoolNature,
		DefenseType:    core.DefenseTypeMagic,
		ProcMask:       core.ProcMaskSpellDamageProc,
		ClassSpellMask: RogueSpellDeadlyPoison,
		Flags:          core.SpellFlagPoison | core.SpellFlagPassiveSpell | core.SpellFlagProc,

		DamageMultiplier:         1,
		DamageMultiplierAdditive: 1,
		ThreatMultiplier:         1,

		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			result := spell.CalcAndDealOutcome(sim, target, spell.OutcomeMagicHit)
			if !result.Landed() {
				return
			}

			dot := rogue.DeadlyPoison.Dot(target)
			if dot.IsActive() {
				dot.Refresh(sim)
				dot.AddStack(sim)
				dot.TakeSnapshot(sim)
			} else {
				dot.Apply(sim)
				dot.SetStacks(sim, 1)
				dot.TakeSnapshot(sim)
			}
		},
	})
}

func (rogue *Rogue) registerWoundPoisonSpell() {
	if !rogue.carriesPoison(core.WoundPoisonEnchantID) {
		return
	}
	woundPoisonDebuffAura := core.Aura{
		Label:     "Wound Poison",
		ActionID:  core.ActionID{SpellID: 27189},
		Duration:  time.Second * 15,
		MaxStacks: 5,
		// Wound Healing Debuff NYI
	}

	rogue.WoundPoisonDebuffAuras = rogue.NewEnemyAuraArray(func(target *core.Unit) *core.Aura {
		return target.GetOrRegisterAura(woundPoisonDebuffAura)
	})

	wpBaseDamage := 65.0

	wpConfig := core.SpellConfig{
		SpellID:        27189,
		SpellSchool:    core.SpellSchoolNature,
		DefenseType:    core.DefenseTypeMagic,
		ProcMask:       core.ProcMaskSpellDamageProc,
		ClassSpellMask: RogueSpellWoundPoison,
		Flags:          core.SpellFlagPoison | core.SpellFlagPassiveSpell | core.SpellFlagProc | core.SpellFlagBinary, // Takes no partial resists (EV-0015).

		DamageMultiplier:         1,
		DamageMultiplierAdditive: 1,
		ThreatMultiplier:         1,

		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			result := spell.CalcAndDealDamage(sim, target, wpBaseDamage, spell.OutcomeMagicHitAndCrit)

			if result.Landed() {
				rogue.WoundPoisonDebuffAuras.Get(target).Activate(sim)
			}
		},
	}

	rogue.WoundPoison = rogue.RegisterSpell(wpConfig)

	wpConfig.Tag = 1
	rogue.ShivWoundPoison = rogue.RegisterSpell(wpConfig)
}

func (rogue *Rogue) registerInstantPoisonSpell() {
	if !rogue.carriesPoison(core.InstantPoisonEnchantID) {
		return
	}
	ipBaseDamage := 146.0
	ipRange := 48

	ipConfig := core.SpellConfig{
		SpellID:        26890,
		SpellSchool:    core.SpellSchoolNature,
		DefenseType:    core.DefenseTypeMagic,
		ProcMask:       core.ProcMaskSpellDamageProc,
		ClassSpellMask: RogueSpellInstantPoison,
		Flags:          core.SpellFlagPoison | core.SpellFlagPassiveSpell | core.SpellFlagProc,

		DamageMultiplier:         1,
		DamageMultiplierAdditive: 1,
		ThreatMultiplier:         1,

		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			spell.CalcAndDealDamage(sim, target, ipBaseDamage+sim.RandomFloat("Instant Poison")*float64(ipRange), spell.OutcomeMagicHitAndCrit)
		},
	}

	rogue.InstantPoison = rogue.RegisterSpell(ipConfig)

	ipConfig.Tag = 1
	rogue.ShivInstantPoison = rogue.RegisterSpell(ipConfig)
}

// Whether a weapon of the main set or of the item swap set carries the poison.
func (rogue *Rogue) carriesPoison(enchantID int32) bool {
	for _, slot := range []proto.ItemSlot{proto.ItemSlot_ItemSlotMainHand, proto.ItemSlot_ItemSlotOffHand} {
		if rogue.Equipment[slot].HasTempEnchant(enchantID) || rogue.ItemSwap.GetUnequippedItemBySlot(slot).HasTempEnchant(enchantID) {
			return true
		}
	}
	return false
}

func (rogue *Rogue) applyDeadlyPoison() {
	if !rogue.carriesPoison(core.DeadlyPoisonEnchantID) {
		return
	}
	pph := 0.3 + spellData.ImprovedPoisons.FractionAt(rogue.Talents.ImprovedPoisons)

	rogue.MakeProcTriggerAura(core.ProcTrigger{
		Name:               "Deadly Poison",
		Outcome:            core.OutcomeLanded,
		Callback:           core.CallbackOnSpellHitDealt,
		TriggerImmediately: true,
		ProcMask:           core.ProcMaskMelee,
		IsWeaponProc:       true,
		DPM:                rogue.NewDynamicLegacyProcForTempEnchant(core.DeadlyPoisonEnchantID, 0, func(core.ProcMask) float64 { return pph }),

		Handler: func(sim *core.Simulation, spell *core.Spell, result *core.SpellResult) {
			rogue.DeadlyPoison.Cast(sim, result.Target)
		},
	})
}

func (rogue *Rogue) applyWoundPoison() {
	if !rogue.carriesPoison(core.WoundPoisonEnchantID) {
		return
	}
	pph := 0.3 + spellData.ImprovedPoisons.FractionAt(rogue.Talents.ImprovedPoisons)

	rogue.MakeProcTriggerAura(core.ProcTrigger{
		Name:               "Wound Poison",
		Outcome:            core.OutcomeLanded,
		Callback:           core.CallbackOnSpellHitDealt,
		TriggerImmediately: true,
		ProcMask:           core.ProcMaskMelee,
		IsWeaponProc:       true,
		DPM:                rogue.NewDynamicLegacyProcForTempEnchant(core.WoundPoisonEnchantID, 0, func(core.ProcMask) float64 { return pph }),

		Handler: func(sim *core.Simulation, spell *core.Spell, result *core.SpellResult) {
			rogue.WoundPoison.Cast(sim, result.Target)
		},
	})
}

func (rogue *Rogue) applyInstantPoison() {
	if !rogue.carriesPoison(core.InstantPoisonEnchantID) {
		return
	}
	pph := 0.2 + spellData.ImprovedPoisons.FractionAt(rogue.Talents.ImprovedPoisons)

	rogue.MakeProcTriggerAura(core.ProcTrigger{
		Name:               "Instant Poison",
		Outcome:            core.OutcomeLanded,
		Callback:           core.CallbackOnSpellHitDealt,
		TriggerImmediately: true,
		ProcMask:           core.ProcMaskMelee,
		IsWeaponProc:       true,
		DPM:                rogue.NewDynamicLegacyProcForTempEnchant(core.InstantPoisonEnchantID, 0, func(core.ProcMask) float64 { return pph }),

		Handler: func(sim *core.Simulation, spell *core.Spell, result *core.SpellResult) {
			rogue.InstantPoison.Cast(sim, result.Target)
		},
	})
}
