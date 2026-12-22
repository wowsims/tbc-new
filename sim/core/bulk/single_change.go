package bulk

import (
	"fmt"
	"strings"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
)

// The selected items worn in no slot, in request order. A copy of a worn item, under any enchant or gems, is no new
// item.
func (generator *bulkSimCandidateGenerator) newItemOptions() ([]bulkSimCandidateOption, error) {
	worn := make(map[itemSpecCacheKey]bool, core.NumItemSlots)
	for _, item := range generator.baseEquipment {
		if item.ID != 0 {
			worn[itemSpecCacheKey{id: item.ID, randomSuffix: item.RandomSuffix.ID}] = true
		}
	}

	var options []bulkSimCandidateOption
	for _, selectedItem := range generator.settings.GetItems() {
		if selectedItem == nil || selectedItem.GetId() == 0 || worn[buildItemSpecKey(selectedItem)] {
			continue
		}
		option, err := generator.newSelectedItemOption(selectedItem)
		if err != nil {
			return nil, err
		}
		options = append(options, option)
	}
	return options, nil
}

// The other slot of a ring, trinket or hand pair.
func pairedSlot(slot proto.ItemSlot) proto.ItemSlot {
	pair := BulkSimItemSlotToItemSlotPairs[getBulkItemSlotFromSlot(slot, true)]
	if pair[0] == slot {
		return pair[1]
	}
	return pair[0]
}

// One gear set per placement of a new item: each slot it fits, crossed with that slot's pool and, for a hand, with the
// other hand's partners. The new item takes the gems of the item it replaces, and everything else stays as worn. A set
// that repeats the baseline or an earlier set is dropped.
func (generator *bulkSimCandidateGenerator) singleChangeGearSets() ([]*proto.EquipmentSpec, error) {
	options, err := generator.newItemOptions()
	if err != nil {
		return nil, err
	}
	pools := generator.playerEnchantPools()
	base := generator.wornGear()

	var sets []*proto.EquipmentSpec
	seen := map[string]bool{gearKey(base.ToEquipmentSpecProto()): true}
	add := func(gear core.Equipment) {
		set := gear.ToEquipmentSpecProto()
		if key := gearKey(set); !seen[key] {
			seen[key] = true
			sets = append(sets, set)
		}
	}

	for _, option := range options {
		for _, slot := range generator.equippableSlots(option.item) {
			// With dual wield off each hand reads its own row, and either finger the Finger1 row.
			for _, variant := range enchantVariants(option, pools.poolFor(getBulkItemSlotFromSlot(slot, false))) {
				gear := base
				gear[slot] = resolveItem(base[slot], variant)
				switch slot {
				case proto.ItemSlot_ItemSlotMainHand, proto.ItemSlot_ItemSlotOffHand:
					for _, partner := range generator.otherHandPartners(option.item, slot) {
						replaced := base[slot]
						if partner.moved {
							replaced = withoutUniqueGems(replaced)
						}
						gear[slot] = resolveItem(replaced, variant)
						gear[pairedSlot(slot)] = partner.item
						add(gear)
					}
					continue
				case proto.ItemSlot_ItemSlotFinger1, proto.ItemSlot_ItemSlotFinger2, proto.ItemSlot_ItemSlotTrinket1, proto.ItemSlot_ItemSlotTrinket2:
					if excludesEachOther(option.item, base[pairedSlot(slot)]) {
						continue
					}
				}
				add(gear)
			}
		}
	}
	return sets, nil
}

// The worn gear as every candidate starts from, with no off hand under a two-hander.
func (generator *bulkSimCandidateGenerator) wornGear() core.Equipment {
	gear := generator.baseEquipment
	if generator.wearsTwoHander() {
		gear[proto.ItemSlot_ItemSlotOffHand] = core.Item{}
	}
	return gear
}

func (generator *bulkSimCandidateGenerator) wearsTwoHander() bool {
	return generator.baseEquipment.MainHand().HandType == proto.HandType_HandTypeTwoHand
}

// Each slot's item, random suffix, enchant and gems. bulkSimGearIdentityKey reads the meta gem alone.
func gearKey(gear *proto.EquipmentSpec) string {
	var key strings.Builder
	for _, item := range gear.GetItems() {
		fmt.Fprintf(&key, "%d:%d:%d:%v|", item.GetId(), item.GetRandomSuffix(), item.GetEnchant(), item.GetGems())
	}
	return key.String()
}

type handPartner struct {
	item core.Item
	// Whether it was worn in the new item's hand.
	moved bool
}

// What goes in the other hand beside a new item in `slot`. A two-hander, which only the main hand takes, leaves the off
// hand empty. Any other item under a worn two-hander has none, so it makes no candidate: in place of the two-hander it
// would leave the other hand empty.
func (generator *bulkSimCandidateGenerator) otherHandPartners(newItem core.Item, slot proto.ItemSlot) []handPartner {
	if newItem.HandType == proto.HandType_HandTypeTwoHand {
		return []handPartner{{}}
	}
	if generator.wearsTwoHander() {
		return nil
	}
	return generator.handPartners(newItem, slot, pairedSlot(slot))
}

// The other hand as worn, then for a dual wielder the one-hander worn in the new item's hand moved across. A moved
// weapon keeps its own enchant and gems: only the new item takes the slot's carry-over, without the unique gems, which
// the moved weapon still wears.
func (generator *bulkSimCandidateGenerator) handPartners(newItem core.Item, placedSlot proto.ItemSlot, partnerSlot proto.ItemSlot) []handPartner {
	var partners []handPartner
	if stays := generator.baseEquipment[partnerSlot]; stays.ID == 0 || !excludesEachOther(newItem, stays) {
		partners = append(partners, handPartner{item: stays})
	}
	moved := generator.baseEquipment[placedSlot]
	if generator.playerCanDualWield && moved.ID != 0 && moved.HandType == proto.HandType_HandTypeOneHand &&
		canEquipItem(moved, generator.playerClass, generator.playerSpec, partnerSlot) && !excludesEachOther(newItem, moved) {
		partners = append(partners, handPartner{item: moved, moved: true})
	}
	return partners
}

func withoutUniqueGems(item core.Item) core.Item {
	item.Gems = core.FilterSlice(item.Gems, func(gem core.Gem) bool { return !gem.Unique })
	return item
}
