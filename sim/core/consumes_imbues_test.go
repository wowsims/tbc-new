package core

import (
	"testing"

	"github.com/wowsims/tbc/sim/core/proto"
)

func TestTemporaryEnchantTakesTheWeaponsItsMasksName(t *testing.T) {
	sharpeningStone := Consumable{WeaponSubclassMask: 33219}  // Adamantite Sharpening Stone 23529
	weightstone := Consumable{WeaponSubclassMask: 9264}       // Adamantite Weightstone 28421
	wizardOil := Consumable{WeaponInventoryTypeMask: 6430720} // Superior Wizard Oil 22522

	sword := Item{ID: 1, WeaponType: proto.WeaponType_WeaponTypeSword, HandType: proto.HandType_HandTypeOneHand}
	twoHandMace := Item{ID: 2, WeaponType: proto.WeaponType_WeaponTypeMace, HandType: proto.HandType_HandTypeTwoHand}
	dagger := Item{ID: 3, WeaponType: proto.WeaponType_WeaponTypeDagger, HandType: proto.HandType_HandTypeOffHand}
	shield := Item{ID: 4, WeaponType: proto.WeaponType_WeaponTypeShield, HandType: proto.HandType_HandTypeOffHand}

	for _, tc := range []struct {
		name       string
		consumable Consumable
		item       Item
		want       bool
	}{
		{"sharpening stone on a sword", sharpeningStone, sword, true},
		{"sharpening stone on a dagger", sharpeningStone, dagger, true},
		{"sharpening stone on a mace", sharpeningStone, twoHandMace, false},
		{"weightstone on a mace", weightstone, twoHandMace, true},
		{"weightstone on a sword", weightstone, sword, false},
		{"oil on an off-hand dagger", wizardOil, dagger, true},
		{"oil on a two-hand mace", wizardOil, twoHandMace, true},
		{"oil on a shield", wizardOil, shield, false},
		{"stone on an empty hand", sharpeningStone, Item{}, false},
	} {
		if got := tc.consumable.TakesItem(proto.ItemSlot_ItemSlotMainHand, &tc.item); got != tc.want {
			t.Errorf("%s: takes = %v, want %v", tc.name, got, tc.want)
		}
	}
}
