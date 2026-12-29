package druid

import (
	"time"

	"github.com/wowsims/tbc/sim/common/shared"
	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/stats"
)

func (druid *Druid) ApplyTalents() {
	// Balance
	druid.applyStarlightWrath()
	druid.applyFocusedStarlight()
	druid.applyImprovedMoonfire()
	// Brambles: applied as Thorns aura points in thorns.go
	druid.applyInsectSwarm()
	druid.applyNaturesReach()
	druid.applyVengeance()
	druid.applyCelestialFocus()
	druid.applyLunarGuidance()
	druid.applyNaturesGrace()
	druid.applyMoonglow()
	druid.applyMoonfury()
	druid.applyBalanceOfPower()
	druid.applyDreamstate()
	druid.applyImprovedFaerieFire()
	druid.applyWrathOfCenarius()
	druid.applyForceOfNature()

	// Feral
	druid.applyFuror()
	druid.applyFerocity()
	druid.applyFeralAggression()
	druid.applyFeralInstincts()
	druid.applyPredatoryInstincts()
	druid.applyThickHide()
	druid.applyFeralSwiftness()
	druid.applySharpenedClaws()
	druid.applyShreddingAttacks()
	druid.applyPredatoryStrikes()
	druid.applyPrimalFury()
	druid.applySavageFury()
	druid.applyHeartOfTheWild()
	druid.applySurvivalOfTheFittest()
	druid.applyImprovedLeaderOfThePack()

	// Restoration
	druid.applyNaturalist()
	druid.applyNaturalShapeshifter()
	druid.applyIntensity()
	druid.applySubtlety()
	druid.applyOmenOfClarity()
	druid.applyLivingSpirit()
	druid.applyNaturalPerfection()
}

// applyThickHide increases armor contribution from items by 4/7/10% (ranks 1/2/3).
// Applies to both Armor and BonusArmor equip stats
func (druid *Druid) applyThickHide() {
	if druid.Talents.ThickHide == 0 {
		return
	}

	bonusByRank := [3]float64{0.04, 0.07, 0.10}
	bonus := bonusByRank[druid.Talents.ThickHide-1]
	druid.ApplyEquipScaling(stats.Armor, 1.0+bonus)
	druid.ApplyEquipScaling(stats.BonusArmor, 1.0+bonus)
}

// Predatory Instincts: +2% melee critical strike damage per rank while in Cat or Bear form.
// The client aura (33859 and its ranks) is school-masked to Physical, so it covers every
// physical attack in form (abilities and auto attacks, Ravage included) and nothing else.
func (druid *Druid) applyPredatoryInstincts() {
	if druid.Talents.PredatoryInstincts == 0 {
		return
	}

	druid.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_CritMultiplier_Pct,
		School:     core.SpellSchoolPhysical,
		FloatValue: spellData.PredatoryInstincts.Effect(shared.A_MOD_CRIT_DAMAGE_BONUS, 1).FractionAt(druid.Talents.PredatoryInstincts),
	})
}

func (druid *Druid) applyForceOfNature() {
	if !druid.Talents.ForceOfNature {
		return
	}

	druid.registerForceOfNatureCD()
}

func (druid *Druid) applyWrathOfCenarius() {
	if druid.Talents.WrathOfCenarius == 0 {
		return
	}

	druid.AddStaticMod(core.SpellModConfig{
		ClassMask:  DruidSpellWrath,
		Kind:       core.SpellMod_BonusCoeffecient_Flat,
		FloatValue: spellData.WrathOfCenarius.EffectAt(1).FractionAt(druid.Talents.WrathOfCenarius),
	})

	druid.AddStaticMod(core.SpellModConfig{
		ClassMask:  DruidSpellStarfire,
		Kind:       core.SpellMod_BonusCoeffecient_Flat,
		FloatValue: 0.04 * float64(druid.Talents.WrathOfCenarius),
	})
}

func (druid *Druid) applyImprovedFaerieFire() {
	if druid.Talents.ImprovedFaerieFire == 0 {
		return
	}
}

