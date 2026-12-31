package rogue

import (
	"time"

	"github.com/wowsims/tbc/sim/common/shared"
	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/stats"
)

func (rogue *Rogue) registerSubtletyTalents() {
	// Tier 1
	// Master of Deception NYI
	rogue.registerOpportunity()

	// Tier 2
	// None in this tier implemented

	// Tier 3
	rogue.registerInitiative()
	rogue.registerGhostlyStrike()
	rogue.registerImprovedAmbush()

	// Tier 4
	// Setup NYI
	rogue.registerElusiveness()
	rogue.registerSerratedBlades()

	// Tier 5
	// Heightened Senses NYI
	rogue.registerPreparation()
	rogue.registerDirtyDeeds()
	rogue.registerHemorrhage()

	// Tier 6
	rogue.registerMasterOfSubtlety()
	rogue.registerDeadliness()

	// Tier 7
	// Enveloping Shadows NYI
	rogue.registerPremeditation()
	// Cheat Death NYI

	// Tier 8
	rogue.registerSinisterCalling()

	// Tier 9
	rogue.registerShadowstep()
}

func (rogue *Rogue) registerOpportunity() {
	if rogue.Talents.Opportunity == 0 {
		return
	}

	rogue.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_DamageDone_Flat,
		ClassMask:  RogueSpellBackstab | RogueSpellMutilateHit | RogueSpellAmbush | RogueSpellGarrote,
		FloatValue: spellData.Opportunity.Effect(shared.A_ADD_PCT_MODIFIER, shared.SPELLMOD_DAMAGE).FractionAt(rogue.Talents.Opportunity),
	})
}

func (rogue *Rogue) registerInitiative() {
	if rogue.Talents.Initiative == 0 {
		return
	}

	initMetrics := rogue.NewComboPointMetrics(core.ActionID{SpellID: 13980})

	rogue.MakeProcTriggerAura(core.ProcTrigger{
		Name:           "Initiative Trigger",
		ActionID:       core.ActionID{SpellID: 13980},
		ProcChance:     0.25 * float64(rogue.Talents.Initiative),
		Callback:       core.CallbackOnSpellHitDealt,
		Outcome:        core.OutcomeLanded,
		ClassSpellMask: RogueSpellGarrote | RogueSpellAmbush,
		Handler: func(sim *core.Simulation, spell *core.Spell, result *core.SpellResult) {
			rogue.AddComboPoints(sim, 1, initMetrics)
		},
	})
}

func (rogue *Rogue) registerGhostlyStrike() {
	if !rogue.Talents.GhostlyStrike {
		return
	}

	pointMetric := rogue.NewComboPointMetrics(core.ActionID{SpellID: 14278})
	rogue.GhostlyStrike = rogue.GetOrRegisterSpell(core.SpellConfig{
		SpellID:        14278,
		ClassSpellMask: RogueSpellGhostlyStrike,
		SpellSchool:    core.SpellSchoolPhysical,
		DefenseType:    core.DefenseTypeMelee,
		Flags:          core.SpellFlagAPL | core.SpellFlagMeleeMetrics | SpellFlagBuilder,
		ProcMask:       core.ProcMaskMeleeMHSpecial,
		MaxRange:       core.MaxMeleeRange,

		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD: time.Second,
			},
			CD: core.Cooldown{
				Timer:    rogue.NewTimer(),
				Duration: time.Second * 20,
			},
			IgnoreHaste: true,
		},
		EnergyCost: core.EnergyCostOptions{
			Cost:   40,
			Refund: 0.8,
		},

		DamageMultiplier: 1.25,
		ThreatMultiplier: 1,

		BonusCoefficient: 1,

		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			rogue.BreakStealth(sim)

			// Dodge Aura NYI

			baseDamage := rogue.MHWeaponDamage(sim, spell.MeleeAttackPower(target))
			result := spell.CalcAndDealDamage(sim, target, baseDamage, spell.OutcomeMeleeSpecialHitAndCrit)
			if result.Landed() {
				rogue.AddComboPoints(sim, 1, pointMetric)
			} else {
				spell.IssueRefund(sim)
			}
		},
	})
}

