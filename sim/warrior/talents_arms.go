package warrior

import (
	"time"

	"github.com/wowsims/tbc/sim/common/shared"
	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
)

func (war *Warrior) registerArmsTalents() {
	// Tier 1
	war.registerImprovedHeroicStrike()
	war.registerDeflection()
	war.registerImprovedRend()

	// Tier 2
	war.registerImprovedCharge()
	// Iron Will not implemented
	war.registerImprovedThunderClap()

	// Tier 3
	war.registerImprovedOverpower()
	war.registerAngerManagement()
	war.registerDeepWounds()

	// Tier 4
	war.registerTwoHandedWeaponSpecialization()
	war.registerImpale()

	// Tier 5
	war.registerPoleaxeSpecialization()
	war.registerDeathWish()
	war.registerMaceSpecialization()
	war.registerSwordSpecialization()

	// Tier 6
	war.registerImprovedIntercept()
	// Improved Hamstring not implemented
	war.registerImprovedDisciplines()

	// Tier 7
	war.registerBloodFrenzy()
	war.registerMortalStrike()
	// Second Wind not implemented

	// Tier 8
	war.registerImprovedMortalStrike()

	// Tier 9
	war.registerEndlessRage()
}

/*
 * Arms
 */
func (war *Warrior) registerImprovedHeroicStrike() {
	if war.Talents.ImprovedHeroicStrike == 0 {
		return
	}

	war.AddStaticMod(core.SpellModConfig{
		ClassMask: SpellMaskHeroicStrike,
		Kind:      core.SpellMod_PowerCost_Flat,
		IntValue:  -war.Talents.ImprovedHeroicStrike,
	})
}
func (war *Warrior) registerDeflection() {
	if war.Talents.Deflection == 0 {
		return
	}

	war.PseudoStats.BaseParryChance += spellData.Deflection.FractionAt(war.Talents.Deflection)
}

func (war *Warrior) registerImprovedRend() {
	if war.Talents.ImprovedRend == 0 {
		return
	}

	war.AddStaticMod(core.SpellModConfig{
		ClassMask:  SpellMaskRend,
		Kind:       core.SpellMod_DamageDone_Flat,
		FloatValue: spellData.ImprovedRend.FractionAt(war.Talents.ImprovedRend),
	})
}

func (war *Warrior) registerImprovedCharge() {
	if war.Talents.ImprovedCharge == 0 {
		return
	}

	war.ChargeRageGain += spellData.ImprovedCharge.ValueAt(war.Talents.ImprovedCharge) / 10 // The game files count tenths of a rage.
}

func (war *Warrior) registerImprovedThunderClap() {
	if war.Talents.ImprovedThunderClap == 0 {
		return
	}

	// Slowing effect implemented in core/debuffs.go

	rageCostReduction := []int32{0, 1, 2, 4}[war.Talents.ImprovedThunderClap]
	damageGain := []float64{0, 0.4, 0.7, 1.0}[war.Talents.ImprovedThunderClap]

	war.AddStaticMod(core.SpellModConfig{
		ClassMask:  SpellMaskThunderClap,
		Kind:       core.SpellMod_DamageDone_Flat,
		FloatValue: damageGain,
	})

	war.AddStaticMod(core.SpellModConfig{
		ClassMask: SpellMaskThunderClap,
		Kind:      core.SpellMod_PowerCost_Flat,
		IntValue:  -rageCostReduction,
	})
}

func (war *Warrior) registerImprovedOverpower() {
	if war.Talents.ImprovedOverpower == 0 {
		return
	}

	core.MakePermanent(war.RegisterAura(core.Aura{
		Label:    "Improved Overpower",
		ActionID: core.ActionID{SpellID: 12963}.WithTag(war.Talents.ImprovedOverpower),
	})).AttachSpellMod(core.SpellModConfig{
		ClassMask:  SpellMaskOverpower,
		Kind:       core.SpellMod_BonusCrit_Percent,
		FloatValue: spellData.ImprovedOverpower.ValueAt(war.Talents.ImprovedOverpower),
	})
}

