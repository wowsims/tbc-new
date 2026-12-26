package bulk

import (
	"slices"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
)

func replaceItem(existing core.Item, option bulkSimCandidateOption) core.Item {
	itemSpec := existing.ToItemSpecProto()
	itemSpec.Id = option.spec.GetId()
	itemSpec.RandomSuffix = option.spec.GetRandomSuffix()

	if option.enchant != 0 {
		itemSpec.Enchant = option.enchant
	} else if !core.EnchantAppliesToItem(itemSpec.GetEnchant(), option.item) {
		itemSpec.Enchant = 0
	}
	itemSpec.Gems = mergeGems(existing, option, option.item)

	return core.NewItem(core.ItemSpec{
		ID:           itemSpec.GetId(),
		RandomSuffix: itemSpec.GetRandomSuffix(),
		Enchant:      itemSpec.GetEnchant(),
		Gems:         slices.Clone(itemSpec.GetGems()),
	})
}

// The option as it goes in a slot, taking what the item worn there, if any, carries over.
func resolveItem(existing core.Item, option bulkSimCandidateOption) core.Item {
	if existing.ID != 0 {
		return replaceItem(existing, option)
	}
	return createSelectedItem(option)
}

func createSelectedItem(option bulkSimCandidateOption) core.Item {
	enchant := option.spec.GetEnchant()
	if option.enchant != 0 {
		enchant = option.enchant
	}
	return core.NewItem(core.ItemSpec{
		ID:           option.spec.GetId(),
		RandomSuffix: option.spec.GetRandomSuffix(),
		Enchant:      enchant,
		Gems:         slices.Clone(option.spec.GetGems()),
	})
}

// Gems picked for the bulk item win; the replaced item's gems are re-homed into the sockets
// still free, preferring a color match over mere eligibility. Gems with no room are dropped.
func mergeGems(existing core.Item, option bulkSimCandidateOption, newItem core.Item) []int32 {
	newGems := make([]int32, len(newItem.GemSockets))

	for socketIdx, gemID := range option.spec.GetGems() {
		if socketIdx >= len(newGems) {
			break
		}
		newGems[socketIdx] = gemID
	}

	for gemIdx, gem := range existing.Gems {
		if gemIdx >= len(existing.GemSockets) || gem.ID == 0 {
			continue
		}
		socketIdx := firstFreeSocket(newItem.GemSockets, newGems, gem.Color, core.GemMatchesSocket)
		if socketIdx == -1 {
			socketIdx = firstFreeSocket(newItem.GemSockets, newGems, gem.Color, core.GemEligibleForSocket)
		}
		if socketIdx != -1 {
			newGems[socketIdx] = gem.ID
		}
	}
	return newGems
}

func firstFreeSocket(socketColors []proto.GemColor, gems []int32, gemColor proto.GemColor, accepts func(proto.GemColor, proto.GemColor) bool) int {
	for socketIdx, socketColor := range socketColors {
		if gems[socketIdx] == 0 && accepts(gemColor, socketColor) {
			return socketIdx
		}
	}
	return -1
}

// Unique-Equipped: two copies of a unique item cannot be worn together, nor two items of one limit category.
func excludesEachOther(item core.Item, other core.Item) bool {
	return (item.Unique && item.ID == other.ID) || (item.LimitCategory != 0 && item.LimitCategory == other.LimitCategory)
}

// The slots an item fits that the player can equip it in, in EligibleSlotsForItem's order.
func (generator *bulkSimCandidateGenerator) equippableSlots(item core.Item) []proto.ItemSlot {
	return core.FilterSlice(core.EligibleSlotsForItem(&item), func(slot proto.ItemSlot) bool {
		return canEquipItem(item, generator.playerClass, generator.playerSpec, slot)
	})
}

func canEquipItem(item core.Item, playerClass proto.Class, playerSpec proto.Spec, slot proto.ItemSlot) bool {
	if item.Type == proto.ItemType_ItemTypeFinger || item.Type == proto.ItemType_ItemTypeTrinket {
		return true
	}
	if item.Type == proto.ItemType_ItemTypeWeapon {
		eligibleWeaponTypes := core.ClassWeaponTypeCapabilities[playerClass]
		eligibleWeaponType, ok := eligibleWeaponTypes[item.WeaponType]
		if !ok {
			return false
		}
		if (item.HandType == proto.HandType_HandTypeOffHand || (item.HandType == proto.HandType_HandTypeOneHand && slot == proto.ItemSlot_ItemSlotOffHand)) && item.WeaponType != proto.WeaponType_WeaponTypeShield && item.WeaponType != proto.WeaponType_WeaponTypeOffHand && !core.SpecCanDualWieldCapabilities[playerSpec] {
			return false
		}
		if item.HandType == proto.HandType_HandTypeTwoHand && !eligibleWeaponType.CanUseTwoHand {
			return false
		}
		if item.HandType == proto.HandType_HandTypeTwoHand && slot == proto.ItemSlot_ItemSlotOffHand {
			return false
		}
		return true
	}
	if item.Type == proto.ItemType_ItemTypeRanged {
		return slices.Contains(core.ClassRangedWeaponTypeCapabilities[playerClass], item.RangedWeaponType)
	}
	classArmorTypes := core.ClassArmorTypeCapabilities[playerClass]
	if len(classArmorTypes) == 0 {
		return false
	}
	maxArmorType := classArmorTypes[0]
	return maxArmorType >= item.ArmorType
}
