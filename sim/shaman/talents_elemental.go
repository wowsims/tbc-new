package shaman

import (
	"time"

	"github.com/wowsims/tbc/sim/common/shared"
	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/stats"
)

var totemOfWrathRank = spellData.TotemOfWrath.BySpellID(30706)

func (shaman *Shaman) ApplyElementalTalents() {
	shaman.applyCallOfFlame()
	shaman.applyCallOfThunder()
	shaman.applyConcussion()
	shaman.applyConvection()
	shaman.applyElementalDevastation()
	shaman.applyElementalFocus()
	shaman.applyElementalFury()
	shaman.applyElementalMastery()
	shaman.applyElementalPrecision()
	shaman.applyImprovedFireTotems()
	shaman.applyLightningMastery()
	shaman.applyLightningOverload()
	shaman.applyReverberation()
	shaman.applyTotemOfWrath()
	shaman.applyUnrelentingStorm()
}

func (shaman *Shaman) applyCallOfFlame() {
	if shaman.Talents.CallOfFlame == 0 {
		return
	}
	shaman.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_DamageDone_Flat,
		FloatValue: spellData.CallOfFlame.FractionAt(shaman.Talents.CallOfFlame),
		ClassMask:  SpellMaskFireTotem,
	})
}
func (shaman *Shaman) applyCallOfThunder() {
	if shaman.Talents.CallOfThunder == 0 {
		return
	}
	shaman.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_BonusCrit_Percent,
		FloatValue: spellData.CallOfThunder.ValueAt(shaman.Talents.CallOfThunder),
		ClassMask:  SpellMaskLightningBolt | SpellMaskChainLightning | SpellMaskOverload,
	})
}
func (shaman *Shaman) applyConcussion() {
	if shaman.Talents.Concussion == 0 {
		return
	}
	shaman.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_DamageDone_Flat,
		FloatValue: spellData.Concussion.Effect(shared.A_ADD_PCT_MODIFIER, shared.SPELLMOD_DAMAGE).FractionAt(shaman.Talents.Concussion),
		ClassMask:  SpellMaskLightningBolt | SpellMaskChainLightning | SpellMaskOverload | SpellMaskShock,
	})
}
func (shaman *Shaman) applyConvection() {
	if shaman.Talents.Convection == 0 {
		return
	}
	shaman.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_PowerCost_Pct_Add,
		FloatValue: -0.02 * float64(shaman.Talents.Convection),
		ClassMask:  SpellMaskLightningBolt | SpellMaskChainLightning | SpellMaskOverload | SpellMaskShock,
	})
}
func (shaman *Shaman) applyElementalDevastation() {
	if shaman.Talents.ElementalDevastation == 0 {
		return
	}
	critBuffAura := shaman.RegisterAura(core.Aura{
		Label:    "Elemental Devastation",
		ActionID: core.ActionID{SpellID: 29178},
		Duration: time.Second * 10,
	}).AttachSpellMod(core.SpellModConfig{
		Kind:       core.SpellMod_BonusCrit_Percent,
		FloatValue: shaman.ElementalDevastationCritPercent(),
		ProcMask:   core.ProcMaskMelee,
	})
	shaman.MakeProcTriggerAura(core.ProcTrigger{
		Name:             "Elemental Devastation Trigger",
		CanProcFromProcs: true, // 29179/29180/30160 carry the bit.
		Callback:         core.CallbackOnSpellHitDealt,
		ProcMask:         core.ProcMaskSpellDamage,
		Outcome:          core.OutcomeCrit,
		Handler: func(sim *core.Simulation, _ *core.Spell, _ *core.SpellResult) {
			critBuffAura.Activate(sim)
		},
	})

}

// The melee crit Elemental Devastation's buff grants at the talent's rank, 0 without the talent.
func (shaman *Shaman) ElementalDevastationCritPercent() float64 {
	return 3 * float64(shaman.Talents.ElementalDevastation)
}

