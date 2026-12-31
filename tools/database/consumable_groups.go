package database

import (
	"fmt"

	"github.com/wowsims/tbc/sim/core/dbcenums"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/spelldata"
	"github.com/wowsims/tbc/sim/core/stats"
)

// Writes the consumable's exclusive group. The ranks of one scroll share one, keyed by the aura type and misc
// value of the first aura the on-use spell applies. The flask, the elixirs and the food take a field of their
// own in the consumes, which holds one, and everything else stacks.
func setConsumableGroup(consumable *proto.Consumable) {
	if consumable.Type != proto.ConsumableType_ConsumableTypeScroll {
		return
	}
	for _, e := range spelldata.Find(consumable.ItemEffects[0].BuffId).Effects {
		if e.Type == dbcenums.E_APPLY_AURA {
			consumable.GroupKey, consumable.GroupName = fmt.Sprintf("scroll %d/%d", e.Aura, e.Misc), scrollGroupName(&e)
			return
		}
	}
}

func scrollGroupName(e *spelldata.Effect) string {
	granted := e.FlatStats()
	switch {
	case len(granted) != 1:
		return "Other"
	case granted[0] == stats.Armor || granted[0] == stats.BonusArmor:
		return "Armor"
	}
	return granted[0].StatName()
}
