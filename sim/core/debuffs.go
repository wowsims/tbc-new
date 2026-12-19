package core

import (
	"fmt"
	"strconv"
	"time"

	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
)

// The physical hit Improved Faerie Fire takes off the target's chance to be missed.
func improvedFaerieFireHitPercent(debuffs *proto.Debuffs) float64 {
	return TernaryFloat64(IsImproved(debuffs.GetFaerieFire()), 3, 0)
}

// The crit taken Improved Seal of the Crusader adds to the target, 0 for the seal without the talent.
func sealOfTheCrusaderCritPoints(debuffs *proto.Debuffs) int32 {
	return GetTristateValueInt32(debuffs.GetImprovedSealOfTheCrusader(), 0, 3)
}

// applyRaidDebuffEffects applies all raid-level debuffs based on the provided Debuffs proto.
func applyDebuffEffects(target *Unit, targetIdx int, debuffs *proto.Debuffs, raid *proto.Raid) {

	if debuffs.BloodFrenzy {
		MakePermanent(BloodFrenzyAura(target, 2))
	}

	if debuffs.CurseOfElements != proto.TristateEffect_TristateEffectMissing {
		ranks := GetTristateValueInt32(debuffs.CurseOfElements, 0, 3)
		MakePermanent(CurseOfElementsAura(target, -1, ranks))
	}

	if debuffs.CurseOfRecklessness {
		MakePermanent(CurseOfRecklessnessAura(target, -1))
	}

	if debuffs.DemoralizingRoar != proto.TristateEffect_TristateEffectMissing {
		MakePermanent(DemoralizingRoarAura(target, GetTristateValueInt32(debuffs.DemoralizingRoar, 0, 5)))
	}

	if debuffs.DemoralizingShout != proto.TristateEffect_TristateEffectMissing {
		MakePermanent(DemoralizingShoutAura(target, 5, GetTristateValueInt32(debuffs.DemoralizingShout, 0, 5)))
	}

	if debuffs.ExposeWeaknessUptime > 0.0 {
		aura := ExposeWeaknessAura(target, func() float64 {
			return debuffs.ExposeWeaknessHunterAgility
		})
		ApplyFixedUptimeAura(aura, debuffs.ExposeWeaknessUptime, aura.Duration, 1)
	}

	if debuffs.FaerieFire != proto.TristateEffect_TristateEffectMissing {
		MakePermanent(FaerieFireAura(target, improvedFaerieFireHitPercent(debuffs)))
	}

	if debuffs.HemorrhageUptime > 0.0 {
		HemorrhageAura(target, debuffs.HemorrhageUptime)
	}

	if debuffs.GiftOfArthas {
		MakePermanent(GiftOfArthasAura(target))
	}

	if debuffs.HuntersMark != proto.TristateEffect_TristateEffectMissing {
		aura := HuntersMarkAura(target, GetTristateValueInt32(debuffs.HuntersMark, 0, 5))
		ApplyFixedUptimeAura(aura, 1, aura.Duration, 1)

		ScheduledAura(aura, PeriodicActionOptions{
			Period:   time.Second * 1,
			NumTicks: 5,
			Priority: ActionPriorityDOT,
			OnAction: func(sim *Simulation) {
				aura.Activate(sim)
				if aura.IsActive() {
					aura.SetStacks(sim, aura.GetStacks()+6)
				}
			},
		}, raid)
	}

	if debuffs.ImprovedScorch {
		aura := MakePermanent(ImprovedScorchAura(target))

		ScheduledAura(aura, PeriodicActionOptions{
			Period:          time.Millisecond * 1200,
			NumTicks:        5,
			TickImmediately: true,
			Priority:        ActionPriorityDOT, // High prio so it comes before actual warrior sunders.
			OnAction: func(sim *Simulation) {
				aura.Activate(sim)
				if aura.IsActive() {
					aura.AddStack(sim)
				}
			},
		}, raid)

	}

	if debuffs.ImprovedSealOfTheCrusader != proto.TristateEffect_TristateEffectMissing {
		MakePermanent(ImprovedSealOfTheCrusaderAura(target, -1, sealOfTheCrusaderCritPoints(debuffs), JudgementOfTheCrusaderBonus(0, Ternary(debuffs.JocRetribution_2Pt4, 1.15, 1.0))))
	}

	if debuffs.InsectSwarm {
		MakePermanent((InsectSwarmAura(target)))
	}

	if debuffs.IsbUptime > 0.0 {
		ImprovedShadowBoltAura(target, debuffs.IsbUptime, 5)
	}

	if debuffs.JudgementOfLight {
		MakePermanent(JudgementOfLightAura(target))
	}

	if debuffs.JudgementOfWisdom {
		MakePermanent(JudgementOfWisdomAura(target))
	}

	if debuffs.Mangle {
		MakePermanent(MangleAura(target))
	}

	if debuffs.Misery {
		MakePermanent(MiseryAura(target, 5))
	}

	if debuffs.ScorpidSting {
		MakePermanent(ScorpidStingAura(target))
	}

	if debuffs.Screech {
		MakePermanent(ScreechAura(target))
	}

	if debuffs.ShadowEmbrace {
		MakePermanent(ShadowEmbraceAura(target, 5))
	}

	if debuffs.ShadowWeaving {
		aura := MakePermanent(ShadowWeavingAura(target))

		ScheduledAura(aura, PeriodicActionOptions{
			Period:          time.Millisecond * 1500,
			NumTicks:        5,
			TickImmediately: true,
			Priority:        ActionPriorityDOT,
			OnAction: func(sim *Simulation) {
				aura.Activate(sim)
				aura.AddStack(sim)

			},
		}, raid)

	}

	if debuffs.ExposeArmor != proto.TristateEffect_TristateEffectMissing {
		aura := MakePermanent(ExposeArmorAura(target, func() int32 { return 5 }, GetTristateValueInt32(debuffs.ExposeArmor, 0, 2)))

		ScheduledAura(aura, PeriodicActionOptions{
			Period:   time.Second * 10,
			NumTicks: 1,
			OnAction: func(sim *Simulation) {
				aura.Activate(sim)
			},
		}, raid)
	}

	if debuffs.SunderArmor {
		aura := MakePermanent(SunderArmorAura(target))

		ScheduledAura(aura, PeriodicActionOptions{
			Period:          GCDDefault,
			NumTicks:        5,
			TickImmediately: true,
			Priority:        ActionPriorityDOT, // High prio so it comes before actual warrior sunders.
			OnAction: func(sim *Simulation) {
				aura.Activate(sim)
				if aura.IsActive() {
					aura.AddStack(sim)
				}
			},
		}, raid)
	}

	if debuffs.WintersChill {
		MakePermanent(WintersChillAura(target, 5))
	}

	if debuffs.ThunderClap != proto.TristateEffect_TristateEffectMissing {
		MakePermanent(ThunderClapAura(target, GetTristateValueInt32(debuffs.ThunderClap, 0, 3)))
	}
}