func (rogue *Rogue) registerImprovedAmbush() {
	if rogue.Talents.ImprovedAmbush == 0 {
		return
	}

	rogue.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_BonusCrit_Percent,
		ClassMask:  RogueSpellAmbush,
		FloatValue: spellData.ImprovedAmbush.ValueAt(rogue.Talents.ImprovedAmbush),
	})
}

func (rogue *Rogue) registerElusiveness() {
	if rogue.Talents.Elusiveness == 0 {
		return
	}

	rogue.AddStaticMod(core.SpellModConfig{
		Kind:      core.SpellMod_Cooldown_Flat,
		ClassMask: RogueSpellVanish,
		TimeValue: -time.Second * 45 * time.Duration(rogue.Talents.Elusiveness),
	})
}

func (rogue *Rogue) registerSerratedBlades() {
	if rogue.Talents.SerratedBlades == 0 {
		return
	}

	rogue.AddStat(stats.ArmorPenetration, 186*float64(rogue.Talents.SerratedBlades))
	rogue.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_DamageDone_Flat,
		ClassMask:  RogueSpellRupture,
		FloatValue: spellData.SerratedBlades.Effect(shared.A_ADD_PCT_MODIFIER, shared.SPELLMOD_DOT).FractionAt(rogue.Talents.SerratedBlades),
	})
}

func (rogue *Rogue) registerPreparation() {
	if !rogue.Talents.Preparation {
		return
	}

	rogue.Preparation = rogue.GetOrRegisterSpell(core.SpellConfig{
		SpellID:        14185,
		ClassSpellMask: RogueSpellPreparation,

		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD: time.Second,
			},
			CD: core.Cooldown{
				Timer:    rogue.NewTimer(),
				Duration: time.Minute * 10,
			},
			IgnoreHaste: true,
		},

		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			if rogue.ColdBlood != nil {
				rogue.ColdBlood.CD.Set(0)
			}
			if rogue.Shadowstep != nil {
				rogue.Shadowstep.CD.Set(0)
			}
			if rogue.Premeditation != nil {
				rogue.Premeditation.CD.Set(0)
			}
			if rogue.Vanish != nil {
				rogue.Vanish.CD.Set(0)
			}
		},
	})

	rogue.AddMajorCooldown(core.MajorCooldown{
		Spell: rogue.Preparation,
		Type:  core.CooldownTypeDPS,
	})
}

func (rogue *Rogue) registerDirtyDeeds() {
	if rogue.Talents.DirtyDeeds == 0 {
		return
	}

	rogue.AddStaticMod(core.SpellModConfig{
		Kind:      core.SpellMod_PowerCost_Flat,
		ClassMask: RogueSpellGarrote,
		IntValue:  -10 * rogue.Talents.DirtyDeeds,
	})

	ddAura := rogue.GetOrRegisterAura(core.Aura{
		Label:    "Dirty Deeds",
		ActionID: core.ActionID{SpellID: 14083},
		Duration: core.NeverExpires,
	}).AttachSpellMod(core.SpellModConfig{
		Kind:       core.SpellMod_DamageDone_Flat,
		ClassMask:  RogueSpellActives,
		FloatValue: 0.1 * float64(rogue.Talents.DirtyDeeds),
	})

	// The threshold is the target's health, so the bonus follows the target of each ability it raises.
	core.MakePermanent(rogue.RegisterAura(core.Aura{
		Label: "Dirty Deeds Trigger",
		OnApplyEffects: func(_ *core.Aura, sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			if !spell.Matches(RogueSpellActives) {
				return
			}
			if active := target.IsExecutePhase35(); active && !ddAura.IsActive() {
				ddAura.Activate(sim)
			} else if !active && ddAura.IsActive() {
				ddAura.Deactivate(sim)
			}
		},
	}))
}

var hemorrhageRank = spellData.Hemorrhage.BySpellID(26864)

