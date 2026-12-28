package tbc

import (
	"fmt"
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/stats"
)

func init() {
	// Keep these in order by item ID

	// Destructive Skyfire Diamond
	// +14 Spell Crit Rating and 1% Spell Reflect
	// core.NewItemEffect(25890, func(agent core.Agent) {})

	// Mystical Skyfire Diamond
	// Chance to Increase Spell Cast Speed
	core.NewItemEffect(25893, func(agent core.Agent) {
		character := agent.GetCharacter()
		procAura := character.NewTemporaryStatsAura("Focus", core.ActionID{SpellID: 18803}, stats.Stats{stats.SpellHasteRating: 320}, time.Second*4)

		character.MakeProcTriggerAura(core.ProcTrigger{
			Name:            "Mystical Skyfire Diamond",
			ProcChance:      0.15,
			ClassSpellsOnly: true,
			ICD:             time.Second * 35,
			Callback:        core.CallbackOnCastComplete,
			// 32837 hears spells, not melee and ranged abilities.
			ExtraCondition: func(_ *core.Simulation, spell *core.Spell, _ *core.SpellResult) bool {
				return spell.DefenseType != core.DefenseTypeMelee && spell.DefenseType != core.DefenseTypeRanged
			},
			Handler: func(sim *core.Simulation, _ *core.Spell, _ *core.SpellResult) {
				procAura.Activate(sim)
			},
		})
	})

	// Enigmatic Skyfire Diamond
	// +12 Critical Strike Rating & 5% Snare and Root Resist
	// core.NewItemEffect(25895, func(agent core.Agent) {})

	// Powerful Earthstorm Diamond,
	// +18 Stamina & 5% Stun Resist
	// core.NewItemEffect(25896, func(agent core.Agent) {})

	// Bracing Earthstorm Diamond
	// +26 Healing +9 Spell Damage and 2% Reduced Threat
	core.NewItemEffect(25897, func(agent core.Agent) {
		character := agent.GetCharacter()
		character.AddStats(stats.Stats{
			stats.HealingPower: 26,
			stats.SpellDamage:  9,
		})
		character.PseudoStats.ThreatMultiplier *= 0.98
	})

	// Tenacious Earthstorm Diamond
	// +12 Defense Rating & Chance to Restore Health on hit
	// core.NewItemEffect(25898, func(agent core.Agent) {})

	// Brutal Earthstorm Diamond
	// +3 Melee Damage & Chance to Stun Target
	core.NewItemEffect(25899, func(agent core.Agent) {
		character := agent.GetCharacter()
		character.AddStat(stats.PhysicalDamage, 3)
	})

	// Insightful Earthstorm Diamond
	// +12 Intellect & Chance to restore mana on spellcast
	core.NewItemEffect(25901, func(agent core.Agent) {
		character := agent.GetCharacter()
		manaMetrics := character.NewManaMetrics(core.ActionID{SpellID: 32848})

		character.MakeProcTriggerAura(core.ProcTrigger{
			Name:            "Insightful Earthstorm Diamond",
			ActionID:        core.ActionID{SpellID: 27521},
			ProcMask:        core.ProcMaskSpellDamage | core.ProcMaskSpellHealing,
			ProcChance:      0.05,
			ICD:             time.Second * 15,
			Callback:        core.CallbackOnCastComplete,
			ClassSpellsOnly: true,
			Handler: func(sim *core.Simulation, _ *core.Spell, _ *core.SpellResult) {
				character.AddMana(sim, 300, manaMetrics)
			},
		})
	})

	// Relentless Earthstorm Diamond
	// +12 Agility & 3% Increased Critical Damage
	core.NewItemEffect(32409, core.ApplyMetaGemCriticalDamageEffect)

	// Thundering Skyfire Diamond
	// Chance to Increase Melee/Ranged Attack Speed
	core.NewItemEffect(32410, func(agent core.Agent) {
		character := agent.GetCharacter()
		procAura := character.NewTemporaryStatsAura("Skyfire Swiftness", core.ActionID{SpellID: 39959}, stats.Stats{stats.MeleeHasteRating: 240}, time.Second*6)

		character.MakeProcTriggerAura(core.ProcTrigger{
			Name:     "Thundering Skyfire Diamond",
			DPM:      character.NewLegacyPPMManager(1.5, core.ProcMaskWhiteHit),
			ICD:      time.Second * 40,
			Outcome:  core.OutcomeLanded,
			Callback: core.CallbackOnSpellHitDealt,
			Handler: func(sim *core.Simulation, _ *core.Spell, _ *core.SpellResult) {
				procAura.Activate(sim)
			},
		})

	})

	// Chaotic Skyfire Diamond
	// +12 Spell Critical & 3% Increased Critical Damage
	core.NewItemEffect(34220, core.ApplyMetaGemCriticalDamageEffect)

	movementSpeedMetas := []int32{
		25894, // Swift Skyfire Diamond, +24 Attack Power and Minor Run Speed Increase
		28557, // Swift Starfire Diamond, +12 Spell Damage and Minor Run Speed Increase
		28556, // Swift Windfire Diamond, +20 Attack Power and Minor Run Speed Increase
	}

	for _, itemID := range movementSpeedMetas {
		core.NewItemEffect(itemID, func(agent core.Agent) {
			character := agent.GetCharacter()
			aura := character.NewPassiveMovementSpeedAura(fmt.Sprintf("Minor Run Speed (%d)", itemID), core.ActionID{SpellID: 23990}, 0.08)

			eligibleSlots := character.ItemSwap.EligibleSlotsForGem(itemID)
			character.ItemSwap.RegisterProcWithSlots(itemID, aura, eligibleSlots)
		})
	}

	// Potent Unstable Diamond
	// +24 Attack Power and 5% Stun Resistance
	// core.NewItemEffect(32640, func(agent core.Agent) {})

	// Imbued Unstable Diamond
	// +14 Spell Damage & 5% Stun Resistance
	// core.NewItemEffect(32641, func(agent core.Agent) {})

	// Eternal Earthstorm Diamond
	// +12 Defense Rating & +10% Shield Block Value
	core.NewItemEffect(35501, func(agent core.Agent) {
		character := agent.GetCharacter()
		character.PseudoStats.BlockValueMultiplier *= 1.1
	})

	// Ember Skyfire Diamond
	// +14 Spell Damage & +2% Intellect
	core.NewItemEffect(35503, func(agent core.Agent) {
		character := agent.GetCharacter()
		character.MultiplyStat(stats.Intellect, 1.02)
	})
}