func (druid *Druid) applyDreamstate() {
	if druid.Talents.Dreamstate == 0 {
		return
	}

	mp5Bonus := []float64{0, 0.04, 0.07, 0.1}[druid.Talents.Dreamstate]
	druid.AddStatDependency(stats.Intellect, stats.MP5, mp5Bonus)
}

func (druid *Druid) applyBalanceOfPower() {
	if druid.Talents.BalanceOfPower == 0 {
		return
	}

	core.MakePermanent(druid.RegisterAura(core.Aura{
		Label:      "Balance of Power",
		BuildPhase: core.CharacterBuildPhaseTalents,
		ActionID:   core.ActionID{SpellID: 33596},
	}).AttachSpellMod(core.SpellModConfig{
		// See https://www.wowhead.com/tbc/spell=33596/balance-of-power
		// Importantly does not seem to affect Insect Swarm
		ClassMask:  DruidSpellWrath | DruidSpellStarfire | DruidSpellMoonfire,
		Kind:       core.SpellMod_BonusHit_Percent,
		FloatValue: 2.0 * float64(druid.Talents.BalanceOfPower),
	})).ApplyOnGain(func(aura *core.Aura, sim *core.Simulation) {
		if druid.Env.MeasuringStats {
			druid.AddStatDynamic(sim, stats.SpellHitPercent, 2.0*float64(druid.Talents.BalanceOfPower))
		}
	}).ApplyOnExpire(func(aura *core.Aura, sim *core.Simulation) {
		if druid.Env.MeasuringStats {
			druid.AddStatDynamic(sim, stats.SpellHitPercent, -2.0*float64(druid.Talents.BalanceOfPower))
		}
	})
}

func (druid *Druid) applyMoonfury() {
	if druid.Talents.Moonfury == 0 {
		return
	}

	druid.AddStaticMod(core.SpellModConfig{
		ClassMask:  DruidSpellWrath | DruidSpellStarfire | DruidSpellMoonfire,
		Kind:       core.SpellMod_DamageDone_Flat,
		FloatValue: spellData.Moonfury.Effect(shared.A_ADD_PCT_MODIFIER, shared.SPELLMOD_DAMAGE).FractionAt(druid.Talents.Moonfury),
	})
}

func (druid *Druid) applyMoonglow() {
	if druid.Talents.Moonglow == 0 {
		return
	}

	druid.AddStaticMod(core.SpellModConfig{
		ClassMask:  DruidSpellMoonfire | DruidSpellStarfire | DruidSpellWrath | DruidSpellHealingTouch | DruidSpellRegrowth | DruidSpellRejuvenation,
		FloatValue: -0.03 * float64(druid.Talents.Moonglow),
		Kind:       core.SpellMod_PowerCost_Pct_Add,
	})
}

func (druid *Druid) applyNaturesGrace() {
	if !druid.Talents.NaturesGrace {
		return
	}

	lastProcAt := time.Duration(-1)

	aura := druid.RegisterAura(core.Aura{
		Label:    "Nature's Grace",
		ActionID: core.ActionID{SpellID: 16886},
		Duration: time.Second * 15,
		OnReset: func(aura *core.Aura, sim *core.Simulation) {
			lastProcAt = -1
		},
		OnCastComplete: func(aura *core.Aura, sim *core.Simulation, spell *core.Spell) {
			if spell.CurCast.CastTime == 0 {
				return
			}
			// Only consume if the aura was already active when this cast started;
			// a cast in flight when the proc landed did not benefit from it.
			if aura.TimeActive(sim) < spell.CurCast.CastTime {
				return
			}
			// A proc that landed during this cast re-arms the buff for the next
			// cast instead of being consumed by this one.
			if lastProcAt > sim.CurrentTime-spell.CurCast.CastTime {
				return
			}

			aura.Deactivate(sim)
		},
	}).AttachSpellMod(core.SpellModConfig{
		ClassMask: DruidSpellStarfire | DruidSpellWrath,
		Kind:      core.SpellMod_CastTime_Flat,
		TimeValue: time.Millisecond * -500,
	})

	druid.procNaturesGrace = func(sim *core.Simulation) {
		lastProcAt = sim.CurrentTime
		aura.Activate(sim)
	}

	// Wrath's crits give it in wrath.go, as the missile launches.
	druid.MakeProcTriggerAura(core.ProcTrigger{
		Name:               "Nature's Grace Trigger",
		Callback:           core.CallbackOnSpellHitDealt,
		ClassSpellMask:     DruidSpellStarfire | DruidSpellMoonfire,
		Outcome:            core.OutcomeCrit,
		TriggerImmediately: true,
		Handler: func(sim *core.Simulation, spell *core.Spell, result *core.SpellResult) {
			druid.procNaturesGrace(sim)
		},
	})
}