func (rogue *Rogue) registerHemorrhage() {
	if !rogue.Talents.Hemorrhage {
		return
	}

	pointMetric := rogue.NewComboPointMetrics(core.ActionID{SpellID: hemorrhageRank.SpellID})
	rogue.Hemorrhage = rogue.GetOrRegisterSpell(core.SpellConfig{
		SpellID:        hemorrhageRank.SpellID,
		ClassSpellMask: RogueSpellHemorrhage,
		SpellSchool:    hemorrhageRank.SpellSchool,
		DefenseType:    hemorrhageRank.DefenseType,
		Flags:          core.SpellFlagAPL | core.SpellFlagMeleeMetrics | SpellFlagBuilder,
		ProcMask:       core.ProcMaskMeleeMHSpecial,
		MaxRange:       core.MaxMeleeRange,

		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD: hemorrhageRank.GCD,
			},
			IgnoreHaste: true,
		},
		EnergyCost: core.EnergyCostOptions{
			Cost:   hemorrhageRank.Cost,
			Refund: 0.8,
		},

		DamageMultiplier: 1.1,
		ThreatMultiplier: 1,

		BonusCoefficient: hemorrhageRank.Direct.BonusCoefficient(),

		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			rogue.BreakStealth(sim)

			baseDamage := rogue.MHNormalizedWeaponDamage(sim, spell.MeleeAttackPower(target))
			result := spell.CalcAndDealDamage(sim, target, baseDamage, spell.OutcomeMeleeSpecialHitAndCrit)
			if result.Landed() {
				rogue.AddComboPoints(sim, 1, pointMetric)
			} else {
				spell.IssueRefund(sim)
			}
		},
	})
}

func (rogue *Rogue) registerMasterOfSubtlety() {
	if rogue.Talents.MasterOfSubtlety == 0 {
		return
	}
	bonus := []float64{0, 0.04, 0.07, 0.1}[rogue.Talents.MasterOfSubtlety]
	rogue.MasterOfSubtletyAura = rogue.GetOrRegisterAura(core.Aura{
		Label:    "Master of Subtlety",
		ActionID: core.ActionID{SpellID: 31223},
		Duration: time.Second * 6,
	}).AttachMultiplicativePseudoStatBuff(&rogue.PseudoStats.DamageDealtMultiplier, 1+bonus)

	// Activated in stealth.go
}

func (rogue *Rogue) registerDeadliness() {
	if rogue.Talents.Deadliness == 0 {
		return
	}

	rogue.MultiplyStat(stats.AttackPower, spellData.Deadliness.MultiplierAt(rogue.Talents.Deadliness))
}

func (rogue *Rogue) registerPremeditation() {
	if !rogue.Talents.Premeditation {
		return
	}

	comboMetrics := rogue.NewComboPointMetrics(core.ActionID{SpellID: 14183})
	shouldTimeout := false
	var added int32

	premedAura := rogue.RegisterAura(core.Aura{
		Label:    "Premed Timeout Aura",
		Duration: time.Second * 10,

		OnGain: func(aura *core.Aura, sim *core.Simulation) {
			shouldTimeout = true
		},
		OnCastComplete: func(aura *core.Aura, sim *core.Simulation, spell *core.Spell) {
			if spell.Flags.Matches(SpellFlagFinisher) && spell.ClassSpellMask == RogueSpellSliceAndDice {
				shouldTimeout = false
			}
		},
		OnSpellHitDealt: func(aura *core.Aura, sim *core.Simulation, spell *core.Spell, result *core.SpellResult) {
			// "You must add to or use those combo points" (14183), so a builder keeps them too.
			if spell.Flags.Matches(SpellFlagFinisher|SpellFlagBuilder) && result.Landed() {
				shouldTimeout = false
			}
		},
		OnExpire: func(aura *core.Aura, sim *core.Simulation) {
			// Remove the points it added, 1 of a rogue who had 4, because the rogue neither used them nor added to them
			if shouldTimeout {
				rogue.AddComboPoints(sim, -added, comboMetrics)
				shouldTimeout = false
			}
		},
	})

	rogue.Premeditation = rogue.RegisterSpell(core.SpellConfig{
		SpellID:        14183,
		Flags:          core.SpellFlagAPL | core.SpellFlagNoOnCastComplete,
		ClassSpellMask: RogueSpellPremeditation,

		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				Cost: 0,
				GCD:  0,
			},
			IgnoreHaste: true,
			CD: core.Cooldown{
				Timer:    rogue.NewTimer(),
				Duration: time.Minute * 2,
			},
		},
		ExtraCastCondition: func(sim *core.Simulation, target *core.Unit) bool {
			return rogue.IsStealthed()
		},

		ApplyEffects: func(sim *core.Simulation, _ *core.Unit, spell *core.Spell) {
			before := rogue.ComboPoints()
			rogue.AddComboPoints(sim, 2, comboMetrics)
			added = rogue.ComboPoints() - before
			premedAura.Activate(sim)
		},
	})

	rogue.AddMajorCooldown(core.MajorCooldown{
		Spell:              rogue.Premeditation,
		Type:               core.CooldownTypeDPS,
		Priority:           core.CooldownPriorityLow,
		AllowSpellQueueing: true,
	})
}

