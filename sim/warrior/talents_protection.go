package warrior

import (
	"time"

	"github.com/wowsims/tbc/sim/common/shared"
	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
)

func (war *Warrior) registerProtectionTalents() {
	// Tier 1
	// Improved Bloodrage implemented in bloodrage.go
	war.registerTacticalMastery()
	war.registerAnticipation()

	// Tier 2
	war.registerShieldSpecialization()
	war.registerToughness()

	// Tier 3
	war.registerLastStand()
	war.registerImprovedShieldBlock()
	// Improved Revenge not implemented
	war.registerDefiance()

	// Tier 4
	war.registerImprovedSunderArmor()
	// Improved Disarm not implemented
	// Improved Taunt not implemented

	// Tier 5
	war.registerImprovedShieldWall()
	war.registerConcussionBlow()
	// Improved Shield Bash not implemented

	// Tier 6
	war.registerShieldMastery()
	war.registerOneHandedWeaponSpecialization()

	// Tier 7
	war.registerImprovedDefensiveStance()
	war.registerShieldSlam()
	war.registerFocusedRage()

	// Tier 8
	war.registerVitality()

	// Tier 9
	war.registerDevastate()
}

func (war *Warrior) registerTacticalMastery() {
	if war.Talents.TacticalMastery == 0 {
		return
	}

	// Retained rage when swapping stances implemented in stances.go
	war.OnSpellRegistered(func(spell *core.Spell) {
		if !spell.Matches(SpellMaskDefensiveStance) {
			return
		}

		spell.RelatedSelfBuff.
			AttachSpellMod(core.SpellModConfig{
				ClassMask: SpellMaskMortalStrike | SpellMaskBloodthirst,
				Kind:      core.SpellMod_ThreatMultiplier_Pct,
				// Both threat effects are A_ADD_PCT_MODIFIER/SPELLMOD_THREAT, one masked to Mortal
				// Strike and one to Bloodthirst, so Effect cannot tell them apart. They carry the
				// same 21/42/63.
				FloatValue: spellData.TacticalMastery.EffectAt(1).FractionAt(war.Talents.TacticalMastery),
			})
	})
}

func (war *Warrior) registerDefiance() {
	if war.Talents.Defiance == 0 {
		return
	}

	war.AddStat(stats.ExpertiseRating, spellData.Defiance.Effect(shared.A_ADD_FLAT_MODIFIER, shared.SPELLMOD_ALL_EFFECTS).ValueAt(war.Talents.Defiance)*core.ExpertisePerQuarterPercentReduction)
	war.OnSpellRegistered(func(spell *core.Spell) {
		if !spell.Matches(SpellMaskDefensiveStance) {
			return
		}
		spell.RelatedSelfBuff.
			AttachMultiplicativePseudoStatBuff(&war.PseudoStats.ThreatMultiplier, spellData.Defiance.Effect(shared.A_MOD_THREAT, 127).MultiplierAt(war.Talents.Defiance))
	})
}

func (war *Warrior) registerAnticipation() {
	if war.Talents.Anticipation == 0 {
		return
	}

	war.AddStat(stats.DefenseRating, spellData.Anticipation.ValueAt(war.Talents.Anticipation)*core.DefenseRatingPerDefenseLevel)
}

func (war *Warrior) registerShieldSpecialization() {
	if war.Talents.ShieldSpecialization == 0 {
		return
	}

	war.AddStat(stats.BlockPercent, spellData.ShieldSpecialization.Effect(shared.A_MOD_BLOCK_PERCENT, 0).FractionAt(war.Talents.ShieldSpecialization))

	rageMetrics := war.NewRageMetrics(core.ActionID{SpellID: 23602})

	war.MakeProcTriggerAura(core.ProcTrigger{
		Name:               "Shield Specialization",
		ProcChance:         spellData.ShieldSpecialization.ProcChanceAt(war.Talents.ShieldSpecialization),
		TriggerImmediately: true,
		Outcome:            core.OutcomeBlock,
		Callback:           core.CallbackOnSpellHitTaken,
		Handler: func(sim *core.Simulation, spell *core.Spell, result *core.SpellResult) {
			war.AddRage(sim, 1, rageMetrics)
		},
	})
}

