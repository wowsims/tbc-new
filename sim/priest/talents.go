package priest

import (
	"time"

	"github.com/wowsims/tbc/sim/common/shared"
	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/stats"
)

func (priest *Priest) applyForceOfWill() {
	if priest.Talents.ForceOfWill == 0 {
		return
	}
	// +1% damage per rank
	priest.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_DamageDone_Flat,
		FloatValue: spellData.ForceOfWill.Effect(shared.A_ADD_PCT_MODIFIER, shared.SPELLMOD_DAMAGE).FractionAt(priest.Talents.ForceOfWill),
		ClassMask:  PriestSpellsAll,
	})
	// +1% crit per rank
	priest.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_BonusCrit_Percent,
		FloatValue: spellData.ForceOfWill.Effect(shared.A_ADD_FLAT_MODIFIER, shared.SPELLMOD_CRITICAL_CHANCE).ValueAt(priest.Talents.ForceOfWill),
		ClassMask:  PriestSpellsAll,
	})
}

func (priest *Priest) applyPowerInfusion() {
	if !priest.Talents.PowerInfusion {
		return
	}

	piAura := core.PowerInfusionAura(priest.GetCharacter(), 0)

	piSpell := priest.RegisterSpell(core.SpellConfig{
		SpellID:     10060,
		SpellSchool: core.SpellSchoolHoly,
		Flags:       core.SpellFlagHelpful,
		ManaCost: core.ManaCostOptions{
			BaseCostPercent: 16,
		},
		Cast: core.CastConfig{
			CD: core.Cooldown{
				Timer:    priest.NewTimer(),
				Duration: core.PowerInfusionCD,
			},
			DefaultCast: core.Cast{
				NonEmpty: true,
			},
		},
		ApplyEffects: func(sim *core.Simulation, target *core.Unit, _ *core.Spell) {
			piAura.Activate(sim)
		},
	})

	priest.AddMajorCooldown(core.MajorCooldown{
		Spell:    piSpell,
		Priority: core.CooldownPriorityBloodlust,
		Type:     core.CooldownTypeMana,
	})
}

func (priest *Priest) applyFocusedPower() {
	if priest.Talents.FocusedPower == 0 {
		return
	}
	// +2% hit per rank (2 ranks = 4%)
	priest.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_BonusHit_Percent,
		FloatValue: spellData.FocusedPower.Effect(shared.A_ADD_FLAT_MODIFIER, shared.SPELLMOD_RESIST_MISS_CHANCE).ValueAt(priest.Talents.FocusedPower),
		ClassMask:  PriestSpellSmite | PriestSpellMindBlast,
	})
}

func (priest *Priest) applyEnlightenment() {
	if priest.Talents.Enlightenment == 0 {
		return
	}
	// +1% per rank
	multiplier := 1.0 + 0.01*float64(priest.Talents.Enlightenment)
	priest.MultiplyStat(stats.Stamina, multiplier)
	priest.MultiplyStat(stats.Intellect, multiplier)
	priest.MultiplyStat(stats.Spirit, multiplier)
}

// Spirit of Redemption's passive half: +5% total Spirit. The on-death form is not modelled.
func (priest *Priest) applySpiritOfRedemption() {
	if !priest.Talents.SpiritOfRedemption {
		return
	}
	priest.MultiplyStat(stats.Spirit, 1.05)
}

func (priest *Priest) applyMentalStrength() {
	if priest.Talents.MentalStrength == 0 {
		return
	}
	// +2% mana per rank
	priest.MultiplyStat(stats.Mana, spellData.MentalStrength.MultiplierAt(priest.Talents.MentalStrength))
}

func (priest *Priest) applySpiritualGuidance() {
	if priest.Talents.SpiritualGuidance == 0 {
		return
	}
	// 5% of Spirit added to spell damage per rank
	coeff := spellData.SpiritualGuidance.Effect(shared.A_MOD_SPELL_DAMAGE_OF_STAT_PERCENT, 126).FractionAt(priest.Talents.SpiritualGuidance)
	priest.AddStatDependency(stats.Spirit, stats.SpellDamage, coeff) // Only scaling damage for now since no healing sim....yet!
}