// A landing of the raid's debuffs (Target.ApplyRaidDebuffsAt) runs the OnReset again, and the schedule it starts
// replaces the one still running. A tick on a target with the raid's debuffs disabled does nothing.
func ScheduledAura(aura *Aura, options PeriodicActionOptions, raid *proto.Raid) {
	var schedule *PendingAction
	onAction := options.OnAction
	options.OnAction = func(sim *Simulation) {
		if !aura.Unit.RaidDebuffsDisabled() {
			onAction(sim)
		}
	}
	aura.OnReset = func(aura *Aura, sim *Simulation) {
		aura.Duration = NeverExpires
		if schedule != nil {
			schedule.Cancel(sim)
		}
		schedule = StartPeriodicAction(sim, options)
	}
}

// Physical and Armor Related Debuffs
func BloodFrenzyAura(target *Unit, points int32) *Aura {
	return damageTakenDebuff(target, 0,
		"Blood Frenzy",
		29859,
		[]stats.SchoolIndex{stats.SchoolIndexPhysical},
		1+0.02*float64(points),
		NeverExpires,
	)
}

// Damage Taken Debuffs
func CurseOfElementsAura(target *Unit, casterIndex int32, ranks int32) *Aura {
	multiplier := 1.10 + 0.01*float64(ranks)

	aura := damageTakenDebuff(
		target,
		casterIndex,
		fmt.Sprintf("Curse of the Elements (%s)", Ternary(casterIndex == -1, "External", "Self")),
		27228,
		[]stats.SchoolIndex{
			stats.SchoolIndexArcane,
			stats.SchoolIndexFire,
			stats.SchoolIndexFrost,
			stats.SchoolIndexShadow,
		},
		multiplier,
		time.Minute*5,
	)
	aura.AttachStatsBuff(stats.Stats{
		stats.ArcaneResistance: -88,
		stats.FireResistance:   -88,
		stats.FrostResistance:  -88,
		stats.ShadowResistance: -88,
	})

	aura.NewExclusiveEffect("CurseOfElements", true, ExclusiveEffect{
		Priority: multiplier,
	})

	return aura
}