func (war *Warrior) registerToughness() {
	if war.Talents.Toughness == 0 {
		return
	}

	// "Increases your armor value from items": the armor of agility and of buffs stays out, as with the druid's Thick Hide.
	multiplier := spellData.Toughness.MultiplierAt(war.Talents.Toughness)
	war.ApplyEquipScaling(stats.Armor, multiplier)
	war.ApplyEquipScaling(stats.BonusArmor, multiplier)
}

func (war *Warrior) registerLastStand() {
	if !war.Talents.LastStand {
		return
	}

	actionID := core.ActionID{SpellID: 12975}
	healthMetrics := war.NewHealthMetrics(actionID)

	var bonusHealth float64
	aura := war.RegisterAura(core.Aura{
		Label:    "Last Stand",
		ActionID: actionID,
		Duration: time.Second * 20,
		OnGain: func(aura *core.Aura, sim *core.Simulation) {
			bonusHealth = war.MaxHealth() * 0.3
			war.AddStatsDynamic(sim, stats.Stats{stats.Health: bonusHealth})
			war.GainHealth(sim, bonusHealth, healthMetrics)
		},
		OnExpire: func(aura *core.Aura, sim *core.Simulation) {
			war.AddStatsDynamic(sim, stats.Stats{stats.Health: -bonusHealth})
		},
	})

	spell := war.RegisterSpell(core.SpellConfig{
		ActionID:       actionID,
		ClassSpellMask: SpellMaskLastStand,

		Cast: core.CastConfig{
			CD: core.Cooldown{
				Timer:    war.NewTimer(),
				Duration: time.Minute * 8,
			},
		},

		ApplyEffects: func(sim *core.Simulation, _ *core.Unit, spell *core.Spell) {
			aura.Activate(sim)
		},

		RelatedSelfBuff: aura,
	})

	war.AddMajorCooldown(core.MajorCooldown{
		Spell: spell,
		Type:  core.CooldownTypeSurvival,
		BuffAura: &core.StatBuffAura{
			Aura:            aura,
			BuffedStatTypes: []stats.Stat{stats.Health},
		},
	})
}

func (war *Warrior) registerImprovedShieldBlock() {
	if !war.Talents.ImprovedShieldBlock {
		return
	}

	war.AddStaticMod(core.SpellModConfig{
		ClassMask: SpellMaskShieldBlock,
		Kind:      core.SpellMod_BuffDuration_Flat,
		TimeValue: time.Second * 1,
	})

	war.AddStaticMod(core.SpellModConfig{
		ClassMask: SpellMaskShieldBlock,
		Kind:      core.SpellMod_Custom,
		ApplyCustom: func(mod *core.SpellMod, spell *core.Spell) {
			spell.RelatedSelfBuff.MaxStacks += 1
		},
		RemoveCustom: func(mod *core.SpellMod, spell *core.Spell) {
			spell.RelatedSelfBuff.MaxStacks -= 1
		},
	})
}

func (war *Warrior) registerImprovedSunderArmor() {
	if war.Talents.ImprovedSunderArmor == 0 {
		return
	}

	war.AddStaticMod(core.SpellModConfig{
		ClassMask: SpellMaskSunderArmor | SpellMaskDevastate,
		Kind:      core.SpellMod_PowerCost_Flat,
		IntValue:  -war.Talents.ImprovedSunderArmor,
	})
}

func (war *Warrior) registerImprovedShieldWall() {
	if war.Talents.ImprovedShieldWall == 0 {
		return
	}

	duration := []time.Duration{0, 3, 5}[war.Talents.ImprovedShieldWall]

	war.AddStaticMod(core.SpellModConfig{
		ClassMask: SpellMaskShieldWall,
		Kind:      core.SpellMod_BuffDuration_Flat,
		TimeValue: time.Second * duration,
	})
}

func (war *Warrior) registerConcussionBlow() {
	if !war.Talents.ConcussionBlow {
		return
	}

	war.RegisterSpell(core.SpellConfig{
		ActionID:       core.ActionID{SpellID: 12809},
		ClassSpellMask: SpellMaskConcussionBlow,
		SpellSchool:    core.SpellSchoolPhysical,
		DefenseType:    core.DefenseTypeMelee,
		ProcMask:       core.ProcMaskMeleeMHSpecial,
		Flags:          core.SpellFlagMeleeMetrics | core.SpellFlagAPL,
		MaxRange:       core.MaxMeleeRange,

		RageCost: core.RageCostOptions{
			Cost:   15,
			Refund: 0.8,
		},
		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				NonEmpty: true,
			},
			IgnoreHaste: true,
			CD: core.Cooldown{
				Timer:    war.NewTimer(),
				Duration: time.Second * 45,
			},
		},

		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			result := spell.CalcAndDealOutcome(sim, target, spell.OutcomeMeleeSpecialHit)

			if !result.Landed() {
				spell.IssueRefund(sim)
			}
		},
	})
}

