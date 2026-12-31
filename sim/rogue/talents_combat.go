package rogue

import (
	"time"

	"github.com/wowsims/tbc/sim/common/shared"
	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
)

func (rogue *Rogue) registerCombatTalents() {
	// Tier 1
	// Improved Gouge NYI
	rogue.registerImprovedSinisterStrike()
	rogue.registerLightningReflexes()

	// Tier 2
	// Improved Slice and Dice implemented in slice_and_dice.go
	// Deflection NYI
	rogue.registerPrecision()

	// Tier 3
	// None in this tier implemented

	// Tier 4
	// Improved Kick NYI
	rogue.registerDaggerSpecialization()
	rogue.registerDualWieldSpecialization()

	// Tier 5
	rogue.registerMaceSpecialization()
	rogue.registerBladeFlurry()
	rogue.registerSwordSpecialization()
	rogue.registerFistWeaponSpecialization()

	// Tier 6
	// Blade Twisting NYI
	rogue.registerWeaponExpertise()
	rogue.registerAggression()

	// Tier 7
	rogue.registerVitality()
	rogue.registerAdrenalineRush()
	// Nerves of Steel NYI

	// Tier 8
	rogue.registerCombatPotency()

	// Tier 9
	rogue.registerSurpriseAttacks()
}

func (rogue *Rogue) registerImprovedSinisterStrike() {
	if rogue.Talents.ImprovedSinisterStrike == 0 {
		return
	}

	rogue.AddStaticMod(core.SpellModConfig{
		Kind:      core.SpellMod_PowerCost_Flat,
		ClassMask: RogueSpellSinisterStrike,
		IntValue:  []int32{0, -3, -5}[rogue.Talents.ImprovedSinisterStrike],
	})
}

func (rogue *Rogue) registerLightningReflexes() {
	if rogue.Talents.LightningReflexes == 0 {
		return
	}

	rogue.AddStat(stats.DodgeRating, float64(rogue.Talents.LightningReflexes)*core.DodgeRatingPerDodgePercent)
}

func (rogue *Rogue) registerPrecision() {
	if rogue.Talents.Precision == 0 {
		return
	}

	rogue.AddStat(stats.PhysicalHitPercent, float64(rogue.Talents.Precision))
}

// A specialization's bonus on the hits of each hand that holds a weapon of the type.
func (rogue *Rogue) registerWeaponTypeMods(weaponType proto.WeaponType, kind core.SpellModType, value float64) {
	mhMod := rogue.AddDynamicMod(core.SpellModConfig{Kind: kind, ProcMask: core.ProcMaskMeleeMH, FloatValue: value})
	ohMod := rogue.AddDynamicMod(core.SpellModConfig{Kind: kind, ProcMask: core.ProcMaskMeleeOH, FloatValue: value})

	rogue.ActivateModsWhile(core.AllMeleeWeaponSlots(), func() bool { return rogue.MainHand().WeaponType == weaponType }, mhMod)
	rogue.ActivateModsWhile(core.AllMeleeWeaponSlots(), func() bool { return rogue.OffHand().WeaponType == weaponType }, ohMod)
}

func (rogue *Rogue) registerDaggerSpecialization() {
	if rogue.Talents.DaggerSpecialization == 0 {
		return
	}

	rogue.registerWeaponTypeMods(proto.WeaponType_WeaponTypeDagger, core.SpellMod_BonusCrit_Percent, spellData.DaggerSpecialization.ValueAt(rogue.Talents.DaggerSpecialization))
}

func (rogue *Rogue) registerDualWieldSpecialization() {
	if rogue.Talents.DualWieldSpecialization == 0 {
		return
	}

	rogue.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_DamageDone_Pct,
		ProcMask:   core.ProcMaskMeleeOH,
		FloatValue: spellData.DualWieldSpecialization.FractionAt(rogue.Talents.DualWieldSpecialization),
	})
}

func (rogue *Rogue) registerMaceSpecialization() {
	if rogue.Talents.MaceSpecialization == 0 {
		return
	}

	rogue.registerWeaponTypeMods(proto.WeaponType_WeaponTypeMace, core.SpellMod_CritMultiplier_Pct, spellData.MaceSpecialization.Effect(shared.A_MOD_CRIT_DAMAGE_BONUS, 1).FractionAt(rogue.Talents.MaceSpecialization))
}

