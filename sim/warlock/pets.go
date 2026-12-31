package warlock

import (
	"time"

	"github.com/wowsims/tbc/sim/common/shared"
	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
)

type WarlockPet struct {
	core.Pet

	AutoCastAbilities []*core.Spell
	MinMana           float64 // The minimum amount of energy needed to the AI casts a spell
	ManaIntRatio      float64
}

var petBaseStats = map[proto.WarlockOptions_Summon]*stats.Stats{
	proto.WarlockOptions_Imp: {
		stats.Mana:                2988,
		stats.Stamina:             101,
		stats.Strength:            153, //fix these later
		stats.Agility:             108, //fix these later
		stats.Intellect:           327,
		stats.Spirit:              263,
		stats.AttackPower:         135,
		stats.MP5:                 123,
		stats.PhysicalCritPercent: 5,
		stats.SpellCritPercent:    5,
	},
	proto.WarlockOptions_Voidwalker: {
		stats.Stamina:             280,
		stats.Strength:            153,
		stats.Agility:             108,
		stats.Intellect:           133,
		stats.Spirit:              122,
		stats.AttackPower:         286,
		stats.MP5:                 48,
		stats.PhysicalCritPercent: 5,
		stats.SpellCritPercent:    5,
	},
	proto.WarlockOptions_Succubus: {
		stats.Mana:                3862,
		stats.Stamina:             280,
		stats.Strength:            154,
		stats.Agility:             108,
		stats.Intellect:           133,
		stats.Spirit:              122,
		stats.AttackPower:         286,
		stats.MP5:                 48,
		stats.PhysicalCritPercent: 5,
		stats.SpellCritPercent:    5,
	},
	proto.WarlockOptions_Felhunter: {},
	proto.WarlockOptions_Felguard: {
		stats.Stamina:             280,
		stats.Mana:                3862,
		stats.Strength:            153,
		stats.Agility:             108,
		stats.Intellect:           133,
		stats.Spirit:              122,
		stats.AttackPower:         286,
		stats.MP5:                 48,
		stats.PhysicalCritPercent: 5,
		stats.SpellCritPercent:    5,
	},
}

func (warlock *Warlock) SimplePetStatInheritanceWithScale() core.PetStatInheritance {
	return func(ownerStats stats.Stats) stats.Stats {
		const resistScale = 0.4
		const baseStatScale = 0.3

		return stats.Stats{
			stats.Stamina:          ownerStats[stats.Stamina] * 0.3,
			stats.Intellect:        ownerStats[stats.Intellect] * 0.3,
			stats.Armor:            ownerStats[stats.Armor] * 0.35,
			stats.SpellPenetration: ownerStats[stats.SpellPenetration], // not 100% on this one
			stats.SpellDamage:      max(ownerStats[stats.ShadowDamage], ownerStats[stats.FireDamage]) * 0.15,
			stats.AttackPower:      max(ownerStats[stats.ShadowDamage], ownerStats[stats.FireDamage]) * 0.57,
			stats.ArcaneResistance: ownerStats[stats.ArcaneResistance] * resistScale,
			stats.FireResistance:   ownerStats[stats.FireResistance] * resistScale,
			stats.FrostResistance:  ownerStats[stats.FrostResistance] * resistScale,
			stats.NatureResistance: ownerStats[stats.NatureResistance] * resistScale,
			stats.ShadowResistance: ownerStats[stats.ShadowResistance] * resistScale,
		}
	}
}

func AutoAttackConfig(min float64, max float64) *core.AutoAttackOptions {
	return &core.AutoAttackOptions{
		MainHand: core.Weapon{
			BaseDamageMin: float64(min),
			BaseDamageMax: float64(max),
			SwingSpeed:    2.0,
		},
		AutoSwingMelee: true,
	}
}