func (shaman *Shaman) applyElementalFocus() {
	if !shaman.Talents.ElementalFocus {
		return
	}
	var triggeringSpell *core.Spell
	var triggerTime time.Duration

	canConsumeSpells := SpellMaskLightningBolt | SpellMaskChainLightning | (SpellMaskShock & ^SpellMaskFlameShockDot)

	maxStacks := int32(2)

	clearcastingAura := shaman.RegisterAura(core.Aura{
		Label:     "Clearcasting",
		ActionID:  core.ActionID{SpellID: 16246},
		Duration:  time.Second * 15,
		MaxStacks: maxStacks,
		OnCastComplete: func(aura *core.Aura, sim *core.Simulation, spell *core.Spell) {
			if !spell.Matches(canConsumeSpells) {
				return
			}
			if spell == triggeringSpell && sim.CurrentTime == triggerTime {
				return
			}
			aura.RemoveStack(sim)
		},
	}).AttachSpellMod(core.SpellModConfig{
		Kind:       core.SpellMod_PowerCost_Pct_Add,
		ClassMask:  canConsumeSpells,
		FloatValue: -0.4,
	})

	shaman.MakeProcTriggerAura(core.ProcTrigger{
		Name:               "Elemental Focus",
		Callback:           core.CallbackOnSpellHitDealt,
		CanProcFromProcs:   true, // 16164 carries the bit: Lightning Overload crits count.
		Outcome:            core.OutcomeCrit,
		TriggerImmediately: true,

		Handler: func(sim *core.Simulation, spell *core.Spell, result *core.SpellResult) {
			if !spell.SpellSchool.Matches(core.SpellSchoolElemental) {
				return
			}
			triggeringSpell = spell
			triggerTime = sim.CurrentTime
			clearcastingAura.Activate(sim)
			clearcastingAura.SetStacks(sim, maxStacks)
		},
	})
}
func (shaman *Shaman) applyElementalFury() {
	if !shaman.Talents.ElementalFury {
		return
	}
	// The talent's class mask (16089) also covers Flametongue Attack (bit 21) and Frostbrand
	// Attack (bit 24): shamans' Flametongue Weapon hits crit for 2.0x in logs while the same
	// attack granted by Flametongue Totem crits for 1.5x on other players.
	shaman.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_CritMultiplier_Flat,
		FloatValue: 1.0,
		ClassMask:  SpellMaskFireTotem | SpellMaskFire | SpellMaskNature | SpellMaskFrost | SpellMaskFlametongueWeapon | SpellMaskFrostbrandWeapon,
	})
}
func (shaman *Shaman) applyElementalMastery() {
	if !shaman.Talents.ElementalMastery {
		return
	}

	var emSpell *core.Spell
	emAura := shaman.RegisterAura(core.Aura{
		ActionID: core.ActionID{SpellID: 16166},
		Label:    "Elemental Mastery",
		Duration: core.NeverExpires,
		OnExpire: func(aura *core.Aura, sim *core.Simulation) {
			// 16166 has Cooldown On Event: its cooldown starts when the aura ends.
			emSpell.CD.Use(sim)
		},
		OnCastComplete: func(aura *core.Aura, sim *core.Simulation, spell *core.Spell) {
			// 16166 lacks Can Proc From Procs: an overload does not use it up.
			if !spell.Matches((SpellMaskFire | SpellMaskFrost | SpellMaskNature) &^ SpellMaskOverload) {
				return
			}
			aura.Deactivate(sim)
		},
	}).AttachSpellMod(core.SpellModConfig{
		Kind:       core.SpellMod_BonusCrit_Percent,
		FloatValue: 100,
		ClassMask:  SpellMaskFire | SpellMaskFrost | SpellMaskNature,
	}).AttachSpellMod(core.SpellModConfig{
		Kind:       core.SpellMod_PowerCost_Pct_Add,
		FloatValue: -1,
		ClassMask:  SpellMaskFire | SpellMaskFrost | SpellMaskNature,
	})

	emSpell = shaman.RegisterSpell(core.SpellConfig{
		SpellID:     16166,
		SpellSchool: core.SpellSchoolNature,
		DefenseType: core.DefenseTypeMagic,
		Flags:       core.SpellFlagAPL | core.SpellFlagNoOnCastComplete | SpellFlagInstant,
		Cast: core.CastConfig{
			CD: core.Cooldown{
				Timer:    shaman.NewTimer(),
				Duration: time.Second * 180,
			},
		},
		ExtraCastCondition: func(sim *core.Simulation, target *core.Unit) bool {
			return !emAura.IsActive()
		},
		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			emAura.Activate(sim)
		},
	})

	shaman.AddMajorCooldown(core.MajorCooldown{
		Spell: emSpell,
		Type:  core.CooldownTypeDPS,
	})
}
func (shaman *Shaman) applyElementalPrecision() {
	if shaman.Talents.ElementalPrecision == 0 {
		return
	}

	hitPercent := spellData.ElementalPrecision.Effect(shared.A_ADD_FLAT_MODIFIER, shared.SPELLMOD_RESIST_MISS_CHANCE).ValueAt(shaman.Talents.ElementalPrecision)
	shaman.PseudoStats.SchoolBonusHitChance[stats.SchoolIndexFire] += hitPercent
	shaman.PseudoStats.SchoolBonusHitChance[stats.SchoolIndexFrost] += hitPercent
	shaman.PseudoStats.SchoolBonusHitChance[stats.SchoolIndexNature] += hitPercent

	shaman.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_ThreatMultiplier_Pct,
		School:     core.SpellSchoolElemental,
		FloatValue: [4]float64{0, -0.04, -0.07, -0.1}[shaman.Talents.ElementalPrecision],
	})
}
func (shaman *Shaman) applyImprovedFireTotems() {
	if shaman.Talents.ImprovedFireTotems == 0 {
		return
	}
	shaman.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_ThreatMultiplier_Pct,
		FloatValue: -0.25 * float64(shaman.Talents.ImprovedFireTotems),
		ClassMask:  SpellMaskMagmaTotem,
	})
	// Reduction to Fire Nova Activation Delay in fire_totems.go
}
func (shaman *Shaman) applyLightningMastery() {
	if shaman.Talents.LightningMastery == 0 {
		return
	}
	shaman.AddStaticMod(core.SpellModConfig{
		Kind:      core.SpellMod_CastTime_Flat,
		TimeValue: -time.Duration(100*shaman.Talents.LightningMastery) * time.Millisecond,
		ClassMask: SpellMaskLightningBolt | SpellMaskChainLightning,
	})
}
func (shaman *Shaman) applyLightningOverload() {
	if shaman.Talents.LightningOverload == 0 {
		return
	}
	// In shaman.go -> GetOverloadChance()
}
func (shaman *Shaman) applyReverberation() {
	if shaman.Talents.Reverberation == 0 {
		return
	}
	shaman.AddStaticMod(core.SpellModConfig{
		Kind:      core.SpellMod_Cooldown_Flat,
		TimeValue: time.Duration(-200*shaman.Talents.Reverberation) * time.Millisecond,
		ClassMask: SpellMaskShock,
	})
}
func (shaman *Shaman) applyTotemOfWrath() {
	if !shaman.Talents.TotemOfWrath {
		return
	}
	duration := time.Second * 120
	value := 3.0
	config := shaman.newTotemSpellConfig(0, totemOfWrathRank.SpellID, SpellMaskBasicTotem, totemOfWrathRank.GCD)
	config.ManaCost = core.ManaCostOptions{BaseCostPercent: 5}
	buffAura := shaman.RegisterAura(core.Aura{
		Label:      "Totem Of Wrath (Self)",
		ActionID:   config.ActionID,
		Duration:   duration,
		BuildPhase: core.CharacterBuildPhaseBuffs,
	}).AttachStatsBuff(stats.Stats{
		stats.SpellCritPercent: value,
		stats.SpellHitPercent:  value,
	})
	config.ApplyEffects = func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
		shaman.cancelFireTotems(sim)
		shaman.TotemExpirations[FireTotem] = sim.CurrentTime + duration
		buffAura.Activate(sim)
	}
	shaman.TotemOfWrath = shaman.RegisterSpell(config)
	shaman.TotemOfWrath.RelatedSelfBuff = buffAura
}
func (shaman *Shaman) applyUnrelentingStorm() {
	if shaman.Talents.UnrelentingStorm == 0 {
		return
	}
	shaman.AddStatDependency(stats.Intellect, stats.MP5, 0.02*float64(shaman.Talents.UnrelentingStorm))
}
