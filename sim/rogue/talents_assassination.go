package rogue

import (
	"time"

	"github.com/wowsims/tbc/sim/common/shared"
	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
)

func (rogue *Rogue) registerAssassinationTalents() {
	// Tier 1
	rogue.registerImprovedEviscerate()
	rogue.registerRemorselessAttacks()
	rogue.registerMalice()

	// Tier 2
	// Ruthless implemented in ApplyFinisher
	rogue.registerMurder()
	rogue.registerPuncturingWounds()

	// Tier 3
	// Relentless Strikes implemented in ApplyFinisher
	rogue.registerImprovedExposeArmor()
	rogue.registerLethality()

	// Tier 4
	rogue.registerVilePoisons()
	// Improved Poisons implemented in poisons.go

	// Tier 5
	// Fleet Footed NYI
	rogue.registerColdBlood()
	// Improved Kidney NYI
	// Quick Recovery implemented in individual finisher EnergyCostOptions

	// Tier 6
	rogue.registerSealFate()
	rogue.registerMasterPoisoner()

	// Tier 7
	// Vigor implemented in rogue.go
	// Deadened Nerves NYI

	// Tier 8
	rogue.registerFindWeakness()

	// Tier 9
	rogue.registerMutilate()
}

func (rogue *Rogue) registerImprovedEviscerate() {
	if rogue.Talents.ImprovedEviscerate == 0 {
		return
	}

	rogue.AddStaticMod(core.SpellModConfig{
		ClassMask:  RogueSpellEviscerate,
		Kind:       core.SpellMod_DamageDone_Flat,
		FloatValue: spellData.ImprovedEviscerate.FractionAt(rogue.Talents.ImprovedEviscerate),
	})
}

// After killing an opponent that yields experience or honor, the next Sinister Strike, Hemorrhage, Backstab,
// Mutilate, Ambush or Ghostly Strike has 20/40% more crit chance (14143/14149: 20 s, one charge). The talent rows'
// proc flag is the kill, which the sim gives with each death that is the rogue's kill (Target.Die). Unverified in
// TBC Anniversary logs, where no logged rogue is shown to have the talent; Rapid Killing and Spirit Tap, with the
// same flag and tooltip clause, come on trash and add kills.
func (rogue *Rogue) registerRemorselessAttacks() {
	if rogue.Talents.RemorselessAttacks == 0 {
		return
	}

	buff := rogue.RegisterAura(core.Aura{
		Label:    "Remorseless",
		ActionID: core.ActionID{SpellID: []int32{14143, 14149}[rogue.Talents.RemorselessAttacks-1]},
		Duration: time.Second * 20,
		// A missed, dodged or parried strike spends the charge as a landed one does. Mutilate's two hits both read it.
		OnCastComplete: func(aura *core.Aura, sim *core.Simulation, spell *core.Spell) {
			if spell.Matches(RogueSpellSinisterStrike | RogueSpellHemorrhage | RogueSpellBackstab | RogueSpellMutilate | RogueSpellAmbush | RogueSpellGhostlyStrike) {
				aura.Deactivate(sim)
			}
		},
	}).AttachSpellMod(core.SpellModConfig{
		Kind:       core.SpellMod_BonusCrit_Percent,
		ClassMask:  RogueSpellSinisterStrike | RogueSpellHemorrhage | RogueSpellBackstab | RogueSpellMutilateHit | RogueSpellAmbush | RogueSpellGhostlyStrike,
		FloatValue: 20 * float64(rogue.Talents.RemorselessAttacks),
	})

	rogue.MakeProcTriggerAura(core.ProcTrigger{
		Name:               "Remorseless Attacks - Trigger",
		Callback:           core.CallbackOnKill,
		TriggerImmediately: true,
		Handler: func(sim *core.Simulation, _ *core.Spell, _ *core.SpellResult) {
			buff.Activate(sim)
		},
	})
}

func (rogue *Rogue) registerMalice() {
	if rogue.Talents.Malice == 0 {
		return
	}

	rogue.AddStat(stats.PhysicalCritPercent, float64(rogue.Talents.Malice))
}

func (rogue *Rogue) registerMurder() {
	if rogue.Talents.Murder == 0 {
		return
	}

	var multiplier float64 = spellData.Murder.MultiplierAt(rogue.Talents.Murder)
	source := core.ActionID{SpellID: spellData.Murder.ByRank(rogue.Talents.Murder).SpellID}
	mobTypes := []proto.MobType{proto.MobType_MobTypeHumanoid, proto.MobType_MobTypeGiant, proto.MobType_MobTypeBeast, proto.MobType_MobTypeDragonkin}
	rogue.Env.RegisterPostFinalizeEffect(func() {
		rogue.MultiplyDamageVersus(source, multiplier, mobTypes...)
		rogue.MultiplyCritDamageVersus(source, multiplier, mobTypes...)
	})
}

