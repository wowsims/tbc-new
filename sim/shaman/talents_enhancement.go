package shaman

import (
	"time"

	"github.com/wowsims/tbc/sim/common/shared"
	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
)

func (shaman *Shaman) ApplyEnhancementTalents() {
	shaman.applyAncestralKnowledge()
	shaman.applyDualWield()
	shaman.applyDualWieldSpecialization()
	shaman.applyElementalWeapons()
	shaman.applyEnhancingTotems()
	shaman.applyFlurry()
	shaman.applyImprovedLightningShield()
	shaman.applyImprovedWeaponTotems()
	shaman.applyMentalQuickness()
	shaman.applyShamanisticFocus()
	shaman.applyShamanisticRage()
	shaman.applySpiritWeapons()
	shaman.applyStormstrike()
	shaman.applyThunderingStrikes()
	shaman.applyUnleashedRage()
	shaman.applyWeaponMastery()
}

func (shaman *Shaman) applyAncestralKnowledge() {
	if shaman.Talents.AncestralKnowledge == 0 {
		return
	}
	shaman.MultiplyStat(stats.Mana, spellData.AncestralKnowledge.MultiplierAt(shaman.Talents.AncestralKnowledge))
}

func (shaman *Shaman) applyDualWield() {
	if !shaman.Talents.DualWield {
		return
	}
	// TODO ? Do we want to enforce that the user cannot equip 2 weapons in the gear planner if this talent is not picked ?
}

func (shaman *Shaman) applyDualWieldSpecialization() {
	if shaman.Talents.DualWieldSpecialization == 0 {
		return
	}
	value := spellData.DualWieldSpecialization.ValueAt(shaman.Talents.DualWieldSpecialization)
	buffed := false
	DWaura := shaman.RegisterAura(core.Aura{
		Label:      "Dual Wield Specialization",
		ActionID:   core.ActionID{SpellID: 30819},
		BuildPhase: core.CharacterBuildPhaseTalents,
		Duration:   core.NeverExpires,
		OnGain: func(_ *core.Aura, sim *core.Simulation) {
			//Can't use AttachStatBuff since it will activate in BuildPhaseTalent even when not dual wielding
			if shaman.AutoAttacks.IsDualWielding && !buffed {
				shaman.AddStatDynamic(sim, stats.PhysicalHitPercent, value)
				buffed = true
			}
		},
		OnExpire: func(_ *core.Aura, sim *core.Simulation) {
			if buffed {
				shaman.AddStatDynamic(sim, stats.PhysicalHitPercent, -value)
				buffed = false
			}
		},
	})

	if shaman.AutoAttacks.IsDualWielding {
		core.MakePermanent(DWaura)
	}
	shaman.RegisterItemSwapCallback(core.AllMeleeWeaponSlots(), func(sim *core.Simulation, _ proto.ItemSlot) {
		if shaman.AutoAttacks.IsDualWielding {
			DWaura.Activate(sim)
		} else {
			DWaura.Deactivate(sim)
		}
	})
}

func (shaman *Shaman) applyElementalWeapons() {
	if shaman.Talents.ElementalWeapons == 0 {
		return
	}
	shaman.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_DamageDone_Flat,
		FloatValue: [4]float64{0.0, 0.07, 0.14, 0.2}[shaman.Talents.ElementalWeapons],
		ClassMask:  SpellMaskRockbiterWeapon,
	})
	shaman.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_DamageDone_Flat,
		FloatValue: [4]float64{0.0, 0.13, 0.27, 0.4}[shaman.Talents.ElementalWeapons],
		ClassMask:  SpellMaskWindfuryWeapon,
	})
	shaman.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_DamageDone_Flat,
		FloatValue: 0.05 * float64(shaman.Talents.ElementalWeapons),
		ClassMask:  SpellMaskFlametongueWeapon | SpellMaskFrostbrandWeapon,
	})
}

func (shaman *Shaman) applyEnhancingTotems() {
	if shaman.Talents.EnhancingTotems == 0 {
		return
	}
	// In totems.go
}

