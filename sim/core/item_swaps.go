package core

import (
	"fmt"
	"slices"
	"time"

	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
)

type OnItemSwap func(*Simulation, proto.ItemSlot)

type ItemSwap struct {
	character           *Character
	onItemSwapCallbacks [NumItemSlots][]OnItemSwap

	isFeralDruid bool

	// Which slots to actually swap.
	slots []proto.ItemSlot

	// Holds the original equip
	originalEquip Equipment
	// Holds the items that are selected for swapping
	swapEquip Equipment
	// Holds items that are currently not equipped
	unEquippedItems Equipment
	swapSet         proto.APLActionItemSwap_SwapSet
	equipmentStats  ItemSwapStats

	// Used for dummy auras indicating the current active swap set in the timeline
	itemSwapAuras map[proto.APLActionItemSwap_SwapSet]*Aura

	initialized bool
}

type ItemSwapStats struct {
	allSlots    stats.Stats
	weaponSlots stats.Stats
}

func (character *Character) enableItemSwap(itemSwap *proto.ItemSwap) {
	var swapItems Equipment
	hasItemSwap := make(map[proto.ItemSlot]bool)

	for idx, itemSpec := range itemSwap.Items {
		itemSlot := proto.ItemSlot(idx)
		hasItemSwap[itemSlot] = itemSpec != nil && itemSpec.Id != 0
		swapItems[itemSlot] = toItem(itemSpec)
	}

	has2HSwap := swapItems[proto.ItemSlot_ItemSlotMainHand].HandType == proto.HandType_HandTypeTwoHand
	hasMhEquipped := character.HasMHWeapon()
	hasOhEquipped := character.HasOH()

	// Handle MH and OH together, because present MH + empty OH --> swap MH and unequip OH
	if hasItemSwap[proto.ItemSlot_ItemSlotOffHand] && hasMhEquipped {
		hasItemSwap[proto.ItemSlot_ItemSlotMainHand] = true
	}

	if has2HSwap && hasOhEquipped {
		hasItemSwap[proto.ItemSlot_ItemSlotOffHand] = true
	}

	slots := SetToSortedSlice(hasItemSwap)
	if len(slots) == 0 {
		return
	}

	var prepullBonusStats stats.Stats
	if itemSwap.PrepullBonusStats != nil {
		prepullBonusStats = stats.FromUnitStatsProto(itemSwap.PrepullBonusStats)
	}

	equipmentStats := calcItemSwapStatsOffset(character.Equipment, swapItems, prepullBonusStats, slots, character.Spec)

	itemSwapAuras := make(map[proto.APLActionItemSwap_SwapSet]*Aura)
	for _, swapSet := range []proto.APLActionItemSwap_SwapSet{proto.APLActionItemSwap_Main, proto.APLActionItemSwap_Swap1} {
		isMain := swapSet == proto.APLActionItemSwap_Main
		itemSwapAuras[swapSet] = character.GetOrRegisterAura(Aura{
			Label:    fmt.Sprintf("Item Swap: %s", Ternary(isMain, "Main", "Swapped")),
			ActionID: ActionID{OtherID: proto.OtherAction_OtherActionItemSwap}.WithTag(int32(swapSet)),
			Duration: NeverExpires,
		})

		if isMain {
			MakePermanent(itemSwapAuras[swapSet])
		}
	}

	character.ItemSwap = ItemSwap{
		isFeralDruid:    character.Spec == proto.Spec_SpecFeralCatDruid || character.Spec == proto.Spec_SpecFeralBearDruid,
		slots:           slots,
		originalEquip:   character.Equipment,
		swapEquip:       swapItems,
		unEquippedItems: swapItems,
		equipmentStats:  equipmentStats,
		swapSet:         proto.APLActionItemSwap_Main,
		itemSwapAuras:   itemSwapAuras,
		initialized:     false,
	}
}

func (swap *ItemSwap) initialize(character *Character) {
	swap.character = character
}

// Used by shaman imbues because itemswap is setup before Imbue spells registers
func (swap *ItemSwap) AddWeaponImbue(enchantID int32, slot proto.ItemSlot, swapped bool) {
	// Add it to the swapped item
	if swapped {
		swap.unEquippedItems[slot].WeaponImbue = enchantID
		swap.swapEquip[slot].WeaponImbue = enchantID
	} else {
		swap.originalEquip[slot].WeaponImbue = enchantID
	}
}