func (rogue *Rogue) registerPuncturingWounds() {
	if rogue.Talents.PuncturingWounds == 0 {
		return
	}

	rogue.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_BonusCrit_Percent,
		ClassMask:  RogueSpellBackstab,
		FloatValue: 10.0 * float64(rogue.Talents.PuncturingWounds),
	})
	rogue.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_BonusCrit_Percent,
		ClassMask:  RogueSpellMutilateHit,
		FloatValue: spellData.PuncturingWounds.EffectAt(1).ValueAt(rogue.Talents.PuncturingWounds),
	})
}

func (rogue *Rogue) registerImprovedExposeArmor() {
	if rogue.Talents.ImprovedExposeArmor == 0 {
		return
	}

	// The bonus of Imp EA is handled inside of Expose Armor in debuffs.go

	// Create a dummy aura for APL handling
	core.MakePermanent(rogue.RegisterAura(core.Aura{
		Label:    "Improved Expose Armor",
		ActionID: core.ActionID{SpellID: 14168},
	}))
}

func (rogue *Rogue) registerLethality() {
	if rogue.Talents.Lethality == 0 {
		return
	}

	rogue.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_CritMultiplier_Flat,
		ClassMask:  RogueSpellLethality,
		FloatValue: spellData.Lethality.FractionAt(rogue.Talents.Lethality),
	})
}

func (rogue *Rogue) registerVilePoisons() {
	if rogue.Talents.VilePoisons == 0 {
		return
	}

	rogue.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_DamageDone_Flat,
		ClassMask:  RogueSpellPoisons | RogueSpellEnvenom,
		FloatValue: spellData.VilePoisons.Effect(shared.A_ADD_PCT_MODIFIER, shared.SPELLMOD_DAMAGE).FractionAt(rogue.Talents.VilePoisons),
	})
}

func (rogue *Rogue) registerColdBlood() {
	if !rogue.Talents.ColdBlood {
		return
	}

	cbAura := rogue.GetOrRegisterAura(core.Aura{
		Label:    "Cold Blood",
		ActionID: core.ActionID{SpellID: 14177},
		Duration: core.NeverExpires,

		OnExpire: func(aura *core.Aura, sim *core.Simulation) {
			// 14177 has Cooldown On Event: its cooldown starts when the aura ends.
			rogue.ColdBlood.CD.Use(sim)
		},
		OnSpellHitDealt: func(aura *core.Aura, sim *core.Simulation, spell *core.Spell, result *core.SpellResult) {
			// Both hits of Mutilate take it. The off hand hits first here, so the main hand uses it up.
			if spell.Matches(RogueSpellColdBlooded) && spell != rogue.MutilateOH {
				aura.Deactivate(sim)
			}
		},
	}).AttachSpellMod(core.SpellModConfig{
		Kind:       core.SpellMod_BonusCrit_Percent,
		ClassMask:  RogueSpellColdBlooded,
		FloatValue: 100.0,
	})

	rogue.ColdBlood = rogue.GetOrRegisterSpell(core.SpellConfig{
		SpellID: 14177,

		Cast: core.CastConfig{
			CD: core.Cooldown{
				Timer:    rogue.NewTimer(),
				Duration: time.Minute * 3,
			},
			IgnoreHaste: true,
		},

		ExtraCastCondition: func(sim *core.Simulation, target *core.Unit) bool {
			return !cbAura.IsActive()
		},
		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			cbAura.Activate(sim)
		},
	})

	rogue.AddMajorCooldown(core.MajorCooldown{
		Spell: rogue.ColdBlood,
		Type:  core.CooldownTypeDPS,
	})
}

func (rogue *Rogue) registerSealFate() {
	if rogue.Talents.SealFate == 0 {
		return
	}

	sfMetrics := rogue.NewComboPointMetrics(core.ActionID{SpellID: 14195})

	rogue.MakeProcTriggerAura(core.ProcTrigger{
		Name:       "Seal Fate Trigger",
		ActionID:   core.ActionID{SpellID: 14195},
		ProcChance: spellData.SealFate.ProcChanceAt(rogue.Talents.SealFate),
		Callback:   core.CallbackOnSpellHitDealt,
		Outcome:    core.OutcomeCrit,
		SpellFlags: SpellFlagBuilder,
		ICD:        time.Millisecond * 500,
		Handler: func(sim *core.Simulation, spell *core.Spell, result *core.SpellResult) {
			rogue.AddComboPoints(sim, 1, sfMetrics)
		},
	})
}

func (rogue *Rogue) registerMasterPoisoner() {
	if rogue.Talents.MasterPoisoner == 0 {
		return
	}

	rogue.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_BonusHit_Percent,
		ClassMask:  RogueSpellPoisons,
		FloatValue: spellData.MasterPoisoner.Effect(shared.A_ADD_FLAT_MODIFIER, shared.SPELLMOD_RESIST_MISS_CHANCE).ValueAt(rogue.Talents.MasterPoisoner),
	})
}