func CurseOfRecklessnessAura(target *Unit, casterIndex int32) *Aura {
	aura := statsDebuff(
		target,
		casterIndex,
		fmt.Sprintf("Curse of Recklessness (%s)", Ternary(casterIndex == -1, "External", "Self")),
		27226,
		stats.Stats{
			stats.Armor:       -800,
			stats.AttackPower: 135,
		},
		time.Minute*2,
	)

	aura.NewExclusiveEffect("CurseOfRecklessness", true, ExclusiveEffect{})

	return aura
}

func DemoralizingRoarAura(target *Unit, feralAggressionPoints int32) *Aura {
	apReduction := 248.0 * (1 + 0.08*float64(feralAggressionPoints))

	aura := target.GetOrRegisterAura(Aura{
		Label:    "Demoralizing Roar",
		ActionID: ActionID{SpellID: 26998},
		Duration: time.Second * 30,
	})

	effect := aura.NewExclusiveEffect(DemoralizingEffectCategory, true, ExclusiveEffect{
		Priority: apReduction,
		OnGain: func(ee *ExclusiveEffect, sim *Simulation) {
			ee.Aura.Unit.AddStatDynamic(sim, stats.AttackPower, -ee.Priority)
		},
		OnExpire: func(ee *ExclusiveEffect, sim *Simulation) {
			ee.Aura.Unit.AddStatDynamic(sim, stats.AttackPower, ee.Priority)
		},
	})

	if effect.Priority < apReduction {
		effect.Priority = apReduction
	}

	return aura
}

func DemoralizingShoutAura(target *Unit, boomingVoicePoints int32, improvedDemoShoutPoints int32) *Aura {
	apReduction := 300.0 * (1 + 0.08*float64(improvedDemoShoutPoints))
	duration := time.Duration(float64(time.Second*30) * (1 + 0.1*float64(boomingVoicePoints)))

	aura := target.GetOrRegisterAura(Aura{
		Label:    "Demoralizing Shout",
		ActionID: ActionID{SpellID: 25203},
		Duration: duration,
	})

	effect := aura.NewExclusiveEffect(DemoralizingEffectCategory, true, ExclusiveEffect{
		Priority: apReduction,
		OnGain: func(ee *ExclusiveEffect, sim *Simulation) {
			ee.Aura.Unit.AddStatDynamic(sim, stats.AttackPower, -ee.Priority)
		},
		OnExpire: func(ee *ExclusiveEffect, sim *Simulation) {
			ee.Aura.Unit.AddStatDynamic(sim, stats.AttackPower, ee.Priority)
		},
	})

	if effect.Priority < apReduction {
		effect.Priority = apReduction
	}
	if aura.Duration < duration {
		aura.Duration = duration
	}

	return aura
}

func SlowAura(target *Unit) *Aura {
	return castSlowReductionAura(target, "Slow", 31589, 1.5, time.Second*15)
}

func castSlowReductionAura(target *Unit, label string, spellID int32, multiplier float64, duration time.Duration) *Aura {
	aura := target.GetOrRegisterAura(Aura{Label: label, ActionID: ActionID{SpellID: spellID}, Duration: duration})
	CastSpeedReductionEffect(aura, multiplier)
	return aura
}

type ExposeWeaknessAgiFunc func() float64

func ExposeWeaknessAura(target *Unit, agilityFunc ExposeWeaknessAgiFunc) *Aura {
	aura := target.GetOrRegisterAura(Aura{
		Label:     "Expose Weakness",
		Tag:       "ExposeWeakness",
		ActionID:  ActionID{SpellID: 34503},
		Duration:  time.Second * 7,
		MaxStacks: 10000,
		OnGain: func(aura *Aura, sim *Simulation) {
			aura.SetStacks(sim, int32(agilityFunc()*0.25))
		},
		OnStacksChange: func(aura *Aura, sim *Simulation, oldStacks int32, newStacks int32) {
			newValue := float64(newStacks - oldStacks)
			target.PseudoStats.BonusAttackPower += newValue
			target.PseudoStats.BonusRangedAttackPower += newValue
		},
	})

	return aura

}