func (rogue *Rogue) registerBladeFlurry() {
	if !rogue.Talents.BladeFlurry {
		return
	}

	// The copy is the hit with the first target's armor taken out, even of an Envenom, which pays none. The second target's armor and percent damage
	// taken then apply (EV-0050).
	var curDmg float64
	bfHit := rogue.GetOrRegisterSpell(core.SpellConfig{
		SpellID:     22482,
		SpellSchool: core.SpellSchoolPhysical,
		ProcMask:    core.ProcMaskEmpty, // No proc mask, so it won't proc itself.
		Flags:       core.SpellFlagIgnoreAttackerModifiers | core.SpellFlagIgnoreTargetFlatPhysical | core.SpellFlagMeleeMetrics | core.SpellFlagPassiveSpell | core.SpellFlagNoOnCastComplete,

		DamageMultiplier: 1,
		ThreatMultiplier: 1,

		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			spell.CalcAndDealDamage(sim, target, curDmg, spell.OutcomeAlwaysHit)
		},
	})

	rogue.BladeFlurryAura = rogue.GetOrRegisterAura(core.Aura{
		Label:    "Blade Flurry",
		ActionID: core.ActionID{SpellID: 13877},
		Duration: time.Second * 15,

		OnSpellHitDealt: func(aura *core.Aura, sim *core.Simulation, spell *core.Spell, result *core.SpellResult) {
			if sim.ActiveTargetCount() < 2 {
				return
			}

			// 13877 lacks Can Proc From Procs.
			if result.Damage == 0 || !spell.ProcMask.Matches(core.ProcMaskMelee) || spell.Flags.Matches(core.SpellFlagProc) {
				return
			}

			curDmg = result.Damage / rogue.AttackTables[result.Target.UnitIndex].GetArmorDamageModifier(bfHit)
			next := rogue.Env.NextActiveTargetUnit(result.Target)
			bfHit.Cast(sim, next)
			bfHit.SpellMetrics[next.UnitIndex].Casts--
		},
	}).AttachMultiplyAttackSpeed(1.2)

	rogue.BladeFlurry = rogue.GetOrRegisterSpell(core.SpellConfig{
		SpellID:        13877,
		ClassSpellMask: RogueSpellBladeFlurry,

		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD: time.Second,
			},
			CD: core.Cooldown{
				Timer:    rogue.NewTimer(),
				Duration: time.Minute * 2,
			},
			IgnoreHaste: true,
		},
		EnergyCost: core.EnergyCostOptions{
			Cost: 25,
		},

		ApplyEffects: rogue.BladeFlurryAura.ActivateOnCast,
	})

	rogue.AddMajorCooldown(core.MajorCooldown{
		Spell: rogue.BladeFlurry,
		Type:  core.CooldownTypeDPS,
	})
}

func (rogue *Rogue) registerSwordSpecialization() {
	if rogue.Talents.SwordSpecialization == 0 {
		return
	}

	swordSpecDPM := func() *core.DynamicProcManager {
		return rogue.NewFixedProcChanceManager(spellData.SwordSpecialization.FractionAt(rogue.Talents.SwordSpecialization), rogue.GetProcMaskForTypes(proto.WeaponType_WeaponTypeSword))
	}

	var swordSpecializationSpell *core.Spell
	procTrigger := rogue.MakeProcTriggerAura(core.ProcTrigger{
		Name:               "Sword Spec Proc Trigger",
		ActionID:           core.ActionID{SpellID: 13964},
		Callback:           core.CallbackOnSpellHitDealt,
		Outcome:            core.OutcomeLanded,
		ICD:                time.Millisecond * 500,
		TriggerImmediately: true,
		DPM:                swordSpecDPM(),
		Handler: func(sim *core.Simulation, spell *core.Spell, result *core.SpellResult) {
			rogue.AutoAttacks.MaybeReplaceMHSwing(sim, swordSpecializationSpell).Cast(sim, result.Target)
		},
	})

	procTrigger.ApplyOnInit(func(aura *core.Aura, sim *core.Simulation) {
		swordSpecializationSpell = rogue.RegisterExtraSwing(12281)
	})

	rogue.RegisterItemSwapCallback(core.AllMeleeWeaponSlots(), func(sim *core.Simulation, slot proto.ItemSlot) {
		*procTrigger.Dpm = *swordSpecDPM()
	})
}

func (rogue *Rogue) registerFistWeaponSpecialization() {
	if rogue.Talents.FistWeaponSpecialization == 0 {
		return
	}

	rogue.registerWeaponTypeMods(proto.WeaponType_WeaponTypeFist, core.SpellMod_BonusCrit_Percent, spellData.FistWeaponSpecialization.ValueAt(rogue.Talents.FistWeaponSpecialization))
}

