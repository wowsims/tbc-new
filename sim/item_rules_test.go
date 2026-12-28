//go:build with_db

package sim

import (
	"testing"
	"time"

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

// The cooldowns of hand-written on-use items are those the game files state.
func TestOnUseItemCooldowns(t *testing.T) {
	const shiftingNaaruSliver, theBlackBook = 34429, 19337
	for _, id := range []int32{shiftingNaaruSliver, theBlackBook} {
		_, character := newGearFight(warlockPlayer(), slotItems{proto.ItemSlot_ItemSlotTrinket1: {Id: id}}, nil)
		item := core.GetItemByID(id)
		want := time.Duration(item.ItemEffects[0].GetOnUse().CooldownMs) * time.Millisecond
		if got := character.GetSpell(core.ActionID{ItemID: id}).CD.Duration; got != want {
			t.Errorf("%s: the cooldown is %s, want %s", item.Name, got, want)
		}
	}
}

func warlockPlayer() *proto.Player {
	return &proto.Player{
		Class: proto.Class_ClassWarlock, Race: proto.Race_RaceOrc,
		Spec: &proto.Player_Warlock{Warlock: &proto.Warlock{Options: &proto.Warlock_Options{ClassOptions: &proto.WarlockOptions{Summon: proto.WarlockOptions_Imp}}}},
	}
}
