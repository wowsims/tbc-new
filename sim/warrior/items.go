package warrior

import (
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/stats"
)

// Dungeon Set 3 - Tank
// The pieces state no class allowlist, so other classes can wear them. The bonuses do not apply to them.
var ItemSetBoldArmor = core.NewItemSet(core.ItemSet{
	Name: "Bold Armor",
	Bonuses: map[int32]core.ApplySetBonus{
		2: func(agent core.Agent, setBonusAura *core.Aura) {
			if _, ok := agent.(WarriorAgent); !ok {
				return
			}
			setBonusAura.
				AttachSpellMod(core.SpellModConfig{
					ClassMask: SpellMaskShouts,
					Kind:      core.SpellMod_PowerCost_Flat,
					IntValue:  -2,
				}).
				ExposeToAPL(37512)
		},
		4: func(agent core.Agent, setBonusAura *core.Aura) {
			warriorAgent, ok := agent.(WarriorAgent)
			if !ok {
				return
			}
			warrior := warriorAgent.GetWarrior()

			setBonusAura.
				ApplyOnGain(func(aura *core.Aura, sim *core.Simulation) {
					warrior.ChargeRageGain += 5
				}).
				ApplyOnExpire(func(aura *core.Aura, sim *core.Simulation) {
					warrior.ChargeRageGain -= 5
				}).
				ExposeToAPL(37513)
		},
	},
})

// PVP - PvP Rare Set 2
var ItemSetOathboundsSavagePlateBattlegear = core.NewItemSet(core.ItemSet{
	ID:      2014,
	Name:    "Oathbound's Savage Plate Battlegear",
	Bonuses: sharedPvpSetBonus,
})

// PVP - Arena Season 1 Set
// Merciless, Vengeful and Brutal Gladiator's Battlegear all share the same set bonuses
var ItemSetGladiatorsBattlegear = core.NewItemSet(core.ItemSet{
	ID:      567,
	Name:    "Gladiator's Battlegear",
	Bonuses: sharedPvpSetBonus,
})

var sharedPvpSetBonus = map[int32]core.ApplySetBonus{
	2: func(agent core.Agent, setBonusAura *core.Aura) {
		setBonusAura.
			AttachStatBuff(stats.ResilienceRating, 35)
	},
	4: func(agent core.Agent, setBonusAura *core.Aura) {
		setBonusAura.
			AttachSpellMod(core.SpellModConfig{
				ClassMask: SpellMaskIntercept,
				Kind:      core.SpellMod_Cooldown_Flat,
				TimeValue: -5 * time.Second,
			})
	},
}

// T4 - DPS
var ItemSetWarbringerBattlegear = core.NewItemSet(core.ItemSet{
	Name: "Warbringer Battlegear",
	Bonuses: map[int32]core.ApplySetBonus{
		2: func(agent core.Agent, setBonusAura *core.Aura) {
			setBonusAura.
				AttachSpellMod(core.SpellModConfig{
					ClassMask: SpellMaskWhirlwind,
					Kind:      core.SpellMod_PowerCost_Flat,
					IntValue:  -5,
				}).
				ExposeToAPL(37518)
		},
		4: func(agent core.Agent, setBonusAura *core.Aura) {
			warrior := agent.(WarriorAgent).GetWarrior()
			actionID := core.ActionID{SpellID: 37521}
			rageMetrics := warrior.NewRageMetrics(actionID)

			setBonusAura.
				AttachProcTrigger(core.ProcTrigger{
					Name:               "Warbringer Battlegear - 4PC",
					TriggerImmediately: true,
					Callback:           core.CallbackOnSpellHitDealt,
					Outcome:            core.OutcomeParry | core.OutcomeDodge,
					Handler: func(sim *core.Simulation, spell *core.Spell, result *core.SpellResult) {
						warrior.AddRage(sim, 2, rageMetrics)
					},
				}).
				ExposeToAPL(actionID.SpellID)
		},
	},
})

