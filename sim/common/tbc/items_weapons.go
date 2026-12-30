package tbc

import (
	"time"

	"github.com/wowsims/tbc/sim/common/itemhelpers"
	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
)

func init() {
	// Despair
	itemhelpers.CreateWeaponProcSpell(itemhelpers.WeaponProcSpell{
		ItemID: 28573,
		Name:   "Despair",
		PPM:    1,
		Spell: func(character *core.Character) *core.Spell {
			return character.GetOrRegisterSpell(core.SpellConfig{
				ActionID:    core.ActionID{SpellID: 34580},
				ProcMask:    core.ProcMaskEmpty,
				SpellSchool: core.SpellSchoolPhysical,
				DefenseType: core.DefenseTypeMelee,
				Flags:       core.SpellFlagPassiveSpell | core.SpellFlagIgnoreResists,

				DamageMultiplier: 1,
				ThreatMultiplier: 1,

				ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
					spell.CalcAndDealDamage(sim, target, 600, spell.OutcomeMeleeSpecialNoBlockDodgeParry)
				},
			})
		},
	})

	// Bonereaver's Edge
	itemhelpers.CreateWeaponProcTrigger(itemhelpers.WeaponProcTrigger{
		ItemID: 17076,
		Name:   "Bonereaver's Edge",
		PPM:    2,
		Handler: func(character *core.Character) core.ProcHandler {
			arpAura := core.MakeStackingAura(
				character,
				core.StackingStatAura{
					Aura: core.Aura{
						Label:     "Bonereaver's Edge",
						ActionID:  core.ActionID{SpellID: 21153},
						Duration:  time.Second * 10,
						MaxStacks: 3,
					},
					BonusPerStack: stats.Stats{
						stats.ArmorPenetration: 700,
					},
				},
			)

			return func(sim *core.Simulation, spell *core.Spell, result *core.SpellResult) {
				arpAura.Activate(sim)
				arpAura.AddStack(sim)
			}
		},
	})

	// Rod of the Sun King
	itemhelpers.CreateWeaponProcSpell(itemhelpers.WeaponProcSpell{
		ItemID: 29996,
		Name:   "Rod of the Sun King",
		PPM:    1,
		Spell: func(character *core.Character) *core.Spell {
			actionID := core.ActionID{SpellID: 36070}
			var resourceMetrics *core.ResourceMetrics = nil
			if character.HasEnergyBar() {
				resourceMetrics = character.NewEnergyMetrics(actionID)
			} else if character.HasRageBar() {
				resourceMetrics = character.NewRageMetrics(actionID)
			} else {
				return nil
			}

			return character.GetOrRegisterSpell(core.SpellConfig{
				ActionID: actionID,
				ProcMask: core.ProcMaskEmpty,
				Flags:    core.SpellFlagNoOnCastComplete | core.SpellFlagNoMetrics,

				ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
					if character.HasEnergyBar() {
						character.AddEnergy(sim, 10, resourceMetrics)
					} else if character.HasRageBar() {
						character.AddRage(sim, 5, resourceMetrics)
					}
				},
			})
		},
	})

	// World Breaker
	itemhelpers.CreateWeaponProcTrigger(itemhelpers.WeaponProcTrigger{
		ItemID:             30090,
		Name:               "World Breaker",
		PPM:                1,
		TriggerImmediately: true,
		Handler: func(character *core.Character) core.ProcHandler {
			var aura *core.Aura
			aura = character.RegisterAura(core.Aura{
				Label:     "World Breaker",
				ActionID:  core.ActionID{SpellID: 36111},
				Duration:  time.Second * 4,
				MaxStacks: 2,
			}).
				AttachStatBuff(stats.MeleeCritRating, 900).
				AttachProcTrigger(core.ProcTrigger{
					Name:     "World Breaker - Consume",
					ProcMask: core.ProcMaskMelee,
					Callback: core.CallbackOnSpellHitDealt,
					// TriggerImmediately ommited: World Breaker aura lingers affecting all spells
					// in the batch similar to Windfury
					Handler: func(sim *core.Simulation, _ *core.Spell, result *core.SpellResult) {
						if aura.IsActive() {
							aura.RemoveStack(sim)
						}
					},
				})

			return func(sim *core.Simulation, spell *core.Spell, result *core.SpellResult) {
				aura.Activate(sim)
				aura.AddStack(sim)
			}
		},
	})

	newSpeedInfusionWeaponEffect := func(itemID int32, itemName string) {
		itemhelpers.CreateWeaponProcAura(itemhelpers.WeaponProcAura{
			ItemID: itemID,
			Name:   itemName,
			PPM:    2,
			Aura: func(character *core.Character) *core.Aura {
				// Both weapons give the same buff. With the other one worn or in the swap set it is already there.
				if aura := character.GetAura("Speed Infusion"); aura != nil {
					return aura
				}

				aura := character.RegisterAura(core.Aura{
					Label:    "Speed Infusion",
					ActionID: core.ActionID{SpellID: 36479},
					Duration: time.Second * 30,
				}).AttachMultiplyAttackSpeed(1.2)

				aura.NewActiveMovementSpeedEffect(0.5)

				return aura
			},
		})
	}

	newSpeedInfusionWeaponEffect(30311, "Warp Slicer")
	newSpeedInfusionWeaponEffect(30316, "Devastation")

	// Infinity Blade
	itemhelpers.CreateWeaponProcTrigger(itemhelpers.WeaponProcTrigger{
		ItemID: 30312,
		Name:   "Infinity Blade",
		PPM:    2,
		Handler: func(character *core.Character) core.ProcHandler {
			schools := []stats.SchoolIndex{
				stats.SchoolIndexArcane, stats.SchoolIndexFire, stats.SchoolIndexFrost,
				stats.SchoolIndexHoly, stats.SchoolIndexNature, stats.SchoolIndexShadow,
			}

			auras := character.NewEnemyAuraArray(func(target *core.Unit) *core.Aura {
				return target.GetOrRegisterAura(core.Aura{
					Label:     "Magic Disruption",
					ActionID:  core.ActionID{SpellID: 36478},
					Duration:  time.Second * 30,
					MaxStacks: 5,
					OnStacksChange: func(aura *core.Aura, sim *core.Simulation, oldStacks int32, newStacks int32) {
						for _, school := range schools {
							target.PseudoStats.SchoolDamageTakenMultiplier[school] *= (1.0 + 0.05*float64(newStacks)) / (1.0 + 0.05*float64(oldStacks))
						}
					},
				})
			})

			return func(sim *core.Simulation, _ *core.Spell, result *core.SpellResult) {
				aura := auras.Get(result.Target)
				aura.Activate(sim)
				aura.AddStack(sim)
			}
		},
	})

	// Annihilator
	itemhelpers.CreateWeaponProcTrigger(itemhelpers.WeaponProcTrigger{
		ItemID: 12798,
		Name:   "Annihilator",
		PPM:    1,
		Handler: func(character *core.Character) core.ProcHandler {
			auras := character.NewEnemyAuraArray(func(target *core.Unit) *core.Aura {
				// Adds to Expose Armor, and so taken to add to Sunder Armor as well (EV-0043).
				return target.GetOrRegisterAura(core.Aura{
					Label:     "Armor Shatter",
					ActionID:  core.ActionID{SpellID: 16928},
					Duration:  time.Second * 45,
					MaxStacks: 3,
					OnStacksChange: func(aura *core.Aura, sim *core.Simulation, oldStacks int32, newStacks int32) {
						target.AddStatDynamic(sim, stats.Armor, -200*float64(newStacks-oldStacks))
					},
				})
			})

			return func(sim *core.Simulation, _ *core.Spell, result *core.SpellResult) {
				aura := auras.Get(result.Target)
				aura.Activate(sim)
				aura.AddStack(sim)
			}
		},
	})

	// Blinkstrike
	core.NewItemEffect(31332, func(agent core.Agent) {
		character := agent.GetCharacter()
		var blinkStrikeSpell *core.Spell

		procTrigger := character.MakeProcTriggerAura(core.ProcTrigger{
			Name:               "Blinkstrike",
			IsWeaponProc:       true,
			DPM:                character.NewDynamicLegacyProcForWeapon(31332, 1, 0),
			TriggerImmediately: true,
			Outcome:            core.OutcomeLanded,
			Callback:           core.CallbackOnSpellHitDealt,
			Handler: func(sim *core.Simulation, spell *core.Spell, result *core.SpellResult) {
				character.AutoAttacks.MaybeReplaceMHSwing(sim, blinkStrikeSpell).Cast(sim, result.Target)
			},
		})

		procTrigger.ApplyOnInit(func(aura *core.Aura, sim *core.Simulation) {
			config := *character.AutoAttacks.MHConfig()
			config.ActionID = config.ActionID.WithTag(31332)
			config.Flags |= core.SpellFlagPassiveSpell
			blinkStrikeSpell = character.GetOrRegisterSpell(config)
		})

		character.ItemSwap.RegisterProc(31332, procTrigger)
	})

	// Syphon of the Nathrezim
	itemhelpers.CreateWeaponProcAura(itemhelpers.WeaponProcAura{
		ItemID: 32262,
		Name:   "Syphon of the Nathrezim",
		PPM:    1,
		Aura: func(character *core.Character) *core.Aura {
			spell := character.GetOrRegisterSpell(core.SpellConfig{
				ActionID:    core.ActionID{SpellID: 40293},
				SpellSchool: core.SpellSchoolShadow,
				ProcMask:    core.ProcMaskEmpty,
				Flags:       core.SpellFlagPassiveSpell | core.SpellFlagProc, // 40293 lacks Not a Proc.

				DamageMultiplier: 1,
				ThreatMultiplier: 1,

				ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
					spell.CalcAndDealDamage(sim, target, 20, spell.OutcomeAlwaysHit)
				},
			})

			// 40291 is an Equip aura: ProcTypeMask 20 (melee auto and ability hits), no Can Proc From
			// Procs, no Aura Is Weapon Proc. So a plain aura proc.
			return character.MakeProcTriggerAura(core.ProcTrigger{
				Name:            "Siphon Essence",
				MetricsActionID: core.ActionID{SpellID: 40293},
				Duration:        time.Second * 6,
				ProcMask:        core.ProcMaskMelee,
				Outcome:         core.OutcomeLanded,
				Callback:        core.CallbackOnSpellHitDealt,
				Handler: func(sim *core.Simulation, _ *core.Spell, result *core.SpellResult) {
					spell.Cast(sim, result.Target)
				},
			})
		},
	})

	// Khorium Champion
	// Logs of one paladin: 90 procs on 2,724 hits, 0.6 PPM.
	itemhelpers.CreateWeaponProcTrigger(itemhelpers.WeaponProcTrigger{
		ItemID: 23541,
		Name:   "Khorium Champion",
		PPM:    0.6,
		Handler: func(character *core.Character) core.ProcHandler {
			actionID := core.ActionID{SpellID: 16916}
			healthMetrics := character.NewHealthMetrics(actionID)
			aura := character.NewTemporaryStatsAura("Strength of the Champion", actionID, stats.Stats{stats.Strength: 120}, time.Second*30)
			character.AddStatProcBuff(23541, aura, false, core.AllMeleeWeaponSlots())

			return func(sim *core.Simulation, _ *core.Spell, _ *core.SpellResult) {
				aura.Activate(sim)
				character.GainHealth(sim, sim.Roll(270, 450), healthMetrics)
			}
		},
	})

	// Leeches can be resisted and never crit: none of these two weapons' 79 in the logs did, nor of 232 Death Coils, a
	// leech too. The coefficients are those of the game files.
	newDrainLifeWeaponEffect := func(itemID int32, itemName string, ppm float64, spellID int32, minDmg float64, maxDmg float64, coefficient float64) {
		itemhelpers.CreateWeaponProcSpell(itemhelpers.WeaponProcSpell{
			ItemID: itemID,
			Name:   itemName,
			PPM:    ppm,
			Spell: func(character *core.Character) *core.Spell {
				actionID := core.ActionID{SpellID: spellID}
				healthMetrics := character.NewHealthMetrics(actionID)

				return character.GetOrRegisterSpell(core.SpellConfig{
					ActionID:    actionID,
					SpellSchool: core.SpellSchoolShadow,
					DefenseType: core.DefenseTypeMagic,
					ProcMask:    core.ProcMaskEmpty,

					DamageMultiplier: 1,
					ThreatMultiplier: 1,
					BonusCoefficient: coefficient,

					ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
						result := spell.CalcAndDealDamage(sim, target, sim.Roll(minDmg, maxDmg), spell.OutcomeMagicHit)
						character.GainHealth(sim, result.Damage, healthMetrics)
					},
				})
			},
		})
	}

	// Logs of one warrior: 63 procs on about 2,670 hits of its hand, 0.94 PPM.
	newDrainLifeWeaponEffect(28311, "Revenger", 1, 34107, 105, 125, 1)
	// Logs of one paladin: 28 procs on 309 hits against bosses, 1.47 PPM, and about 1.2 PPM over all of its hits.
	newDrainLifeWeaponEffect(28774, "Glaive of the Pit", 1.33, 34696, 285, 315, 0)

	// The Decapitator
	// Its spell has no defense type. In a log it ignores armor: 495 damage from a warrior in Defensive Stance, unmitigated,
	// while the boss took 28% off the next Heroic Strike. It has no global cooldown.
	core.NewItemEffect(28767, func(agent core.Agent) {
		character := agent.GetCharacter()

		spell := character.RegisterSpell(core.SpellConfig{
			ActionID:     core.ActionID{ItemID: 28767},
			SpellSchool:  core.SpellSchoolPhysical,
			ProcMask:     core.ProcMaskEmpty,
			Flags:        core.SpellFlagNoOnCastComplete | core.SpellFlagIgnoreResists,
			MaxRange:     40,
			MissileSpeed: 20,

			Cast: core.CastConfig{
				CD: core.Cooldown{
					Timer:    character.NewTimer(),
					Duration: time.Minute * 3,
				},
				SharedCD: core.Cooldown{
					Timer:    character.GetOffensiveTrinketCD(),
					Duration: time.Second * 10,
				},
			},

			DamageMultiplier: 1,
			ThreatMultiplier: 1,

			ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
				result := spell.CalcDamage(sim, target, sim.Roll(513, 567), spell.OutcomeBaseSpellCrit)
				spell.WaitTravelTime(sim, func(sim *core.Simulation) {
					spell.DealDamage(sim, result)
				})
			},
		})

		character.AddMajorCooldown(core.MajorCooldown{
			Spell: spell,
			Type:  core.CooldownTypeDPS,
		})
	})

	// Warglaives of Azzinoth
	core.NewItemSet(core.ItemSet{
		Name:  "The Twin Blades of Azzinoth",
		Slots: core.AllMeleeWeaponSlots(),
		Bonuses: map[int32]core.ApplySetBonus{
			2: func(agent core.Agent, setBonusAura *core.Aura) {
				character := agent.GetCharacter()

				if character.Class != proto.Class_ClassRogue && character.Class != proto.Class_ClassWarrior {
					return
				}

				aura := character.NewTemporaryStatsAura(
					"The Twin Blades of Azzinoth",
					core.ActionID{SpellID: 41435},
					stats.Stats{stats.MeleeHasteRating: 450},
					time.Second*10,
				)

				hasteDPM := func() *core.DynamicProcManager {
					return character.NewStaticLegacyPPMManager(
						1,
						character.GetProcMaskForTypes(proto.WeaponType_WeaponTypeSword),
					)
				}

				dpm := hasteDPM()

				setBonusAura.
					AttachProcTrigger(core.ProcTrigger{
						Name:     "The Twin Blades of Azzinoth - Trigger",
						DPM:      dpm,
						ICD:      time.Second * 45,
						Outcome:  core.OutcomeLanded,
						Callback: core.CallbackOnSpellHitDealt,
						Handler: func(sim *core.Simulation, spell *core.Spell, result *core.SpellResult) {
							aura.Activate(sim)
						},
					}).
					ApplyOnGain(func(aura *core.Aura, sim *core.Simulation) {
						for _, at := range character.AttackTables {
							at.MobTypeBonusStats[proto.MobType_MobTypeDemon] = at.MobTypeBonusStats[proto.MobType_MobTypeDemon].Add(stats.Stats{
								stats.AttackPower:       200,
								stats.RangedAttackPower: 200,
							})
						}
					}).
					ApplyOnExpire(func(aura *core.Aura, sim *core.Simulation) {
						for _, at := range character.AttackTables {
							at.MobTypeBonusStats[proto.MobType_MobTypeDemon] = at.MobTypeBonusStats[proto.MobType_MobTypeDemon].Subtract(stats.Stats{
								stats.AttackPower:       200,
								stats.RangedAttackPower: 200,
							})
						}
					}).
					ExposeToAPL(41434)

				character.RegisterItemSwapCallback(core.AllMeleeWeaponSlots(), func(sim *core.Simulation, slot proto.ItemSlot) {
					*dpm = *hasteDPM()
				})
			},
		},
	})

	core.NewItemEffect(278953, func(_ core.Agent) {}) // Frostscythe of Lord Ahune - https://www.wowhead.com/tbc/spell=46643
}
