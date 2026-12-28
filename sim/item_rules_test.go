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

func magePlayer() *proto.Player {
	return &proto.Player{
		Class: proto.Class_ClassMage, Race: proto.Race_RaceTroll, TalentsString: "2500052300030150330125--053500031003001",
		Spec: &proto.Player_Mage{Mage: &proto.Mage{Options: &proto.Mage_Options{ClassOptions: &proto.MageOptions{}}}},
	}
}

// Four pieces of Aldor Regalia take 24 s off Presence of Mind's cooldown, and nothing off its cast time.
func TestAldorRegaliaShortensCooldowns(t *testing.T) {
	const presenceOfMind = 12043
	pieces := slotItems{
		proto.ItemSlot_ItemSlotHead: {Id: 29076}, proto.ItemSlot_ItemSlotShoulder: {Id: 29079},
		proto.ItemSlot_ItemSlotChest: {Id: 29077}, proto.ItemSlot_ItemSlotLegs: {Id: 29078},
	}
	_, without := newGearFight(magePlayer(), nil, nil)
	_, with := newGearFight(magePlayer(), pieces, nil)
	id := core.ActionID{SpellID: presenceOfMind}
	if got := without.GetSpell(id).CD.Duration - with.GetSpell(id).CD.Duration; got != time.Second*24 {
		t.Errorf("the set shortens the cooldown by %s, want 24s", got)
	}
	if got := with.GetSpell(id).CastTime(); got != 0 {
		t.Errorf("the cast time is %s, want none", got)
	}
}
