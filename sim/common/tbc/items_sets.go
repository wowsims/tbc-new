package tbc

import (
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
)

///////////////////////////////////////////////////////////////////////////
//							Dungeon
///////////////////////////////////////////////////////////////////////////

// Your attacks have a chance to grant you 160 attack power for 15 sec.
func heroicResolution(spellID int32, name string, chance float64, procMask core.ProcMask) core.ApplySetBonus {
	return func(agent core.Agent, setBonusAura *core.Aura) {
		aura := agent.GetCharacter().NewTemporaryStatsAura(
			"Heroic Resolution",
			core.ActionID{SpellID: 37612},
			stats.Stats{stats.AttackPower: 160, stats.RangedAttackPower: 160},
			time.Second*15,
		)

		setBonusAura.
			AttachProcTrigger(core.ProcTrigger{
				Name:       name,
				ProcChance: chance,
				ProcMask:   procMask,
				Outcome:    core.OutcomeLanded,
				Callback:   core.CallbackOnSpellHitDealt,
				Handler:    core.ActivateAura(aura.Aura),
			}).
			ExposeToAPL(spellID)
	}
}

// Dungeon Set 3 - DPS - Plate
var ItemSetDoomplateBattlegear = core.NewItemSet(core.ItemSet{
	Name: "Doomplate Battlegear",
	Bonuses: map[int32]core.ApplySetBonus{
		2: exposedStatBonus(37610, stats.Stats{stats.MeleeHitRating: 35}),
		4: heroicResolution(37611, "Doomplate Battlegear - 4PC", 0.02, core.ProcMaskMelee),
	},
})

// Dungeon Set 3 - DPS - Leather
var ItemSetWastewalkerArmor = core.NewItemSet(core.ItemSet{
	Name: "Wastewalker Armor",
	Bonuses: map[int32]core.ApplySetBonus{
		// Increases your hit rating by 35.
		2: exposedStatBonus(37608, stats.Stats{stats.MeleeHitRating: 35}),
		4: heroicResolution(37618, "Wastewalker Armor - 4PC", 0.02, core.ProcMaskMelee),
	},
})

// Dungeon Set 3 - DPS - Mail
var ItemSetDesolationBattlegear = core.NewItemSet(core.ItemSet{
	ID:   660,
	Name: "Desolation Battlegear",
	Bonuses: map[int32]core.ApplySetBonus{
		2: exposedStatBonus(37609, stats.Stats{stats.MeleeHitRating: 35}),
		// The game files state 1%, half the chance of the Plate and Leather sets.
		4: heroicResolution(37617, "Desolation Battlegear - 4PC", 0.01, core.ProcMaskMeleeOrRanged),
	},
})

// Dungeon Set 3 - Cloth
var ItemSetManaEtchedRegalia = core.NewItemSet(core.ItemSet{
	ID:   658,
	Name: "Mana-Etched Regalia",
	Bonuses: map[int32]core.ApplySetBonus{
		// Increases your spell hit rating by 35
		// Spell Hit Rating - 37607
		2: statBonus(stats.Stats{stats.SpellHitRating: 35}),
		4: func(agent core.Agent, setBonusAura *core.Aura) {
			// Your harmful spells have a chance to grant you up to 110 spell damage and healing for 15 sec
			// Spell Power Bonus - 37619
			clothie := agent.GetCharacter()

			bonusPower := clothie.NewTemporaryStatsAura("Spell Power Bonus", core.ActionID{SpellID: 37619}, stats.Stats{stats.SpellDamage: 110, stats.HealingPower: 110}, time.Second*15)

			setBonusAura.AttachProcTrigger(core.ProcTrigger{
				Name:       "Mana Etched Regalia 4pc",
				ProcChance: 0.02,
				ProcMask:   core.ProcMaskSpellDamage,
				Callback:   core.CallbackOnSpellHitDealt,
				Handler:    core.ActivateAura(bonusPower.Aura),
			})
		},
	},
})

///////////////////////////////////////////////////////////////////////////
//							Blacksmithing
///////////////////////////////////////////////////////////////////////////

// Blacksmithing - Plate
var ItemSetBurningRage = core.NewItemSet(core.ItemSet{
	Name:               "Burning Rage",
	RequiredProfession: proto.Profession_Blacksmithing,
	Bonuses: map[int32]core.ApplySetBonus{
		2: exposedStatBonus(41678, stats.Stats{stats.MeleeHitRating: 20}),
	},
})