func (warlock *Warlock) makePet(
	name string,
	enabledOnStart bool,
	baseStats stats.Stats,
	aaOptions *core.AutoAttackOptions,
	statInheritance core.PetStatInheritance,
) *WarlockPet {
	pet := &WarlockPet{
		Pet: core.NewPet(core.PetConfig{
			Name:            name,
			Owner:           &warlock.Character,
			BaseStats:       baseStats,
			StatInheritance: statInheritance,
			EnabledOnStart:  enabledOnStart,
		}),
	}

	pet.AddStatDependency(stats.Agility, stats.PhysicalCritPercent, core.CritPerAgiMaxLevel[proto.Class_ClassPaladin])

	pet.AddStatDependency(stats.Intellect, stats.SpellCritPercent, core.CritPerIntMaxLevel[proto.Class_ClassPaladin])
	pet.AddStatDependency(stats.Intellect, stats.Mana, 15)

	// set pet class for proper scaling values
	if enabledOnStart {
		warlock.ActivePet = pet
		pet.OnPetEnable = func(sim *core.Simulation) {
			if warlock.Talents.DemonicKnowledge > 0 {
				warlock.DemonicKnowledgeAura.Activate(sim)
			}
			if warlock.Talents.MasterDemonologist > 0 {
				if warlock.MasterDemonologistAura.IsActive() {
					warlock.MasterDemonologistAura.Deactivate(sim)
				}
				warlock.MasterDemonologistAura.Activate(sim)
			}
			if warlock.SoulLinkAura != nil {
				warlock.SoulLinkAura.Activate(sim)
			}
		}
		pet.OnPetDisable = func(sim *core.Simulation) {
			if warlock.Talents.DemonicKnowledge > 0 {
				warlock.DemonicKnowledgeAura.Deactivate(sim)
			}
			if warlock.Talents.MasterDemonologist > 0 {
				warlock.MasterDemonologistAura.Deactivate(sim)
			}
			if warlock.SoulLinkAura != nil {
				warlock.SoulLinkAura.Deactivate(sim)
			}
		}
		warlock.RegisterResetEffect(func(sim *core.Simulation) {
			warlock.ActivePet = pet
		})
	}

	warlock.setPetOptions(pet, aaOptions)

	return pet
}

func (warlock *Warlock) setPetOptions(petAgent core.PetAgent, aaOptions *core.AutoAttackOptions) {
	pet := petAgent.GetPet()
	if aaOptions != nil {
		pet.EnableAutoAttacks(petAgent, *aaOptions)
	}

	pet.EnableManaBar()
	warlock.AddPet(petAgent)
}

// The demons the talents reach. The Infernal takes none of them (EV-0051).
func (warlock *Warlock) demons() []*core.Pet {
	return core.FilterSlice(warlock.Pets, func(pet *core.Pet) bool { return !pet.IsGuardian() })
}

// Dismisses the demon out, and with it what it gives the warlock.
func (warlock *Warlock) dismissDemon(sim *core.Simulation) {
	if demon := warlock.ActivePet; demon != nil {
		warlock.ActivePet = nil
		demon.Disable(sim)
	}
}

func (warlock *Warlock) registerPets() {
	warlock.Imp = warlock.registerImp()
	warlock.Succubus = warlock.registerSuccubus()
	warlock.Felhunter = warlock.registerFelHunter()
	warlock.Voidwalker = warlock.registerVoidWalker()
	warlock.Felguard = warlock.registerFelguard()
}

func (warlock *Warlock) registerImp() *WarlockPet {
	pet := warlock.registerPet(proto.WarlockOptions_Imp, 0, 0)
	pet.registerFireboltSpell()
	pet.MinMana = 145
	return pet
}

func (warlock *Warlock) registerFelHunter() *WarlockPet {
	pet := warlock.registerPet(proto.WarlockOptions_Felhunter, 2, 3.5)
	//add felhunter ability
	pet.MinMana = 130
	return pet
}

