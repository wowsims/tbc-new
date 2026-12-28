//go:build with_db

package sim

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
)

// A conjured item shares its category's cooldown, and has it as its own where it states none.
func TestConjuredItemCooldowns(t *testing.T) {
	const flameCap, nightmareSeed, demonicRune, thistleTea = 22788, 22797, 12662, 7676
	for _, id := range []int32{flameCap, nightmareSeed, demonicRune, thistleTea} {
		player := warriorPlayer()
		player.Consumables = &proto.ConsumesSpec{ConjuredId: id, ConjuredItems: []int32{id}}
		_, character := newGearFight(player, nil, nil)

		item, spell := core.GetConsumableByID(id), character.GetSpell(core.ActionID{ItemID: id})
		if want := item.CategoryCooldownDuration; spell.SharedCD.Duration != want {
			t.Errorf("%s: the shared cooldown is %s, want %s", item.Name, spell.SharedCD.Duration, want)
		}
		if want := max(item.CooldownDuration, item.CategoryCooldownDuration); spell.CD.Duration != want {
			t.Errorf("%s: the cooldown is %s, want %s", item.Name, spell.CD.Duration, want)
		}
	}
}
