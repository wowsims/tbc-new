package hunter

import (
	"time"

	"github.com/wowsims/tbc/sim/core"
)

type PetAbilityType int

const (
	Unknown PetAbilityType = iota

	Bite
	Claw
	Gore
	LightningBreath
	Screech
	FireBreath
)

func (hp *HunterPet) NewPetAbility(abilityType PetAbilityType) *core.Spell {
	switch abilityType {

	case Bite:
		return hp.newBite()
	case Claw:
		return hp.newClaw()
	case Gore:
		return hp.newGore()
	case LightningBreath:
		return hp.newLightningBreath()
	case Screech:
		return hp.newScreech()
	case FireBreath:
		return hp.newFireBreath()

	case Unknown:
		return nil
	default:
		panic("Invalid pet ability type")
	}
}

func (hp *HunterPet) registerKillCommandSpell() {
	hp.KillCommand = hp.RegisterSpell(core.SpellConfig{
		SpellID:        34027,
		SpellSchool:    core.SpellSchoolPhysical,
		DefenseType:    core.DefenseTypeMelee,
		ProcMask:       core.ProcMaskEmpty,
		Flags:          core.SpellFlagAPL | core.SpellFlagProc, // 34027 lacks Not a Proc.
		ClassSpellMask: HunterSpellKillCommandPet,
		MaxRange:       core.MaxMeleeRange,

		FocusCost: core.FocusCostOptions{
			Cost: 0,
		},
		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				NonEmpty: true,
			},
		},

		DamageMultiplier: hp.config.DamageMultiplier,
		ThreatMultiplier: 1,

		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			baseDamage := hp.MHWeaponDamage(sim, spell.MeleeAttackPower(target)) + 127
			spell.CalcAndDealDamage(sim, target, baseDamage, spell.OutcomeMeleeSpecialHitAndCrit)
		},
	})
}

// The fields every ability of the pet shares: the global cooldown, and that the pet is out.
func (hp *HunterPet) registerAbility(config core.SpellConfig) *core.Spell {
	config.Cast.DefaultCast.GCD = core.GCDDefault
	config.Cast.IgnoreHaste = true
	config.DamageMultiplier = 1
	config.ThreatMultiplier = 1
	config.ExtraCastCondition = func(_ *core.Simulation, _ *core.Unit) bool {
		return hp.IsEnabled()
	}
	return hp.RegisterSpell(config)
}

func (hp *HunterPet) newBite() *core.Spell {
	return hp.registerAbility(core.SpellConfig{
		SpellID:     27050,
		SpellSchool: core.SpellSchoolPhysical,
		DefenseType: core.DefenseTypeMelee,
		ProcMask:    core.ProcMaskMeleeMHSpecial,
		Flags:       core.SpellFlagMeleeMetrics,
		MaxRange:    core.MaxMeleeRange,

		FocusCost: core.FocusCostOptions{
			Cost: 35,
		},
		Cast: core.CastConfig{
			CD: core.Cooldown{
				Timer:    hp.NewTimer(),
				Duration: time.Second * 10,
			},
		},

		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			baseDamage := hp.CalcAndRollDamageRange(sim, 108, 132)
			spell.CalcAndDealDamage(sim, target, baseDamage, spell.OutcomeMeleeSpecialHitAndCrit)
		},
	})
}

func (hp *HunterPet) newClaw() *core.Spell {
	return hp.registerAbility(core.SpellConfig{
		SpellID:     27049,
		SpellSchool: core.SpellSchoolPhysical,
		DefenseType: core.DefenseTypeMelee,
		ProcMask:    core.ProcMaskMeleeMHSpecial,
		Flags:       core.SpellFlagMeleeMetrics,
		MaxRange:    core.MaxMeleeRange,

		FocusCost: core.FocusCostOptions{
			Cost: 25,
		},

		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			baseDamage := hp.CalcAndRollDamageRange(sim, 54, 76)
			spell.CalcAndDealDamage(sim, target, baseDamage, spell.OutcomeMeleeSpecialHitAndCrit)
		},
	})
}