func FaerieFireAura(target *Unit, improvedPoints float64) *Aura {
	armorValue := 610.0

	aura := target.GetOrRegisterAura(Aura{
		Label:    "Faerie Fire",
		ActionID: ActionID{SpellID: 26993},
		Duration: time.Second * 40,
	})

	effect := aura.NewExclusiveEffect("FaerieFireAura", true, ExclusiveEffect{
		Priority: improvedPoints,
		OnGain: func(ee *ExclusiveEffect, sim *Simulation) {
			ee.Aura.Unit.AddStatDynamic(sim, stats.Armor, -armorValue)
			ee.Aura.Unit.PseudoStats.ReducedPhysicalHitTakenChance -= ee.Priority
		},
		OnExpire: func(ee *ExclusiveEffect, sim *Simulation) {
			ee.Aura.Unit.AddStatDynamic(sim, stats.Armor, armorValue)
			ee.Aura.Unit.PseudoStats.ReducedPhysicalHitTakenChance += ee.Priority
		},
	})

	if effect.Priority < improvedPoints {
		effect.Priority = improvedPoints
	}

	return aura
}

func GiftOfArthasAura(target *Unit) *Aura {
	var effect *ExclusiveEffect
	aura := target.GetOrRegisterAura(Aura{
		Label:    "Gift of Arthas",
		ActionID: ActionID{SpellID: 11374},
		Duration: time.Minute * 3,
		OnGain: func(aura *Aura, sim *Simulation) {
			effect.SetPriority(sim, 8)
		},
	})

	effect = aura.NewExclusiveEffect("GiftOfArthasAura", true, ExclusiveEffect{
		Priority: 0,
		OnGain: func(ee *ExclusiveEffect, s *Simulation) {
			ee.Aura.Unit.PseudoStats.BonusPhysicalDamageTaken += ee.Priority
		},
		OnExpire: func(ee *ExclusiveEffect, s *Simulation) {
			ee.Aura.Unit.PseudoStats.BonusPhysicalDamageTaken -= ee.Priority
		},
	})

	return aura
}

func HemorrhageAura(target *Unit, uptime float64) *Aura {
	hasAura := target.HasAura("Hemorrhage")
	aura := target.GetOrRegisterAura(Aura{
		Label:    "Hemorrhage",
		ActionID: ActionID{SpellID: 26864},
		Duration: time.Second * 15,
	})

	if !hasAura {
		aura.AttachAdditivePseudoStatBuff(&target.PseudoStats.BonusPhysicalDamageTaken, 42)
		ApplyFixedUptimeAura(aura, uptime, aura.Duration, 1)
	}

	return aura
}

func HuntersMarkAura(target *Unit, improved int32) *Aura {
	initialBonus := 110.0
	bonusPerStack := 11.0
	meleeBonus := initialBonus * 0.2 * float64(improved)

	var effect *ExclusiveEffect
	aura := target.RegisterAura(Aura{
		Label:     "Hunters Mark",
		Tag:       "HuntersMark",
		ActionID:  ActionID{SpellID: 14325},
		Duration:  time.Minute * 2,
		MaxStacks: 30,
		OnStacksChange: func(aura *Aura, sim *Simulation, oldStacks int32, newStacks int32) {
			effect.SetPriority(sim, initialBonus+bonusPerStack*float64(newStacks))
		},
	})

	effect = aura.NewExclusiveEffect("HuntersMark", true, ExclusiveEffect{
		Priority: initialBonus,
		OnGain: func(ee *ExclusiveEffect, sim *Simulation) {
			if improved > 0 {
				target.PseudoStats.BonusAttackPower += meleeBonus
			}
			target.PseudoStats.BonusRangedAttackPower += ee.Priority
		},
		OnExpire: func(ee *ExclusiveEffect, sim *Simulation) {
			if improved > 0 {
				target.PseudoStats.BonusAttackPower -= meleeBonus
			}
			target.PseudoStats.BonusRangedAttackPower -= ee.Priority
		},
	})

	return aura
}

func ImprovedScorchAura(target *Unit) *Aura {
	fireBonus := 0.03
	var effect *ExclusiveEffect

	aura := target.GetOrRegisterAura(Aura{
		Label:     "Improved Scorch",
		ActionID:  ActionID{SpellID: 12873},
		Duration:  time.Second * 30,
		MaxStacks: 5,
		OnStacksChange: func(aura *Aura, sim *Simulation, oldStacks int32, newStacks int32) {
			effect.SetPriority(sim, 1.0+fireBonus*float64(newStacks))
		},
	})

	effect = aura.NewExclusiveEffect("ImprovedScorch", false, ExclusiveEffect{
		Priority: 1,
		OnGain: func(ee *ExclusiveEffect, sim *Simulation) {
			target.PseudoStats.SchoolDamageTakenMultiplier[stats.SchoolIndexFire] *= ee.Priority
		},
		OnExpire: func(ee *ExclusiveEffect, sim *Simulation) {
			target.PseudoStats.SchoolDamageTakenMultiplier[stats.SchoolIndexFire] /= ee.Priority
		},
	})

	return aura
}