func (druid *Druid) applyLunarGuidance() {
	if druid.Talents.LunarGuidance == 0 {
		return
	}

	spellDamageBonus := []float64{0, 0.08, 0.16, 0.25}[druid.Talents.LunarGuidance]
	druid.AddStatDependency(stats.Intellect, stats.SpellDamage, spellDamageBonus)
}

func (druid *Druid) applyCelestialFocus() {
	if druid.Talents.CelestialFocus == 0 {
		return
	}
}

func (druid *Druid) applyVengeance() {
	if druid.Talents.Vengeance == 0 {
		return
	}

	druid.AddStaticMod(core.SpellModConfig{
		ClassMask:  DruidSpellWrath | DruidSpellStarfire | DruidSpellMoonfire,
		Kind:       core.SpellMod_CritMultiplier_Flat,
		FloatValue: spellData.Vengeance.FractionAt(druid.Talents.Vengeance),
	})
}

func (druid *Druid) applyNaturesReach() {
	if druid.Talents.NaturesReach == 0 {
		return
	}

	// druid.AddStaticMod(core.SpellModConfig{
	// 	ClassMask:  DruidSpellsBalance | DruidSpellFearieFireFeral,
	// 	Kind:       ****BONUS RANGE**** most likely irrelevant for sim
	// 	FloatValue: 10.0 * float64(druid.Talents.NaturesReach),
	// })
}

func (druid *Druid) applyInsectSwarm() {
	if !druid.Talents.InsectSwarm {
		return
	}

	druid.registerInsectSwarmSpell()
}

func (druid *Druid) applyStarlightWrath() {
	if druid.Talents.StarlightWrath == 0 {
		return
	}

	druid.AddStaticMod(core.SpellModConfig{
		ClassMask: DruidSpellStarfire | DruidSpellWrath,
		Kind:      core.SpellMod_CastTime_Flat,
		TimeValue: time.Millisecond * time.Duration(-100*druid.Talents.StarlightWrath),
	})
}

func (druid *Druid) applyFocusedStarlight() {
	if druid.Talents.FocusedStarlight == 0 {
		return
	}

	druid.AddStaticMod(core.SpellModConfig{
		ClassMask:  DruidSpellStarfire | DruidSpellWrath,
		Kind:       core.SpellMod_BonusCrit_Percent,
		FloatValue: 2 * float64(druid.Talents.FocusedStarlight),
	})
}

func (druid *Druid) applyIntensity() {
	if druid.Talents.Intensity == 0 {
		return
	}

	// Allows 10% per rank of mana regeneration to continue while casting
	druid.PseudoStats.SpiritRegenRateCasting += spellData.Intensity.Effect(shared.A_MOD_MANA_REGEN_INTERRUPT, 0).FractionAt(druid.Talents.Intensity)
	druid.UpdateManaRegenRates()

	// Enrage instantly generates additional rage per rank (4/7/10)
	druid.IntensityEnrageRageBonus = []float64{0, 4, 7, 10}[druid.Talents.Intensity]
}