func (rogue *Rogue) registerSinisterCalling() {
	if rogue.Talents.SinisterCalling == 0 {
		return
	}

	rogue.MultiplyStat(stats.Agility, spellData.SinisterCalling.Effect(shared.A_MOD_TOTAL_STAT_PERCENTAGE, 1).MultiplierAt(rogue.Talents.SinisterCalling))
	// Adds to the share of weapon damage: 5 points make Backstab's 150% 155% and Hemorrhage's 110% 115%.
	bonus := spellData.SinisterCalling.Effect(shared.A_ADD_FLAT_MODIFIER, shared.SPELLMOD_EFFECT2).FractionAt(rogue.Talents.SinisterCalling)
	rogue.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_DamageDone_Pct,
		ClassMask:  RogueSpellBackstab,
		FloatValue: bonus / 1.5,
	})
	rogue.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_DamageDone_Pct,
		ClassMask:  RogueSpellHemorrhage,
		FloatValue: bonus / 1.1,
	})
}

func (rogue *Rogue) registerShadowstep() {
	if !rogue.Talents.Shadowstep {
		return
	}

	actionID := core.ActionID{SpellID: 36554}

	// Two buffs, each used up by the abilities in its own spell mask. Neither names Expose Armor, and that of the damage buff
	// (36563) lacks Shiv: in logs it stays up for its full 10 sec through hits of Shiv.
	threatMask := RogueSpellActives &^ RogueSpellExposeArmor
	registerBuff := func(label string, actionID core.ActionID, mod core.SpellModConfig) *core.Aura {
		return rogue.RegisterAura(core.Aura{
			Label:    label,
			ActionID: actionID,
			Duration: time.Second * 10,
			OnSpellHitDealt: func(aura *core.Aura, sim *core.Simulation, spell *core.Spell, result *core.SpellResult) {
				if spell.Matches(mod.ClassMask) {
					aura.Deactivate(sim)
				}
			},
		}).AttachSpellMod(mod)
	}
	rogue.ShadowstepAura = registerBuff("Shadowstep", actionID, core.SpellModConfig{
		Kind:       core.SpellMod_DamageDone_Flat,
		ClassMask:  threatMask &^ RogueSpellShiv,
		FloatValue: 0.2,
	})
	threatAura := registerBuff("Shadowstep - Threat", core.ActionID{SpellID: 44373}, core.SpellModConfig{
		Kind:       core.SpellMod_ThreatMultiplier_Pct,
		ClassMask:  threatMask,
		FloatValue: -0.5,
	})

	rogue.Shadowstep = rogue.RegisterSpell(core.SpellConfig{
		ActionID:       actionID,
		Flags:          core.SpellFlagAPL,
		ClassSpellMask: RogueSpellShadowstep,

		Cast: core.CastConfig{
			IgnoreHaste: true,
			CD: core.Cooldown{
				Timer:    rogue.NewTimer(),
				Duration: time.Second * 30,
			},
		},
		EnergyCost: core.EnergyCostOptions{
			Cost: 10,
		},
		// TODO: Teleport?
		ApplyEffects: func(sim *core.Simulation, _ *core.Unit, spell *core.Spell) {
			spell.RelatedSelfBuff.Activate(sim)
			threatAura.Activate(sim)
		},
		RelatedSelfBuff: rogue.ShadowstepAura,
	})
}