func (war *Warrior) registerShieldMastery() {
	if war.Talents.ShieldMastery == 0 {
		return
	}

	war.PseudoStats.BlockValueMultiplier *= spellData.ShieldMastery.MultiplierAt(war.Talents.ShieldMastery)
}

func (war *Warrior) registerOneHandedWeaponSpecialization() {
	if war.Talents.OneHandedWeaponSpecialization == 0 {
		return
	}

	weaponMod := war.AddDynamicMod(core.SpellModConfig{
		School:     core.SpellSchoolPhysical,
		Kind:       core.SpellMod_DamageDone_Pct,
		FloatValue: spellData.OneHandedWeaponSpecialization.FractionAt(war.Talents.OneHandedWeaponSpecialization),
	})

	hasOneHandEquipped := func() bool {
		mh := war.GetMHWeapon()
		if mh != nil && (mh.HandType == proto.HandType_HandTypeOneHand || mh.HandType == proto.HandType_HandTypeMainHand) {
			return true
		}
		oh := war.GetOHWeapon()
		if oh != nil && (oh.HandType == proto.HandType_HandTypeOneHand || oh.HandType == proto.HandType_HandTypeOffHand) {
			return true
		}
		return false
	}

	if hasOneHandEquipped() {
		weaponMod.Activate()
	}

	war.RegisterItemSwapCallback(core.AllMeleeWeaponSlots(), func(sim *core.Simulation, slot proto.ItemSlot) {
		if hasOneHandEquipped() {
			weaponMod.Activate()
		} else {
			weaponMod.Deactivate()
		}
	})
}

func (war *Warrior) registerImprovedDefensiveStance() {
	impDefStanceMultiplier := spellData.ImprovedDefensiveStance.MultiplierAt(war.Talents.ImprovedDefensiveStance)

	war.AddStaticMod(core.SpellModConfig{
		ClassMask: SpellMaskDefensiveStance,
		Kind:      core.SpellMod_Custom,
		ApplyCustom: func(mod *core.SpellMod, spell *core.Spell) {
			war.PseudoStats.SchoolDamageTakenMultiplier[stats.SchoolIndexArcane] *= impDefStanceMultiplier
			war.PseudoStats.SchoolDamageTakenMultiplier[stats.SchoolIndexFire] *= impDefStanceMultiplier
			war.PseudoStats.SchoolDamageTakenMultiplier[stats.SchoolIndexFrost] *= impDefStanceMultiplier
			war.PseudoStats.SchoolDamageTakenMultiplier[stats.SchoolIndexHoly] *= impDefStanceMultiplier
			war.PseudoStats.SchoolDamageTakenMultiplier[stats.SchoolIndexNature] *= impDefStanceMultiplier
			war.PseudoStats.SchoolDamageTakenMultiplier[stats.SchoolIndexShadow] *= impDefStanceMultiplier
		},
		RemoveCustom: func(mod *core.SpellMod, spell *core.Spell) {
			war.PseudoStats.SchoolDamageTakenMultiplier[stats.SchoolIndexArcane] /= impDefStanceMultiplier
			war.PseudoStats.SchoolDamageTakenMultiplier[stats.SchoolIndexFire] /= impDefStanceMultiplier
			war.PseudoStats.SchoolDamageTakenMultiplier[stats.SchoolIndexFrost] /= impDefStanceMultiplier
			war.PseudoStats.SchoolDamageTakenMultiplier[stats.SchoolIndexHoly] /= impDefStanceMultiplier
			war.PseudoStats.SchoolDamageTakenMultiplier[stats.SchoolIndexNature] /= impDefStanceMultiplier
			war.PseudoStats.SchoolDamageTakenMultiplier[stats.SchoolIndexShadow] /= impDefStanceMultiplier
		},
	})
}

var shieldSlamRank = spellData.ShieldSlam.BySpellID(30356)
var devastateRank = spellData.Devastate.BySpellID(30022)

