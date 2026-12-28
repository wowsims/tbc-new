package warlock

import (
	"time"

	"github.com/wowsims/tbc/sim/common/shared"
	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
)

func (warlock *Warlock) applyAfflictionTalents() {
	warlock.applySuppression()
	warlock.applyImprovedCorruption()
	warlock.applyImprovedDrainSoul()
	warlock.registerAmplifyCurse()
	warlock.applyImprovedCurseOfAgony()
	warlock.applyNightfall()
	warlock.applyEmpoweredCorruption()
	warlock.applyShadowEmbrace()
	warlock.applyShadowMastery()
	warlock.applyContagion()
	warlock.applyUnstableAffliction()
}

func (warlock *Warlock) applyDemonologyTalents() {
	warlock.appyImprovedImp()
	warlock.applyDemonicEmbrace()
	warlock.applyFelIntellect()
	warlock.applyFelStamina()
	warlock.applyImprovedSayaad()
	warlock.applyUnholyPower()
	warlock.applyDemonicSacrifice()
	warlock.applyMasterDemonologist()
	warlock.applySoulLink()
	warlock.applyDemonicKnowledge()
	warlock.applyDemonicTactics()

}

func (warlock *Warlock) applyDestructionTalents() {
	warlock.applyCataclysm()
	warlock.applyBane()
	warlock.applyImprovedFirebolt()
	warlock.applyImprovedLashOfPain()
	warlock.applyDevastation()
	warlock.applyShadowburn()
	warlock.applyImprovedShadowBolt()
	warlock.applyDestructiveReach()
	warlock.applyImprovedSearingPain()
	warlock.applyImprovedImmolate()
	warlock.applyRuin()
	warlock.applyEmberstorm()
	warlock.applyBacklash()
	warlock.applyConflagrate()
	warlock.applySoulLeech()
	warlock.applyShadowAndFlame()
	warlock.applyShadowfury()
}

/*
Affliction
Skipping the following (for now)
- Soul Siphon -> included in drain_life.go
- Improved Life Tap -> included in lifetap.go
- Empowered Corruption -> included in corruption.go
- Siphon Life -> implemented in siphon_life.go
- Fel Concentration
- Grim Reach
- Shadow Embrace -> implemented in corruption.go, curseOfAgony.go, siphon_life.go, and seed.go
- Curse of Weakness
- Curse of Exhaustion
- Dark Pact
- Improved Howl of Terror
*/
func (warlock *Warlock) applySuppression() {
	if warlock.Talents.Suppression == 0 {
		return
	}

	warlock.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_BonusHit_Percent,
		FloatValue: spellData.Suppression.ValueAt(warlock.Talents.Suppression),
		ClassMask:  WarlockAfflictionSpells,
	})
}

func (warlock *Warlock) applyImprovedCorruption() {
	if warlock.Talents.ImprovedCorruption == 0 {
		return
	}

	warlock.AddStaticMod(core.SpellModConfig{
		Kind:      core.SpellMod_CastTime_Flat,
		TimeValue: time.Millisecond * (-400 * time.Duration(warlock.Talents.ImprovedCorruption)),
		ClassMask: WarlockSpellCorruption,
	})
}

// The mana for a target that dies under Drain Soul is not modelled.
func (warlock *Warlock) applyImprovedDrainSoul() {
	if warlock.Talents.ImprovedDrainSoul == 0 {
		return
	}

	warlock.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_ThreatMultiplier_Pct,
		FloatValue: spellData.ImprovedDrainSoul.Effect(shared.A_ADD_PCT_MODIFIER, shared.SPELLMOD_THREAT).FractionAt(warlock.Talents.ImprovedDrainSoul),
		ClassMask: WarlockAfflictionSpells | WarlockSpellSiphonLife | WarlockSpellUnstableAffliction |
			WarlockSpellSeedOfCorruptionExplosion,
	})
}