func (priest *Priest) applyDivineFury() {
	if priest.Talents.DivineFury == 0 {
		return
	}
	// -0.1s per rank
	priest.AddStaticMod(core.SpellModConfig{
		Kind:      core.SpellMod_CastTime_Flat,
		TimeValue: time.Millisecond * time.Duration(-100*priest.Talents.DivineFury),
		ClassMask: PriestSpellSmite | PriestSpellHolyFire,
	})
}

func (priest *Priest) applySearingLight() {
	if priest.Talents.SearingLight == 0 {
		return
	}
	// +5% damage per rank
	priest.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_DamageDone_Flat,
		FloatValue: spellData.SearingLight.Effect(shared.A_ADD_PCT_MODIFIER, shared.SPELLMOD_DAMAGE).FractionAt(priest.Talents.SearingLight),
		ClassMask:  PriestSpellSmite | PriestSpellHolyFire,
	})
}

func (priest *Priest) applySurgeOfLight() {
	if priest.Talents.SurgeOfLight == 0 {
		return
	}

	// Dynamic mods activated by the aura
	castTimeMod := priest.AddDynamicMod(core.SpellModConfig{
		Kind:       core.SpellMod_CastTime_Pct,
		FloatValue: -1.0, // -100% = instant cast
		ClassMask:  PriestSpellSmite,
	})
	manaCostMod := priest.AddDynamicMod(core.SpellModConfig{
		Kind:       core.SpellMod_PowerCost_Pct_Add,
		FloatValue: -1.0, // -100% = free
		ClassMask:  PriestSpellSmite,
	})
	critMod := priest.AddDynamicMod(core.SpellModConfig{
		Kind:       core.SpellMod_BonusCrit_Percent,
		FloatValue: -100.0, // unable to crit
		ClassMask:  PriestSpellSmite,
	})

	solAura := priest.RegisterAura(core.Aura{
		Label:    "Surge of Light",
		ActionID: core.ActionID{SpellID: 33151},
		Duration: 10 * time.Second,
		OnGain: func(aura *core.Aura, sim *core.Simulation) {
			castTimeMod.Activate()
			manaCostMod.Activate()
			critMod.Activate()
		},
		OnExpire: func(aura *core.Aura, sim *core.Simulation) {
			castTimeMod.Deactivate()
			manaCostMod.Deactivate()
			critMod.Deactivate()
		},
		// Consumed on next Smite cast
		OnCastComplete: func(aura *core.Aura, sim *core.Simulation, spell *core.Spell) {
			if spell.Matches(PriestSpellSmite) {
				aura.Deactivate(sim)
			}
		},
	})

	// 25% proc chance at rank 1, 50% at rank 2
	procChance := 0.25 * float64(priest.Talents.SurgeOfLight)

	priest.MakeProcTriggerAura(core.ProcTrigger{
		Name:            "Surge of Light Trigger",
		ClassSpellsOnly: true,
		Outcome:         core.OutcomeCrit,
		ProcChance:      procChance,
		Callback:        core.CallbackOnSpellHitDealt,
		Handler: func(sim *core.Simulation, spell *core.Spell, result *core.SpellResult) {
			solAura.Activate(sim)
		},
	})
}

func (priest *Priest) applySilentResolve() {
	if priest.Talents.SilentResolve == 0 {
		return
	}
	// -4% threat per rank for discipline and holy spells
	threatReduction := []float64{0, -0.04, -0.08, -0.12, -0.16, -0.20}[priest.Talents.SilentResolve]
	priest.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_ThreatMultiplier_Pct,
		FloatValue: threatReduction,
		ClassMask:  PriestHolySpells,
	})
}

func (priest *Priest) applyHolyNova() {
	if !priest.Talents.HolyNova {
		return
	}
	HolyNovaRankMap.RegisterAll(priest.registerHolyNovaSpell)
}

func (priest *Priest) applyVampiricTouch() {
	if !priest.Talents.VampiricTouch {
		return
	}
	VampiricTouchRankMap.RegisterAll(priest.registerVampiricTouchSpell)
}

func (priest *Priest) applyMindFlay() {
	if !priest.Talents.MindFlay {
		return
	}
	MindFlayRankMap.RegisterAll(priest.registerMindFlaySpell)
}

func (priest *Priest) applyImprovedMindBlast() {
	if priest.Talents.ImprovedMindBlast == 0 {
		return
	}

	priest.AddStaticMod(core.SpellModConfig{
		Kind:      core.SpellMod_Cooldown_Flat,
		TimeValue: time.Millisecond * time.Duration(-500*priest.Talents.ImprovedMindBlast),
		ClassMask: PriestSpellMindBlast,
	})
}