func (war *Warrior) registerAngerManagement() {
	if !war.Talents.AngerManagement {
		return
	}

	rageMetrics := war.NewRageMetrics(core.ActionID{SpellID: 12296})

	war.RegisterResetEffect(func(sim *core.Simulation) {
		core.StartPeriodicAction(sim, core.PeriodicActionOptions{
			Period: time.Second * 3,
			OnAction: func(sim *core.Simulation) {
				if sim.CurrentTime > 0 {
					war.AddRage(sim, 1, rageMetrics)
				}
			},
		})
	})
}

func (war *Warrior) registerDeepWounds() {
	if war.Talents.DeepWounds == 0 {
		return
	}

	war.DeepWounds = war.RegisterSpell(core.SpellConfig{
		ActionID:       core.ActionID{SpellID: 12867},
		SpellSchool:    core.SpellSchoolPhysical,
		ProcMask:       core.ProcMaskEmpty,
		ClassSpellMask: SpellMaskDeepWounds,
		Flags:          core.SpellFlagNoOnCastComplete | core.SpellFlagIgnoreResists | core.SpellFlagProc | core.SpellFlagIncludeTargetBonusDamage, // 12867 lacks Not a Proc. Its ticks take flat damage taken, read at each tick (R-0001).

		// Deep Wounds (12867) has no SpellCategories row in the client DB. It's a bleed that
		// snapshots on proc; the application uses OutcomeAlwaysHitNoHitCounter and the DoT ticks
		// with OutcomeTick, so it never rolls a crit and DefenseType is intentionally left unset.
		DamageMultiplier: 1,
		ThreatMultiplier: 1,

		Dot: core.DotConfig{
			Aura: core.Aura{
				Label: "DeepWounds",
			},
			NumberOfTicks: 4,
			TickLength:    time.Second * 3,

			OnSnapshot: func(sim *core.Simulation, target *core.Unit, dot *core.Dot) {
				// The average weapon damage already holds the warrior's damage bonuses, and the bleed takes them again.
				// The weapon specializations count once.
				baseDamage := war.AutoAttacks.MH().CalculateAverageWeaponDamage(dot.Spell.MeleeAttackPower(target)) *
					war.PseudoStats.DamageDealtMultiplier * war.PseudoStats.SchoolDamageDealtMultiplier[stats.SchoolIndexPhysical]
				dot.SnapshotPhysical(target, baseDamage/float64(dot.HastedTickCount())*0.2*float64(war.Talents.DeepWounds))
			},

			OnTick: func(sim *core.Simulation, target *core.Unit, dot *core.Dot) {
				dot.CalcAndDealPeriodicSnapshotDamage(sim, target, dot.OutcomeTick)
			},
		},

		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			spell.CalcAndDealOutcome(sim, target, spell.OutcomeAlwaysHitNoHitCounter)
			spell.Dot(target).Deactivate(sim)
			spell.Dot(target).Apply(sim)
		},
	})

	war.MakeProcTriggerAura(core.ProcTrigger{
		Name:               "Deep Wounds - Trigger",
		TriggerImmediately: true,
		ProcMaskExclude:    core.ProcMaskEmpty,
		Outcome:            core.OutcomeCrit,
		Callback:           core.CallbackOnSpellHitDealt,
		ExtraCondition: func(sim *core.Simulation, spell *core.Spell, _ *core.SpellResult) bool {
			return spell.SpellSchool.Matches(core.SpellSchoolPhysical)
		},
		Handler: func(sim *core.Simulation, spell *core.Spell, result *core.SpellResult) {
			war.DeepWounds.Cast(sim, result.Target)
		},
	})

}

func (war *Warrior) registerTwoHandedWeaponSpecialization() {
	if war.Talents.TwoHandedWeaponSpecialization == 0 {
		return
	}

	weaponMod := war.AddDynamicMod(core.SpellModConfig{
		School:     core.SpellSchoolPhysical,
		Kind:       core.SpellMod_DamageDone_Pct,
		FloatValue: spellData.TwoHandedWeaponSpecialization.Effect(shared.A_MOD_DAMAGE_PERCENT_DONE, 1).FractionAt(war.Talents.TwoHandedWeaponSpecialization),
	})

	if war.GetMainHandType() == proto.HandType_HandTypeTwoHand {
		weaponMod.Activate()
	}

	war.RegisterItemSwapCallback(core.AllMeleeWeaponSlots(), func(sim *core.Simulation, slot proto.ItemSlot) {
		if war.GetMainHandType() == proto.HandType_HandTypeTwoHand {
			weaponMod.Activate()
		} else {
			weaponMod.Deactivate()
		}
	})
}