func (warlock *Warlock) registerAmplifyCurse() {
	if !warlock.Talents.AmplifyCurse {
		return
	}

	actionID := core.ActionID{SpellID: 18288}

	warlock.AmplifyCurseAura = warlock.GetOrRegisterAura(core.Aura{
		Label:    "Amplify Curse",
		Tag:      "Affliction",
		ActionID: actionID,
		Duration: time.Second * 30,
		OnExpire: func(aura *core.Aura, sim *core.Simulation) {
			// 18288 has Cooldown On Event: its cooldown starts when the aura ends.
			warlock.AmplifyCurse.CD.Use(sim)
		},
		OnCastComplete: func(aura *core.Aura, sim *core.Simulation, spell *core.Spell) {
			if spell.Matches(WarlockSpellCurseOfAgony | WarlockSpellCurseOfDoom) {
				warlock.AmplifyCurseAura.Deactivate(sim)
			}
		},
	})

	warlock.AmplifyCurse = warlock.RegisterSpell(core.SpellConfig{
		ActionID: actionID,
		Flags:    core.SpellFlagAPL,
		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				NonEmpty: true,
			},
			CD: core.Cooldown{
				Timer:    warlock.NewTimer(),
				Duration: time.Minute * 3,
			},
		},
		ExtraCastCondition: func(sim *core.Simulation, target *core.Unit) bool {
			return !warlock.AmplifyCurseAura.IsActive()
		},
		ApplyEffects: func(sim *core.Simulation, _ *core.Unit, _ *core.Spell) {
			warlock.AmplifyCurseAura.Activate(sim)
		},
	})

	warlock.AddMajorCooldown(core.MajorCooldown{
		Spell: warlock.AmplifyCurse,
		Type:  core.CooldownTypeDPS,
	})
}

func (warlock *Warlock) applyImprovedCurseOfAgony() {
	if warlock.Talents.ImprovedCurseOfAgony == 0 {
		return
	}

	warlock.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_DotDamageDone_Pct,
		FloatValue: spellData.ImprovedCurseOfAgony.FractionAt(warlock.Talents.ImprovedCurseOfAgony),
		ClassMask:  WarlockSpellCurseOfAgony,
	})

}

func (warlock *Warlock) applyNightfall() {
	if warlock.Talents.Nightfall == 0 {
		return
	}

	warlock.NightfallProcAura = warlock.MakeProcTriggerAura(core.ProcTrigger{
		Name:            "Shadow Trance",
		MetricsActionID: core.ActionID{SpellID: 17941},
		Duration:        time.Second * 10,
		ClassSpellMask:  WarlockSpellShadowBolt,
		Callback:        core.CallbackOnCastComplete,
		Handler: func(sim *core.Simulation, spell *core.Spell, result *core.SpellResult) {
			if spell.CurCast.CastTime != 0 {
				return
			}
			warlock.NightfallProcAura.Deactivate(sim)
		},
	}).AttachSpellMod(core.SpellModConfig{
		Kind:       core.SpellMod_CastTime_Pct,
		FloatValue: -1.0,
		ClassMask:  WarlockSpellShadowBolt,
	})

	warlock.MakeProcTriggerAura(core.ProcTrigger{
		Name:           "Nightfall",
		ClassSpellMask: WarlockSpellCorruption | WarlockSpellDrainLife,
		ProcChance:     spellData.Nightfall.ProcChanceAt(warlock.Talents.Nightfall),
		Callback:       core.CallbackOnPeriodicDamageDealt,
		Handler: func(sim *core.Simulation, spell *core.Spell, result *core.SpellResult) {
			warlock.NightfallProcAura.Activate(sim)
		},
	})
}

func (warlock *Warlock) applyEmpoweredCorruption() {
	if warlock.Talents.EmpoweredCorruption == 0 {
		return
	}

	warlock.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_DotBonusCoeffecient_Flat,
		FloatValue: spellData.EmpoweredCorruption.Effect(shared.A_ADD_FLAT_MODIFIER, shared.SPELLMOD_BONUS_MULTIPLIER).FractionAt(warlock.Talents.EmpoweredCorruption),
		ClassMask:  WarlockSpellCorruption,
	})
}