func (character *Character) RegisterItemSwapCallback(slots []proto.ItemSlot, callback OnItemSwap) {
	if character == nil || !character.ItemSwap.IsEnabled() || len(slots) == 0 {
		return
	}

	character.refuseOnceFinalized("Tried to add a new item swap callback for slots in a finalized environment!")

	for _, slot := range slots {
		character.ItemSwap.onItemSwapCallbacks[slot] = append(character.ItemSwap.onItemSwapCallbacks[slot], callback)
	}
}

// Keeps the mods on while the gear in the slots meets the condition, which is read now and after each swap of them.
func (character *Character) ActivateModsWhile(slots []proto.ItemSlot, condition func() bool, mods ...*SpellMod) {
	update := func() {
		for _, mod := range mods {
			if condition() {
				mod.Activate()
			} else {
				mod.Deactivate()
			}
		}
	}

	update()
	character.RegisterItemSwapCallback(slots, func(_ *Simulation, _ proto.ItemSlot) { update() })
}

// Helper for handling Item Effects that use the itemID to toggle the aura on and off
// This will also get the eligible slots for the item
func (swap *ItemSwap) RegisterProc(itemID int32, aura *Aura) {
	slots := swap.EligibleSlotsForItem(itemID)
	swap.RegisterProcWithSlots(itemID, aura, slots)
}

// Helper for handling Item Effects that use the itemID to toggle the aura on and off
func (swap *ItemSwap) RegisterProcWithSlots(itemID int32, aura *Aura, slots []proto.ItemSlot) {
	swap.registerProcInternal(ItemSwapProcConfig{
		ItemID: itemID,
		Aura:   aura,
		Slots:  slots,
	})
}

// Helper for handling Enchant Effects that use the effectID to toggle the aura on and off
func (swap *ItemSwap) RegisterEnchantProc(effectID int32, aura *Aura) {
	slots := swap.EligibleSlotsForEffect(effectID)
	swap.RegisterEnchantProcWithSlots(effectID, aura, slots)
}
func (swap *ItemSwap) RegisterEnchantProcWithSlots(effectID int32, aura *Aura, slots []proto.ItemSlot) {
	swap.registerProcInternal(ItemSwapProcConfig{
		EnchantId: effectID,
		Aura:      aura,
		Slots:     slots,
	})
}

type ItemSwapProcConfig struct {
	ItemID    int32
	EnchantId int32
	Aura      *Aura
	Slots     []proto.ItemSlot
}

func (swap *ItemSwap) registerProcInternal(config ItemSwapProcConfig) {
	isItemProc := config.ItemID != 0
	isEnchantEffectProc := config.EnchantId != 0

	character := swap.character
	character.RegisterItemSwapCallback(config.Slots, func(sim *Simulation, slot proto.ItemSlot) {
		isItemSlotMatch := false

		if isItemProc {
			isItemSlotMatch = character.HasItemEquipped(config.ItemID, config.Slots) ||
				slices.ContainsFunc(config.Slots, func(slot proto.ItemSlot) bool {
					return character.Equipment.containsGemInSlot(config.ItemID, slot)
				})
		} else if isEnchantEffectProc {
			isItemSlotMatch = character.hasEnchantEquipped(config.EnchantId, config.Slots)
		}

		if isItemSlotMatch {
			if !config.Aura.IsActive() {
				config.Aura.Activate(sim)
			}
		} else {
			config.Aura.Deactivate(sim)
		}
	})
}

// Helper for handling weapon enchant buffs that fall off when the weapon is swapped out.
func (swap *ItemSwap) RegisterWeaponEnchantBuff(buffAura *Aura, enchantID int32) {
	character := swap.character
	slots := AllWeaponSlots()
	character.RegisterItemSwapCallback(slots, func(sim *Simulation, _ proto.ItemSlot) {
		if !character.hasEnchantEquipped(enchantID, slots) {
			buffAura.Deactivate(sim)
		}
	})
}