func (druid *Druid) applyImprovedMoonfire() {
	if druid.Talents.ImprovedMoonfire == 0 {
		return
	}

	// 5% per point damage increase to Moonfire and its DoT
	druid.AddStaticMod(core.SpellModConfig{
		ClassMask:  DruidSpellMoonfire,
		Kind:       core.SpellMod_DamageDone_Flat,
		FloatValue: spellData.ImprovedMoonfire.Effect(shared.A_ADD_PCT_MODIFIER, shared.SPELLMOD_DAMAGE).FractionAt(druid.Talents.ImprovedMoonfire),
	})

	// 5% per point chance to crit with Moonfire
	druid.AddStaticMod(core.SpellModConfig{
		ClassMask:  DruidSpellMoonfire,
		Kind:       core.SpellMod_BonusCrit_Percent,
		FloatValue: spellData.ImprovedMoonfire.Effect(shared.A_ADD_FLAT_MODIFIER, shared.SPELLMOD_CRITICAL_CHANCE).ValueAt(druid.Talents.ImprovedMoonfire),
	})
}

func (druid *Druid) applyNaturalShapeshifter() {
	if druid.Talents.NaturalShapeshifter == 0 {
		return
	}

	druid.AddStaticMod(core.SpellModConfig{
		ClassMask:  DruidSpellCatForm | DruidSpellBearForm | DruidSpellMoonkinForm,
		Kind:       core.SpellMod_PowerCost_Pct_Add,
		FloatValue: -0.1 * float64(druid.Talents.NaturalShapeshifter),
	})
}

func (druid *Druid) applyNaturalist() {
	if druid.Talents.Naturalist == 0 {
		return
	}

	druid.PseudoStats.SchoolDamageDealtMultiplier[stats.SchoolIndexPhysical] *= spellData.Naturalist.Effect(shared.A_MOD_DAMAGE_PERCENT_DONE, 1).MultiplierAt(druid.Talents.Naturalist)
}

func (druid *Druid) applyHeartOfTheWild() {
	if druid.Talents.HeartOfTheWild == 0 {
		return
	}

	// +4% Intellect per rank (all forms, always active).
	// The Cat/Bear form-specific bonuses (+2% AP, +4% Stamina) are handled
	// dynamically in RegisterCatFormAura / RegisterBearFormAura.
	druid.MultiplyStat(stats.Intellect, spellData.HeartOfTheWild.Effect(shared.A_MOD_TOTAL_STAT_PERCENTAGE, 3).MultiplierAt(druid.Talents.HeartOfTheWild))
}

func (druid *Druid) applySurvivalOfTheFittest() {
	if druid.Talents.SurvivalOfTheFittest == 0 {
		return
	}

	mult := spellData.SurvivalOfTheFittest.Effect(shared.A_MOD_TOTAL_STAT_PERCENTAGE, -1).MultiplierAt(druid.Talents.SurvivalOfTheFittest)
	for _, s := range []stats.Stat{stats.Stamina, stats.Strength, stats.Agility, stats.Intellect, stats.Spirit} {
		druid.MultiplyStat(s, mult)
	}
	druid.AddReducedCritTakenPercent(-spellData.SurvivalOfTheFittest.Effect(shared.A_MOD_ATTACKER_MELEE_CRIT_CHANCE, 0).FractionAt(druid.Talents.SurvivalOfTheFittest))
}

func (druid *Druid) applySharpenedClaws() {
	if druid.Talents.SharpenedClaws == 0 {
		return
	}
	bonus := stats.Stats{
		stats.PhysicalCritPercent: float64(druid.Talents.SharpenedClaws) * 2.0,
	}
	druid.CatFormAura.AttachStatsBuff(bonus)
	druid.BearFormAura.AttachStatsBuff(bonus)
}

func (druid *Druid) applyFeralSwiftness() {
	if druid.Talents.FeralSwiftness == 0 {
		return
	}
	bonus := stats.Stats{
		stats.DodgeRating: core.DodgeRatingPerDodgePercent * 2.0 * float64(druid.Talents.FeralSwiftness),
	}
	druid.CatFormAura.AttachStatsBuff(bonus)
	druid.BearFormAura.AttachStatsBuff(bonus)
}

func (druid *Druid) applyPredatoryStrikes() {
	if druid.Talents.PredatoryStrikes == 0 {
		return
	}
	bonus := stats.Stats{
		stats.AttackPower: float64(druid.Talents.PredatoryStrikes) * 0.5 * core.CharacterLevel,
	}
	druid.CatFormAura.AttachStatsBuff(bonus)
	druid.BearFormAura.AttachStatsBuff(bonus)
}