func (priest *Priest) applyInnerFocus() {
	if !priest.Talents.InnerFocus {
		return
	}

	critMod := priest.AddDynamicMod(core.SpellModConfig{
		Kind:       core.SpellMod_BonusCrit_Percent,
		FloatValue: 25.0,
		ClassMask:  PriestSpellsAll,
	})

	var innerFocusSpell *core.Spell
	priest.InnerFocusAura = priest.RegisterAura(core.Aura{
		Label:    "Inner Focus",
		ActionID: core.ActionID{SpellID: 14751},
		Duration: time.Hour,
		OnGain: func(aura *core.Aura, sim *core.Simulation) {
			aura.Unit.PseudoStats.SpellCostPercentModifier -= 100
			critMod.Activate()
		},
		OnExpire: func(aura *core.Aura, sim *core.Simulation) {
			aura.Unit.PseudoStats.SpellCostPercentModifier += 100
			critMod.Deactivate()
			innerFocusSpell.CD.Use(sim)
		},
		OnCastComplete: func(aura *core.Aura, sim *core.Simulation, spell *core.Spell) {
			if !spell.Matches(PriestSpellsAll) {
				return
			}
			aura.Deactivate(sim)
		},
	})

	innerFocusSpell = priest.RegisterSpell(core.SpellConfig{
		SpellID:        14751,
		DefenseType:    core.DefenseTypeMagic,
		Flags:          core.SpellFlagNoOnCastComplete | core.SpellFlagAPL,
		ClassSpellMask: PriestSpellFlagNone,
		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				NonEmpty: true,
			},
			CD: core.Cooldown{
				Timer:    priest.NewTimer(),
				Duration: time.Second * 180,
			},
		},
		ExtraCastCondition: func(sim *core.Simulation, target *core.Unit) bool {
			return !priest.InnerFocusAura.IsActive()
		},
		ApplyEffects: func(sim *core.Simulation, _ *core.Unit, _ *core.Spell) {
			priest.InnerFocusAura.Activate(sim)
		},
		RelatedSelfBuff: priest.InnerFocusAura,
	})

	priest.AddMajorCooldown(core.MajorCooldown{
		Spell: innerFocusSpell,
		Type:  core.CooldownTypeMana,
	})
}

func (priest *Priest) applyMeditation() {
	if priest.Talents.Meditation == 0 {
		return
	}

	priest.PseudoStats.SpiritRegenRateCasting += spellData.Meditation.FractionAt(priest.Talents.Meditation)
	priest.UpdateManaRegenRates(nil)
}

// After killing a target that yields experience or honor, a 20/40/60/80/100% chance (the talent rank's) at 15271
// for 15 s: +100% Spirit, and 50% of the mana regeneration goes on while casting. The talent rows' proc flag is
// the kill, which the sim gives with each death that is the priest's kill (Target.Die). TBC Anniversary logs: the
// buff comes on trash and add kills, never on the kill that ends an encounter, which ends the sim anyway.
func (priest *Priest) applySpiritTap() {
	if priest.Talents.SpiritTap == 0 {
		return
	}

	buff := priest.RegisterAura(core.Aura{
		Label:    "Spirit Tap",
		ActionID: core.ActionID{SpellID: 15271},
		Duration: time.Second * 15,
		OnGain: func(_ *core.Aura, sim *core.Simulation) {
			priest.PseudoStats.SpiritRegenRateCasting += 0.5
			priest.UpdateManaRegenRates(sim)
		},
		OnExpire: func(_ *core.Aura, sim *core.Simulation) {
			priest.PseudoStats.SpiritRegenRateCasting -= 0.5
			priest.UpdateManaRegenRates(sim)
		},
	}).AttachStatDependency(priest.NewDynamicMultiplyStat(stats.Spirit, 2))

	priest.MakeProcTriggerAura(core.ProcTrigger{
		Name:               "Spirit Tap - Trigger",
		Callback:           core.CallbackOnKill,
		ProcChance:         float64(spellData.SpiritTap.ByRank(priest.Talents.SpiritTap).ProcChance) / 100,
		TriggerImmediately: true,
		Handler: func(sim *core.Simulation, _ *core.Spell, _ *core.SpellResult) {
			buff.Activate(sim)
		},
	})
}