func (hp *HunterPet) newGore() *core.Spell {
	return hp.registerAbility(core.SpellConfig{
		SpellID:     35298,
		SpellSchool: core.SpellSchoolPhysical,
		DefenseType: core.DefenseTypeMelee,
		ProcMask:    core.ProcMaskMeleeMHSpecial,
		Flags:       core.SpellFlagMeleeMetrics,
		MaxRange:    core.MaxMeleeRange,

		FocusCost: core.FocusCostOptions{
			Cost: 25,
		},

		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			baseDamage := hp.CalcAndRollDamageRange(sim, 37, 61)
			if sim.Proc(0.5, "Gore") {
				baseDamage *= 2
			}
			spell.CalcAndDealDamage(sim, target, baseDamage, spell.OutcomeMeleeSpecialHitAndCrit)
		},
	})
}

func (hp *HunterPet) newLightningBreath() *core.Spell {
	return hp.registerAbility(core.SpellConfig{
		SpellID:     25012,
		SpellSchool: core.SpellSchoolNature,
		DefenseType: core.DefenseTypeMagic,
		ProcMask:    core.ProcMaskSpellDamage,
		MaxRange:    20,

		FocusCost: core.FocusCostOptions{
			Cost: 50,
		},

		BonusCoefficient: 0.05,

		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			baseDamage := hp.CalcAndRollDamageRange(sim, 101, 116)
			spell.CalcAndDealDamage(sim, target, baseDamage, spell.OutcomeMagicHitAndCrit)
		},
	})
}

func (hp *HunterPet) newFireBreath() *core.Spell {
	baseDmg := 43.5 // 37 + 0.65 * (pet level - spell level)

	return hp.registerAbility(core.SpellConfig{
		SpellID:     35323,
		SpellSchool: core.SpellSchoolFire,
		DefenseType: core.DefenseTypeMagic,
		ProcMask:    core.ProcMaskSpellDamage,
		MaxRange:    10,

		FocusCost: core.FocusCostOptions{
			Cost: 50,
		},
		Cast: core.CastConfig{
			CD: core.Cooldown{
				Timer:    hp.NewTimer(),
				Duration: time.Second * 10,
			},
		},

		Dot: core.DotConfig{
			Aura: core.Aura{
				Label: "Fire Breath",
			},

			NumberOfTicks:    2,
			TickLength:       time.Second * 1,
			IsAOE:            true,
			BonusCoefficient: 0.05,

			OnSnapshot: func(sim *core.Simulation, target *core.Unit, dot *core.Dot) {
				dot.Snapshot(target, baseDmg)
			},
			OnTick: func(sim *core.Simulation, target *core.Unit, dot *core.Dot) {
				dot.Spell.CalcAndDealPeriodicAoeDamage(sim, baseDmg, dot.OutcomeTick)
			},
		},

		BonusCoefficient: 0.05,

		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			dot := spell.AOEDot()
			dot.Apply(sim)
			dot.TickOnce(sim)
		},
	})
}

func (hp *HunterPet) newScreech() *core.Spell {
	auraArray := hp.NewEnemyAuraArray(core.ScreechAura)
	return hp.registerAbility(core.SpellConfig{
		SpellID:     27051,
		SpellSchool: core.SpellSchoolPhysical,
		DefenseType: core.DefenseTypeMelee,
		ProcMask:    core.ProcMaskMeleeMHSpecial,
		Flags:       core.SpellFlagMeleeMetrics,
		MaxRange:    core.MaxMeleeRange,

		FocusCost: core.FocusCostOptions{
			Cost: 20,
		},

		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			baseDamage := hp.CalcAndRollDamageRange(sim, 33, 61)
			result := spell.CalcDamage(sim, target, baseDamage, spell.OutcomeMeleeSpecialHitAndCrit)

			if result.Landed() {
				aura := auraArray.Get(target)
				aura.Activate(sim)
			}

			spell.DealDamage(sim, result)
		},

		RelatedAuraArrays: auraArray.ToMap(),
	})
}

func (hp *HunterPet) registerDash() {
	actionID := core.ActionID{SpellID: 23110}

	dashAura := hp.RegisterAura(core.Aura{
		Label:    "Dash",
		ActionID: actionID,
		Duration: time.Second * 15,
	})
	dashAura.NewActiveMovementSpeedEffect(0.8)

	hp.Dash = hp.RegisterSpell(core.SpellConfig{
		ActionID: actionID,

		FocusCost: core.FocusCostOptions{
			Cost: 20,
		},

		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD: core.GCDDefault,
			},
			CD: core.Cooldown{
				Timer:    hp.NewTimer(),
				Duration: time.Second * 30,
			},
		},

		ExtraCastCondition: func(sim *core.Simulation, target *core.Unit) bool {
			return hp.IsEnabled()
		},

		ApplyEffects: dashAura.ActivateOnCast,
	})
}
