//go:build with_db

package common_test

import (
	"testing"

	assetsdb "github.com/wowsims/tbc/assets/database"
	"github.com/wowsims/tbc/sim/common"
	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
)

func init() {
	common.RegisterAllEffects()
}

// Every consumable db.json ships is one the sim applies: core feeds the pet, and the rogue builds the poisons.
func TestEveryShippedConsumableIsRegistered(t *testing.T) {
	poisons := map[int32]bool{core.InstantPoisonEnchantID: true, core.DeadlyPoisonEnchantID: true, core.WoundPoisonEnchantID: true}
	for _, consumable := range assetsdb.Load().Consumables {
		if consumable.Type == proto.ConsumableType_ConsumableTypePetFood || poisons[consumable.GetTemporaryEnchant().GetEffectId()] {
			continue
		}
		if !core.HasConsumableEffect(consumable.Id) {
			t.Errorf("%s %d registers no effect", consumable.Name, consumable.Id)
		}
	}
}