func (warlock *Warlock) registerVoidWalker() *WarlockPet {
	pet := warlock.registerPet(proto.WarlockOptions_Voidwalker, 2, 3.5)
	pet.registerTormentSpell()
	pet.MinMana = 120
	return pet
}

func (warlock *Warlock) registerSuccubus() *WarlockPet {
	pet := warlock.registerPet(proto.WarlockOptions_Succubus, 173, 216)
	pet.registerLashOfPainSpell()
	pet.MinMana = 190
	return pet
}

func (warlock *Warlock) registerFelguard() *WarlockPet {
	pet := warlock.registerPet(proto.WarlockOptions_Felguard, 173, 232)
	pet.registerCleaveSpell()
	dfDep := pet.NewDynamicMultiplyStat(stats.AttackPower, 1)

	dfAura := pet.GetOrRegisterAura(core.Aura{
		Label:     "Demonic Frenzy",
		ActionID:  core.ActionID{SpellID: 32850},
		Duration:  time.Second * 10,
		MaxStacks: 10,
		OnStacksChange: func(aura *core.Aura, sim *core.Simulation, oldStacks, newStacks int32) {
			pet.UpdateDynamicStatDep(sim, dfDep, 1+0.05*float64(newStacks))
		},
	}).AttachStatDependency(dfDep)
	pet.MakeProcTriggerAura(core.ProcTrigger{
		Name:     "Demonic Frenzy Trigger",
		ActionID: core.ActionID{SpellID: 32850},
		ProcMask: core.ProcMaskMeleeMHAuto | core.ProcMaskMeleeMHSpecial,
		Outcome:  core.OutcomeLanded,
		Callback: core.CallbackOnSpellHitDealt,
		Handler: func(sim *core.Simulation, spell *core.Spell, _ *core.SpellResult) {
			dfAura.Activate(sim)
			dfAura.AddStack(sim)
		},
	})
	pet.MinMana = 190
	return pet
}

func (warlock *Warlock) registerPet(summon proto.WarlockOptions_Summon, minDamage float64, maxDamage float64) *WarlockPet {
	baseStats, ok := petBaseStats[summon]
	if !ok {
		panic("Undefined base stats for pet")
	}

	var attackOptions *core.AutoAttackOptions = nil
	if summon > proto.WarlockOptions_Imp {
		attackOptions = AutoAttackConfig(minDamage, maxDamage)
	}

	return warlock.makePet(summon.String(), summon == warlock.Options.Summon, *baseStats, attackOptions, warlock.SimplePetStatInheritanceWithScale())
}

func (pet *WarlockPet) GetPet() *core.Pet {
	return &pet.Pet
}

func (pet *WarlockPet) Reset(_ *core.Simulation) {
}

func (pet *WarlockPet) OnEncounterStart(_ *core.Simulation) {
}

func (pet *WarlockPet) ExecuteCustomRotation(sim *core.Simulation) {
	waitUntil := time.Duration(0)

	for _, spell := range pet.AutoCastAbilities {
		if spell.CanCast(sim, pet.CurrentTarget) && pet.CurrentMana() > pet.MinMana {
			spell.Cast(sim, pet.CurrentTarget)
			return
		}

		// calculate energy required
		cost := max(pet.MinMana, spell.Cost.GetCurrentCost())
		regen := pet.ManaRegenPerSecondWhileCasting()
		if regen > 0 {
			timeTillMana := max(0, (cost-pet.CurrentMana())/regen)
			waitUntil = min(waitUntil, time.Duration(float64(time.Second)*timeTillMana))
		}
	}

	// for now average the delay out to 100 ms so we don't need to roll random every time
	pet.WaitUntil(sim, sim.CurrentTime+waitUntil+time.Millisecond*100)
}

var petActionFireBolt = core.ActionID{SpellID: 27267}

