package dbc

import (
	"testing"

	"github.com/wowsims/tbc/sim/core/stats"
)

// Hot Apple Cider 34411 restores 1200 mana every 5 sec while the user sits and drinks, and gives 20 Stamina and Spirit
// after 10 sec of it. Only the second stays, so only that is a stat of the consumable.
func TestSeatedDrinkListsOnlyItsBuff(t *testing.T) {
	const cider, drink, wellFed = 34411, 45020, 45245

	restore := dbcInstance
	t.Cleanup(func() { dbcInstance = restore })
	dbcInstance = NewDBC()
	dbcInstance.ItemEffects[1] = ItemEffect{ID: 1, SpellID: drink}
	dbcInstance.Spells[drink] = Spell{ID: drink, AuraInterruptFlags: []int{auraInterruptStanding, 0}}
	dbcInstance.SpellEffects[drink] = map[int]SpellEffect{
		0: {ID: 1, SpellID: drink, EffectType: E_APPLY_AURA, EffectAura: A_MOD_POWER_REGEN, EffectMiscValues: []int{0, 0}, EffectBasePoints: 1199, EffectDieSides: 1},
		1: {ID: 2, SpellID: drink, EffectType: E_APPLY_AURA, EffectAura: A_PERIODIC_TRIGGER_SPELL, EffectMiscValues: []int{0, 0}, EffectAuraPeriod: 10000, EffectTriggerSpell: wellFed},
	}
	dbcInstance.SpellEffects[wellFed] = map[int]SpellEffect{
		0: {ID: 3, SpellID: wellFed, EffectType: E_APPLY_AURA, EffectAura: A_MOD_STAT, EffectMiscValues: []int{2, 0}, EffectBasePoints: 19, EffectDieSides: 1},
		1: {ID: 4, SpellID: wellFed, EffectType: E_APPLY_AURA, EffectAura: A_MOD_STAT, EffectMiscValues: []int{4, 0}, EffectBasePoints: 19, EffectDieSides: 1},
	}
	dbcInstance.indexSpellEffects()

	consumable := Consumable{Id: cider, ItemEffects: []int{1}}
	if got, want := *consumable.GetStatModifiers(), (stats.Stats{stats.Stamina: 20, stats.Spirit: 20}); got != want {
		t.Errorf("the cider lists %v, want %v", got, want)
	}
}
