package database

import "slices"

// The consumables the catalogue takes by id, whatever ConsumableItemFilter says: those
// ConsumableAllowList names, such as Demonic Rune, a Trade Goods item.
func catalogueConsumableIDs() []int32 {
	return slices.Clone(ConsumableAllowList)
}