func (shaman *Shaman) applyFlurry() {
	if shaman.Talents.Flurry == 0 {
		return
	}

	flurryICD := &core.Cooldown{
		Timer:    shaman.NewTimer(),
		Duration: 500 * time.Millisecond,
	}

	attackSpeed := 1.0

	flurryAura := shaman.RegisterAura(core.Aura{
		ActionID:  core.ActionID{SpellID: 16284},
		Label:     "Flurry",
		Duration:  time.Second * 15,
		MaxStacks: 3,
		OnGain: func(_ *core.Aura, sim *core.Simulation) {
			attackSpeed = 1.05 + 0.05*float64(shaman.Talents.Flurry) + core.TernaryFloat64(shaman.T5Enh4P.IsActive(), 0.05, 0)
			shaman.MultiplyMeleeSpeed(sim, attackSpeed)
		},
		OnExpire: func(_ *core.Aura, sim *core.Simulation) {
			shaman.MultiplyMeleeSpeed(sim, 1/attackSpeed)
		},
	})

	shaman.MakeProcTriggerAura(core.ProcTrigger{
		Name:             "Flurry Trigger",
		Callback:         core.CallbackOnSpellHitDealt,
		ProcMask:         core.ProcMaskMelee,
		CanProcFromProcs: true, // 16256, 16281-16284 carry the bit.
		Handler: func(sim *core.Simulation, spell *core.Spell, result *core.SpellResult) {
			if result.Outcome.Matches(core.OutcomeCrit) {
				flurryAura.Activate(sim)
				flurryAura.SetStacks(sim, 3)
				return
			}

			// Remove a stack.
			if flurryAura.IsActive() && spell.ProcMask.Matches(core.ProcMaskMeleeWhiteHit) && flurryICD.IsReady(sim) {
				flurryICD.Use(sim)
				flurryAura.RemoveStack(sim)
			}
		},
	})

}

func (shaman *Shaman) applyImprovedLightningShield() {
	if shaman.Talents.ImprovedLightningShield == 0 {
		return
	}
	shaman.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_DamageDone_Flat,
		FloatValue: spellData.ImprovedLightningShield.FractionAt(shaman.Talents.ImprovedLightningShield),
		ClassMask:  SpellMaskLightningShield,
	})
}

func (shaman *Shaman) applyImprovedWeaponTotems() {
	if shaman.Talents.ImprovedWeaponTotems == 0 {
		return
	}
	shaman.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_DamageDone_Flat,
		FloatValue: spellData.ImprovedWeaponTotems.EffectAt(1).FractionAt(shaman.Talents.ImprovedWeaponTotems),
		ClassMask:  SpellMaskFlametongueTotem,
	})
	// WF bonus in totems.go
}

func (shaman *Shaman) applyMentalQuickness() {
	if shaman.Talents.MentalQuickness == 0 {
		return
	}
	shaman.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_PowerCost_Pct_Add,
		FloatValue: -0.02 * float64(shaman.Talents.MentalQuickness),
		SpellFlag:  SpellFlagInstant,
	})
	core.MakePermanent(shaman.RegisterAura(core.Aura{
		Label:      "Mental Quickness",
		BuildPhase: core.CharacterBuildPhaseTalents,
	})).AttachStatDependency(shaman.NewDynamicStatDependency(stats.AttackPower, stats.SpellDamage, spellData.MentalQuickness.Effect(shared.A_MOD_SPELL_DAMAGE_OF_ATTACK_POWER, 126).FractionAt(shaman.Talents.MentalQuickness)))
}

func (shaman *Shaman) applyShamanisticFocus() {
	if !shaman.Talents.ShamanisticFocus {
		return
	}
	sfAura := shaman.RegisterAura(core.Aura{
		Label:    "Focused",
		ActionID: core.ActionID{SpellID: 43339},
		Duration: time.Second * 15,
	}).AttachSpellMod(core.SpellModConfig{
		Kind:       core.SpellMod_PowerCost_Pct_Add,
		FloatValue: -0.6,
		ClassMask:  SpellMaskShock,
	})

	shaman.MakeProcTriggerAura(core.ProcTrigger{
		Name:             "Shamanistic Focus Trigger",
		Callback:         core.CallbackOnSpellHitDealt,
		ProcMask:         core.ProcMaskMelee,
		CanProcFromProcs: true, // 43338 carries the bit.
		Outcome:          core.OutcomeCrit,
		Handler: func(sim *core.Simulation, _ *core.Spell, _ *core.SpellResult) {
			sfAura.Activate(sim)
		},
	})

	shaman.MakeProcTriggerAura(core.ProcTrigger{
		Name:           "Shamanistic Focus Untrigger",
		Callback:       core.CallbackOnCastComplete,
		ClassSpellMask: SpellMaskShock,
		Handler: func(sim *core.Simulation, spell *core.Spell, _ *core.SpellResult) {
			sfAura.Deactivate(sim)
		},
	})
}