func (rogue *Rogue) registerWeaponExpertise() {
	if rogue.Talents.WeaponExpertise == 0 {
		return
	}

	rogue.AddStat(stats.ExpertiseRating, core.ExpertisePerQuarterPercentReduction*spellData.WeaponExpertise.ValueAt(rogue.Talents.WeaponExpertise))
}

func (rogue *Rogue) registerAggression() {
	if rogue.Talents.Aggression == 0 {
		return
	}

	rogue.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_DamageDone_Flat,
		ClassMask:  RogueSpellSinisterStrike | RogueSpellBackstab | RogueSpellEviscerate,
		FloatValue: spellData.Aggression.FractionAt(rogue.Talents.Aggression),
	})
}

func (rogue *Rogue) registerVitality() {
	if rogue.Talents.Vitality == 0 {
		return
	}

	rogue.MultiplyStat(stats.Agility, spellData.Vitality.Effect(shared.A_MOD_TOTAL_STAT_PERCENTAGE, 1).MultiplierAt(rogue.Talents.Vitality))
	rogue.MultiplyStat(stats.Stamina, spellData.Vitality.Effect(shared.A_MOD_TOTAL_STAT_PERCENTAGE, 2).MultiplierAt(rogue.Talents.Vitality))
}

func (rogue *Rogue) registerAdrenalineRush() {
	if !rogue.Talents.AdrenalineRush {
		return
	}

	rogue.AdrenalineRushAura = rogue.GetOrRegisterAura(core.Aura{
		Label:    "Adrenaline Rush",
		ActionID: core.ActionID{SpellID: 13750},
		Duration: time.Second * 15,

		OnGain: func(aura *core.Aura, sim *core.Simulation) {
			rogue.MultiplyEnergyRegenSpeed(sim, 2)
		},
		OnExpire: func(aura *core.Aura, sim *core.Simulation) {
			rogue.MultiplyEnergyRegenSpeed(sim, 0.5)
		},
	})

	rogue.AdrenalineRush = rogue.GetOrRegisterSpell(core.SpellConfig{
		SpellID:        13750,
		Flags:          core.SpellFlagAPL,
		ClassSpellMask: RogueSpellAdrenalineRush,

		Cast: core.CastConfig{
			IgnoreHaste: true,
			CD: core.Cooldown{
				Timer:    rogue.NewTimer(),
				Duration: time.Minute * 5,
			},
			DefaultCast: core.Cast{
				GCD: time.Second,
			},
		},

		ApplyEffects: rogue.AdrenalineRushAura.ActivateOnCast,
	})

	rogue.AddMajorCooldown(core.MajorCooldown{
		Spell: rogue.AdrenalineRush,
		Type:  core.CooldownTypeDPS,
	})
}

func (rogue *Rogue) registerCombatPotency() {
	if rogue.Talents.CombatPotency == 0 {
		return
	}

	potencyMetrics := rogue.NewEnergyMetrics(core.ActionID{SpellID: 35553})

	rogue.MakeProcTriggerAura(core.ProcTrigger{
		Name:               "Combat Potency Trigger",
		ActionID:           core.ActionID{SpellID: 35553},
		ProcChance:         0.2,
		Callback:           core.CallbackOnSpellHitDealt,
		Outcome:            core.OutcomeLanded,
		ProcMask:           core.ProcMaskMeleeOH,
		TriggerImmediately: true,
		Handler: func(sim *core.Simulation, spell *core.Spell, result *core.SpellResult) {
			rogue.AddEnergy(sim, 3.0*float64(rogue.Talents.CombatPotency), potencyMetrics)
		},
	})
}

func (rogue *Rogue) registerSurpriseAttacks() {
	if !rogue.Talents.SurpriseAttacks {
		return
	}

	rogue.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_DamageDone_Flat,
		ClassMask:  RogueSpellSinisterStrike | RogueSpellBackstab | RogueSpellShiv | RogueSpellGouge,
		FloatValue: 0.1,
	})

	rogue.AddStaticMod(core.SpellModConfig{
		Kind:      core.SpellMod_Custom,
		ClassMask: RogueSpellEviscerate | RogueSpellEnvenom | RogueSpellRupture | RogueSpellExposeArmor,
		ApplyCustom: func(mod *core.SpellMod, spell *core.Spell) {
			spell.Flags |= core.SpellFlagCannotBeDodged
		},
		RemoveCustom: func(mod *core.SpellMod, spell *core.Spell) {
			spell.Flags &^= core.SpellFlagCannotBeDodged
		},
	})
}