func (war *Warrior) registerImpale() {
	if war.Talents.Impale == 0 {
		return
	}

	war.AddStaticMod(core.SpellModConfig{
		ClassMask:  SpellMaskDamageSpells,
		Kind:       core.SpellMod_CritMultiplier_Flat,
		FloatValue: spellData.Impale.FractionAt(war.Talents.Impale),
	})
}

func (war *Warrior) registerPoleaxeSpecialization() {
	if war.Talents.PoleaxeSpecialization == 0 {
		return
	}

	isPolearmOrAxe := func(handItem *core.Item) bool {
		return handItem != nil && (handItem.WeaponType == proto.WeaponType_WeaponTypeAxe || handItem.WeaponType == proto.WeaponType_WeaponTypePolearm)
	}

	critPercent := spellData.PoleaxeSpecialization.ValueAt(war.Talents.PoleaxeSpecialization)

	mhCritMod := war.AddDynamicMod(core.SpellModConfig{
		Kind:       core.SpellMod_BonusCrit_Percent,
		ProcMask:   core.ProcMaskMeleeMH,
		FloatValue: critPercent,
	})

	ohCritMod := war.AddDynamicMod(core.SpellModConfig{
		Kind:       core.SpellMod_BonusCrit_Percent,
		ProcMask:   core.ProcMaskMeleeOH,
		FloatValue: critPercent,
	})

	mainhandWWOhCritMod := war.AddDynamicMod(core.SpellModConfig{
		Kind:       core.SpellMod_BonusCrit_Percent,
		ClassMask:  SpellMaskWhirlwindOh,
		FloatValue: critPercent,
	})

	offhandWWOhCritMod := war.AddDynamicMod(core.SpellModConfig{
		Kind:       core.SpellMod_BonusCrit_Percent,
		ClassMask:  SpellMaskWhirlwindOh,
		FloatValue: -critPercent,
	})

	handleEquippedWeapons := func() {
		if isPolearmOrAxe(war.MainHand()) {
			mhCritMod.Activate()
			mainhandWWOhCritMod.Activate()
		} else {
			mhCritMod.Deactivate()
			mainhandWWOhCritMod.Deactivate()
		}

		if isPolearmOrAxe(war.OffHand()) {
			ohCritMod.Activate()
			offhandWWOhCritMod.Activate()
		} else {
			ohCritMod.Deactivate()
			offhandWWOhCritMod.Deactivate()
		}
	}

	handleEquippedWeapons()

	war.RegisterItemSwapCallback(core.AllMeleeWeaponSlots(), func(sim *core.Simulation, slot proto.ItemSlot) {
		handleEquippedWeapons()
	})
}

func (war *Warrior) registerDeathWish() {
	if !war.Talents.DeathWish {
		return
	}

	actionID := core.ActionID{SpellID: 12292}

	deathWishAura := war.RegisterAura(core.Aura{
		Label:    "Death Wish",
		ActionID: actionID,
		Duration: time.Second * 30,
	}).
		AttachMultiplicativePseudoStatBuff(
			&war.PseudoStats.SchoolDamageDealtMultiplier[stats.SchoolIndexPhysical], 1.2,
		).
		AttachMultiplicativePseudoStatBuff(
			&war.PseudoStats.DamageTakenMultiplier, 1.05,
		).
		// Grants immunity to Fear effects.
		AttachFearImmunity()

	deathWishSpell := war.RegisterSpell(core.SpellConfig{
		ActionID:       actionID,
		ClassSpellMask: SpellMaskDeathWish,
		Flags:          core.SpellFlagCastWhileIncapacitated,

		RageCost: core.RageCostOptions{
			Cost: 10,
		},
		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD: core.GCDDefault,
			},
			IgnoreHaste: true,
			CD: core.Cooldown{
				Timer:    war.NewTimer(),
				Duration: time.Minute * 3,
			},
		},

		ApplyEffects: func(sim *core.Simulation, _ *core.Unit, spell *core.Spell) {
			deathWishAura.Activate(sim)
			war.WaitUntil(sim, sim.CurrentTime+core.GCDDefault)
		},

		RelatedSelfBuff: deathWishAura,
	})

	war.AddMajorCooldown(core.MajorCooldown{
		Spell: deathWishSpell,
		Type:  core.CooldownTypeDPS,
	})
}

