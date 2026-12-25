package core

import "github.com/wowsims/tbc/sim/core/proto"

const (
	AdamantiteSharpeningStoneID int32 = 23529
	AdamantiteWeightstoneID     int32 = 28421
)

// The weapon types a sharpening stone fits, and those a weightstone fits.
var (
	SharpWeaponTypes = []proto.WeaponType{proto.WeaponType_WeaponTypeAxe, proto.WeaponType_WeaponTypeDagger, proto.WeaponType_WeaponTypePolearm, proto.WeaponType_WeaponTypeSword}
	BluntWeaponTypes = []proto.WeaponType{proto.WeaponType_WeaponTypeFist, proto.WeaponType_WeaponTypeMace, proto.WeaponType_WeaponTypeStaff}
)

// The enchants of the poisons, which the rogue builds.
const (
	InstantPoisonEnchantID int32 = 2641
	DeadlyPoisonEnchantID  int32 = 2643
	WoundPoisonEnchantID   int32 = 2644
)

// Puts the stones, oils and poisons the spec names on the weapons they fit, those of the item swap set by its own ids.
// Windfury Totem's enchant takes the main hand's place. The consumable's registered effect then applies the enchant to
// the hands that carry it.
func (character *Character) applyTemporaryEnchants(partyBuffs *proto.PartyBuffs) {
	consumables := character.Consumables
	if partyBuffs.WindfuryTotem == proto.TristateEffect_TristateEffectMissing {
		character.applyTemporaryEnchant(proto.ItemSlot_ItemSlotMainHand, consumables.MhImbueId, consumables.SwapMhImbueId)
	}
	character.applyTemporaryEnchant(proto.ItemSlot_ItemSlotOffHand, consumables.OhImbueId, consumables.SwapOhImbueId)
}

func (character *Character) applyTemporaryEnchant(slot proto.ItemSlot, imbueID, swapImbueID int32) {
	swap := &character.ItemSwap
	worn := temporaryEnchantFor(imbueID, slot, &character.Equipment[slot])
	character.Equipment[slot].TempEnchant = worn
	swap.originalEquip[slot].TempEnchant = worn

	swapped := temporaryEnchantFor(swapImbueID, slot, &swap.swapEquip[slot])
	swap.unEquippedItems[slot].TempEnchant = swapped
	swap.swapEquip[slot].TempEnchant = swapped
}

// The enchant the imbue puts on the item, 0 where it does not fit.
func temporaryEnchantFor(imbueID int32, slot proto.ItemSlot, item *Item) int32 {
	if imbue := GetConsumableByID(imbueID); imbue.TemporaryEnchant != nil && imbue.TakesItem(slot, item) {
		return imbue.TemporaryEnchant.EffectID
	}
	return 0
}

// Flat damage a weapon stone gives every weapon. A weapon equipped later takes it over as it is set.
func (character *Character) AddWeaponStoneDamage(damage float64) {
	character.weaponStoneDamage += damage
	for _, weapon := range []*Weapon{character.AutoAttacks.MH(), character.AutoAttacks.OH(), character.AutoAttacks.Ranged()} {
		weapon.StoneDamage = character.weaponStoneDamage
	}
}

// Whether the temporary enchant's SpellEquippedItems masks take the item in this slot.
func (consumable Consumable) TakesItem(slot proto.ItemSlot, item *Item) bool {
	if item.ID == 0 {
		return false
	}
	return (consumable.WeaponSubclassMask == 0 || consumable.WeaponSubclassMask&item.WeaponSubclassBit() != 0) &&
		(consumable.WeaponInventoryTypeMask == 0 || consumable.WeaponInventoryTypeMask&invTypeBit(slot, item) != 0)
}