// JudgementOfTheCrusaderBonus is the Holy damage the judgement adds to a hit.
//
// flatBonus is used when the character has a flat bonus to the holy damage taken
//
// percentBonus is used when the character has a percent bonus to the holy damage taken
func JudgementOfTheCrusaderBonus(flatBonus, percentBonus float64) float64 {
	return 219.0*percentBonus + flatBonus //assumed Max Rank Seal Of Crusader (Rank 7)
}

// points is number of talent points in improved seal of the crusader
func ImprovedSealOfTheCrusaderAura(target *Unit, casterIndex, points int32, holySpellDamageBonus float64) *Aura {
	auraLabel := fmt.Sprintf("Improved Seal of the Crusader (%s)", Ternary(casterIndex == -1, "External", "Self"))

	actionID := ActionID{SpellID: 20337}
	if casterIndex != 0 {
		actionID = actionID.WithTag(casterIndex)
	}

	aura := target.GetOrRegisterAura(Aura{
		Label:    auraLabel,
		ActionID: actionID,
		Duration: time.Second * 20,
	})

	aura.NewExclusiveEffect("Improved Seal of the Crusader", false, ExclusiveEffect{
		Priority: holySpellDamageBonus + float64(casterIndex),
		OnGain: func(ee *ExclusiveEffect, sim *Simulation) {
			target.AddReducedCritTakenPercent(float64(-1 * points))
			target.PseudoStats.SchoolBonusSpellDamage[stats.SchoolIndexHoly] += ee.Priority - float64(casterIndex)
		},
		OnExpire: func(ee *ExclusiveEffect, sim *Simulation) {
			target.AddReducedCritTakenPercent(float64(1 * points))
			target.PseudoStats.SchoolBonusSpellDamage[stats.SchoolIndexHoly] -= ee.Priority - float64(casterIndex)
		},
	})

	return aura
}

func ImprovedShadowBoltAura(target *Unit, uptime float64, points int32) *Aura {
	bonus := 0.04 * float64(points)
	multiplier := 1 + bonus

	config := Aura{
		Label:     "ImprovedShadowBolt-" + strconv.Itoa(int(points)),
		Tag:       "ImprovedShadowBolt",
		ActionID:  ActionID{SpellID: 17800},
		Duration:  time.Second * 12,
		MaxStacks: 4,
	}

	if uptime == 0 {
		config.OnSpellHitTaken = func(aura *Aura, sim *Simulation, spell *Spell, result *SpellResult) {
			// 17800 lacks Can Proc From Procs.
			if !spell.SpellSchool.Matches(SpellSchoolShadow) || !result.Landed() || result.Damage == 0 || !spell.ProcMask.Matches(ProcMaskSpellDamage) || spell.Flags.Matches(SpellFlagProc) {
				return
			}
			aura.RemoveStack(sim)
		}
	}

	hasAura := target.HasAura(config.Label)
	aura := target.GetOrRegisterAura(config)
	if !hasAura {
		aura.AttachMultiplicativePseudoStatBuff(&target.PseudoStats.SchoolDamageTakenMultiplier[stats.SchoolIndexShadow], multiplier)
		ApplyFixedUptimeAura(aura, uptime, aura.Duration, 1)
	}

	return aura
}

func InsectSwarmAura(target *Unit) *Aura {
	return statsDebuff(
		target,
		0,
		"Insect Swarm",
		27013,
		stats.Stats{
			stats.PhysicalHitPercent: -2,
			stats.SpellHitPercent:    -2,
		},
		time.Second*12,
	)
}

func JudgementOfLightAura(target *Unit) *Aura {
	healthMetrics := target.NewHealthMetrics(ActionID{SpellID: 27163})

	return target.GetOrRegisterAura(Aura{
		Label:    "Judgement of Light",
		ActionID: ActionID{SpellID: 27162},
		Duration: time.Second * 20,
		OnSpellHitTaken: func(aura *Aura, sim *Simulation, spell *Spell, result *SpellResult) {

			// 27162 lacks Can Proc From Procs.
			if !spell.ProcMask.Matches(ProcMaskMelee) || !result.Landed() || spell.Flags.Matches(SpellFlagProc) {
				return
			}

			if spell.ActionID.SameAction(ActionID{SpellID: 35395}) {
				aura.Refresh(sim)
			}

			if sim.Proc(0.5, "Judgement of Light - Heal") {
				spell.Unit.GainHealth(sim, 95.0, healthMetrics)
			}
		},
	})
}

