package core

// Narrows the loaded consumables to these ids until the returned function restores the rest.
func KeepOnlyConsumables(ids []int32) (restore func()) {
	dbMu.Lock()
	defer dbMu.Unlock()
	all := consumablesByID
	consumablesByID = make(map[int32]Consumable, len(ids))
	for _, id := range ids {
		if consumable, ok := all[id]; ok {
			consumablesByID[id] = consumable
		}
	}
	return func() {
		dbMu.Lock()
		consumablesByID = all
		dbMu.Unlock()
	}
}
