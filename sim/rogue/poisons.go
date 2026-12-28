package rogue

import (
	"time"

	"github.com/wowsims/tbc/sim/core"
)

const instantImbueID = 26891
const woundImbueID = 27188
const deadlyImbueID = 27186

func (rogue *Rogue) applyPoisons() {
	rogue.applyDeadlyPoison()
	rogue.applyWoundPoison()
	rogue.applyInstantPoison()
}

func (rogue *Rogue) registerDeadlyPoisonSpell() {
	procMask := rogue.getPoisonProcMask(deadlyImbueID)
	if procMask == core.ProcMaskUnknown {
		return
	}
	rogue.DeadlyPoison = rogue.GetOrRegisterSpell(core.SpellConfig{
		ActionID:       core.ActionID{SpellID: 27187},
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
		ActionID:       core.ActionID{SpellID: 27187, Tag: 1},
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
	procMask := rogue.getPoisonProcMask(woundImbueID)
	if procMask == core.ProcMaskUnknown {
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
		ActionID:       core.ActionID{SpellID: 27189},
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
	procMask := rogue.getPoisonProcMask(instantImbueID)
	if procMask == core.ProcMaskUnknown {
		return
	}
	ipBaseDamage := 146.0
	ipRange := 48

	ipConfig := core.SpellConfig{
		ActionID:       core.ActionID{SpellID: 26890},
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

func (rogue *Rogue) getPoisonProcMask(poisonId int32) core.ProcMask {
	var mask core.ProcMask
	if rogue.Consumables.MhImbueId == poisonId {
		mask |= core.ProcMaskMeleeMH
	}
	if rogue.Consumables.OhImbueId == poisonId {
		mask |= core.ProcMaskMeleeOH
	}
	return mask
}

func (rogue *Rogue) applyDeadlyPoison() {
	procMask := rogue.getPoisonProcMask(deadlyImbueID)
	if procMask == core.ProcMaskUnknown {
		return
	}
	pph := 0.3 + spellData.ImprovedPoisons.FractionAt(rogue.Talents.ImprovedPoisons)
	rogue.deadlyPoisonPPHM = rogue.NewFixedProcChanceManager(pph, procMask)

	rogue.MakeProcTriggerAura(core.ProcTrigger{
		Name:               "Deadly Poison",
		Outcome:            core.OutcomeLanded,
		Callback:           core.CallbackOnSpellHitDealt,
		TriggerImmediately: true,
		ProcMask:           procMask,
		IsWeaponProc:       true,
		DPM:                rogue.deadlyPoisonPPHM,

		Handler: func(sim *core.Simulation, spell *core.Spell, result *core.SpellResult) {
			rogue.DeadlyPoison.Cast(sim, result.Target)
		},
	})
}

func (rogue *Rogue) applyWoundPoison() {
	procMask := rogue.getPoisonProcMask(woundImbueID)
	if procMask == core.ProcMaskUnknown {
		return
	}
	pph := 0.3 + spellData.ImprovedPoisons.FractionAt(rogue.Talents.ImprovedPoisons)
	rogue.woundPoisonPPHM = rogue.NewFixedProcChanceManager(pph, procMask)

	rogue.MakeProcTriggerAura(core.ProcTrigger{
		Name:               "Wound Poison",
		Outcome:            core.OutcomeLanded,
		Callback:           core.CallbackOnSpellHitDealt,
		TriggerImmediately: true,
		ProcMask:           procMask,
		IsWeaponProc:       true,
		DPM:                rogue.woundPoisonPPHM,

		Handler: func(sim *core.Simulation, spell *core.Spell, result *core.SpellResult) {
			rogue.WoundPoison.Cast(sim, result.Target)
		},
	})
}

func (rogue *Rogue) applyInstantPoison() {
	procMask := rogue.getPoisonProcMask(instantImbueID)
	if procMask == core.ProcMaskUnknown {
		return
	}
	pph := 0.2 + spellData.ImprovedPoisons.FractionAt(rogue.Talents.ImprovedPoisons)
	rogue.instantPoisonPPHM = rogue.NewFixedProcChanceManager(pph, procMask)

	rogue.MakeProcTriggerAura(core.ProcTrigger{
		Name:               "Instant Poison",
		Outcome:            core.OutcomeLanded,
		Callback:           core.CallbackOnSpellHitDealt,
		TriggerImmediately: true,
		ProcMask:           procMask,
		IsWeaponProc:       true,
		DPM:                rogue.instantPoisonPPHM,

		Handler: func(sim *core.Simulation, spell *core.Spell, result *core.SpellResult) {
			rogue.InstantPoison.Cast(sim, result.Target)
		},
	})
}