func JudgementOfWisdomAura(target *Unit) *Aura {
	actionId := ActionID{SpellID: 27164}
	var aura *Aura
	aura = target.MakeProcTriggerAura(ProcTrigger{
		Name:            "Judgement of Wisdom",
		ActionID:        actionId,
		MetricsActionID: actionId,
		Duration:        time.Second * 20,
		ProcChance:      0.5,
		ProcMask:        ProcMaskDirect,
		Callback:        CallbackOnSpellHitTaken,
		Handler: func(sim *Simulation, spell *Spell, result *SpellResult) {
			// Melee claim that wisdom can proc on misses.
			if !spell.ProcMask.Matches(ProcMaskMeleeOrRanged) && !result.Landed() {
				return
			}

			unit := spell.Unit
			if unit.HasManaBar() {
				if unit.JowManaMetrics == nil {
					unit.JowManaMetrics = unit.NewManaMetrics(actionId)
				}
				unit.AddMana(sim, 74.0, unit.JowManaMetrics)
			}

			if spell.ActionID.SameAction(ActionID{SpellID: 35395}) {
				aura.Refresh(sim)
			}
		},
	})

	return aura
}

func MangleAura(target *Unit) *Aura {
	multiplier := 1.3

	aura := target.GetOrRegisterAura(Aura{
		Label:    "Mangle",
		ActionID: ActionID{SpellID: 33876},
		Duration: time.Second * 12,
	})

	aura.NewExclusiveEffect("Mangle", true, ExclusiveEffect{
		Priority: multiplier,
		OnGain: func(ee *ExclusiveEffect, sim *Simulation) {
			ee.Aura.Unit.PseudoStats.PeriodicPhysicalDamageTakenMultiplier *= ee.Priority
		},
		OnExpire: func(ee *ExclusiveEffect, sim *Simulation) {
			ee.Aura.Unit.PseudoStats.PeriodicPhysicalDamageTakenMultiplier /= ee.Priority
		},
	})

	return aura
}

func MiseryAura(target *Unit, ranks int32) *Aura {
	multiplier := 1.0 + 0.01*float64(ranks)
	schools := []stats.SchoolIndex{
		stats.SchoolIndexArcane, stats.SchoolIndexFire, stats.SchoolIndexFrost,
		stats.SchoolIndexHoly, stats.SchoolIndexNature, stats.SchoolIndexShadow,
	}
	aura := target.GetOrRegisterAura(Aura{
		Label:    "Misery",
		ActionID: ActionID{SpellID: 33195},
		Duration: NeverExpires,
	})
	effect := aura.NewExclusiveEffect("MiseryBonus", true, ExclusiveEffect{
		Priority: multiplier,
		OnGain: func(ee *ExclusiveEffect, sim *Simulation) {
			for _, school := range schools {
				target.PseudoStats.SchoolDamageTakenMultiplier[school] *= ee.Priority
			}
		},
		OnExpire: func(ee *ExclusiveEffect, sim *Simulation) {
			for _, school := range schools {
				target.PseudoStats.SchoolDamageTakenMultiplier[school] /= ee.Priority
			}
		},
	})
	if effect.Priority < multiplier {
		effect.Priority = multiplier
	}
	return aura
}

func ScorpidStingAura(target *Unit) *Aura {
	return statsDebuff(target, 0, "Scorpid Sting", 3043, stats.Stats{stats.PhysicalHitPercent: -5.0}, time.Second*20)
}

func ScreechAura(target *Unit) *Aura {
	return statsDebuff(target, 0, "Screech", 27051, stats.Stats{stats.AttackPower: -210}, time.Second*4)
}

func ShadowEmbraceAura(target *Unit, ranks int32) *Aura {
	return damageDealtDebuff(target, "Shadow Embrace", 32394, []stats.SchoolIndex{stats.SchoolIndexPhysical}, 1.0-(.01*float64(ranks)), NeverExpires)
}