// T4 - Tank
var ItemSetWarbringerArmor = core.NewItemSet(core.ItemSet{
	Name: "Warbringer Armor",
	Bonuses: map[int32]core.ApplySetBonus{
		2: func(agent core.Agent, setBonusAura *core.Aura) {
			warrior := agent.(WarriorAgent).GetWarrior()
			actionID := core.ActionID{SpellID: 37515}

			shield := warrior.NewDamageAbsorptionAura(core.AbsorptionAuraConfig{
				Aura: core.Aura{
					Label:    "Blade Turning" + warrior.Label,
					ActionID: actionID,
					Duration: time.Second * 15,
				},
				ShieldStrengthCalculator: func(_ *core.Unit) float64 {
					return 200
				},
			})

			setBonusAura.
				AttachProcTrigger(core.ProcTrigger{
					Name:               "Warbringer Armor - 2PC",
					TriggerImmediately: true,
					Callback:           core.CallbackOnSpellHitTaken,
					Outcome:            core.OutcomeParry,
					ProcChance:         0.25,
					Handler: func(sim *core.Simulation, spell *core.Spell, result *core.SpellResult) {
						shield.Activate(sim)
					},
				}).
				ExposeToAPL(actionID.SpellID)
		},
		4: func(agent core.Agent, setBonusAura *core.Aura) {
			warrior := agent.(WarriorAgent).GetWarrior()

			revengeAura := warrior.RegisterAura(core.Aura{
				Label:    "Warbringer Armor - Revenge",
				ActionID: core.ActionID{SpellID: 37517},
				Duration: time.Second * 15,
			}).AttachSpellMod(core.SpellModConfig{
				ClassMask:  SpellMaskDirectDamageSpells,
				Kind:       core.SpellMod_DamageDone_Flat,
				FloatValue: 0.1,
			})

			setBonusAura.
				AttachProcTrigger(core.ProcTrigger{
					Name:               "Warbringer Armor 4PC",
					TriggerImmediately: true,
					ClassSpellMask:     SpellMaskDirectDamageSpells,
					Callback:           core.CallbackOnSpellHitDealt,
					Outcome:            core.OutcomeLanded,
					Handler: func(sim *core.Simulation, spell *core.Spell, result *core.SpellResult) {
						if spell.Matches(SpellMaskRevenge) {
							revengeAura.Activate(sim)
						} else {
							revengeAura.Deactivate(sim)
						}
					},
				}).
				ExposeToAPL(37516)
		},
	},
})

// T5 - DPS
var ItemSetDestroyerBattlegear = core.NewItemSet(core.ItemSet{
	Name: "Destroyer Battlegear",
	Bonuses: map[int32]core.ApplySetBonus{
		2: func(agent core.Agent, setBonusAura *core.Aura) {
			warrior := agent.(WarriorAgent).GetWarrior()
			actionID := core.ActionID{SpellID: 37529}

			var aura *core.Aura
			aura = warrior.NewTemporaryStatsAura(
				"Overpower",
				actionID,
				stats.Stats{stats.AttackPower: 100},
				time.Second*5,
			).AttachProcTrigger(core.ProcTrigger{
				Name:               "Destroyer Battlegear - 2PC - Consume",
				ProcMask:           core.ProcMaskMeleeSpecial,
				Callback:           core.CallbackOnSpellHitDealt,
				Outcome:            core.OutcomeLanded,
				TriggerImmediately: true,
				Handler: func(sim *core.Simulation, spell *core.Spell, result *core.SpellResult) {
					aura.Deactivate(sim)
				},
			})

			setBonusAura.
				AttachProcTrigger(core.ProcTrigger{
					Name:           "Destroyer Battlegear - 2PC - Trigger",
					ClassSpellMask: SpellMaskOverpower,
					Callback:       core.CallbackOnSpellHitDealt,
					Handler: func(sim *core.Simulation, spell *core.Spell, result *core.SpellResult) {
						aura.Activate(sim)
					},
				}).
				ExposeToAPL(37528)
		},
		4: func(agent core.Agent, setBonusAura *core.Aura) {
			setBonusAura.
				AttachSpellMod(core.SpellModConfig{
					ClassMask: SpellMaskMortalStrike | SpellMaskBloodthirst,
					Kind:      core.SpellMod_PowerCost_Flat,
					IntValue:  -5,
				}).
				ExposeToAPL(37535)
		},
	},
})

// T5 - Tank
var ItemSetDestroyerArmor = core.NewItemSet(core.ItemSet{
	Name: "Destroyer Armor",
	Bonuses: map[int32]core.ApplySetBonus{
		2: func(agent core.Agent, setBonusAura *core.Aura) {
			warrior := agent.(WarriorAgent).GetWarrior()
			actionID := core.ActionID{SpellID: 37522}

			aura := warrior.NewTemporaryStatsAura(
				"Reinforced Shield",
				core.ActionID{SpellID: 37523},
				stats.Stats{stats.BlockValue: 100},
				time.Second*6,
			)

			setBonusAura.
				AttachProcTrigger(core.ProcTrigger{
					Name:               "Destroyer Armor - 2PC",
					ActionID:           actionID,
					TriggerImmediately: true,
					Callback:           core.CallbackOnCastComplete | core.CallbackOnSpellHitTaken,
					Handler: func(sim *core.Simulation, spell *core.Spell, result *core.SpellResult) {
						if spell.Matches(SpellMaskShieldBlock) {
							aura.Activate(sim)
						} else if result != nil && spell.ProcMask.Matches(core.ProcMaskMelee) && result.Landed() {
							aura.Deactivate(sim)
						}
					},
				}).
				ExposeToAPL(actionID.SpellID)
		},
		4: func(agent core.Agent, setBonusAura *core.Aura) {
			warrior := agent.(WarriorAgent).GetWarrior()
			actionID := core.ActionID{SpellID: 37526}

			aura := warrior.NewTemporaryStatsAura(
				"Battle Rush",
				actionID,
				stats.Stats{stats.MeleeHasteRating: 200},
				time.Second*10,
			)

			setBonusAura.
				AttachProcTrigger(core.ProcTrigger{
					Name:               "Destroyer Armor - 4PC",
					TriggerImmediately: true,
					ProcChance:         0.07,
					RequireDamageDealt: true,
					Callback:           core.CallbackOnSpellHitTaken,
					Handler: func(sim *core.Simulation, spell *core.Spell, result *core.SpellResult) {
						aura.Activate(sim)
					},
				}).
				ExposeToAPL(actionID.SpellID)
		},
	},
})

