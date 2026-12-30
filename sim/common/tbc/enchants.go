package tbc

import (
	"fmt"
	"time"

	"github.com/wowsims/tbc/sim/common/shared"
	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
)

func init() {

	// Felsteel Shield Spike
	// EffectID: 2714, Proc SpellID: 29455
	// Permanently attaches a felsteel spike to your shield that deals 26 to 38 damage to attackers whose melee attacks you block.
	// https://www.wowhead.com/tbc/spell=29455
	shared.NewProcDamageEffect(shared.ProcDamageEffect{
		EnchantID: 2714,
		SpellID:   29455,
		School:    core.SpellSchoolPhysical,
		MinDmg:    26,
		MaxDmg:    38,
		IsMelee:   true,
		Flags:     core.SpellFlagNoOnCastComplete | core.SpellFlagPassiveSpell | core.SpellFlagNoOnDamageDealt,
		Trigger: core.ProcTrigger{
			Name:       "Felsteel Shield Spike",
			Callback:   core.CallbackOnSpellHitTaken,
			ProcMask:   core.ProcMaskMelee,
			Outcome:    core.OutcomeBlock,
			ProcChance: 1,
		},
	})

	// Mongoose
	// EffectID: 2673, Proc SpellID: 28093
	// PPM: 1, ICD: 0
	// Permanently enchant a Melee Weapon to occasionally increase Agility by 120 and attack speed slightly (2%).
	core.NewEnchantEffect(2673, func(agent core.Agent) {
		character := agent.GetCharacter()
		duration := time.Second * 15

		createMongooseAuras := func(tag int32) *core.StatBuffAura {
			labelSuffix := core.Ternary(tag == 1, " (MH)", " (OH)")
			slot := core.Ternary(tag == 1, proto.ItemSlot_ItemSlotMainHand, proto.ItemSlot_ItemSlotOffHand)
			aura := character.NewTemporaryStatsAuraWrapped(
				"Lightning Speed"+labelSuffix,
				core.ActionID{SpellID: 28093}.WithTag(tag),
				stats.Stats{stats.Agility: 120},
				duration,
				func(aura *core.Aura) {
					aura.ApplyOnGain(func(aura *core.Aura, sim *core.Simulation) {
						character.MultiplyMeleeSpeed(sim, 1.02)
					})
					aura.ApplyOnExpire(func(aura *core.Aura, sim *core.Simulation) {
						character.MultiplyMeleeSpeed(sim, 1/1.02)
					})
				},
			)
			character.AddStatProcBuff(2673, aura, true, []proto.ItemSlot{slot})
			character.ItemSwap.RegisterWeaponEnchantBuff(aura.Aura, 2673)
			return aura
		}

		mhAuras := createMongooseAuras(1)
		ohAuras := createMongooseAuras(2)

		character.MakeProcTriggerAura(core.ProcTrigger{
			Name:         "Enchant Weapon - Mongoose",
			Callback:     core.CallbackOnSpellHitDealt,
			ActionID:     core.ActionID{SpellID: 28093},
			IsWeaponProc: true,
			DPM:          character.NewDynamicLegacyProcForEnchant(2673, 1.0, 0),
			Outcome:      core.OutcomeLanded,
			Handler: func(sim *core.Simulation, spell *core.Spell, _ *core.SpellResult) {
				core.Ternary(spell.IsOH(), ohAuras, mhAuras).Activate(sim)
			},
		})
	})

	// Executioner
	// EffectID: 3225, Proc SpellID: 42976
	// PPM: ?, ICD: 0
	// Permanently enchant a Melee Weapon to occasionally ignore 840 of your enemy's armor.  Requires a level 60 or higher item.
	core.NewEnchantEffect(3225, func(agent core.Agent) {
		character := agent.GetCharacter()
		duration := time.Second * 15

		aura := character.NewTemporaryStatsAura(
			"Executioner",
			core.ActionID{SpellID: 42976},
			stats.Stats{stats.ArmorPenetration: 840},
			duration,
		)
		character.AddStatProcBuff(3225, aura, true, core.AllMeleeWeaponSlots())
		character.ItemSwap.RegisterWeaponEnchantBuff(aura.Aura, 3225)

		character.MakeProcTriggerAura(core.ProcTrigger{
			Name:         "Enchant Weapon - Executioner",
			Callback:     core.CallbackOnSpellHitDealt,
			ActionID:     core.ActionID{SpellID: 42976},
			IsWeaponProc: true,
			DPM:          character.NewDynamicLegacyProcForEnchant(3225, 1.0, 0),
			Outcome:      core.OutcomeLanded,
			Handler: func(sim *core.Simulation, spell *core.Spell, result *core.SpellResult) {
				aura.Activate(sim)
			},
		})
	})

	// Deathfrost
	// EffectID: 3273, Proc SpellID: 46579, Damage SpellID: 46579, Debuff SpellID: 46629
	// Permanently enchant a weapon so your damaging spells and melee weapon hits occasionally inflict an additional 150 Frost damage
	// and reduce the target's melee, ranged, and casting speed by 15% for 8 sec.  Requires a level 60 or higher item.
	core.NewEnchantEffect(3273, func(agent core.Agent) {
		character := agent.GetCharacter()
		debuffArray := character.NewEnemyAuraArray(func(target *core.Unit) *core.Aura {
			aura := target.GetOrRegisterAura(core.Aura{
				Label:    "Deathfrost",
				Duration: time.Second * 8,
				ActionID: core.ActionID{SpellID: 46629},
			})
			// Adds nothing to Thunder Clap (EV-0048).
			core.AtkSpeedReductionEffect(aura, 1.15)
			core.CastSpeedReductionEffect(aura, 1.15)
			return aura
		})

		dfSpell := character.RegisterSpell(core.SpellConfig{
			ActionID:    core.ActionID{SpellID: 46579},
			SpellSchool: core.SpellSchoolFrost,
			DefenseType: core.DefenseTypeMagic,
			Flags:       core.SpellFlagNoOnCastComplete | core.SpellFlagPassiveSpell | core.SpellFlagProc,
			ProcMask:    core.ProcMaskSpellDamage,

			DamageMultiplier: 1,
			ThreatMultiplier: 1,

			ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
				spell.CalcAndDealDamage(sim, target, 150, spell.OutcomeMagicCrit)
			},
		})

		handler := func(sim *core.Simulation, _ *core.Spell, result *core.SpellResult) {
			debuffArray.Get(result.Target).Activate(sim)
			dfSpell.Cast(sim, result.Target)
		}

		// Enchant 3273 carries two effects that share nothing (EV-0048). The combat spell is a proc of the
		// weapon that has the enchant: 2 procs per minute, no cooldown.
		character.MakeProcTriggerAura(core.ProcTrigger{
			Name:         "Enchant Weapon - Deathfrost (Melee)",
			Callback:     core.CallbackOnSpellHitDealt,
			ActionID:     core.ActionID{SpellID: 46579},
			IsWeaponProc: true,
			Outcome:      core.OutcomeLanded,
			DPM:          character.NewDynamicLegacyProcForEnchant(3273, 2, 0),
			Handler:      handler,
		})

		// The Equip aura 46662 rolls 50% on spell hits and on the ticks of every dot, a bleed's too, once
		// every 25 s. A resisted tick rolls nothing.
		cooldown := core.Cooldown{Timer: character.NewTimer(), Duration: time.Second * 25}
		roll := func(sim *core.Simulation, _ *core.Spell, _ *core.SpellResult) bool {
			if !cooldown.IsReady(sim) || !sim.Proc(0.5, "Deathfrost (Spell)") {
				return false
			}
			cooldown.Use(sim)
			return true
		}
		spell := character.MakeProcTriggerAura(core.ProcTrigger{
			Name:           "Enchant Weapon - Deathfrost (Spell)",
			Callback:       core.CallbackOnSpellHitDealt,
			ActionID:       core.ActionID{SpellID: 46662},
			ProcMask:       core.ProcMaskSpellDamage,
			Outcome:        core.OutcomeLanded,
			ExtraCondition: roll,
			Handler:        handler,
		}).AttachProcTrigger(core.ProcTrigger{
			Name:           "Enchant Weapon - Deathfrost (Tick)",
			Callback:       core.CallbackOnPeriodicDamageDealt,
			Outcome:        core.OutcomeLanded,
			ExtraCondition: roll,
			Handler:        handler,
		})

		character.ItemSwap.RegisterEnchantProc(3273, spell)
	})

	// Scopes
	for _, scope := range []struct {
		effectID int32
		label    string
		stat     stats.Stat
		percent  float64
	}{
		{2523, "Hit Rating Scope", stats.RangedHitPercent, 30.0 / core.PhysicalHitRatingPerHitPercent},
		{2724, "Critical Strike Rating Scope", stats.RangedCritPercent, 28.0 / core.PhysicalCritRatingPerCritPercent},
	} {
		core.NewEnchantEffect(scope.effectID, func(agent core.Agent) {
			character := agent.GetCharacter()
			worn := character.Ranged().Enchant.EffectID == scope.effectID
			aura := character.RegisterAura(core.Aura{
				Label:      scope.label,
				Duration:   core.NeverExpires,
				BuildPhase: core.Ternary(worn, core.CharacterBuildPhaseGear, core.CharacterBuildPhaseNone),
			}).AttachStatBuff(scope.stat, scope.percent)
			if worn {
				core.MakePermanent(aura)
			}
			character.ItemSwap.RegisterEnchantProc(scope.effectID, aura)
		})
	}

	movementSpeedEnchants := []int32{
		2939, // Enchant Boots - Cat's Swiftness
		2940, // Enchant Boots - Boar's Speed
	}

	for _, enchantID := range movementSpeedEnchants {
		core.NewEnchantEffect(enchantID, func(agent core.Agent) {
			character := agent.GetCharacter()
			// One aura each: under one label, the enchant swapped out would end the speed of the one swapped in.
			aura := character.NewPassiveMovementSpeedAura(fmt.Sprintf("Minor Run Speed (%d)", enchantID), core.ActionID{SpellID: 13889}, 0.08)

			character.ItemSwap.RegisterEnchantProc(enchantID, aura)
		})
	}
}