func (war *Warrior) registerMaceSpecialization() {
	if war.Talents.MaceSpecialization == 0 {
		return
	}

	actionID := core.ActionID{SpellID: 5530}
	rageMetrics := war.NewRageMetrics(actionID)

	spell := war.RegisterSpell(core.SpellConfig{
		ActionID:    core.ActionID{SpellID: 5530},
		DefenseType: core.DefenseTypeMagic,

		ApplyEffects: func(sim *core.Simulation, _ *core.Unit, spell *core.Spell) {
			war.AddRage(sim, 7, rageMetrics)
		},
	})

	newMaceSpecializationDPM := func() *core.DynamicProcManager {
		return war.NewStaticLegacyPPMManager(
			0.3*float64(war.Talents.MaceSpecialization), // 5/5 has 1.5 PPM - No data for any other ranks, so this is an estimate
			war.GetProcMaskForTypes(proto.WeaponType_WeaponTypeMace),
		)
	}

	dpm := newMaceSpecializationDPM()

	war.MakeProcTriggerAura(core.ProcTrigger{
		Name:               "Mace Specialization",
		DPM:                dpm,
		TriggerImmediately: true,
		Outcome:            core.OutcomeLanded,
		Callback:           core.CallbackOnSpellHitDealt,
		Handler: func(sim *core.Simulation, _ *core.Spell, result *core.SpellResult) {
			spell.Cast(sim, result.Target)
		},
	})

	war.RegisterItemSwapCallback(core.AllMeleeWeaponSlots(), func(sim *core.Simulation, slot proto.ItemSlot) {
		*dpm = *newMaceSpecializationDPM()
	})
}

func (war *Warrior) registerSwordSpecialization() {
	if war.Talents.SwordSpecialization == 0 {
		return
	}

	var swordSpecializationSpell *core.Spell
	procChance := spellData.SwordSpecialization.ProcChanceAt(war.Talents.SwordSpecialization)

	newSwordSpecializationDPM := func() *core.DynamicProcManager {
		return war.NewFixedProcChanceManager(
			procChance,
			war.GetProcMaskForTypes(proto.WeaponType_WeaponTypeSword),
		)
	}

	dpm := newSwordSpecializationDPM()

	procTrigger := war.MakeProcTriggerAura(core.ProcTrigger{
		Name:               "Sword Specialization",
		ProcMask:           core.ProcMaskMelee,
		DPM:                dpm,
		ICD:                time.Millisecond * 500,
		TriggerImmediately: true,
		Outcome:            core.OutcomeLanded,
		Callback:           core.CallbackOnSpellHitDealt,
		Handler: func(sim *core.Simulation, _ *core.Spell, result *core.SpellResult) {
			war.AutoAttacks.MaybeReplaceMHSwing(sim, swordSpecializationSpell).Cast(sim, result.Target)
		},
	})

	procTrigger.ApplyOnInit(func(aura *core.Aura, sim *core.Simulation) {
		config := *war.AutoAttacks.MHConfig()
		config.ActionID = config.ActionID.WithTag(12281)
		config.Flags |= core.SpellFlagPassiveSpell
		swordSpecializationSpell = war.GetOrRegisterSpell(config)
	})

	war.RegisterItemSwapCallback(core.AllMeleeWeaponSlots(), func(sim *core.Simulation, slot proto.ItemSlot) {
		*dpm = *newSwordSpecializationDPM()
	})
}

func (war *Warrior) registerImprovedIntercept() {
	if war.Talents.ImprovedIntercept == 0 {
		return
	}

	war.AddStaticMod(core.SpellModConfig{
		ClassMask: SpellMaskIntercept,
		Kind:      core.SpellMod_Cooldown_Flat,
		TimeValue: -time.Second * time.Duration(5*war.Talents.ImprovedIntercept),
	})
}