func (warlock *Warlock) applyShadowEmbrace() {
	if warlock.Talents.ShadowEmbrace == 0 {
		return
	}

	warlock.ShadowEmbraceAura = core.ShadowEmbraceAura(warlock.CurrentTarget, warlock.Talents.ShadowEmbrace)
	warlock.MakeProcTriggerAura(core.ProcTrigger{
		Name:           "Shadow Embrace Trigger" + warlock.Label,
		Callback:       core.CallbackOnSpellHitDealt,
		Outcome:        core.OutcomeLanded,
		ClassSpellMask: WarlockShadowEmbraceSpells,
		Handler: func(sim *core.Simulation, _ *core.Spell, _ *core.SpellResult) {
			warlock.ShadowEmbraceAura.Activate(sim)
		},
	})

}

func (warlock *Warlock) applyShadowMastery() {
	if warlock.Talents.ShadowMastery == 0 {
		return
	}

	warlock.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_DamageDone_Flat,
		FloatValue: spellData.ShadowMastery.Effect(shared.A_ADD_PCT_MODIFIER, shared.SPELLMOD_DAMAGE).FractionAt(warlock.Talents.ShadowMastery),
		ClassMask:  WarlockShadowDamage,
	})
}

func (warlock *Warlock) applyContagion() {
	if warlock.Talents.Contagion == 0 {
		return
	}

	warlock.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_DamageDone_Flat,
		FloatValue: spellData.Contagion.Effect(shared.A_ADD_PCT_MODIFIER, shared.SPELLMOD_DOT).FractionAt(warlock.Talents.Contagion),
		ClassMask:  WarlockContagionSpells,
	})
}

func (warlock *Warlock) applyUnstableAffliction() {
	if warlock.Talents.UnstableAffliction {
		warlock.registerUnstableAffliction()
	}
}

/*
Demonology
Skipping the following:
  - Improved Healthstone
  - Improved Health Funnel
  - Improved Voidwalker
  - Fel Domination
  - Demonic Aegis -> implemented in armors.go
  - Mana Feed -> applied in lifetap.go
*/
func (warlock *Warlock) appyImprovedImp() {
	if warlock.Talents.ImprovedImp == 0 || warlock.Options.SacrificeSummon {
		return
	}

	warlock.Imp.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_DamageDone_Flat,
		FloatValue: spellData.ImprovedImp.FractionAt(warlock.Talents.ImprovedImp),
		ClassMask:  WarlockSpellImpFireBolt,
	})
}

func (warlock *Warlock) applyDemonicEmbrace() {
	if warlock.Talents.DemonicEmbrace == 0 {
		return
	}

	warlock.MultiplyStat(stats.Stamina, 1.0+(0.03)*float64(warlock.Talents.DemonicEmbrace))
	warlock.MultiplyStat(stats.Spirit, 1.0-(0.01)*float64(warlock.Talents.DemonicEmbrace))
}

func (warlock *Warlock) applyFelIntellect() {
	if warlock.Talents.FelIntellect == 0 {
		return
	}

	warlock.MultiplyStat(stats.Mana, 1.0+(0.01)*float64(warlock.Talents.FelIntellect))
	for _, pet := range warlock.Pets {
		pet.MultiplyStat(stats.Mana, 1+(0.05)*float64(warlock.Talents.FelIntellect))
	}

}

func (warlock *Warlock) applyImprovedSayaad() {
	if warlock.Talents.ImprovedSayaad == 0 || warlock.Options.SacrificeSummon {
		return
	}

	//This might not actually increase the damage, find a source to prove this
	warlock.Succubus.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_DamageDone_Flat,
		FloatValue: 0.1 * float64(warlock.Talents.ImprovedSayaad),
		ClassMask:  WarlockSpellSuccubusLashOfPain,
	})
}

func (warlock *Warlock) applyFelStamina() {
	if warlock.Talents.FelStamina == 0 {
		return
	}

	warlock.MultiplyStat(stats.Health, spellData.FelStamina.Effect(shared.A_MOD_INCREASE_HEALTH_PERCENT, 0).MultiplierAt(warlock.Talents.FelStamina))
	for _, pet := range warlock.Pets {
		pet.MultiplyStat(stats.Health, 1+(0.05)*float64(warlock.Talents.FelStamina))
	}

}