// Helper for handling Item On Use effects to set a 30s cd on the related spell.
func (swap *ItemSwap) RegisterActive(itemID int32) {
	swap.registerActive(itemID, func() *Spell { return swap.character.GetSpell(ActionID{ItemID: itemID}) })
}

// RegisterActiveSpell is RegisterActive for a use whose ActionID is its own spell, not the item.
func (swap *ItemSwap) RegisterActiveSpell(itemID int32, spell *Spell) {
	swap.registerActive(itemID, func() *Spell { return spell })
}

func (swap *ItemSwap) registerActive(itemID int32, use func() *Spell) {
	slots := swap.EligibleSlotsForItem(itemID)
	character := swap.character

	character.RegisterItemSwapCallback(slots, func(sim *Simulation, _ proto.ItemSlot) {
		spell := use()
		if spell == nil {
			return
		}

		// The spell's ActionID is the item. An aura keyed by its own spell misses that lookup, so the
		// spell's related self buff stands in.
		aura := character.GetAuraByID(spell.ActionID)
		if aura == nil {
			aura = spell.RelatedSelfBuff
		}
		if aura.IsActive() {
			aura.Deactivate(sim)
		}

		hasItemEquipped := character.HasItemEquipped(itemID, slots)
		if !hasItemEquipped {
			spell.Flags |= SpellFlagSwapped
			return
		}

		spell.Flags &= ^SpellFlagSwapped

		if !swap.initialized {
			return
		}

		spell.CD.Set(sim.CurrentTime + max(spell.CD.TimeToReady(sim), time.Second*30))
	})
}

// Helper for handling Enchant On Use effects to set a 30s cd on the related spell.
func (swap *ItemSwap) ProcessTinker(spell *Spell, slots []proto.ItemSlot) {
	swap.character.RegisterItemSwapCallback(slots, func(sim *Simulation, slot proto.ItemSlot) {
		if spell == nil || !swap.initialized {
			return
		}

		isUniqueItem := swap.GetEquippedItemBySlot(slot).ID != swap.GetUnequippedItemBySlot(slot).ID

		var newSpellCD time.Duration
		if isUniqueItem {
			// Unique items have a 30s CD regardless of the spell CD being > 30s or not
			newSpellCD = time.Second * 30
		} else {
			// Items with the same ItemID share the CD and does not get reset to 30s
			timeToReady := spell.CD.TimeToReady(sim)
			newSpellCD = TernaryDuration(timeToReady > 30, timeToReady, time.Second*30)
		}

		spell.CD.Set(sim.CurrentTime + newSpellCD)
	})
}

func (swap *ItemSwap) IsEnabled() bool {
	return swap.character != nil && len(swap.slots) > 0
}

func (swap *ItemSwap) IsValidSwap(swapSet proto.APLActionItemSwap_SwapSet) bool {
	return swap.swapSet != swapSet
}

func (swap *ItemSwap) IsSwapped() bool {
	return swap.swapSet == proto.APLActionItemSwap_Swap1
}

func (character *Character) HasItemEquipped(itemID int32, possibleSlots []proto.ItemSlot) bool {
	return character.Equipment.containsItemInSlots(itemID, possibleSlots)
}

func (swap *ItemSwap) CouldHaveItemEquippedInSlot(itemID int32, slot proto.ItemSlot) bool {
	return swap.character.Equipment.containsItemInSlots(itemID, []proto.ItemSlot{slot}) || swap.unEquippedItems.containsItemInSlots(itemID, []proto.ItemSlot{slot})
}

func (character *Character) hasEnchantEquipped(effectID int32, possibleSlots []proto.ItemSlot) bool {
	return character.Equipment.containsEnchantInSlots(effectID, possibleSlots)
}

func (swap *ItemSwap) GetEquippedItemBySlot(slot proto.ItemSlot) *Item {
	return &swap.character.Equipment[slot]
}

func (swap *ItemSwap) GetUnequippedItemBySlot(slot proto.ItemSlot) *Item {
	return &swap.unEquippedItems[slot]
}