// T6 - DPS
var ItemSetOnslaughtBattlegear = core.NewItemSet(core.ItemSet{
	Name: "Onslaught Battlegear",
	Bonuses: map[int32]core.ApplySetBonus{
		2: func(agent core.Agent, setBonusAura *core.Aura) {
			setBonusAura.
				AttachSpellMod(core.SpellModConfig{
					ClassMask: SpellMaskExecute,
					Kind:      core.SpellMod_PowerCost_Flat,
					IntValue:  -3,
				}).
				ExposeToAPL(38398)
		},
		4: func(agent core.Agent, setBonusAura *core.Aura) {
			setBonusAura.
				AttachSpellMod(core.SpellModConfig{
					ClassMask:  SpellMaskMortalStrike | SpellMaskBloodthirst,
					Kind:       core.SpellMod_DamageDone_Flat,
					FloatValue: 0.05,
				}).
				ExposeToAPL(38399)
		},
	},
})

// T6 - Tank
var ItemSetOnslaughtArmor = core.NewItemSet(core.ItemSet{
	Name: "Onslaught Armor",
	Bonuses: map[int32]core.ApplySetBonus{
		2: func(agent core.Agent, setBonusAura *core.Aura) {
			warrior := agent.(WarriorAgent).GetWarrior()
			warrior.T6Tank2P = setBonusAura

			setBonusAura.ExposeToAPL(38408)
		},
		4: func(agent core.Agent, setBonusAura *core.Aura) {
			setBonusAura.
				AttachSpellMod(core.SpellModConfig{
					ClassMask:  SpellMaskShieldSlam,
					Kind:       core.SpellMod_DamageDone_Flat,
					FloatValue: 0.1,
				}).
				ExposeToAPL(38407)
		},
	},
})

func init() {
	// Empty function to remove the warning from the UI
	// because this effect has been implemented in shouts.go
	core.NewItemEffect(solariansSapphireID, func(agent core.Agent) {})

	for _, itemID := range pvpGloveItemIDs {
		core.NewItemEffect(itemID, func(_ core.Agent) {})
	}

	// Ashtongue Talisman of Valor
	core.NewItemEffect(32485, func(agent core.Agent) {
		character := agent.GetCharacter()
		duration := time.Second * 12
		value := 55.0
		actionID := core.ActionID{SpellID: 40459}
		healthMetrics := character.NewHealthMetrics(actionID)

		aura := character.NewTemporaryStatsAura(
			"Ashtongue Talisman of Valor - Proc",
			actionID,
			stats.Stats{stats.Strength: value},
			duration,
		)

		procAura := character.MakeProcTriggerAura(core.ProcTrigger{
			Name:           "Ashtongue Talisman of Valor - Trigger",
			ActionID:       core.ActionID{ItemID: 32485},
			ProcChance:     0.25,
			ClassSpellMask: SpellMaskBloodthirst | SpellMaskMortalStrike | SpellMaskShieldSlam,
			Outcome:        core.OutcomeLanded,
			Callback:       core.CallbackOnSpellHitDealt,
			Handler: func(sim *core.Simulation, spell *core.Spell, result *core.SpellResult) {
				aura.Activate(sim)
				character.GainHealth(sim, 330, healthMetrics)
			},
		})

		eligibleSlots := character.ItemSwap.EligibleSlotsForItem(32485)
		character.AddStatProcBuff(32485, aura, false, eligibleSlots)
		character.ItemSwap.RegisterProc(32485, procAura)
	})
}

var pvpGloveItemIDs = []int32{24549, 28700, 28852, 30487, 32164, 33729, 35408, 35067}

func (warrior *Warrior) addPvpGloves() {
	warrior.RegisterPvPGloveMod(
		pvpGloveItemIDs,
		core.SpellModConfig{
			Kind:      core.SpellMod_PowerCost_Flat,
			ClassMask: SpellMaskHamstring,
			IntValue:  -3,
		})
}