func (war *Warrior) registerImprovedDisciplines() {
	if war.Talents.ImprovedDisciplines == 0 {
		return
	}

	cooldownReduction := []time.Duration{
		0,
		4 * time.Minute,
		7 * time.Minute,
		10 * time.Minute,
	}[war.Talents.ImprovedDisciplines]

	durationIncrease := time.Second * time.Duration(2*war.Talents.ImprovedDisciplines)

	war.AddStaticMod(core.SpellModConfig{
		ClassMask: SpellMaskRetaliation | SpellMaskRecklessness | SpellMaskShieldWall,
		Kind:      core.SpellMod_Cooldown_Flat,
		TimeValue: -cooldownReduction,
	})

	war.AddStaticMod(core.SpellModConfig{
		ClassMask: SpellMaskRetaliation | SpellMaskRecklessness | SpellMaskShieldWall,
		Kind:      core.SpellMod_BuffDuration_Flat,
		TimeValue: durationIncrease,
	})
}

func (war *Warrior) registerBloodFrenzy() {
	if war.Talents.BloodFrenzy == 0 {
		return
	}

	bfAuras := war.NewEnemyAuraArray(func(target *core.Unit) *core.Aura {
		return core.BloodFrenzyAura(target, war.Talents.BloodFrenzy)
	})

	war.MakeProcTriggerAura(core.ProcTrigger{
		Name:             "Blood Frenzy",
		CanProcFromProcs: true, // 29836/29859 carry the bit.
		ClassSpellMask:   SpellMaskRend | SpellMaskDeepWounds,
		Callback:         core.CallbackOnSpellHitDealt,
		Handler: func(sim *core.Simulation, spell *core.Spell, result *core.SpellResult) {
			// A missed Rend with no Rend up leaves no Dot to time the debuff by.
			dot := spell.Dot(result.Target)
			if !result.Landed() || !dot.IsActive() {
				return
			}
			aura := bfAuras.Get(result.Target)
			aura.Duration = dot.RemainingDuration(sim)
			aura.Activate(sim)
		},
	})
}

var mortalStrikeRank = spellData.MortalStrike.BySpellID(30330)
var mortalStrikeBaseDamage, _ = mortalStrikeRank.Direct.Range()

func (war *Warrior) registerMortalStrike() {
	if !war.Talents.MortalStrike {
		return
	}

	war.MortalStrike = war.RegisterSpell(core.SpellConfig{
		ActionID:       core.ActionID{SpellID: mortalStrikeRank.SpellID},
		SpellSchool:    mortalStrikeRank.SpellSchool,
		DefenseType:    mortalStrikeRank.DefenseType,
		ProcMask:       core.ProcMaskMeleeMHSpecial,
		Flags:          core.SpellFlagAPL | core.SpellFlagMeleeMetrics,
		ClassSpellMask: SpellMaskMortalStrike,
		MaxRange:       core.MaxMeleeRange,

		RageCost: core.RageCostOptions{
			Cost:   mortalStrikeRank.Cost,
			Refund: 0.8,
		},

		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD: mortalStrikeRank.GCD,
			},
			CD: core.Cooldown{
				Timer:    war.NewTimer(),
				Duration: mortalStrikeRank.Cooldown,
			},
			IgnoreHaste: true,
		},

		DamageMultiplier: 1,
		ThreatMultiplier: 1,

		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			baseDamage := mortalStrikeBaseDamage + spell.Unit.MHNormalizedWeaponDamage(sim, spell.MeleeAttackPower(target))
			result := spell.CalcAndDealDamage(sim, target, baseDamage, spell.OutcomeMeleeWeaponSpecialHitAndCrit)

			if !result.Landed() {
				spell.IssueRefund(sim)
			}
		},
	})
}

func (war *Warrior) registerImprovedMortalStrike() {
	if war.Talents.ImprovedMortalStrike == 0 {
		return
	}

	war.AddStaticMod(core.SpellModConfig{
		ClassMask: SpellMaskMortalStrike,
		Kind:      core.SpellMod_Cooldown_Flat,
		TimeValue: -time.Millisecond * 200 * time.Duration(war.Talents.ImprovedMortalStrike),
	})

	war.AddStaticMod(core.SpellModConfig{
		ClassMask:  SpellMaskMortalStrike,
		Kind:       core.SpellMod_DamageDone_Flat,
		FloatValue: spellData.ImprovedMortalStrike.Effect(shared.A_ADD_PCT_MODIFIER, shared.SPELLMOD_DAMAGE).FractionAt(war.Talents.ImprovedMortalStrike),
	})
}

func (war *Warrior) registerEndlessRage() {
	if !war.Talents.EndlessRage {
		return
	}

	war.MultiplyAutoAttackRageGen(1.25)
}