func ShadowWeavingAura(target *Unit) *Aura {
	const shadowBonus = 0.02
	var effect *ExclusiveEffect

	aura := target.GetOrRegisterAura(Aura{
		Label:     "Shadow Weaving",
		ActionID:  ActionID{SpellID: 15334},
		Duration:  time.Second * 15,
		MaxStacks: 5,
		OnStacksChange: func(aura *Aura, sim *Simulation, oldStacks int32, newStacks int32) {
			effect.SetPriority(sim, 1.0+shadowBonus*float64(newStacks))
		},
	})

	effect = aura.NewExclusiveEffect("ShadowWeaving", false, ExclusiveEffect{
		Priority: 1.0,
		OnGain: func(ee *ExclusiveEffect, sim *Simulation) {
			target.PseudoStats.SchoolDamageTakenMultiplier[stats.SchoolIndexShadow] *= ee.Priority
		},
		OnExpire: func(ee *ExclusiveEffect, sim *Simulation) {
			target.PseudoStats.SchoolDamageTakenMultiplier[stats.SchoolIndexShadow] /= ee.Priority
		},
	})

	return aura
}

func StormstrikeAura(target *Unit, uptime float64) *Aura {
	multiplier := 1.20
	hasAura := target.HasAura("Stormstrike")
	aura := damageTakenDebuff(target, 0, "Stormstrike", 17364, []stats.SchoolIndex{stats.SchoolIndexNature}, multiplier, time.Second*12)

	if !hasAura {
		ApplyFixedUptimeAura(aura, uptime, aura.Duration, 1)
	}

	return aura
}

var MajorArmorReductionEffectCategory = "MajorArmorReduction"

// Demoralizing Roar and Demoralizing Shout are mutually exclusive; other AP
// reduction debuffs (Screech, Curse of Recklessness, ...) stack with them.
var DemoralizingEffectCategory = "Demoralizing"

func ExposeArmorAura(target *Unit, getComboPoints func() int32, talents int32) *Aura {

	var effect *ExclusiveEffect
	aura := target.GetOrRegisterAura(Aura{
		Label:    "Expose Armor",
		ActionID: ActionID{SpellID: 26866},
		Duration: time.Second * 30,
		OnGain: func(aura *Aura, sim *Simulation) {
			eaValue := 410.0 * float64(getComboPoints())
			eaValue *= 1.0 + 0.25*float64(talents)
			effect.SetPriority(sim, eaValue)
		},
	})

	effect = aura.NewExclusiveEffect(MajorArmorReductionEffectCategory, true, ExclusiveEffect{
		Priority: 0,
		OnGain: func(ee *ExclusiveEffect, s *Simulation) {
			ee.Aura.Unit.AddStatDynamic(s, stats.Armor, -ee.Priority)
		},
		OnExpire: func(ee *ExclusiveEffect, s *Simulation) {
			ee.Aura.Unit.AddStatDynamic(s, stats.Armor, ee.Priority)
		},
	})

	return aura

}

func SunderArmorAura(target *Unit) *Aura {
	var effect *ExclusiveEffect
	aura := target.GetOrRegisterAura(Aura{
		Label:     "Sunder Armor",
		ActionID:  ActionID{SpellID: 25225},
		Duration:  time.Second * 30,
		MaxStacks: 5,
		OnStacksChange: func(aura *Aura, sim *Simulation, oldStacks int32, newStacks int32) {
			effect.SetPriority(sim, -520*float64(newStacks))
		},
	})

	effect = aura.NewExclusiveEffect(MajorArmorReductionEffectCategory, true, ExclusiveEffect{
		Priority: 0,
		OnGain: func(ee *ExclusiveEffect, sim *Simulation) {
			ee.Aura.Unit.AddStatDynamic(sim, stats.Armor, ee.Priority)
		},
		OnExpire: func(ee *ExclusiveEffect, sim *Simulation) {
			ee.Aura.Unit.AddStatDynamic(sim, stats.Armor, -ee.Priority)
		},
	})

	return aura
}

func WintersChillAura(target *Unit, startingStacks int32) *Aura {
	critBonus := 2.0

	dynamicMods := make(map[int32]*SpellMod, len(target.Env.AllUnits))

	for _, unit := range target.Env.AllUnits {
		if unit.Type == PlayerUnit || unit.Type == PetUnit {
			dynamicMods[unit.UnitIndex] = unit.AddDynamicMod(SpellModConfig{
				Kind:       SpellMod_BonusCrit_Percent,
				FloatValue: 0,
				School:     SpellSchoolFrost,
			})
		}
	}

	return target.GetOrRegisterAura(Aura{
		Label:     "Winter's Chill",
		ActionID:  ActionID{SpellID: 28595},
		Duration:  time.Second * 15,
		MaxStacks: 5,
		OnGain: func(aura *Aura, sim *Simulation) {
			aura.SetStacks(sim, startingStacks)
		},
		OnStacksChange: func(aura *Aura, sim *Simulation, oldStacks int32, newStacks int32) {
			for _, unit := range sim.AllUnits {
				if unit.Type == PlayerUnit || unit.Type == PetUnit {
					dynamicMods[unit.UnitIndex].Activate()
					dynamicMods[unit.UnitIndex].UpdateFloatValue(critBonus * float64(newStacks))
				}
			}
		},
	})
}