func (swap *ItemSwap) EligibleSlotsForItem(itemID int32) []proto.ItemSlot {
	eligibleSlots := EligibleSlotsForItem(GetItemByID(itemID))

	if len(eligibleSlots) == 0 {
		return []proto.ItemSlot{}
	}

	if !swap.IsEnabled() {
		return FilterSlice(eligibleSlots, func(slot proto.ItemSlot) bool {
			return (swap.character.Equipment[slot].ID == itemID)
		})
	}

	return FilterSlice(eligibleSlots, func(slot proto.ItemSlot) bool {
		return (swap.originalEquip[slot].ID == itemID) || (swap.swapEquip[slot].ID == itemID)
	})
}

func (swap *ItemSwap) EligibleSlotsForEffect(effectID int32) []proto.ItemSlot {
	var eligibleSlots []proto.ItemSlot

	for itemSlot := range NumItemSlots {
		if !swap.IsEnabled() {
			if swap.character.Equipment.containsEnchantInSlot(effectID, itemSlot) {
				eligibleSlots = append(eligibleSlots, itemSlot)
			}
		} else {
			if swap.originalEquip.containsEnchantInSlot(effectID, itemSlot) || swap.swapEquip.containsEnchantInSlot(effectID, itemSlot) {
				eligibleSlots = append(eligibleSlots, itemSlot)
			}
		}
	}

	return eligibleSlots
}

func (swap *ItemSwap) EligibleSlotsForGem(effectID int32) []proto.ItemSlot {
	var eligibleSlots []proto.ItemSlot

	for itemSlot := range NumItemSlots {
		if !swap.IsEnabled() {
			if swap.character.Equipment.containsGemInSlot(effectID, itemSlot) {
				eligibleSlots = append(eligibleSlots, itemSlot)
			}
		} else {
			if swap.originalEquip.containsGemInSlot(effectID, itemSlot) || swap.swapEquip.containsGemInSlot(effectID, itemSlot) {
				eligibleSlots = append(eligibleSlots, itemSlot)
			}
		}
	}

	return eligibleSlots
}

func (swap *ItemSwap) SwapItems(sim *Simulation, swapSet proto.APLActionItemSwap_SwapSet, isReset bool) {
	if !swap.IsEnabled() || (!swap.IsValidSwap(swapSet) && !isReset) {
		return
	}

	character := swap.character
	weaponSlotSwapped := false
	isPrepull := sim.CurrentTime < 0

	for _, slot := range swap.slots {
		if slot == proto.ItemSlot_ItemSlotMainHand || slot == proto.ItemSlot_ItemSlotOffHand || slot == proto.ItemSlot_ItemSlotRanged {
			weaponSlotSwapped = true
		} else if !isReset && !isPrepull {
			continue // Armor swaps only before the pull, so a set swapped in then keeps its armor on for the fight.
		}

		swap.swapItem(sim, slot, isPrepull, isReset)

		for _, onSwapSlot := range swap.onItemSwapCallbacks[slot] {
			onSwapSlot(sim, slot)
		}
	}

	if !swap.IsValidSwap(swapSet) {
		return
	}

	statsToSwap := Ternary(isPrepull, swap.equipmentStats.allSlots, swap.equipmentStats.weaponSlots)
	if swap.IsSwapped() {
		statsToSwap = statsToSwap.Invert()
	}

	if sim.Log != nil {
		sim.Log("Item Swap - Stats Change: %v", statsToSwap.FlatString())
	}
	character.AddDynamicEquipStats(sim, statsToSwap)

	if !isPrepull && !isReset && weaponSlotSwapped {
		character.AutoAttacks.StopMeleeUntil(sim, sim.CurrentTime)
		character.AutoAttacks.StopRangedUntil(sim, sim.CurrentTime)
		character.AutoAttacks.updateRangedSwing(sim)
		character.ExtendGCDUntil(sim, max(character.NextGCDAt(), sim.CurrentTime+GCDDefault))
	}

	swap.itemSwapAuras[swap.swapSet].Deactivate(sim)
	swap.itemSwapAuras[swapSet].Activate(sim)

	swap.swapSet = swapSet
}