func (warlock *Warlock) applyUnholyPower() {
	if warlock.Talents.UnholyPower == 0 || warlock.Options.SacrificeSummon {
		return
	}

	for _, pet := range warlock.Pets {
		if pet != &warlock.Imp.Pet {
			pet.PseudoStats.SchoolDamageDealtMultiplier[stats.SchoolIndexPhysical] *= spellData.UnholyPower.MultiplierAt(warlock.Talents.UnholyPower)
		}
	}

	warlock.Imp.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_DamageDone_Flat,
		FloatValue: spellData.UnholyPower.FractionAt(warlock.Talents.UnholyPower),
		ClassMask:  WarlockSpellImpFireBolt,
	})
}

func (warlock *Warlock) applyDemonicSacrifice() {
	if !warlock.Talents.DemonicSacrifice || warlock.Options.SacrificeSummon == false {
		return
	}

	switch warlock.Options.Summon {
	case proto.WarlockOptions_Succubus:
		warlock.PseudoStats.SchoolDamageDealtMultiplier[stats.SchoolIndexShadow] *= 1.15
	case proto.WarlockOptions_Imp:
		warlock.PseudoStats.SchoolDamageDealtMultiplier[stats.SchoolIndexFire] *= 1.15
	case proto.WarlockOptions_Felguard:
		warlock.PseudoStats.SchoolDamageDealtMultiplier[stats.SchoolIndexShadow] *= 1.10
		warlock.applyDemonicSacrificeManaRegen(core.ActionID{SpellID: 18788}, 0.02)
	case proto.WarlockOptions_Felhunter:
		warlock.applyDemonicSacrificeManaRegen(core.ActionID{SpellID: 18792}, 0.03)
	}
}

// Demonic Sacrifice restores a percentage of maximum mana every 4 seconds, which is
// independent of the sim's regular 2 second mana ticks.
func (warlock *Warlock) applyDemonicSacrificeManaRegen(actionID core.ActionID, manaPercent float64) {
	manaMetrics := warlock.NewManaMetrics(actionID)

	warlock.RegisterResetEffect(func(sim *core.Simulation) {
		core.StartPeriodicAction(sim, core.PeriodicActionOptions{
			Period:   time.Second * 4,
			Priority: core.ActionPriorityRegen,
			OnAction: func(sim *core.Simulation) {
				warlock.AddMana(sim, warlock.MaxMana()*manaPercent, manaMetrics)
			},
		})
	})
}