func (rogue *Rogue) registerFindWeakness() {
	if rogue.Talents.FindWeakness == 0 {
		return
	}

	fwAura := rogue.GetOrRegisterAura(core.Aura{
		Label:    "Find Weakness",
		Duration: time.Second * 10,
		ActionID: core.ActionID{SpellID: 31242},
	}).AttachSpellMod(core.SpellModConfig{
		Kind:       core.SpellMod_DamageDone_Flat,
		ClassMask:  RogueSpellActives,
		FloatValue: 0.02 * float64(rogue.Talents.FindWeakness),
	})

	rogue.MakeProcTriggerAura(core.ProcTrigger{
		Name:           "Find Weakness Trigger",
		ActionID:       core.ActionID{SpellID: 31242},
		ProcChance:     1,
		Callback:       core.CallbackOnSpellHitDealt,
		Outcome:        core.OutcomeLanded,
		ClassSpellMask: RogueSpellFinisher,
		Handler: func(sim *core.Simulation, spell *core.Spell, result *core.SpellResult) {
			fwAura.Activate(sim)
		},
	})

	rogue.MakeProcTriggerAura(core.ProcTrigger{
		Name:           "Find Weakness SnD Trigger",
		ActionID:       core.ActionID{SpellID: 31242},
		ProcChance:     1,
		Callback:       core.CallbackOnCastComplete,
		ClassSpellMask: RogueSpellSliceAndDice,
		Handler: func(sim *core.Simulation, spell *core.Spell, result *core.SpellResult) {
			fwAura.Activate(sim)
		},
	})
}

const MutilateSpellID int32 = 34413

var mutilateRank = spellData.Mutilate.BySpellID(MutilateSpellID)

func (rogue *Rogue) registerMutilate() {
	if !rogue.Talents.Mutilate {
		return
	}

	rogue.MutilateMH = rogue.newMutilateHitSpell(true)
	rogue.MutilateOH = rogue.newMutilateHitSpell(false)

	rogue.Mutilate = rogue.RegisterSpell(core.SpellConfig{
		SpellID: MutilateSpellID, Tag: 0,
		SpellSchool:    core.SpellSchoolPhysical,
		DefenseType:    core.DefenseTypeMelee,
		ProcMask:       core.ProcMaskMeleeMHSpecial,
		Flags:          core.SpellFlagMeleeMetrics | core.SpellFlagAPL,
		ClassSpellMask: RogueSpellMutilate,

		EnergyCost: core.EnergyCostOptions{
			Cost:   mutilateRank.Cost,
			Refund: 0.8,
		},
		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD: mutilateRank.GCD,
			},
			IgnoreHaste: true,
		},
		ExtraCastCondition: func(sim *core.Simulation, target *core.Unit) bool {
			return !rogue.PseudoStats.InFrontOfTarget && rogue.HasDagger(core.MainHand) && rogue.HasDagger(core.OffHand)
		},

		ThreatMultiplier: 1,

		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			rogue.BreakStealth(sim)
			result := spell.CalcOutcome(sim, target, spell.OutcomeMeleeSpecialHit) // Miss/Dodge/Parry/Hit
			if result.Landed() {
				rogue.AddComboPoints(sim, 2, spell.ComboPointMetrics())
				rogue.MutilateOH.Cast(sim, target)
				rogue.MutilateMH.Cast(sim, target)
			} else {
				spell.IssueRefund(sim)
			}
			spell.DealOutcome(sim, result)
		},
	})
}

func (rogue *Rogue) newMutilateHitSpell(isMH bool) *core.Spell {
	actionID := core.ActionID{SpellID: MutilateSpellID, Tag: 1}
	procMask := core.ProcMaskMeleeMHSpecial
	if !isMH {
		actionID = core.ActionID{SpellID: MutilateSpellID, Tag: 2}
		procMask = core.ProcMaskMeleeOHSpecial
	}
	mutBaseDamage := 101.0

	return rogue.RegisterSpell(core.SpellConfig{
		ActionID:       actionID,
		SpellSchool:    core.SpellSchoolPhysical,
		DefenseType:    core.DefenseTypeMelee,
		ProcMask:       procMask,
		Flags:          core.SpellFlagMeleeMetrics | SpellFlagBuilder,
		ClassSpellMask: RogueSpellMutilateHit,

		DamageMultiplier:         1,
		DamageMultiplierAdditive: 1,
		ThreatMultiplier:         1,

		BonusCoefficient: 1,

		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			baseDamage := mutBaseDamage
			if isMH {
				baseDamage += spell.Unit.MHNormalizedWeaponDamage(sim, spell.MeleeAttackPower(target))
			} else {
				baseDamage += spell.Unit.OHNormalizedWeaponDamage(sim, spell.MeleeAttackPower(target))
			}

			oldMultiplier := spell.DamageMultiplier
			if (rogue.DeadlyPoison != nil && rogue.DeadlyPoison.Dot(target).IsActive()) || rogue.WoundPoisonDebuffAuras.Get(target).IsActive() {
				spell.DamageMultiplier *= 1.5
			}

			spell.CalcAndDealDamage(sim, target, baseDamage, spell.OutcomeMeleeSpecialBlockAndCrit)
			spell.DamageMultiplier = oldMultiplier
		},
	})
}