func (pet *WarlockPet) registerFireboltSpell() {
	pet.AutoCastAbilities = append(pet.AutoCastAbilities, pet.RegisterSpell(core.SpellConfig{
		ActionID:       petActionFireBolt,
		SpellSchool:    core.SpellSchoolFire,
		ProcMask:       core.ProcMaskSpellDamage,
		ClassSpellMask: WarlockSpellImpFireBolt,
		MissileSpeed:   16,

		ManaCost: core.ManaCostOptions{
			FlatCost: 145,
		},
		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD:      core.GCDMin,
				CastTime: time.Second * 2,
			},
		},

		DamageMultiplier: 1,
		DefenseType:      core.DefenseTypeMagic,
		ThreatMultiplier: 1,
		BonusCoefficient: 0.571,

		ApplyEffects: shared.DealDamageAfterTravel(shared.SpellDataRange{Min: 112, Max: 127}),
	}))
}

var petActionLashOfPain = core.ActionID{SpellID: 27274}

func (pet *WarlockPet) registerLashOfPainSpell() {
	pet.AutoCastAbilities = append(pet.AutoCastAbilities, pet.RegisterSpell(core.SpellConfig{
		ActionID:       petActionLashOfPain,
		SpellSchool:    core.SpellSchoolShadow,
		ProcMask:       core.ProcMaskSpellDamage,
		ClassSpellMask: WarlockSpellSuccubusLashOfPain,
		ManaCost: core.ManaCostOptions{
			FlatCost: 190,
		},
		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD: core.GCDDefault,
			},
			IgnoreHaste: true,
			CD: core.Cooldown{
				Timer:    pet.NewTimer(),
				Duration: 12 * time.Second,
			},
		},

		DamageMultiplier: 1,
		DefenseType:      core.DefenseTypeMagic,
		ThreatMultiplier: 1,
		BonusCoefficient: 0.429,

		ApplyEffects: shared.DealDamage(shared.SpellDataFlat{Value: 123}),
	}))

}

var petActionTorment = core.ActionID{SpellID: 27270}

func (pet *WarlockPet) registerTormentSpell() {
	pet.AutoCastAbilities = append(pet.AutoCastAbilities, pet.RegisterSpell(core.SpellConfig{
		ActionID:       petActionTorment,
		SpellSchool:    core.SpellSchoolShadow,
		ProcMask:       core.ProcMaskSpellDamage,
		ClassSpellMask: WarlockSpellVoidwalkerTorment,
		ManaCost: core.ManaCostOptions{
			FlatCost: 130,
		},
		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD: core.GCDDefault,
			},
			IgnoreHaste: true,
			CD: core.Cooldown{
				Timer:    pet.NewTimer(),
				Duration: time.Second * 5,
			},
		},
		DefenseType:  core.DefenseTypeMagic,
		ApplyEffects: shared.DealDamage(shared.SpellDataFlat{Value: 1000}),
	}))
}

var petActionCleave = core.ActionID{SpellID: 30223}

func (pet *WarlockPet) registerCleaveSpell() {
	pet.AutoCastAbilities = append(pet.AutoCastAbilities, pet.RegisterSpell(core.SpellConfig{
		ActionID:         petActionCleave,
		SpellSchool:      core.SpellSchoolPhysical,
		ProcMask:         core.ProcMaskMeleeMHSpecial,
		ClassSpellMask:   WarlockSpellFelguardCleave,
		DamageMultiplier: 1,
		DefenseType:      core.DefenseTypeMelee,
		ThreatMultiplier: 1,
		ManaCost: core.ManaCostOptions{
			FlatCost: 295,
		},
		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD: core.GCDDefault,
			},
			IgnoreHaste: true,
			CD: core.Cooldown{
				Timer:    pet.NewTimer(),
				Duration: time.Second * 6,
			},
		},
		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			dmgRoll := pet.CalcAndRollDamageRange(sim, 270, 320) + 78
			spell.CalcAndDealDamage(sim, target, dmgRoll, spell.OutcomeMeleeSpecialHitAndCrit)
		},
	}))
}