func (war *Warrior) registerShieldSlam() {
	if !war.Talents.ShieldSlam {
		return
	}

	// Shield Slam rolls no weapon procs (EV-0004).
	war.RegisterSpell(core.SpellConfig{
		ActionID:       core.ActionID{SpellID: shieldSlamRank.SpellID},
		ClassSpellMask: SpellMaskShieldSlam,
		SpellSchool:    shieldSlamRank.SpellSchool,
		DefenseType:    shieldSlamRank.DefenseType,
		ProcMask:       core.ProcMaskMeleeMHSpecial,
		Flags:          core.SpellFlagMeleeMetrics | core.SpellFlagAPL | core.SpellFlagSuppressWeaponProcs,
		MaxRange:       core.MaxMeleeRange,

		RageCost: core.RageCostOptions{
			Cost:   shieldSlamRank.Cost,
			Refund: 0.8,
		},
		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD: shieldSlamRank.GCD,
			},
			IgnoreHaste: true,
			CD: core.Cooldown{
				Timer:    war.NewTimer(),
				Duration: shieldSlamRank.Cooldown,
			},
		},
		ExtraCastCondition: func(sim *core.Simulation, target *core.Unit) bool {
			return war.PseudoStats.CanBlock
		},

		DamageMultiplier: 1,
		ThreatMultiplier: 1,
		FlatThreatBonus:  305,

		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			baseDamage := shieldSlamRank.Direct.Damage(sim) + war.BlockDamageReduction()
			result := spell.CalcAndDealDamage(sim, target, baseDamage, spell.OutcomeMeleeSpecialHitAndCrit)

			if !result.Landed() {
				spell.IssueRefund(sim)
			}
		},
	})
}

func (war *Warrior) registerFocusedRage() {
	if war.Talents.FocusedRage == 0 {
		return
	}

	war.AddStaticMod(core.SpellModConfig{
		ClassMask: WarriorSpellsAll ^ (SpellMaskRampage | SpellMaskDeathWish | SpellMaskBattleShout | SpellMaskCommandingShout | SpellMaskShieldBlock | SpellMaskSweepingStrikes),
		Kind:      core.SpellMod_PowerCost_Flat,
		IntValue:  -war.Talents.FocusedRage,
	})
}

func (war *Warrior) registerVitality() {
	if war.Talents.Vitality == 0 {
		return
	}

	war.MultiplyStat(stats.Stamina, spellData.Vitality.Effect(shared.A_MOD_TOTAL_STAT_PERCENTAGE, 2).MultiplierAt(war.Talents.Vitality))
	war.MultiplyStat(stats.Strength, spellData.Vitality.Effect(shared.A_MOD_TOTAL_STAT_PERCENTAGE, 0).MultiplierAt(war.Talents.Vitality))
}

func (war *Warrior) registerDevastate() {
	if !war.Talents.Devastate {
		return
	}

	war.RegisterSpell(core.SpellConfig{
		ActionID:       core.ActionID{SpellID: devastateRank.SpellID},
		ClassSpellMask: SpellMaskDevastate,
		SpellSchool:    devastateRank.SpellSchool,
		DefenseType:    devastateRank.DefenseType,
		ProcMask:       core.ProcMaskMeleeMHSpecial,
		Flags:          core.SpellFlagMeleeMetrics | core.SpellFlagAPL,
		MaxRange:       core.MaxMeleeRange,

		RageCost: core.RageCostOptions{
			Cost:   devastateRank.Cost,
			Refund: 0.8,
		},
		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD: devastateRank.GCD,
			},
			IgnoreHaste: true,
		},

		DamageMultiplier: 1,
		ThreatMultiplier: 1,
		FlatThreatBonus:  100,

		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			baseDamage := war.MHNormalizedWeaponDamage(sim, spell.MeleeAttackPower(target)) * 0.5
			sunderStacks := war.SunderArmorAuras.Get(target).GetStacks()
			sunderDamage := core.TernaryFloat64(war.CanApplySunderAura(target), float64(sunderStacks)*35, 0)
			result := spell.CalcAndDealDamage(sim, target, baseDamage+sunderDamage, spell.OutcomeMeleeSpecialHitAndCrit)

			if result.Landed() {
				war.SunderArmorDevastate.Cast(sim, target)
			} else {
				spell.IssueRefund(sim)
			}
		},
	})
}