func (warlock *Warlock) applyMasterDemonologist() {
	if warlock.Talents.MasterDemonologist == 0 || warlock.Options.SacrificeSummon == true {
		return
	}
	points := float64(warlock.Talents.MasterDemonologist)

	switch warlock.Options.Summon {

	case proto.WarlockOptions_Imp:
		warlock.MasterDemonologistAura = warlock.NewTemporaryStatsAura("Master Demonologist", core.ActionID{SpellID: (23825 + int32(points))}, stats.Stats{}, core.NeverExpires).Aura
		warlock.MasterDemonologistAura.AttachMultiplicativePseudoStatBuff(&warlock.PseudoStats.ThreatMultiplier, 1.0-0.04*points)
		for _, pet := range warlock.Pets {
			if pet == &warlock.Imp.Pet {
				pet.PseudoStats.ThreatMultiplier *= 1.0 - 0.04*points
			}
		}
	case proto.WarlockOptions_Succubus:
		warlock.MasterDemonologistAura = warlock.NewTemporaryStatsAura("Master Demonologist", core.ActionID{SpellID: (23832 + int32(points))}, stats.Stats{}, core.NeverExpires).Aura
		warlock.MasterDemonologistAura.AttachMultiplicativePseudoStatBuff(&warlock.PseudoStats.DamageDealtMultiplier, 1.0+0.02*points)
		for _, pet := range warlock.Pets {
			if pet == &warlock.Succubus.Pet {
				pet.PseudoStats.DamageDealtMultiplier *= 1.0 + 0.02*points
			}
		}
	case proto.WarlockOptions_Felguard:
		resistsBonus := 0.10 * points * 70
		warlock.MasterDemonologistAura = warlock.NewTemporaryStatsAura("Master Demonologist", core.ActionID{SpellID: (35701 + int32(points))}, stats.Stats{
			stats.ArcaneResistance: resistsBonus,
			stats.FireResistance:   resistsBonus,
			stats.FrostResistance:  resistsBonus,
			stats.NatureResistance: resistsBonus,
			stats.ShadowResistance: resistsBonus,
		}, core.NeverExpires).Aura
		warlock.MasterDemonologistAura.AttachMultiplicativePseudoStatBuff(&warlock.PseudoStats.DamageDealtMultiplier, 1.0+0.01*points)

		for _, pet := range warlock.Pets {
			if pet == &warlock.Felguard.Pet {
				pet.PseudoStats.DamageDealtMultiplier *= 1.0 + 0.01*points
			}
		}
	case proto.WarlockOptions_Voidwalker:
		warlock.MasterDemonologistAura = warlock.NewTemporaryStatsAura("Master Demonologist", core.ActionID{SpellID: (23840 + int32(points))}, stats.Stats{}, core.NeverExpires).Aura
		warlock.MasterDemonologistAura.AttachMultiplicativePseudoStatBuff(&warlock.PseudoStats.SchoolDamageTakenMultiplier[stats.SchoolIndexPhysical], 1.0-0.02*points)
		for _, pet := range warlock.Pets {
			if pet == &warlock.Voidwalker.Pet {
				pet.PseudoStats.SchoolDamageTakenMultiplier[stats.SchoolIndexPhysical] *= 1.0 - 0.02*points
			}
		}
	case proto.WarlockOptions_Felhunter:
		resistsBonus := 0.20 * points * 70
		warlock.MasterDemonologistAura = warlock.NewTemporaryStatsAura("Master Demonologist", core.ActionID{SpellID: (23836 + int32(points))}, stats.Stats{}, core.NeverExpires).Aura
		warlock.MasterDemonologistAura.AttachStatsBuff(stats.Stats{
			stats.ArcaneResistance: resistsBonus,
			stats.FireResistance:   resistsBonus,
			stats.FrostResistance:  resistsBonus,
			stats.NatureResistance: resistsBonus,
			stats.ShadowResistance: resistsBonus,
		})
		for _, pet := range warlock.Pets {
			if pet == &warlock.Felhunter.Pet {
				pet.NewTemporaryStatsAura("Master Demonologist", core.ActionID{SpellID: (23836 + int32(points))}, stats.Stats{
					stats.ArcaneResistance: resistsBonus,
					stats.FireResistance:   resistsBonus,
					stats.FrostResistance:  resistsBonus,
					stats.NatureResistance: resistsBonus,
					stats.ShadowResistance: resistsBonus,
				}, core.NeverExpires)
			}
		}
	}

}

func (warlock *Warlock) applySoulLink() {
	// It ends with the demon.
	if !warlock.Talents.SoulLink || warlock.ActivePet == nil {
		return
	}

	// TODO Add if/while pet is alive
	warlock.PseudoStats.DamageTakenMultiplier *= 0.80
	warlock.PseudoStats.DamageDealtMultiplier *= 1.05

	for _, pet := range warlock.Pets {
		pet.PseudoStats.DamageDealtMultiplier *= 1.05
	}
}

func (warlock *Warlock) applyDemonicKnowledge() {
	if warlock.Talents.DemonicKnowledge == 0 {
		return
	}

	warlock.DemonicKnowledgeAura = warlock.RegisterAura(core.Aura{
		Label:    "Demonic Knowledge",
		Duration: core.NeverExpires,
	})
}

