package shaman

import (
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/stats"
)

// A totem that adds to the damage of Lightning Bolt and Chain Lightning.
func newLightningTotem(itemID int32, label string, damage float64) {
	core.NewWornItemAura(itemID, label, func(_ core.Agent, aura *core.Aura) {
		aura.AttachSpellMod(core.SpellModConfig{
			Kind:       core.SpellMod_BaseDamage_Flat,
			FloatValue: damage,
			ClassMask:  SpellMaskLightningBolt | SpellMaskChainLightning | SpellMaskOverload,
		})
	})
}

func init() {
	// Communal Totem of Lightning
	newLightningTotem(186071, "Communal Totem of Lightning", 10)

	// Skycall Totem
	core.NewItemEffect(33506, func(agent core.Agent) {
		character := agent.GetCharacter()

		aura := character.NewTemporaryStatsAura("Energized", core.ActionID{SpellID: 43751}, stats.Stats{stats.SpellHasteRating: 100}, time.Second*10)
		procAura := character.MakeProcTriggerAura(core.ProcTrigger{
			Name:             "Skycall Totem",
			ActionID:         core.ActionID{ItemID: 33506},
			Callback:         core.CallbackOnSpellHitDealt,
			Outcome:          core.OutcomeLanded,
			CanProcFromProcs: true, // 43750 carries the bit, so it hears overloads.
			ClassSpellMask:   SpellMaskLightningBolt | SpellMaskLightningBoltOverload,
			ProcChance:       0.15,
			Handler:          core.ActivateAura(aura.Aura),
		})

		character.AddItemStatProc(33506, aura, procAura)
	})

	// Stonebreaker's Totem
	core.NewItemEffect(33507, func(agent core.Agent) {
		character := agent.GetCharacter()

		aura := character.NewTemporaryStatsAura("Elemental Strength", core.ActionID{SpellID: 43749}, stats.Stats{stats.AttackPower: 110}, time.Second*10)
		procAura := character.MakeProcTriggerAura(core.ProcTrigger{
			Name:           "Stonebreaker's Totem",
			ActionID:       core.ActionID{ItemID: 33507},
			Callback:       core.CallbackOnSpellHitDealt,
			Outcome:        core.OutcomeLanded,
			ClassSpellMask: SpellMaskFlameShockDirect | SpellMaskEarthShock | SpellMaskFrostShock,
			ProcChance:     0.5,
			ICD:            time.Second * 10,
			Handler:        core.ActivateAura(aura.Aura),
		})

		character.AddItemStatProc(33507, aura, procAura)
	})

	// Totem of Ancestral Guidance
	newLightningTotem(32330, "Totem of Ancestral Guidance", 85)

	// Totem of Impact (A)
	core.NewWornItemAura(27984, "Totem of Impact (A)", func(_ core.Agent, aura *core.Aura) {
		aura.AttachSpellMod(core.SpellModConfig{
			Kind:       core.SpellMod_BaseDamage_Flat,
			FloatValue: 46.0,
			ClassMask:  SpellMaskShock,
		})
	})

	// Totem of Impact (H)
	core.NewWornItemAura(27947, "Totem of Impact (H)", func(_ core.Agent, aura *core.Aura) {
		aura.AttachSpellMod(core.SpellModConfig{
			Kind:       core.SpellMod_BaseDamage_Flat,
			FloatValue: 46.0,
			ClassMask:  SpellMaskShock,
		})
	})

	// Totem of Lightning
	core.NewWornItemAura(28066, "Reduced Lightning Cost", func(_ core.Agent, aura *core.Aura) {
		aura.AttachSpellMod(core.SpellModConfig{
			Kind:      core.SpellMod_PowerCost_Flat,
			IntValue:  -15,
			ClassMask: SpellMaskLightningBolt,
		})
	})

	// Totem of Rage
	// core.NewItemEffect(22395, func(agent core.Agent) {
	// 	character := agent.GetCharacter()

	// 	aura := core.MakePermanent(character.RegisterAura(core.Aura{
	// 		Label: "Increased Shock Damage",
	// 	}).AttachSpellMod(core.SpellModConfig{
	// 		Kind:       core.SpellMod_BaseDamage_Flat,
	// 		FloatValue: 30.0,
	// 		ClassMask:  SpellMaskShock,
	// 	}))

	// 	character.ItemSwap.RegisterProc(22395, aura)
	// })

	// Totem of the Storm
	newLightningTotem(23199, "Totem of the Storm", 33)

	// Totem of the Void
	newLightningTotem(28248, "Totem of the Void", 55)

	core.NewWornItemAura(27815, "Increased Windfury Weapon AP Bonus", func(agent core.Agent, aura *core.Aura) {
		aura.AttachAdditivePseudoStatBuff(&agent.(ShamanAgent).GetShaman().WindfuryAPBonus, 80)
	})

	// Ashtongue Talisman of Vision
	core.NewItemEffect(32491, func(agent core.Agent) {
		// Lesser Healing Wave has a 10% chance to grant 170 mana,
		// Lightning Bolt has a 15% chance to grant up to 170 mana,
		// and Stormstrike has a 50% chance to grant up to 275 attack power for 10 sec.
		// Note: Lesser Healing Wave is not implemented
		shaman := agent.(ShamanAgent).GetShaman()
		ashtongueAuraSS := shaman.NewTemporaryStatsAura("Power Surge", core.ActionID{SpellID: 40466}, stats.Stats{stats.AttackPower: 275}, time.Second*10)
		manaMetrics := shaman.NewManaMetrics(core.ActionID{SpellID: 40465})

		aura := core.MakePermanent(shaman.RegisterAura(core.Aura{
			Label:    "Ashtongue Talisman of Vision - Trigger",
			ActionID: core.ActionID{ItemID: 32491},
		}).AttachProcTrigger(core.ProcTrigger{
			ClassSpellMask: SpellMaskStormstrikeCast | SpellMaskLightningBolt,
			Callback:       core.CallbackOnSpellHitDealt,
			Outcome:        core.OutcomeLanded,
			Handler: func(sim *core.Simulation, spell *core.Spell, result *core.SpellResult) {
				if spell.Matches(SpellMaskStormstrikeCast) && sim.Proc(0.5, "Ashtongue Talisman of Vision - Stormstrike") {
					ashtongueAuraSS.Activate(sim)
				} else if spell.Matches(SpellMaskLightningBolt) && sim.Proc(0.15, "Ashtongue Talisman of Vision - Lightning Bolt") {
					shaman.AddMana(sim, 170, manaMetrics)
				}

			},
		}))

		shaman.ItemSwap.RegisterProc(32491, aura)
	})
}