func ThunderClapAura(target *Unit, points int32) *Aura {
	aura := target.GetOrRegisterAura(Aura{
		Label:    "ThunderClap-" + strconv.Itoa(int(points)),
		ActionID: ActionID{SpellID: 25264},
		Duration: time.Second * 30,
	})
	AtkSpeedReductionEffect(aura, []float64{1.1, 1.14, 1.17, 1.2}[points])
	return aura
}

func AtkSpeedReductionEffect(aura *Aura, speedMultiplier float64) *ExclusiveEffect {
	return aura.NewExclusiveEffect("AtkSpdReduction", false, ExclusiveEffect{
		Priority: speedMultiplier,
		OnGain: func(ee *ExclusiveEffect, sim *Simulation) {
			ee.Aura.Unit.MultiplyAttackSpeed(sim, 1/speedMultiplier)
		},
		OnExpire: func(ee *ExclusiveEffect, sim *Simulation) {
			ee.Aura.Unit.MultiplyAttackSpeed(sim, speedMultiplier)
		},
	})
}

// Slows casts and ranged attacks.
func CastSpeedReductionEffect(aura *Aura, speedMultiplier float64) *ExclusiveEffect {
	return aura.NewExclusiveEffect("CastSpdReduction", false, ExclusiveEffect{
		Priority: speedMultiplier,
		OnGain: func(ee *ExclusiveEffect, sim *Simulation) {
			ee.Aura.Unit.MultiplyCastSpeed(sim, 1/speedMultiplier)
			ee.Aura.Unit.MultiplyRangedSpeed(sim, 1/speedMultiplier)
		},
		OnExpire: func(ee *ExclusiveEffect, sim *Simulation) {
			ee.Aura.Unit.MultiplyCastSpeed(sim, speedMultiplier)
			ee.Aura.Unit.MultiplyRangedSpeed(sim, speedMultiplier)
		},
	})
}

func damageTakenDebuff(target *Unit, casterIndex int32, label string, spellID int32, schools []stats.SchoolIndex, multiplier float64, duration time.Duration) *Aura {
	actionID := ActionID{SpellID: spellID}
	if casterIndex != 0 {
		actionID = actionID.WithTag(casterIndex)
	}

	return target.GetOrRegisterAura(Aura{
		Label:    label,
		ActionID: actionID,
		Duration: duration,
		OnGain: func(aura *Aura, sim *Simulation) {
			for _, school := range schools {
				target.PseudoStats.SchoolDamageTakenMultiplier[school] *= multiplier
			}
		},

		OnExpire: func(aura *Aura, sim *Simulation) {
			for _, school := range schools {
				target.PseudoStats.SchoolDamageTakenMultiplier[school] /= multiplier
			}
		},
	})
}

func damageDealtDebuff(target *Unit, label string, spellID int32, schools []stats.SchoolIndex, multiplier float64, duration time.Duration) *Aura {
	return target.GetOrRegisterAura(Aura{
		Label:    label,
		ActionID: ActionID{SpellID: spellID},
		Duration: duration,

		OnGain: func(aura *Aura, sim *Simulation) {
			for _, school := range schools {
				target.PseudoStats.SchoolDamageDealtMultiplier[school] *= multiplier
			}
		},

		OnExpire: func(aura *Aura, sim *Simulation) {
			for _, school := range schools {
				target.PseudoStats.SchoolDamageDealtMultiplier[school] /= multiplier
			}
		},
	})
}

func statsDebuff(target *Unit, casterIndex int32, label string, spellID int32, stats stats.Stats, duration time.Duration) *Aura {
	if duration == 0 {
		duration = time.Second * 30
	}

	actionID := ActionID{SpellID: spellID}
	if casterIndex != 0 {
		actionID = actionID.WithTag(casterIndex)
	}

	aura := target.GetAuraByID(actionID)
	if aura != nil {
		return aura
	}

	return target.RegisterAura(Aura{
		Label:    label,
		ActionID: actionID,
		Duration: duration,
	}).AttachStatsBuff(stats)
}