// applyFuror gives a 20% chance per rank to gain 40 energy when shifting into
// Cat Form, or 10 rage when shifting into Bear Form.
func (druid *Druid) applyFuror() {
	if druid.Talents.Furor == 0 {
		return
	}

	druid.FurorProcChance = spellData.Furor.FractionAt(druid.Talents.Furor)
}

func (druid *Druid) applyFerocity() {
	if druid.Talents.Ferocity == 0 {
		return
	}

	druid.AddStaticMod(core.SpellModConfig{
		ClassMask: DruidSpellRake | DruidSpellMangleCat,
		Kind:      core.SpellMod_PowerCost_Flat,
		IntValue:  -druid.Talents.Ferocity,
	})

	druid.AddStaticMod(core.SpellModConfig{
		ClassMask: DruidSpellMangleBear | DruidSpellMaul | DruidSpellSwipe,
		Kind:      core.SpellMod_PowerCost_Flat,
		IntValue:  -druid.Talents.Ferocity,
	})
}

func (druid *Druid) applySavageFury() {
	if druid.Talents.SavageFury == 0 {
		return
	}

	druid.AddStaticMod(core.SpellModConfig{
		ClassMask:  DruidSpellMangleCat | DruidSpellRake,
		Kind:       core.SpellMod_DamageDone_Flat,
		FloatValue: spellData.SavageFury.Effect(shared.A_ADD_PCT_MODIFIER, shared.SPELLMOD_DAMAGE).FractionAt(druid.Talents.SavageFury),
	})
}

func (druid *Druid) applyFeralAggression() {
	if druid.Talents.FeralAggression == 0 {
		return
	}

	druid.AddStaticMod(core.SpellModConfig{
		ClassMask:  DruidSpellFerociousBite,
		Kind:       core.SpellMod_DamageDone_Flat,
		FloatValue: spellData.FeralAggression.Effect(shared.A_ADD_PCT_MODIFIER, shared.SPELLMOD_DAMAGE).FractionAt(druid.Talents.FeralAggression),
	})
}

func (druid *Druid) applyShreddingAttacks() {
	if druid.Talents.ShreddingAttacks == 0 {
		return
	}

	druid.AddStaticMod(core.SpellModConfig{
		ClassMask: DruidSpellShred,
		Kind:      core.SpellMod_PowerCost_Flat,
		IntValue:  -9 * druid.Talents.ShreddingAttacks,
	})

	druid.AddStaticMod(core.SpellModConfig{
		ClassMask: DruidSpellLacerate,
		Kind:      core.SpellMod_PowerCost_Flat,
		IntValue:  -druid.Talents.ShreddingAttacks,
	})
}

func (druid *Druid) applyPrimalFury() {
	if druid.Talents.PrimalFury == 0 {
		return
	}

	procChance := 0.5 * float64(druid.Talents.PrimalFury)
	actionID := core.ActionID{SpellID: 37117}
	rageMetrics := druid.NewRageMetrics(actionID)
	cpMetrics := druid.NewComboPointMetrics(actionID)

	// Cat form: +1 combo point on builder crits.
	druid.MakeProcTriggerAura(core.ProcTrigger{
		Name:           "Primal Fury (Cat)",
		ActionID:       actionID,
		Callback:       core.CallbackOnSpellHitDealt,
		ClassSpellMask: DruidSpellBuilder,
		Outcome:        core.OutcomeCrit,
		ProcChance:     procChance,
		ExtraCondition: func(_ *core.Simulation, _ *core.Spell, _ *core.SpellResult) bool {
			return druid.InForm(Cat)
		},
		Handler: func(sim *core.Simulation, _ *core.Spell, _ *core.SpellResult) {
			druid.AddComboPoints(sim, 1, cpMetrics)
		},
	})

	// Bear form: +5 rage on auto-attack crits.
	druid.MakeProcTriggerAura(core.ProcTrigger{
		Name:       "Primal Fury (Bear)",
		ActionID:   actionID,
		Callback:   core.CallbackOnSpellHitDealt,
		ProcMask:   core.ProcMaskMelee,
		Outcome:    core.OutcomeCrit,
		ProcChance: procChance,
		ExtraCondition: func(_ *core.Simulation, _ *core.Spell, _ *core.SpellResult) bool {
			return druid.InForm(Bear)
		},
		Handler: func(sim *core.Simulation, _ *core.Spell, _ *core.SpellResult) {
			druid.AddRage(sim, 5, rageMetrics)
		},
	})
}