func (priest *Priest) applyMentalAgility() {
	if priest.Talents.MentalAgility == 0 {
		return
	}

	priest.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_PowerCost_Pct_Add,
		FloatValue: -0.02 * float64(priest.Talents.MentalAgility),
		ClassMask:  PriestSpellInstant,
	})
}

func (priest *Priest) applyDarkness() {
	if priest.Talents.Darkness == 0 {
		return
	}

	priest.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_DamageDone_Flat,
		FloatValue: spellData.Darkness.Effect(shared.A_ADD_PCT_MODIFIER, shared.SPELLMOD_DOT).FractionAt(priest.Talents.Darkness),
		ClassMask:  PriestShadowSpells,
	})
}

func (priest *Priest) applyShadowFocus() {
	if priest.Talents.ShadowFocus == 0 {
		return
	}

	priest.PseudoStats.SchoolBonusHitChance[stats.SchoolIndexShadow] += spellData.ShadowFocus.ValueAt(priest.Talents.ShadowFocus)

}

func (priest *Priest) applyImprovedShadowWordPain() {
	if priest.Talents.ImprovedShadowWordPain == 0 {
		return
	}

	priest.AddStaticMod(core.SpellModConfig{
		Kind:      core.SpellMod_DotNumberOfTicks_Flat,
		IntValue:  int32(priest.Talents.ImprovedShadowWordPain),
		ClassMask: PriestSpellShadowWordPain,
	})
}

func (priest *Priest) applyFocusedMind() {
	if priest.Talents.FocusedMind == 0 {
		return
	}

	priest.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_PowerCost_Pct_Add,
		FloatValue: -0.05 * float64(priest.Talents.FocusedMind),
		ClassMask:  PriestSpellMindBlast | PriestSpellMindFlay,
	})
}

func (priest *Priest) applyShadowAffinity() {
	if priest.Talents.ShadowAffinity == 0 {
		return
	}

	threatReduction := []float64{0, -0.08, -0.16, -0.25}[priest.Talents.ShadowAffinity]

	priest.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_ThreatMultiplier_Pct,
		FloatValue: threatReduction,
		ClassMask:  PriestShadowSpells,
	})
}

func (priest *Priest) applyShadowPower() {
	if priest.Talents.ShadowPower == 0 {
		return
	}

	priest.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_BonusCrit_Percent,
		FloatValue: spellData.ShadowPower.ValueAt(priest.Talents.ShadowPower),
		ClassMask:  PriestSpellMindBlast | PriestSpellShadowWordDeath,
	})
}

func (priest *Priest) applyShadowWeaving() {
	if priest.Talents.ShadowWeaving == 0 {
		return
	}

	swAuras := priest.NewEnemyAuraArray(core.ShadowWeavingAura)

	priest.MakeProcTriggerAura(core.ProcTrigger{
		Name:             "Shadow Weaving Trigger",
		CanProcFromProcs: true, // 15257, 15331-15334 carry the bit.
		ClassSpellMask:   PriestShadowSpells,
		Callback:         core.CallbackOnSpellHitDealt,
		Outcome:          core.OutcomeLanded,
		ProcChance:       spellData.ShadowWeaving.FractionAt(priest.Talents.ShadowWeaving),
		Handler: func(sim *core.Simulation, spell *core.Spell, result *core.SpellResult) {
			swAuras.Get(result.Target).Activate(sim)
			swAuras.Get(result.Target).AddStack(sim)
		},
	})
}

func (priest *Priest) applyMisery() {
	if priest.Talents.Misery == 0 {
		return
	}

	miseryAuras := priest.NewEnemyAuraArray(func(target *core.Unit) *core.Aura {
		return core.MiseryAura(target, priest.Talents.Misery)
	})

	priest.MakeProcTriggerAura(core.ProcTrigger{
		Name:           "Misery Trigger",
		ClassSpellMask: PriestSpellShadowWordPain | PriestSpellVampiricTouch | PriestSpellMindFlay,
		Outcome:        core.OutcomeLanded,
		Callback:       core.CallbackOnSpellHitDealt,
		Handler: func(sim *core.Simulation, spell *core.Spell, result *core.SpellResult) {
			// This runs a batch window after the hit, when the Dot may be gone, as after an interrupted Mind Flay.
			dot := spell.Dot(result.Target)
			if !dot.IsActive() {
				return
			}
			aura := miseryAuras.Get(result.Target)
			dotDuration := dot.RemainingDuration(sim)
			currentRemaining := aura.RemainingDuration(sim)

			aura.Duration = max(dotDuration, currentRemaining)

			aura.Activate(sim)

		},
	})
}