// Blacksmithing - Plate
var ItemSetKhoriumWard = core.NewItemSet(core.ItemSet{
	ID:                 565,
	Name:               "Khorium Ward",
	RequiredProfession: proto.Profession_Blacksmithing,
	Bonuses: map[int32]core.ApplySetBonus{
		3: exposedStatBonus(41783, stats.Stats{stats.HealingPower: 55, stats.SpellDamage: 19}),
	},
})

///////////////////////////////////////////////////////////////////////////
//							Leatherworking
///////////////////////////////////////////////////////////////////////////

// Leatherworking - Dragonscale
var ItemSetNetherstrikeArmor = core.NewItemSet(core.ItemSet{
	ID:   617,
	Name: "Netherstrike Armor",
	Bonuses: map[int32]core.ApplySetBonus{
		3: exposedStatBonus(41828, stats.Stats{stats.SpellDamage: 23, stats.HealingPower: 23}),
	},
})

var ItemSetNetherscaleArmor = core.NewItemSet(core.ItemSet{
	ID:   616,
	Name: "Netherscale Armor",
	Bonuses: map[int32]core.ApplySetBonus{
		3: exposedStatBonus(39982, stats.Stats{stats.MeleeHitRating: 20}),
	},
})

// Leatherworking - Tribal
var ItemSetWindhawkArmor = core.NewItemSet(core.ItemSet{
	ID:   618,
	Name: "Windhawk Armor",
	Bonuses: map[int32]core.ApplySetBonus{
		3: exposedStatBonus(41591, stats.Stats{stats.MP5: 8}),
	},
})

// Leatherworking - Elemental
var ItemSetPrimalIntent = core.NewItemSet(core.ItemSet{
	ID:   619,
	Name: "Primal Intent",
	Bonuses: map[int32]core.ApplySetBonus{
		3: exposedStatBonus(41832, stats.Stats{stats.AttackPower: 40}),
	},
})

var ItemSetFelscaleArmor = core.NewItemSet(core.ItemSet{
	ID:   611,
	Name: "Felscale Armor",
	Bonuses: map[int32]core.ApplySetBonus{
		2: exposedStatBonus(41748, stats.Stats{stats.MeleeCritRating: 15}),
		4: exposedStatBonus(41747, stats.Stats{stats.Stamina: 20}),
	},
})

var ItemSetThickDraenicArmor = core.NewItemSet(core.ItemSet{
	ID:   613,
	Name: "Thick Draenic Armor",
	Bonuses: map[int32]core.ApplySetBonus{
		2: exposedStatBonus(41878, stats.Stats{stats.MeleeHitRating: 15}),
		4: exposedStatBonus(41877, stats.Stats{stats.MeleeCritRating: 15}),
	},
})

// Leatherworking - Fel Skin
var ItemSetFelSkin = core.NewItemSet(core.ItemSet{
	ID:                 573,
	Name:               "Fel Skin",
	RequiredProfession: proto.Profession_Leatherworking,
	Bonuses: map[int32]core.ApplySetBonus{
		3: exposedStatBonus(41746, stats.Stats{stats.DodgeRating: 20}),
	},
})

// Leatherworking - Strength of the Clefthoof
var ItemSetStrengthOfTheClefthoof = core.NewItemSet(core.ItemSet{
	ID:                 574,
	Name:               "Strength of the Clefthoof",
	RequiredProfession: proto.Profession_Leatherworking,
	Bonuses: map[int32]core.ApplySetBonus{
		3: exposedStatBonus(41846, stats.Stats{stats.Strength: 20}),
	},
})

///////////////////////////////////////////////////////////////////////////
//							Tailoring
///////////////////////////////////////////////////////////////////////////

// Tailoring - Battlecast
var ItemSetBattlecastGarb = core.NewItemSet(core.ItemSet{
	ID:                 572,
	Name:               "Battlecast Garb",
	RequiredProfession: proto.Profession_Tailoring,
	Bonuses: map[int32]core.ApplySetBonus{
		2: func(agent core.Agent, setBonusAura *core.Aura) {
			// Increases the chance spell pushback and spell interrupt will be resisted by 5%.
			// Not modeled in the sim.
			setBonusAura.ExposeToAPL(41660)
		},
	},
})

// Tailoring - Spellstrike
var ItemSetSpellstrikeInfusion = core.NewItemSet(core.ItemSet{
	ID:                 559,
	Name:               "Spellstrike Infusion",
	RequiredProfession: proto.Profession_Tailoring,
	Bonuses: map[int32]core.ApplySetBonus{
		2: func(agent core.Agent, setBonusAura *core.Aura) {
			// Gives a chance when your harmful spells land to increase the damage of your spells and effects by 92 for 10 sec.
			// Spell Damage Bonus - 32108
			character := agent.GetCharacter()
			bonusPower := character.NewTemporaryStatsAura("Lesser Spell Blasting", core.ActionID{SpellID: 32108}, stats.Stats{stats.SpellDamage: 92}, time.Second*10)

			setBonusAura.AttachProcTrigger(core.ProcTrigger{
				Name:             "Spellstrike Infusion 2pc",
				ProcChance:       0.05,
				ProcMask:         core.ProcMaskSpellDamage,
				CanProcFromProcs: true, // 32106 carries the bit.
				Callback:         core.CallbackOnSpellHitDealt,
				ClassSpellsOnly:  true,
				Handler:          core.ActivateAura(bonusPower.Aura),
			})
		},
	},
})