func (warlock *Warlock) updateDemonicKnowledge(sim *core.Simulation) {
	if warlock.DemonicKnowledgeBonus != 0 {
		warlock.AddStatDynamic(sim, stats.SpellDamage, -warlock.DemonicKnowledgeBonus)
	}

	if warlock.ActivePet == nil {
		warlock.DemonicKnowledgeBonus = 0
		return
	}

	coeff := spellData.DemonicKnowledge.FractionAt(warlock.Talents.DemonicKnowledge)
	bonus := coeff * (warlock.ActivePet.GetStat(stats.Stamina) + warlock.ActivePet.GetStat(stats.Intellect))

	warlock.DemonicKnowledgeBonus = bonus
	warlock.AddStatDynamic(sim, stats.SpellDamage, bonus)
}

func (warlock *Warlock) applyDemonicTactics() {
	if warlock.Talents.DemonicTactics == 0 {
		return
	}
	points := float64(warlock.Talents.DemonicTactics)
	warlock.AddStat(stats.SpellCritPercent, points)
	warlock.AddStat(stats.PhysicalCritPercent, points)
	warlock.AddStat(stats.RangedCritPercent, points)

	for _, pet := range warlock.Pets {
		pet.AddStat(stats.SpellCritPercent, points)
		pet.AddStat(stats.PhysicalCritPercent, points)
		pet.AddStat(stats.RangedCritPercent, points)
	}
}

/*
Destruction
Skipped Talents:
  - Aftermath
*/
func (warlock *Warlock) applyImprovedShadowBolt() {
	if warlock.Talents.ImprovedShadowBolt == 0 {
		return
	}
	warlock.ImpShadowboltAura = core.ImprovedShadowBoltAura(warlock.CurrentTarget, 0, warlock.Talents.ImprovedShadowBolt)
}

func (warlock *Warlock) applyCataclysm() {
	if warlock.Talents.Cataclysm == 0 {
		return
	}

	warlock.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_PowerCost_Pct_Add,
		FloatValue: -0.01 * float64(warlock.Talents.Cataclysm),
		ClassMask:  WarlockDestructionSpells,
	})
}

func (warlock *Warlock) applyBane() {
	if warlock.Talents.Bane == 0 {
		return
	}

	warlock.AddStaticMod(core.SpellModConfig{
		Kind:      core.SpellMod_CastTime_Flat,
		TimeValue: time.Millisecond * time.Duration(-100*warlock.Talents.Bane),
		ClassMask: WarlockSpellShadowBolt | WarlockSpellImmolate,
	})

	warlock.AddStaticMod(core.SpellModConfig{
		Kind:      core.SpellMod_CastTime_Flat,
		TimeValue: time.Millisecond * time.Duration(-400*warlock.Talents.Bane),
		ClassMask: WarlockSpellSoulFire,
	})
}

func (warlock *Warlock) applyImprovedFirebolt() {
	if warlock.Talents.ImprovedFirebolt == 0 {
		return
	}

	for _, pet := range warlock.Pets {
		if pet == warlock.Imp.GetPet() {
			pet.AddStaticMod(core.SpellModConfig{
				Kind:      core.SpellMod_CastTime_Flat,
				TimeValue: time.Millisecond * time.Duration(-250*warlock.Talents.ImprovedFirebolt),
				ClassMask: WarlockSpellImpFireBolt,
			})
		}
	}

}

func (warlock *Warlock) applyImprovedLashOfPain() {
	if warlock.Talents.ImprovedLashOfPain == 0 {
		return
	}

	for _, pet := range warlock.Pets {
		if pet == warlock.Succubus.GetPet() {
			pet.AddStaticMod(core.SpellModConfig{
				Kind:      core.SpellMod_Cooldown_Flat,
				TimeValue: time.Second * time.Duration(-3*warlock.Talents.ImprovedLashOfPain),
				ClassMask: WarlockSpellSuccubusLashOfPain,
			})
		}
	}
}

func (warlock *Warlock) applyDevastation() {
	if warlock.Talents.Devastation == 0 {
		return
	}

	warlock.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_BonusCrit_Percent,
		FloatValue: float64(warlock.Talents.Devastation),
		ClassMask:  WarlockDestructionSpells,
	})
}