func (priest *Priest) applyShadowform() {
	if !priest.Talents.Shadowform {
		return
	}

	shadowformAura := priest.RegisterAura(core.Aura{
		Label:    "Shadowform",
		ActionID: core.ActionID{SpellID: 15473},
		Duration: core.NeverExpires,
		OnReset: func(aura *core.Aura, sim *core.Simulation) {
			if priest.SelfBuffs.PreShadowform {
				aura.Activate(sim)
			}
		},
		// Casting any holy-school spell breaks Shadowform.
		OnCastComplete: func(aura *core.Aura, sim *core.Simulation, spell *core.Spell) {
			if spell.SpellSchool.Matches(core.SpellSchoolHoly) {
				aura.Deactivate(sim)
			}
		},
	}).AttachMultiplicativePseudoStatBuff(
		&priest.PseudoStats.SchoolDamageDealtMultiplier[stats.SchoolIndexShadow], 1.15,
	).AttachMultiplicativePseudoStatBuff(
		&priest.PseudoStats.SchoolDamageTakenMultiplier[stats.SchoolIndexPhysical], 0.85,
	)

	priest.RegisterSpell(core.SpellConfig{
		SpellID:        15473,
		SpellSchool:    core.SpellSchoolShadow,
		ProcMask:       core.ProcMaskEmpty,
		Flags:          core.SpellFlagAPL,
		ClassSpellMask: PriestSpellShadowform,
		ManaCost: core.ManaCostOptions{
			BaseCostPercent: 32,
		},
		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD: core.GCDDefault,
			},
		},
		ApplyEffects: func(sim *core.Simulation, _ *core.Unit, _ *core.Spell) {
			shadowformAura.Activate(sim)
		},
	})
}

func (priest *Priest) applyVampiricEmbrace() {
	if !priest.Talents.VampiricEmbrace {
		return
	}

	healPct := 0.15 + spellData.ImprovedVampiricEmbrace.FractionAt(priest.Talents.ImprovedVampiricEmbrace)
	// Heals the priest's whole party, pets included (15290 targets the caster's party).
	heal := priest.RegisterPartyLeechHeal(core.SpellConfig{SpellID: 15286, SpellSchool: core.SpellSchoolShadow})

	veDebuffAuras := priest.NewEnemyAuraArray(func(target *core.Unit) *core.Aura {
		aura := target.RegisterAura(core.Aura{
			Label:    "Vampiric Embrace - " + priest.Label,
			ActionID: core.ActionID{SpellID: 15286},
			Duration: time.Second * 60,
		})
		aura.AttachProcTriggerCallback(target, core.ProcTrigger{
			Name:               "Vampiric Embrace Proc",
			Callback:           core.CallbackOnSpellHitTaken | core.CallbackOnPeriodicDamageTaken,
			ClassSpellMask:     PriestShadowSpells,
			RequireDamageDealt: true,
			ExtraCondition: func(_ *core.Simulation, spell *core.Spell, _ *core.SpellResult) bool {
				return spell.Unit == &priest.Unit
			},
			Handler: func(sim *core.Simulation, spell *core.Spell, result *core.SpellResult) {
				heal(sim, result.Damage*healPct)
			},
		})
		return aura
	})

	priest.VampiricEmbrace = priest.RegisterSpell(core.SpellConfig{
		SpellID:        15286,
		DefenseType:    core.DefenseTypeMagic,
		ProcMask:       core.ProcMaskEmpty,
		Flags:          core.SpellFlagAPL,
		ClassSpellMask: PriestSpellVampiricEmbrace,

		ManaCost: core.ManaCostOptions{
			BaseCostPercent: 2,
		},

		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD: core.GCDDefault,
			},
			CD: core.Cooldown{
				Timer:    priest.NewTimer(),
				Duration: time.Second * 10,
			},
		},

		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			veDebuffAuras.Get(target).Activate(sim)
		},

		RelatedAuraArrays: veDebuffAuras.ToMap(),
	})
}
