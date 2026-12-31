package core

import (
	"fmt"
	"slices"
)

// Function for applying permanent effects to an Agent.
//
// Passing Character instead of Agent would work for almost all cases,
// but there are occasionally class-specific item effects.
type ApplyEffect func(Agent)

var itemEffects = map[int32]ApplyEffect{}
var enchantEffects = map[int32]ApplyEffect{}

// IDs of item effects which should be used for tests.
var itemEffectsForTest []int32
var enchantEffectsForTest []int32

// This value can be set before adding item effects, to control whether they are included in tests.
var AddEffectsToTest = true

func HasItemEffect(id int32) bool {
	_, ok := itemEffects[id]
	return ok
}
func HasItemEffectForTest(id int32) bool {
	return slices.Contains(itemEffectsForTest, id)
}

func HasEnchantEffect(id int32) bool {
	_, ok := enchantEffects[id]
	return ok
}

// Registers an ApplyEffect function which will be called before the Sim
// starts, for any Agent that is wearing the item.
func NewItemEffect(id int32, itemEffect ApplyEffect) {
	if WITH_DB {
		if GetItemByID(id) == nil {
			if _, hasGem := GetGemByID(id); !hasGem {
				panic(fmt.Sprintf("No item with ID: %d", id))
			}
		}
	}

	if HasItemEffect(id) {
		panic(fmt.Sprintf("Cannot add multiple effects for one item: %d, %#v", id, itemEffect))
	}

	itemEffects[id] = itemEffect
	if AddEffectsToTest {
		itemEffectsForTest = append(itemEffectsForTest, id)
	}
}

// An item whose effect is one aura, up while the item is worn. attach gives the aura its effect.
func NewWornItemAura(id int32, label string, attach func(agent Agent, aura *Aura)) {
	NewItemEffect(id, func(agent Agent) {
		character := agent.GetCharacter()
		aura := character.RegisterAura(Aura{Label: label})
		attach(agent, aura)
		character.ItemSwap.RegisterProc(id, MakePermanent(aura))
	})
}

func NewEnchantEffect(id int32, enchantEffect ApplyEffect) {
	if WITH_DB {
		if GetEnchantByEffectID(id) == nil {
			panic(fmt.Sprintf("No enchant with ID: %d", id))
		}
	}

	if HasEnchantEffect(id) {
		panic(fmt.Sprintf("Cannot add multiple effects for one enchant: %d, %#v", id, enchantEffect))
	}

	enchantEffects[id] = enchantEffect
	if AddEffectsToTest {
		enchantEffectsForTest = append(enchantEffectsForTest, id)
	}
}

func (equipment *Equipment) applyItemEffects(agent Agent, registeredItemEffects map[int32]bool, registeredItemEnchantEffects map[int32]bool, includeGemEffects bool) {
	class := agent.GetCharacter().Class
	for _, eq := range equipment {
		if applyItemEffect, ok := itemEffects[eq.ID]; ok && !registeredItemEffects[eq.ID] && eq.UsableBy(class) {
			applyItemEffect(agent)
			registeredItemEffects[eq.ID] = true
		}

		if includeGemEffects {
			for _, g := range eq.Gems {
				if g.Disabled {
					continue
				}
				if applyGemEffect, ok := itemEffects[g.ID]; ok {
					applyGemEffect(agent)
				}
			}
		}

		if applyEnchantEffect, ok := enchantEffects[eq.Enchant.EffectID]; ok && !registeredItemEnchantEffects[eq.Enchant.EffectID] {
			applyEnchantEffect(agent)
			registeredItemEnchantEffects[eq.Enchant.EffectID] = true
		}
	}
}

// Applies 3% Crit Damage effect
// https://www.wowhead.com/mop-classic/spell=44797/3-increased-critical-effect
func ApplyMetaGemCriticalDamageEffect(agent Agent) {
	agent.GetCharacter().PseudoStats.CritDamageMultiplier *= 1.03
}