var shamanisticRageRank = spellData.ShamanisticRage.BySpellID(30823)

func (shaman *Shaman) applyShamanisticRage() {
	if !shaman.Talents.ShamanisticRage {
		return
	}
	actionId := core.ActionID{SpellID: shamanisticRageRank.SpellID}
	srManaMetric := shaman.NewManaMetrics(actionId)
	shamRageAura := shaman.MakeProcTriggerAura(core.ProcTrigger{
		Name:               "Shamanistic Rage",
		MetricsActionID:    actionId,
		Duration:           time.Second * 15,
		Callback:           core.CallbackOnSpellHitDealt,
		ProcMask:           core.ProcMaskMelee,
		Outcome:            core.OutcomeLanded,
		RequireDamageDealt: true,
		DPM:                shaman.NewLegacyPPMManager(15.0, core.ProcMaskMelee),
		Handler: func(sim *core.Simulation, spell *core.Spell, result *core.SpellResult) {
			shaman.AddMana(sim, 0.3*shaman.GetAttackPowerValue(spell, result.Target), srManaMetric)
		},
	})

	shaman.RegisterSpell(core.SpellConfig{
		ActionID:       actionId,
		SpellSchool:    core.SpellSchoolPhysical,
		Flags:          SpellFlagInstant | core.SpellFlagAPL,
		ClassSpellMask: SpellMaskShamanisticRage,
		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD: shamanisticRageRank.GCD,
			},
			CD: core.Cooldown{
				Timer:    shaman.NewTimer(),
				Duration: shamanisticRageRank.Cooldown,
			},
		},
		ApplyEffects: func(sim *core.Simulation, _ *core.Unit, _ *core.Spell) {
			shamRageAura.Activate(sim)
		},
	})
}

func (shaman *Shaman) applySpiritWeapons() {
	if !shaman.Talents.SpiritWeapons {
		return
	}
	// 36591 lowers the threat of physical damage by 30%.
	shaman.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_ThreatMultiplier_Pct,
		School:     core.SpellSchoolPhysical,
		FloatValue: -0.3,
	})
}

func (shaman *Shaman) applyStormstrike() {
	if !shaman.Talents.Stormstrike {
		return
	}
	shaman.registerStormstrikeSpell()
}

func (shaman *Shaman) applyThunderingStrikes() {
	if shaman.Talents.ThunderingStrikes == 0 {
		return
	}
	shaman.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_BonusCrit_Percent,
		FloatValue: spellData.ThunderingStrikes.ValueAt(shaman.Talents.ThunderingStrikes),
		ProcMask:   core.ProcMaskMelee,
	})
}

func (shaman *Shaman) applyUnleashedRage() {
	if shaman.Talents.UnleashedRage == 0 {
		return
	}

	unleashBuffAura := core.UnleashedRageAura(&shaman.Character, 1, shaman.Talents.UnleashedRage)

	shaman.MakeProcTriggerAura(core.ProcTrigger{
		Name:               "Unleashed Rage Trigger",
		Callback:           core.CallbackOnSpellHitDealt,
		ProcMask:           core.ProcMaskMelee,
		CanProcFromProcs:   true, // 30802, 30808-30811 carry the bit.
		Outcome:            core.OutcomeCrit,
		RequireDamageDealt: true,
		Handler: func(sim *core.Simulation, _ *core.Spell, _ *core.SpellResult) {
			unleashBuffAura.Activate(sim)
		},
	})
}

func (shaman *Shaman) applyWeaponMastery() {
	if shaman.Talents.WeaponMastery == 0 {
		return
	}
	shaman.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_DamageDone_Pct,
		FloatValue: spellData.WeaponMastery.FractionAt(shaman.Talents.WeaponMastery),
		ProcMask:   core.ProcMaskMelee,
	})
}