func (warlock *Warlock) applyShadowburn() {
	if !warlock.Talents.Shadowburn {
		return
	}

	warlock.registerShadowBurn()
}

func (warlock *Warlock) applyDestructiveReach() {
	if warlock.Talents.DestructiveReach == 0 {
		return
	}

	warlock.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_ThreatMultiplier_Pct,
		FloatValue: -0.05 * float64(warlock.Talents.DestructiveReach),
		ClassMask:  WarlockDestructionSpells | WarlockSpellImmolateDot,
	})

}

func (warlock *Warlock) applyImprovedSearingPain() {
	if warlock.Talents.ImprovedSearingPain == 0 {
		return
	}
	critBonus := []float64{0, 4, 7, 10}[warlock.Talents.ImprovedSearingPain]

	warlock.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_BonusCrit_Percent,
		FloatValue: critBonus,
		ClassMask:  WarlockSpellSearingPain,
	})
}

func (warlock *Warlock) applyImprovedImmolate() {
	if warlock.Talents.ImprovedImmolate == 0 {
		return
	}

	warlock.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_DamageDone_Flat,
		FloatValue: spellData.ImprovedImmolate.FractionAt(warlock.Talents.ImprovedImmolate),
		ClassMask:  WarlockSpellImmolate,
	})
}

func (warlock *Warlock) applyRuin() {
	if !warlock.Talents.Ruin {
		return
	}

	warlock.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_CritMultiplier_Flat,
		FloatValue: 1.0,
		ClassMask:  WarlockDestructionSpells,
	})
}

func (warlock *Warlock) applyEmberstorm() {
	if warlock.Talents.Emberstorm == 0 {
		return
	}

	warlock.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_DamageDone_Flat,
		FloatValue: spellData.Emberstorm.Effect(shared.A_ADD_PCT_MODIFIER, shared.SPELLMOD_DAMAGE).FractionAt(warlock.Talents.Emberstorm),
		ClassMask:  WarlockFireDamage,
	})

	warlock.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_CastTime_Pct,
		FloatValue: spellData.Emberstorm.Effect(shared.A_ADD_PCT_MODIFIER, shared.SPELLMOD_CASTING_TIME).FractionAt(warlock.Talents.Emberstorm),
		ClassMask:  WarlockSpellIncinerate,
	})
}

func (warlock *Warlock) applyBacklash() {
	if warlock.Talents.Backlash == 0 {
		return
	}

	warlock.AddStat(stats.SpellCritPercent, float64(warlock.Talents.Backlash))
}

func (warlock *Warlock) applyConflagrate() {
	if !warlock.Talents.Conflagrate {
		return
	}

	warlock.registerConflagrate()
}

func (warlock *Warlock) applySoulLeech() {
	if warlock.Talents.SoulLeech == 0 {
		return
	}
	healthMetric := warlock.NewHealthMetrics(core.ActionID{SpellID: 30296})
	warlock.MakeProcTriggerAura(core.ProcTrigger{
		Name:           "Soul Leech",
		ClassSpellMask: WarlockSoulLeechSpells,
		Callback:       core.CallbackOnSpellHitDealt,
		ProcChance:     spellData.SoulLeech.ProcChanceAt(warlock.Talents.SoulLeech),
		Handler: func(sim *core.Simulation, spell *core.Spell, result *core.SpellResult) {
			warlock.GainHealth(sim, result.Damage*0.2*warlock.PseudoStats.SelfHealingMultiplier, healthMetric)
		},
	})
}

func (warlock *Warlock) applyShadowAndFlame() {
	if warlock.Talents.ShadowAndFlame == 0 {
		return
	}

	warlock.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_BonusCoeffecient_Flat,
		FloatValue: spellData.ShadowAndFlame.FractionAt(warlock.Talents.ShadowAndFlame),
		ClassMask:  WarlockSpellShadowBolt | WarlockSpellIncinerate,
	})
}

func (warlock *Warlock) applyShadowfury() {
	if !warlock.Talents.Shadowfury {
		return
	}

	warlock.registerShadowfury()
}