func (swap *ItemSwap) swapItem(sim *Simulation, slot proto.ItemSlot, isPrepull bool, isReset bool) {
	oldItem := *swap.GetEquippedItemBySlot(slot)

	if isReset {
		swap.character.Equipment[slot] = swap.originalEquip[slot]
	} else {
		swap.character.Equipment[slot] = swap.unEquippedItems[slot]
	}

	swap.unEquippedItems[slot] = oldItem

	character := swap.character
	character.addItemMobTypeStats(&oldItem, -1)
	character.addItemMobTypeStats(&character.Equipment[slot], 1)

	switch slot {
	case proto.ItemSlot_ItemSlotRanged:
		// If we can get it, we equipeed a valid ranged weapon
		if character.Ranged() != nil {
			if character.AutoAttacks.AutoSwingRanged {
				character.AutoAttacks.SetRanged(character.WeaponFromRanged())
			}
		}
	case proto.ItemSlot_ItemSlotMainHand:
		// A feral druid swings its paws in a form, so druid.go sets the weapon.
		if character.AutoAttacks.AutoSwingMelee && !swap.isFeralDruid {
			character.AutoAttacks.SetMH(character.WeaponFromMainHand())
		}
	case proto.ItemSlot_ItemSlotOffHand:
		// OH slot handling is more involved because we need to dynamically toggle the OH weapon attack on/off
		// depending on the updated DW status after the swap.
		if character.AutoAttacks.AutoSwingMelee {
			weapon := character.WeaponFromOffHand()
			character.AutoAttacks.SetOH(weapon)
			character.AutoAttacks.IsDualWielding = weapon.SwingSpeed != 0
			if !isReset && !isPrepull {
				character.AutoAttacks.EnableMeleeSwing(sim)
			}
			if !character.AutoAttacks.IsDualWielding {
				character.AutoAttacks.SetOffhandSwingAt(NeverExpires) // No swing is due, so the next attack is the main hand's.
			} else if isPrepull {
				character.AutoAttacks.resetOffHandSwing() // Opens as an off hand held from the start does.
			}
			character.PseudoStats.CanBlock = character.OffHand().WeaponType == proto.WeaponType_WeaponTypeShield
		}
	}
}

func (swap *ItemSwap) reset(sim *Simulation) {
	swap.initialized = false
	if !swap.IsEnabled() {
		return
	}

	swap.SwapItems(sim, proto.APLActionItemSwap_Main, true)
	// The armor can go back here while the main set is already the active one, which adds no stats.
	swap.character.cachedEnchantStats = swap.character.Equipment.enchantStats()
	swap.character.equipCacheValid = false

	swap.unEquippedItems = swap.swapEquip

	// This is used to set the initial spell flags for unequipped items.
	// Reset is called before the first iteration.
	swap.initialized = true
}

func (swap *ItemSwap) doneIteration(sim *Simulation) {
	swap.reset(sim)
}

func calcItemSwapStatsOffset(originalEquipment Equipment, swapEquipment Equipment, prepullBonusStats stats.Stats, slots []proto.ItemSlot, spec proto.Spec) ItemSwapStats {
	allSlotStats := prepullBonusStats
	allWeaponSlots := AllWeaponSlots()
	swapStatEquipment := originalEquipment
	weaponStatEquipment := originalEquipment

	for _, slot := range slots {
		if swapEquipment.GetItemBySlot(slot) != nil {
			swapStatEquipment[slot] = swapEquipment[slot]
		}

		if slices.Contains(allWeaponSlots, slot) {
			weaponStatEquipment[slot] = swapEquipment[slot]
		}
	}

	allSlotStats = allSlotStats.Add(swapStatEquipment.Stats(spec).Subtract(originalEquipment.Stats(spec)))
	weaponSlotStats := weaponStatEquipment.Stats(spec).Subtract(originalEquipment.Stats(spec))
	return ItemSwapStats{
		allSlots:    allSlotStats,
		weaponSlots: weaponSlotStats,
	}
}

func toItem(itemSpec *proto.ItemSpec) Item {
	if itemSpec == nil || itemSpec.Id == 0 {
		return Item{}
	}

	return NewItem(ItemSpec{
		ID:           itemSpec.Id,
		Gems:         itemSpec.Gems,
		Enchant:      itemSpec.Enchant,
		RandomSuffix: itemSpec.RandomSuffix,
	})
}