// Tailoring - Spellfire
var ItemSetWrathOfSpellfire = core.NewItemSet(core.ItemSet{
	ID:   552,
	Name: "Wrath of Spellfire",
	Bonuses: map[int32]core.ApplySetBonus{
		3: func(agent core.Agent, setBonusAura *core.Aura) {
			// Increases spell damage by up to 7% of your total Intellect.
			character := agent.GetCharacter()
			statDep := character.Unit.NewDynamicStatDependency(stats.Intellect, stats.SpellDamage, 0.07)
			setBonusAura.AttachStatDependency(statDep)
		},
	},
})

// Tailoring - Whitemend
var ItemSetWhitemendWisdom = core.NewItemSet(core.ItemSet{
	ID:                 571,
	Name:               "Whitemend Wisdom",
	RequiredProfession: proto.Profession_Tailoring,
	Bonuses: map[int32]core.ApplySetBonus{
		2: func(agent core.Agent, setBonusAura *core.Aura) {
			// Increases healing by up to 10% of your total Intellect.
			character := agent.GetCharacter()
			statDep := character.Unit.NewDynamicStatDependency(stats.Intellect, stats.HealingPower, 0.10)
			setBonusAura.AttachStatDependency(statDep)
		},
	},
})

// Tailoring - Shadow's Embrace
var ItemSetShadowsEmbrace = core.NewItemSet(core.ItemSet{
	ID:   553,
	Name: "Shadow's Embrace",
	Bonuses: map[int32]core.ApplySetBonus{
		3: func(agent core.Agent, setBonusAura *core.Aura) {
			// Your Frost and Shadow damage spells heal you for 2% of the damage they deal.
			// TODO
		},
	},
})

// Tailoring - Soulcloth Embrace
var ItemSetSoulclothEmbrace = core.NewItemSet(core.ItemSet{
	ID:   557,
	Name: "Soulcloth Embrace",
	Bonuses: map[int32]core.ApplySetBonus{
		3: statBonus(stats.Stats{stats.SpellHitRating: 16}),
	},
})

// Tailoring - Primal Mooncloth
var ItemSetPrimalMooncloth = core.NewItemSet(core.ItemSet{
	ID:   554,
	Name: "Primal Mooncloth",
	Bonuses: map[int32]core.ApplySetBonus{
		3: func(agent core.Agent, setBonusAura *core.Aura) {
			// Allow 5% of your Mana regeneration to continue while casting.
			character := agent.GetCharacter()

			setBonusAura.
				ApplyOnGain(func(_ *core.Aura, sim *core.Simulation) {
					character.PseudoStats.SpiritRegenRateCasting += 0.05
					character.UpdateManaRegenRates(sim)
				}).
				ApplyOnExpire(func(_ *core.Aura, sim *core.Simulation) {
					character.PseudoStats.SpiritRegenRateCasting -= 0.05
					character.UpdateManaRegenRates(sim)
				})
		},
	},
})

// Tailoring - Netherweave
var ItemSetImbuedNetherweave = core.NewItemSet(core.ItemSet{
	ID:   556,
	Name: "Imbued Netherweave",
	Bonuses: map[int32]core.ApplySetBonus{
		3: statBonus(stats.Stats{stats.SpellCritRating: 28}),
	},
})

// Tailoring - Netherweave
var ItemSetNetherweaveVestments = core.NewItemSet(core.ItemSet{
	ID:   555,
	Name: "Netherweave Vestments",
	Bonuses: map[int32]core.ApplySetBonus{
		2: statBonus(stats.Stats{stats.SpellDamage: 23, stats.HealingPower: 23}),
		4: statBonus(stats.Stats{stats.SpellCritRating: 14}),
	},
})

// Tailoring - Arcanoweave
var ItemSetArcanoweaveVestments = core.NewItemSet(core.ItemSet{
	ID:   558,
	Name: "Arcanoweave Vestments",
	Bonuses: map[int32]core.ApplySetBonus{
		3: statBonus(stats.Stats{stats.SpellHitRating: 16}),
	},
})

func init() {}