func (druid *Druid) applyImprovedLeaderOfThePack() {
	if !druid.Talents.LeaderOfThePack || druid.Talents.ImprovedLeaderOfThePack == 0 {
		return
	}

	// Improved LotP: crits heal the druid for 2/4% max health, 6s ICD.
	healthShare := 0.02 * float64(druid.Talents.ImprovedLeaderOfThePack)
	healingSpell := druid.RegisterSpell(Cat|Bear, core.SpellConfig{
		ActionID:         core.ActionID{SpellID: 34299},
		SpellSchool:      core.SpellSchoolPhysical,
		ProcMask:         core.ProcMaskEmpty,
		Flags:            core.SpellFlagHelpful | core.SpellFlagNoOnCastComplete | core.SpellFlagPassiveSpell | core.SpellFlagIgnoreModifiers,
		DamageMultiplier: 1,
		ThreatMultiplier: 0,

		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			spell.CalcAndDealHealing(sim, target, healthShare*spell.Unit.MaxHealth(), spell.OutcomeHealing)
		},
	})

	druid.MakeProcTriggerAura(core.ProcTrigger{
		Name:     "Improved Leader of the Pack",
		Callback: core.CallbackOnSpellHitDealt,
		ProcMask: core.ProcMaskMeleeOrRanged,
		Outcome:  core.OutcomeCrit,
		ICD:      time.Second * 6,
		ExtraCondition: func(_ *core.Simulation, _ *core.Spell, _ *core.SpellResult) bool {
			return druid.InForm(Cat | Bear)
		},
		Handler: func(sim *core.Simulation, _ *core.Spell, _ *core.SpellResult) {
			healingSpell.Cast(sim, &druid.Unit)
		},
	})
}

func (druid *Druid) applyFeralInstincts() {
	if druid.Talents.FeralInstinct == 0 {
		return
	}

	// Adds 5/10/15 to the 30% more threat of the form's passive (21178), so 45% with all three points.
	bonus := spellData.FeralInstinct.Effect(shared.A_ADD_FLAT_MODIFIER, shared.SPELLMOD_ALL_EFFECTS).FractionAt(druid.Talents.FeralInstinct)
	druid.BearFormAura.AttachMultiplicativePseudoStatBuff(&druid.PseudoStats.ThreatMultiplier, (bearFormThreatMultiplier+bonus)/bearFormThreatMultiplier)
}

func (druid *Druid) applySubtlety() {
	if druid.Talents.Subtlety == 0 {
		return
	}

	// Reduces the threat caused by healing/damage spells by 4/8/12/16/20% per rank.
	druid.AddStaticMod(core.SpellModConfig{
		ClassMask:  DruidHealingSpells | DruidDamagingSpells,
		Kind:       core.SpellMod_ThreatMultiplier_Pct,
		FloatValue: -0.04 * float64(druid.Talents.Subtlety),
	})
}

func (druid *Druid) applyLivingSpirit() {
	if druid.Talents.LivingSpirit == 0 {
		return
	}

	// Increases total Spirit by 5/10/15% per rank.
	druid.MultiplyStat(stats.Spirit, spellData.LivingSpirit.MultiplierAt(druid.Talents.LivingSpirit))
}

func (druid *Druid) applyNaturalPerfection() {
	if druid.Talents.NaturalPerfection == 0 {
		return
	}

	// Increases spell critical strike chance by 1/2/3% per rank.
	druid.AddStat(stats.SpellCritPercent, float64(druid.Talents.NaturalPerfection))
}
